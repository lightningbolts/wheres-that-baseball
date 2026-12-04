"""Fit and backtest the log5 + platoon matchup model used by the website.

The site builds per-player outcome rates every day from MLB season totals
(web/scripts/build-matchup-rates.ts). This script fits the few constants that
turn those rates into matchup odds, backtests them, and writes
web/data/matchup/params.json:

  rate(player)  = (season_to_date + w * last_season + m * league) / (n + m)
  matchup(o)    ∝ rate_batter(o) * rate_pitcher(o) / league(o) * hand_factor[bat+pitch hand](o)
  in-PA odds(o) ∝ count_prior(o | balls, strikes) * (matchup(o) / league(o)) ** alpha

Backtest: fit on 2026 May-June, test on 2026 July-September, with rates
rebuilt as of the first of each month (the site rebuilds daily, so this is
slightly conservative). Requires data/newstats_pitches_<season>.parquet.

    .venv/bin/python matchup/fit_matchup.py
"""

from __future__ import annotations

import json
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
OUT_PARAMS = ROOT.parent / "web" / "data" / "matchup" / "params.json"
OUT_REPORT = Path(__file__).resolve().parent / "backtest.json"

CLASSES = ["strikeout", "walk", "hit_by_pitch", "single", "double", "triple", "home_run", "out"]
EVENT_CLASS = {
    "strikeout": "strikeout", "strikeout_double_play": "strikeout",
    "walk": "walk", "intent_walk": "walk", "hit_by_pitch": "hit_by_pitch",
    "single": "single", "double": "double", "triple": "triple", "home_run": "home_run",
}
OUT_EVENTS = {
    "field_out", "force_out", "grounded_into_double_play", "sac_fly", "field_error", "sac_bunt",
    "fielders_choice", "double_play", "fielders_choice_out", "sac_fly_double_play",
    "triple_play", "other_out", "sac_bunt_double_play",
}
HAND_GROUPS = ["LL", "LR", "RL", "RR"]  # batter side + pitcher hand
COUNTS = [f"{b}-{s}" for b in range(4) for s in range(3)]
FIT_MONTHS = ["2026-05", "2026-06"]
TEST_MONTHS = ["2026-07", "2026-08", "2026-09"]

# The hard-coded count table the site used before (clientPredictor.ts / mock.go),
# collapsed to 8 classes; kept here only to score it against the fitted one.
OLD_COUNT_TABLE = {
    "0-0": [0.187, 0.083, 0.009, 0.143, 0.045, 0.004, 0.031, 0.498],
    "0-1": [0.252, 0.055, 0.007, 0.132, 0.041, 0.004, 0.027, 0.482],
    "0-2": [0.396, 0.035, 0.005, 0.105, 0.032, 0.003, 0.020, 0.404],
    "1-0": [0.152, 0.125, 0.011, 0.150, 0.047, 0.004, 0.035, 0.476],
    "1-1": [0.213, 0.078, 0.008, 0.140, 0.044, 0.004, 0.030, 0.483],
    "1-2": [0.348, 0.049, 0.006, 0.112, 0.035, 0.003, 0.022, 0.425],
    "2-0": [0.116, 0.204, 0.013, 0.148, 0.047, 0.004, 0.038, 0.430],
    "2-1": [0.168, 0.125, 0.010, 0.145, 0.046, 0.004, 0.034, 0.468],
    "2-2": [0.286, 0.081, 0.007, 0.122, 0.038, 0.003, 0.026, 0.437],
    "3-0": [0.057, 0.533, 0.014, 0.100, 0.032, 0.003, 0.028, 0.233],
    "3-1": [0.094, 0.316, 0.012, 0.130, 0.041, 0.004, 0.035, 0.368],
    "3-2": [0.205, 0.164, 0.009, 0.140, 0.044, 0.004, 0.033, 0.401],
}


def load_pitches() -> pd.DataFrame:
    frames = []
    for season in (2025, 2026):
        df = pd.read_parquet(DATA / f"newstats_pitches_{season}.parquet")
        df["season"] = season
        frames.append(df)
    df = pd.concat(frames, ignore_index=True)
    df["cls"] = df.event.map(lambda e: EVENT_CLASS.get(e, "out" if e in OUT_EVENTS else None))
    df = df.dropna(subset=["cls"])
    df["yi"] = df.cls.map({c: i for i, c in enumerate(CLASSES)}).astype(int)
    df["month"] = df.date.str[:7]
    df["hand"] = df.b_hand + df.p_hand
    df["count"] = df.balls.clip(0, 3).astype(str) + "-" + df.strikes.clip(0, 2).astype(str)
    return df


