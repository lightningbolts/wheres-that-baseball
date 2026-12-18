import json
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import HistGradientBoostingClassifier
from sklearn.metrics import classification_report, f1_score, log_loss
from sklearn.pipeline import Pipeline

from constants import FEATURE_COLS, LEAGUE_DEFAULTS, OUTCOME_KEYS

DATA_PATH = Path(__file__).parent / "data" / "at_bat_pitches.parquet"
MODEL_DIR = Path(__file__).parent / "models"
MODEL_PATH = MODEL_DIR / "at_bat_model.joblib"
METRICS_PATH = MODEL_DIR / "metrics.json"
TEST_FRAC = 0.2


def split_by_game(df: pd.DataFrame, test_frac: float = TEST_FRAC) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Chronological split strictly on unique game_pk with disjointness guarantee."""
    game_dates = (
        df.groupby("game_pk", as_index=False)["game_date"]
        .min()
        .sort_values(["game_date", "game_pk"])
        .reset_index(drop=True)
    )
    cutoff = int(len(game_dates) * (1 - test_frac))
    train_games = set(game_dates.iloc[:cutoff]["game_pk"])
    test_games = set(game_dates.iloc[cutoff:]["game_pk"])
    assert train_games.isdisjoint(test_games), "Train/test game overlap detected"

    train = df[df["game_pk"].isin(train_games)].copy()
    test = df[df["game_pk"].isin(test_games)].copy()
    return train, test


def prepare_features(df: pd.DataFrame) -> pd.DataFrame:
    features = df[FEATURE_COLS].copy()
    for col in ["on_first", "on_second", "on_third"]:
        features[col] = features[col].astype(int)
    return features


def baseline_log_loss(y: pd.Series, train_y: pd.Series, classes: list[str]) -> tuple[float, np.ndarray]:
    """Naive baseline: predict training-set class proportions for every row."""
    counts = train_y.value_counts(normalize=True)
    probs = np.tile(np.array([float(counts.get(c, 0.0)) for c in classes]), (len(y), 1))
    return float(log_loss(y, probs, labels=classes)), probs


def count_situation_baseline_log_loss(
    train_df: pd.DataFrame,
    test_df: pd.DataFrame,
    classes: list[str],
    smoothing: float = 20.0,
) -> float:
    """Empirical baseline conditioned on (balls, strikes, outs, runners_code)."""
    group_cols = ["balls", "strikes", "outs", "runners_code"]
    global_priors = np.array(
        [float((train_df["outcome_label"] == c).mean()) for c in classes],
        dtype=float,
    )
    counts = (
        train_df.groupby(group_cols + ["outcome_label"])
        .size()
        .unstack(fill_value=0)
        .reindex(columns=classes, fill_value=0)
    )
    totals = counts.sum(axis=1).to_numpy()[:, None]
    smoothed = (counts.to_numpy() + smoothing * global_priors[None, :]) / (totals + smoothing)
    lookup = {key: smoothed[i] for i, key in enumerate(counts.index)}

    test_keys = list(
        zip(
            test_df["balls"].astype(int),
            test_df["strikes"].astype(int),
            test_df["outs"].astype(int),
            test_df["runners_code"].astype(int),
        )
    )
    probs = np.vstack([lookup.get(k, global_priors) for k in test_keys])
    return float(log_loss(test_df["outcome_label"], probs, labels=classes))


def multiclass_brier(y_true: pd.Series, y_proba: np.ndarray, classes: list[str]) -> float:
    class_to_idx = {c: i for i, c in enumerate(classes)}
    y_idx = y_true.map(class_to_idx).to_numpy()
    one_hot = np.zeros_like(y_proba)
    one_hot[np.arange(len(y_idx)), y_idx] = 1.0
    return float(np.mean(np.sum((y_proba - one_hot) ** 2, axis=1)))


def expected_calibration_error(
    y_true: pd.Series,
    y_proba: np.ndarray,
    classes: list[str],
    n_bins: int = 10,
) -> float:
    """Top-label ECE across equal-width probability bins."""
    class_to_idx = {c: i for i, c in enumerate(classes)}
    y_idx = y_true.map(class_to_idx).to_numpy()
    conf = np.max(y_proba, axis=1)
    pred = np.argmax(y_proba, axis=1)
    acc = (pred == y_idx).astype(float)
    edges = np.linspace(0.0, 1.0, n_bins + 1)
    ece = 0.0
    n = len(y_idx)
    for lo, hi in zip(edges[:-1], edges[1:]):
        mask = (conf >= lo) & (conf < hi if hi < 1.0 else conf <= hi)
        if not np.any(mask):
            continue
        ece += (np.sum(mask) / n) * abs(float(np.mean(acc[mask])) - float(np.mean(conf[mask])))
    return float(ece)


def train() -> dict:
    if not DATA_PATH.exists():
        raise FileNotFoundError(
            f"Missing {DATA_PATH}. Run `python 01_extract_data.py` first."
        )

    df = pd.read_parquet(DATA_PATH)
    print(f"Loaded {len(df)} pitch snapshots from {df['game_pk'].nunique()} games")

    train_df, test_df = split_by_game(df)
    print(f"Train: {len(train_df)} rows ({train_df['game_pk'].nunique()} games)")
    print(f"Test:  {len(test_df)} rows ({test_df['game_pk'].nunique()} games)")

    X_train = prepare_features(train_df)
    y_train = train_df["outcome_label"]
    X_test = prepare_features(test_df)
    y_test = test_df["outcome_label"]

    # Unweighted probability estimation preserves natural class calibration (no class_weight="balanced" distortion)
    pipeline = Pipeline([
        ("prep", ColumnTransformer(
            transformers=[("num", "passthrough", FEATURE_COLS)],
        )),
        ("clf", HistGradientBoostingClassifier(
            max_depth=6,
            learning_rate=0.06,
            max_iter=250,
            min_samples_leaf=50,
            l2_regularization=1.0,
            random_state=42,
        )),
    ])

    pipeline.fit(X_train, y_train)

    y_pred = pipeline.predict(X_test)
    y_proba = pipeline.predict_proba(X_test)
    classes = list(pipeline.named_steps["clf"].classes_)

    model_log_loss = float(log_loss(y_test, y_proba, labels=classes))
    naive_ll, naive_proba = baseline_log_loss(y_test, y_train, classes)
    count_ll = count_situation_baseline_log_loss(train_df, test_df, classes)
    brier = multiclass_brier(y_test, y_proba, classes)
    naive_brier = multiclass_brier(y_test, naive_proba, classes)
    brier_skill = float(1.0 - (brier / naive_brier)) if naive_brier > 0 else 0.0
    ece = expected_calibration_error(y_test, y_proba, classes)

    first_pitch_mask = test_df["pitch_count_in_ab"] == 0
    first_pitch_ll = (
        float(log_loss(y_test[first_pitch_mask], y_proba[first_pitch_mask.to_numpy()], labels=classes))
        if first_pitch_mask.any()
        else None
    )

    print("\nClassification report:")
    print(classification_report(y_test, y_pred, labels=classes, zero_division=0))
    print(f"Model log loss:          {model_log_loss:.4f}")
    print(f"Naive log loss:          {naive_ll:.4f}")
    print(f"Count/sit baseline LL:   {count_ll:.4f}")
    print(f"Brier score:             {brier:.4f} (skill vs naive: {brier_skill:+.4f})")
    print(f"ECE (10-bin):            {ece:.4f}")
    if first_pitch_ll is not None:
        print(f"First-pitch log loss:    {first_pitch_ll:.4f}")

    hit_keys = ["single", "double", "triple", "home_run"]
    ob_keys = hit_keys + ["walk", "hit_by_pitch"]
    class_idx = {c: i for i, c in enumerate(classes)}
    mean_hit = sum(float(y_proba[:, class_idx[k]].mean()) for k in hit_keys if k in class_idx)
    mean_ob = sum(float(y_proba[:, class_idx[k]].mean()) for k in ob_keys if k in class_idx)
    actual_hit = float(y_test.isin(hit_keys).mean())
    actual_ob = float(y_test.isin(ob_keys).mean())
    macro_f1 = float(f1_score(y_test, y_pred, labels=classes, average="macro", zero_division=0))
    per_class_f1 = {
        label: float(f1_score(y_test == label, y_pred == label, zero_division=0))
        for label in classes
    }
    predicted_vs_observed = {
        label: {
            "predicted": float(y_proba[:, class_idx[label]].mean()),
            "observed": float((y_test == label).mean()),
        }
        for label in classes
    }

    artifact = {
        "pipeline": pipeline,
        "feature_cols": FEATURE_COLS,
        "outcome_keys": classes,
        "league_defaults": dict(LEAGUE_DEFAULTS),
        "model_version": "at_bat_v2_calibrated",
    }

    MODEL_DIR.mkdir(parents=True, exist_ok=True)
    joblib.dump(artifact, MODEL_PATH)

    metrics = {
        "model_version": "at_bat_v2_calibrated",
        "rows_train": len(train_df),
        "rows_test": len(test_df),
        "games_train": int(train_df["game_pk"].nunique()),
        "games_test": int(test_df["game_pk"].nunique()),
        "train_date_range": [str(train_df["game_date"].min()), str(train_df["game_date"].max())],
        "test_date_range": [str(test_df["game_date"].min()), str(test_df["game_date"].max())],
        "log_loss": model_log_loss,
        "naive_log_loss": naive_ll,
        "count_baseline_log_loss": count_ll,
        "log_loss_skill_vs_naive": float(1.0 - model_log_loss / naive_ll),
        "log_loss_skill_vs_count_baseline": float(1.0 - model_log_loss / count_ll),
        "brier_score": brier,
        "naive_brier_score": naive_brier,
        "brier_skill_score": brier_skill,
        "ece": ece,
        "first_pitch_log_loss": first_pitch_ll,
        "mean_predicted_hit": mean_hit,
        "actual_hit": actual_hit,
        "mean_predicted_on_base": mean_ob,
        "actual_on_base": actual_ob,
        "macro_f1": macro_f1,
        "per_class_f1": per_class_f1,
        "predicted_vs_observed": predicted_vs_observed,
        "class_distribution_train": y_train.value_counts(normalize=True).to_dict(),
        "class_distribution_test": y_test.value_counts(normalize=True).to_dict(),
        "support_test": {k: int((y_test == k).sum()) for k in OUTCOME_KEYS},
    }
    METRICS_PATH.write_text(json.dumps(metrics, indent=2))

    print(f"\nSaved model to {MODEL_PATH}")
    print(f"Saved metrics to {METRICS_PATH}")
    return metrics


if __name__ == "__main__":
    train()
