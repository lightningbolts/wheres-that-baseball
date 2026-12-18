"""Extract pitch-level steal attempt labels from locally cached parsed game states."""

from __future__ import annotations

from datetime import date
from importlib import import_module
from pathlib import Path

import pandas as pd

extract_mod = import_module("01_extract_data")

DATA_DIR = Path(__file__).parent / "data"
STEAL_PITCHES_PATH = DATA_DIR / "steal_pitches.parquet"

STEAL_EVENTS = {
    "stolen_base",
    "caught_stealing",
    "pickoff_caught_stealing",
    "stolen_base_2b",
    "stolen_base_3b",
    "stolen_base_home",
    "stolen_base_2nd",
    "stolen_base_3rd",
    "caught_stealing_2b",
    "caught_stealing_3b",
    "caught_stealing_home",
}


def _normalize_event(event: str | None) -> str:
    if not event:
        return ""
    return event.lower().replace(" ", "_").replace("-", "_")


def _steal_label_for_play(play: dict) -> str | None:
    event = _normalize_event(play.get("event") or (play.get("detail") or {}).get("event"))
    if "caught_stealing" in event:
        return "steal_caught"
    if "stolen_base" in event:
        return "steal_success"
    return None


def extract_steal_rows_from_state(
    game_pk: int,
    game_date: str,
    venue_id: int | None,
    state: dict,
) -> list[dict]:
    """
    Extract steal opportunities with consistent pre-pitch features for both
    positive and negative rows (no synthetic 0-pitch artifact leakage).
    """
    rows: list[dict] = []
    state = extract_mod.unwrap_game_state(state)
    plays = state.get("plays", [])

    # Index pitch-bearing plays by atBatIndex so runner-only steal plays inherit real pitch context
    pitches_by_ab: dict[int, tuple[list[dict], dict]] = {}
    for play in plays:
        ab_idx = play.get("atBatIndex")
        if ab_idx is None:
            continue
        detail = play.get("detail") or {}
        p = [x for x in detail.get("pitches", []) if x.get("isPitch")]
        if p and int(ab_idx) not in pitches_by_ab:
            pitches_by_ab[int(ab_idx)] = (p, detail)

    # Track atBatIndex values that had a steal event so we don't label the same PA as no_steal
    steal_ab_indices: set[int] = set()
    for play in plays:
        label = _steal_label_for_play(play)
        if label is None:
            continue
        ab_idx = play.get("atBatIndex")
        if ab_idx is not None:
            steal_ab_indices.add(int(ab_idx))

        detail = play.get("detail") or {}
        situation = play.get("situationBefore") or {}
        sit = extract_mod._situation_fields(play, situation)
        if not (sit["on_first"] or sit["on_second"]):
            continue

        pitches = [p for p in detail.get("pitches", []) if p.get("isPitch")]
        if not pitches and ab_idx is not None and int(ab_idx) in pitches_by_ab:
            pitches, parent_detail = pitches_by_ab[int(ab_idx)]
            if not detail.get("pitcherId"):
                detail = parent_detail
        if not pitches:
            continue

        pitch_index = min(len(pitches) - 1, max(0, (play.get("pitchIndex") or len(pitches) - 1)))
        balls, strikes = extract_mod.pre_pitch_count(pitches, pitch_index)
        prev_pitch = pitches[pitch_index - 1] if pitch_index > 0 else {}

        rows.append({
            "game_pk": game_pk,
            "game_date": game_date,
            "venue_id": venue_id,
            "batter_id": play.get("batterId") or detail.get("batterId"),
            "pitcher_id": detail.get("pitcherId"),
            **sit,
            "balls": balls,
            "strikes": strikes,
            "pitch_count_in_ab": pitch_index,
            "last_pitch_speed": prev_pitch.get("startSpeed"),
            "last_pitch_type": prev_pitch.get("typeCode"),
            "steal_label": label,
        })

    for play in plays:
        if play.get("isAtBat") is not True:
            continue
        if _steal_label_for_play(play) is not None:
            continue
        ab_idx = play.get("atBatIndex")
        if ab_idx is not None and int(ab_idx) in steal_ab_indices:
            continue

        detail = play.get("detail") or {}
        situation = play.get("situationBefore") or {}
        pitches = [p for p in detail.get("pitches", []) if p.get("isPitch")]
        if not pitches:
            continue

        sit = extract_mod._situation_fields(play, situation)
        if not (sit["on_first"] or sit["on_second"]):
            continue

        for i in range(len(pitches)):
            balls, strikes = extract_mod.pre_pitch_count(pitches, i)
            prev_pitch = pitches[i - 1] if i > 0 else {}
            rows.append({
                "game_pk": game_pk,
                "game_date": game_date,
                "venue_id": venue_id,
                "batter_id": play.get("batterId") or detail.get("batterId"),
                "pitcher_id": detail.get("pitcherId"),
                **sit,
                "balls": balls,
                "strikes": strikes,
                "pitch_count_in_ab": i,
                "last_pitch_speed": prev_pitch.get("startSpeed"),
                "last_pitch_type": prev_pitch.get("typeCode"),
                "steal_label": "no_steal",
            })

    return rows


def extract_steal_dataset_from_games(games: list[dict]) -> pd.DataFrame:
    rows: list[dict] = []
    for game in games:
        try:
            rows.extend(
                extract_steal_rows_from_state(
                    game["game_pk"],
                    game["game_date"],
                    game.get("venue_id"),
                    game["game_state"],
                )
            )
        except Exception as exc:
            print(f"Skipping game {game['game_pk']} for steal extract: {exc}")

    df = pd.DataFrame(rows)
    if df.empty:
        return df
    return extract_mod.enrich_dataframe(df)


def main() -> None:
    from mlb_cache import load_cached_games

    games = load_cached_games()
    if not games:
        raise FileNotFoundError(
            "No local parsed cache. Run:\n"
            f"  python 01_extract_data.py --build-mlb-cache --season={date.today().year}"
        )

    df = extract_steal_dataset_from_games(games)
    if df.empty:
        print("No steal rows extracted.")
        return

    # Save natural-prevalence dataset so evaluation reflects true base rates
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    df.to_parquet(STEAL_PITCHES_PATH, index=False)
    print(f"Wrote {STEAL_PITCHES_PATH} ({len(df)} rows)")
    print(df["steal_label"].value_counts())


if __name__ == "__main__":
    main()