def class_counts(frame: pd.DataFrame, key: str) -> pd.DataFrame:
    return pd.crosstab(frame[key], frame.yi).reindex(columns=range(len(CLASSES)), fill_value=0)


def rate_tables(pa: pd.DataFrame, as_of: str, w: float, mb: float, mp: float):
    """Shrunk batter/pitcher rates as the daily builder would make them on `as_of`."""
    season = int(as_of[:4])
    cur = pa[(pa.season == season) & (pa.date < as_of)]
    prev = pa[pa.season == season - 1]
    out = {}
    for key, m in (("batter", mb), ("pitcher", mp)):
        c = class_counts(cur, key).add(w * class_counts(prev, key), fill_value=0)
        out[key] = c
    total = out["batter"].sum(0).values
    league = total / total.sum()
    rb = (out["batter"] + mb * league).div(out["batter"].sum(1) + mb, axis=0)
    rp = (out["pitcher"] + mp * league).div(out["pitcher"].sum(1) + mp, axis=0)
    return rb, rp, league


def log5(frame: pd.DataFrame, rb, rp, league) -> np.ndarray:
    b = rb.reindex(frame.batter.values).values
    p = rp.reindex(frame.pitcher.values).values
    b = np.where(np.isnan(b), league, b)
    p = np.where(np.isnan(p), league, p)
    x = b * p / league
    return x / x.sum(1, keepdims=True)


def monthly_log5(pa: pd.DataFrame, months: list[str], w, mb, mp):
    """log5 probabilities and the league vector in force, rebuilt each month."""
    probs, leagues, idx = [], [], []
    for month in months:
        rows = pa[pa.month == month]
        rb, rp, league = rate_tables(pa, f"{month}-01", w, mb, mp)
        probs.append(log5(rows, rb, rp, league))
        leagues.append(np.tile(league, (len(rows), 1)))
        idx.append(rows.index.values)
    order = np.concatenate(idx)
    return pd.DataFrame(np.vstack(probs), index=order), pd.DataFrame(np.vstack(leagues), index=order)


def log_loss(probs: np.ndarray, y: np.ndarray) -> float:
    p = np.clip(probs[np.arange(len(y)), y], 1e-9, 1.0)
    return float(-np.log(p).mean())


def apply_hand(probs: np.ndarray, hands: np.ndarray, factors: dict[str, np.ndarray]) -> np.ndarray:
    out = probs.copy()
    for g in HAND_GROUPS:
        mask = hands == g
        out[mask] *= factors[g]
    return out / out.sum(1, keepdims=True)


def fit_hand_factors(probs: np.ndarray, hands: np.ndarray, y: np.ndarray, iters: int = 5):
    """Iterative proportional fit: per hand pairing, scale each class so the
    mean prediction matches the observed rate."""
    factors = {g: np.ones(len(CLASSES)) for g in HAND_GROUPS}
    onehot = np.eye(len(CLASSES))[y]
    for _ in range(iters):
        cur = apply_hand(probs, hands, factors)
        for g in HAND_GROUPS:
            mask = hands == g
            if mask.sum() == 0:
                continue
            factors[g] = factors[g] * onehot[mask].mean(0) / cur[mask].mean(0)
    return factors


