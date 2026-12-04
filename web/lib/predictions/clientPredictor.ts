import type { OutcomeProbabilities } from "@/types/database";

import {
  applySituationConstraints,
  impossibleOutcomeKeys,
} from "./situationConstraints";
import { countWithMatchup, type ClassVector, type MatchupParams } from "./matchupModel";
import matchupParamsJson from "@/data/matchup/params.json";

export interface ClientPredictorSituation {
  outs?: number;
  onFirst?: boolean;
  onSecond?: boolean;
  onThird?: boolean;
}

type OutcomeWeights = Record<keyof OutcomeProbabilities, number>;

/** Deterministic pseudo-random in [0, 1) from an integer seed. */
function seededUnit(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

const MATCHUP_PARAMS = matchupParamsJson as MatchupParams;

/**
 * Count prior (fitted from 2025-26 pitches, ml-engine/matchup/fit_matchup.py)
 * times the batter/pitcher log5 + platoon ratio when one is known.
 */
function countMatchupWeights(
  balls: number,
  strikes: number,
  matchupRatio: ClassVector | null | undefined,
): OutcomeWeights {
  const [strikeout, walk, hit_by_pitch, single, double, triple, home_run, out] = countWithMatchup(
    MATCHUP_PARAMS,
    balls,
    strikes,
    matchupRatio,
  ) as [number, number, number, number, number, number, number, number];
  return {
    strikeout,
    walk,
    hit_by_pitch,
    single,
    double,
    triple,
    home_run,
    field_out: out,
    gidp: 0,
    sac_fly: 0,
    sac_bunt: 0,
  };
}

function applySituationModifiers(
  weights: OutcomeWeights,
  situation: ClientPredictorSituation,
): OutcomeWeights {
  const w = { ...weights };
  const outs = situation.outs ?? 0;
  const onFirst = situation.onFirst ?? false;
  const onSecond = situation.onSecond ?? false;
  const onThird = situation.onThird ?? false;

  if (onFirst) {
    const gidp = outs < 2 ? 0.095 : 0.035;
    w.gidp = gidp;
    w.field_out = Math.max(0.05, w.field_out - gidp * 0.85);
  }
  if (onThird && outs < 2) {
    w.sac_fly = 0.055;
    w.field_out = Math.max(0.05, w.field_out - 0.045);
  }
  if ((onFirst || onSecond) && outs < 2) {
    // Sac bunts are rare league-wide; keep a small prior only with traffic.
    w.sac_bunt = onFirst && !onSecond && !onThird ? 0.012 : 0.006;
    w.field_out = Math.max(0.05, w.field_out - w.sac_bunt);
  }
  if (onSecond || onThird) {
    w.single += 0.015;
    w.double += 0.008;
    w.field_out = Math.max(0.05, w.field_out - 0.02);
  }
  // Two-out BIP skews slightly more toward hits (no force / SF pressure).
  if (outs >= 2) {
    w.single += 0.01;
    w.home_run += 0.005;
    w.field_out = Math.max(0.05, w.field_out - 0.015);
  }

  return w;
}

/**
 * Tiny deterministic drift from long at-bats (fouls) without drowning the
 * count prior the way ±3pp random jitter used to.
 */
function pitchCountDrift(
  weights: OutcomeWeights,
  pitchCount: number,
  seed: number,
  frozen: Set<keyof OutcomeProbabilities>,
): OutcomeWeights {
  const out = { ...weights };
  const foulExtra = Math.max(0, pitchCount - (weights.walk > 0.3 ? 3 : 4));
  if (foulExtra <= 0) return out;

  const fatigue = Math.min(0.04, foulExtra * 0.008);
  out.strikeout += fatigue * 0.55;
  out.field_out += fatigue * 0.25;
  out.walk = Math.max(0.01, out.walk - fatigue * 0.35);
  out.single = Math.max(0.02, out.single - fatigue * 0.2);

  const keys = Object.keys(out) as (keyof OutcomeProbabilities)[];
  keys.forEach((key, index) => {
    if (frozen.has(key) || out[key] <= 0) return;
    const delta = (seededUnit(seed + index * 17) - 0.5) * 0.012;
    out[key] = Math.max(0.001, out[key] + delta);
  });
  return out;
}

function normalize(weights: OutcomeWeights): OutcomeProbabilities {
  const sum = Object.values(weights).reduce((acc, v) => acc + v, 0);
  const out = {} as OutcomeProbabilities;
  for (const key of Object.keys(weights) as (keyof OutcomeProbabilities)[]) {
    out[key] = sum > 0 ? weights[key] / sum : 0;
  }
  return out;
}

/**
 * Count-aware client odds when ML / ingestor odds are unavailable.
 * Fitted count priors × the batter/pitcher matchup ratio (when known), with
 * light situation + foul-count drift.
 */
export function predictClientOutcomeOdds(
  balls: number,
  strikes: number,
  pitchCount: number,
  seed: number,
  situation: ClientPredictorSituation = {},
  matchupRatio?: ClassVector | null,
): OutcomeProbabilities {
  const frozen = impossibleOutcomeKeys(situation);
  const prior = countMatchupWeights(balls, strikes, matchupRatio);
  let weights = applySituationModifiers(prior, situation);

  for (const key of frozen) {
    weights[key] = 0;
  }

  weights = pitchCountDrift(weights, pitchCount, seed + pitchCount * 31, frozen);
  for (const key of frozen) {
    weights[key] = 0;
  }

  return applySituationConstraints(normalize(weights), situation);
}

export function predictClientStealOdds(
  situation: ClientPredictorSituation,
): { steal_attempt: number; steal_success: number } {
  if (!situation.onFirst && !situation.onSecond) {
    return { steal_attempt: 0, steal_success: 0 };
  }
  let attempt = 0.045;
  if (situation.onFirst && !situation.onSecond) attempt = 0.055;
  if (situation.onSecond && !situation.onFirst) attempt = 0.03;
  if ((situation.outs ?? 0) >= 2) attempt += 0.015;
  return { steal_attempt: attempt, steal_success: attempt * 0.74 };
}
