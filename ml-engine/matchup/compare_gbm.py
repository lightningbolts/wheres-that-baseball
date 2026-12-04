"""Score the gradient-boosted model and the count x matchup model on the same
held-out pitches (the GBM's own test split from 02_train_model.split_by_game),
collapsed to the 8 matchup classes.

    .venv/bin/python matchup/compare_gbm.py [models/pre-fix/at_bat_model.joblib ...]
"""

from __future__ import annotations

import importlib.util
import json
import sys
from pathlib import Path

import joblib
import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(Path(__file__).resolve().parent))

import fit_matchup as fm  # noqa: E402

spec = importlib.util.spec_from_file_location("train", ROOT / "02_train_model.py")
train = importlib.util.module_from_spec(spec)
spec.loader.exec_module(train)

PARAMS = json.loads(fm.OUT_PARAMS.read_text())
TO_8 = {"gidp": "out", "sac_fly": "out", "sac_bunt": "out", "field_out": "out"}


def collapse(probs: np.ndarray, classes: list[str]) -> np.ndarray:
    out = np.zeros((len(probs), len(fm.CLASSES)))
    for j, c in enumerate(classes):
        out[:, fm.CLASSES.index(TO_8.get(c, c))] += probs[:, j]
    return out


def main() -> None:
    df = pd.read_parquet(train.DATA_PATH)
    _, test = train.split_by_game(df)
    cutoff = test.game_date.min()
    y = test.outcome_label.map(lambda c: fm.CLASSES.index(TO_8.get(c, c))).values
    print(f"GBM test split: {len(test):,} pitches from {cutoff} to {test.game_date.max()}")

    scores = {}
    for path in [ROOT / "models" / "at_bat_model.joblib", *(Path(p).resolve() for p in sys.argv[1:])]:
        art = joblib.load(path)
        X = train.prepare_features(test)[art["feature_cols"]]
        probs = collapse(art["pipeline"].predict_proba(X), art["outcome_keys"])
        label = path.relative_to(ROOT) if path.is_relative_to(ROOT) else path
        scores[f"GBM {label}"] = fm.log_loss(probs, y)
        hit = probs[:, 3:7].sum(1).mean()
        scores[f"  mean P(hit) {path.parent.name}"] = round(float(hit), 3)

    # Count x matchup, using only data before the test window.
    pitches = fm.load_pitches()
    before = pitches[pitches.date < cutoff]
    prior = (
        pd.crosstab(before["count"], before.yi, normalize="index")
        .reindex(index=fm.COUNTS, columns=range(len(fm.CLASSES)), fill_value=0)
    )
    pa = pitches[pitches["last"]]
    test = test.assign(month=test.game_date.astype(str).str[:7])
    probs = np.zeros((len(test), len(fm.CLASSES)))
    league_rows = np.zeros_like(probs)
    for month, rows in test.groupby("month"):
        as_of = max(f"{month}-01", cutoff) if month == cutoff[:7] else f"{month}-01"
        rb, rp, league = fm.rate_tables(pa, as_of, PARAMS["lastSeasonWeight"],
                                        PARAMS["batterShrinkPa"], PARAMS["pitcherShrinkBf"])
        frame = rows.rename(columns={"batter_id": "batter", "pitcher_id": "pitcher"})
        m = fm.log5(frame, rb, rp, league)
        side = np.where(rows.batter_hand == "S", np.where(rows.pitcher_hand == "L", "R", "L"), rows.batter_hand)
        hands = pd.Series(side, index=rows.index).fillna("") + rows.pitcher_hand.fillna("")
        factors = {g: np.array(v) for g, v in PARAMS["handFactors"].items()}
        m = fm.apply_hand(m, hands.values, factors)
        loc = test.index.get_indexer(rows.index)
        probs[loc] = m
        league_rows[loc] = league
    count_keys = test.balls.clip(0, 3).astype(str) + "-" + test.strikes.clip(0, 2).astype(str)
    base = prior.reindex(count_keys).values
    combined = base * (probs / league_rows) ** PARAMS["alpha"]
    combined /= combined.sum(1, keepdims=True)
    scores["fitted count table"] = fm.log_loss(base, y)
    scores["count table x log5 + platoon"] = fm.log_loss(combined, y)

    for k, v in scores.items():
        print(f"  {k:45s} {v}")


if __name__ == "__main__":
    main()