def main() -> None:
    pitches = load_pitches()
    pa = pitches[pitches["last"]].copy()
    fit_pa = pa[pa.month.isin(FIT_MONTHS)]
    test_pa = pa[pa.month.isin(TEST_MONTHS)]
    print(f"PAs: fit {len(fit_pa):,}  test {len(test_pa):,}")

    # 1) shrinkage and last-season weight, chosen on the fit months
    grid = []
    for w in (0.3, 0.5, 0.75, 1.0):
        for mb in (100, 200, 400):
            for mp in (200, 400, 800):
                probs, _ = monthly_log5(pa, FIT_MONTHS, w, mb, mp)
                grid.append((log_loss(probs.loc[fit_pa.index].values, fit_pa.yi.values), w, mb, mp))
    _, w, mb, mp = min(grid)
    print(f"chosen: last-season weight {w}, batter shrink {mb} PA, pitcher shrink {mp} BF")

    # 2) platoon factors on the fit months
    fit_probs, _ = monthly_log5(pa, FIT_MONTHS, w, mb, mp)
    factors = fit_hand_factors(fit_probs.loc[fit_pa.index].values, fit_pa.hand.values, fit_pa.yi.values)

    # 3) PA-start backtest on the test months
    test_probs, test_league = monthly_log5(pa, TEST_MONTHS, w, mb, mp)
    tp = test_probs.loc[test_pa.index].values
    tl = test_league.loc[test_pa.index].values
    y = test_pa.yi.values
    matchup = apply_hand(tp, test_pa.hand.values, factors)
    pa_report = {
        "league rates": log_loss(tl, y),
        "log5": log_loss(tp, y),
        "log5 + platoon": log_loss(matchup, y),
    }

    # 4) in-PA backtest: count prior x matchup ratio, every pitch of the test PAs
    train_pitches = pitches[pitches.date < "2026-07-01"]
    count_prior = (
        pd.crosstab(train_pitches["count"], train_pitches.yi, normalize="index")
        .reindex(index=COUNTS, columns=range(len(CLASSES)), fill_value=0)
    )
    test_pitches = pitches[pitches.month.isin(TEST_MONTHS)]
    pa_key = test_pa.set_index(["game_pk", "ab_idx"]).index
    ratio = pd.DataFrame(matchup / tl, index=pa_key)
    r = ratio.reindex(pd.MultiIndex.from_frame(test_pitches[["game_pk", "ab_idx"]])).values
    old = np.array([OLD_COUNT_TABLE[c] for c in test_pitches["count"]])
    old = old / old.sum(1, keepdims=True)
    fitted = count_prior.reindex(test_pitches["count"]).values
    yp = test_pitches.yi.values
    pitch_report = {
        "old hard-coded count table": log_loss(old, yp),
        "fitted count table": log_loss(fitted, yp),
    }
    # alpha is chosen on the fit months, then frozen; the test-month scores
    # for the other values are reported only for reference.
    fit_pitches = pitches[pitches.month.isin(FIT_MONTHS)]
    fit_matchup = apply_hand(fit_probs.loc[fit_pa.index].values, fit_pa.hand.values, factors)
    fit_league = monthly_log5(pa, FIT_MONTHS, w, mb, mp)[1].loc[fit_pa.index].values
    fit_ratio = pd.DataFrame(fit_matchup / fit_league, index=fit_pa.set_index(["game_pk", "ab_idx"]).index)
    fr = fit_ratio.reindex(pd.MultiIndex.from_frame(fit_pitches[["game_pk", "ab_idx"]])).values
    fit_base = count_prior.reindex(fit_pitches["count"]).values
    alphas = (0.6, 0.8, 1.0, 1.2)

    def blend(base: np.ndarray, ratio: np.ndarray, a: float) -> np.ndarray:
        x = base * ratio ** a
        return x / x.sum(1, keepdims=True)

    alpha = min(alphas, key=lambda a: log_loss(blend(fit_base, fr, a), fit_pitches.yi.values))
    print(f"chosen on fit months: alpha {alpha}")
    for a in alphas:
        pitch_report[f"fitted count table x matchup^{a}"] = log_loss(blend(fitted, r, a), yp)

    print("\nPA start, log loss (test PAs):")
    for k, v in pa_report.items():
        print(f"  {k:40s} {v:.4f}")
    print("\nEvery pitch, log loss (test pitches):")
    for k, v in pitch_report.items():
        print(f"  {k:40s} {v:.4f}")

    params = {
        "classes": CLASSES,
        "lastSeasonWeight": w,
        "batterShrinkPa": mb,
        "pitcherShrinkBf": mp,
        "alpha": alpha,
        "handFactors": {g: [round(float(v), 4) for v in factors[g]] for g in HAND_GROUPS},
        "countPriors": {c: [round(float(v), 4) for v in count_prior.loc[c].values] for c in COUNTS},
        "fittedOn": f"newstats pitches 2025-2026; fit {FIT_MONTHS[0]}..{FIT_MONTHS[-1]}, test {TEST_MONTHS[0]}..{TEST_MONTHS[-1]}",
    }
    OUT_PARAMS.parent.mkdir(parents=True, exist_ok=True)
    OUT_PARAMS.write_text(json.dumps(params, indent=2) + "\n")
    OUT_REPORT.write_text(json.dumps({
        "test_pas": int(len(test_pa)), "test_pitches": int(len(test_pitches)),
        "pa_start": pa_report, "every_pitch": pitch_report,
    }, indent=2) + "\n")
    print(f"\nWrote {OUT_PARAMS} and {OUT_REPORT}")


if __name__ == "__main__":
    main()
