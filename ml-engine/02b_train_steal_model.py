"""Train a calibrated steal attempt classifier from steal_pitches.parquet."""

from __future__ import annotations

import json
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import HistGradientBoostingClassifier
from sklearn.metrics import average_precision_score, classification_report, log_loss
from sklearn.pipeline import Pipeline

from constants import FEATURE_COLS, LEAGUE_DEFAULTS

DATA_PATH = Path(__file__).parent / "data" / "steal_pitches.parquet"
MODEL_DIR = Path(__file__).parent / "models"
MODEL_PATH = MODEL_DIR / "steal_model.joblib"
METRICS_PATH = MODEL_DIR / "steal_metrics.json"
TEST_FRAC = 0.2
STEAL_LABELS = ["no_steal", "steal_success", "steal_caught"]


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
    assert train_games.isdisjoint(test_games), "Train/test game overlap detected in steal split"
    return (
        df[df["game_pk"].isin(train_games)].copy(),
        df[df["game_pk"].isin(test_games)].copy(),
    )


def prepare_features(df: pd.DataFrame) -> pd.DataFrame:
    features = df[FEATURE_COLS].copy()
    for col in ["on_first", "on_second", "on_third"]:
        features[col] = features[col].astype(int)
    return features


def train() -> dict:
    if not DATA_PATH.exists():
        raise FileNotFoundError(
            f"Missing {DATA_PATH}. Run `python 01b_extract_steal_events.py` first."
        )

    df = pd.read_parquet(DATA_PATH)
    train_df, test_df = split_by_game(df)

    X_train = prepare_features(train_df)
    y_train = train_df["steal_label"]
    X_test = prepare_features(test_df)
    y_test = test_df["steal_label"]

    # Unweighted probability estimation preserves calibrated steal probabilities
    pipeline = Pipeline([
        ("prep", ColumnTransformer(
            transformers=[("num", "passthrough", FEATURE_COLS)],
        )),
        ("clf", HistGradientBoostingClassifier(
            max_depth=5,
            learning_rate=0.06,
            max_iter=150,
            min_samples_leaf=40,
            l2_regularization=1.0,
            random_state=42,
        )),
    ])
    pipeline.fit(X_train, y_train)

    y_pred = pipeline.predict(X_test)
    y_proba = pipeline.predict_proba(X_test)
    classes = list(pipeline.named_steps["clf"].classes_)
    model_log_loss = float(log_loss(y_test, y_proba, labels=classes))

    counts = y_train.value_counts(normalize=True)
    naive_proba = np.tile(np.array([float(counts.get(c, 0.0)) for c in classes]), (len(y_test), 1))
    naive_ll = float(log_loss(y_test, naive_proba, labels=classes))

    class_idx = {c: i for i, c in enumerate(classes)}
    attempt_true = (y_test != "no_steal").astype(int).to_numpy()
    attempt_prob = np.zeros(len(y_test))
    if "steal_success" in class_idx:
        attempt_prob += y_proba[:, class_idx["steal_success"]]
    if "steal_caught" in class_idx:
        attempt_prob += y_proba[:, class_idx["steal_caught"]]
    attempt_pr_auc = float(average_precision_score(attempt_true, attempt_prob)) if attempt_true.sum() > 0 else 0.0

    success_true = (y_test == "steal_success").astype(int).to_numpy()
    success_prob = y_proba[:, class_idx["steal_success"]] if "steal_success" in class_idx else np.zeros(len(y_test))
    success_pr_auc = float(average_precision_score(success_true, success_prob)) if success_true.sum() > 0 else 0.0

    y_idx = y_test.map(class_idx).to_numpy()
    one_hot = np.zeros_like(y_proba)
    one_hot[np.arange(len(y_idx)), y_idx] = 1.0
    brier = float(np.mean(np.sum((y_proba - one_hot) ** 2, axis=1)))

    print(classification_report(y_test, y_pred, labels=classes, zero_division=0))
    print(f"Steal model log loss:  {model_log_loss:.4f} (naive: {naive_ll:.4f})")
    print(f"Steal attempt PR-AUC:  {attempt_pr_auc:.4f}")
    print(f"Steal success PR-AUC:  {success_pr_auc:.4f}")

    artifact = {
        "pipeline": pipeline,
        "feature_cols": FEATURE_COLS,
        "outcome_keys": classes,
        "league_defaults": dict(LEAGUE_DEFAULTS),
        "model_version": "steal_v2_calibrated",
    }
    MODEL_DIR.mkdir(parents=True, exist_ok=True)
    joblib.dump(artifact, MODEL_PATH)

    metrics = {
        "model_version": "steal_v2_calibrated",
        "rows_train": len(train_df),
        "rows_test": len(test_df),
        "games_train": int(train_df["game_pk"].nunique()),
        "games_test": int(test_df["game_pk"].nunique()),
        "log_loss": model_log_loss,
        "naive_log_loss": naive_ll,
        "log_loss_skill_vs_naive": float(1.0 - model_log_loss / naive_ll) if naive_ll > 0 else 0.0,
        "brier_score": brier,
        "attempt_pr_auc": attempt_pr_auc,
        "success_pr_auc": success_pr_auc,
        "class_distribution_train": y_train.value_counts(normalize=True).to_dict(),
        "class_distribution_test": y_test.value_counts(normalize=True).to_dict(),
    }
    METRICS_PATH.write_text(json.dumps(metrics, indent=2))
    print(f"Saved steal model to {MODEL_PATH}")
    return metrics


if __name__ == "__main__":
    train()
