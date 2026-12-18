/**
 * log5 + platoon matchup model.
 *
 * Per-player outcome rates are rebuilt daily from MLB season totals
 * (scripts/build-matchup-rates.ts → data/matchup/rates.json). The constants
 * (shrinkage, platoon factors, count table) are fitted and backtested by
 * ml-engine/matchup/fit_matchup.py → data/matchup/params.json.
 *
 *   matchup(o)  ∝ batter(o) · pitcher(o) / league(o) · handFactor[batSide + pitchHand](o)
 *   in-PA(o)    ∝ countPrior(o | count) · (matchup(o) / league(o)) ^ alpha
 */

export const MATCHUP_CLASSES = [
  "strikeout",
  "walk",
  "hit_by_pitch",
  "single",
  "double",
  "triple",
  "home_run",
  "out",
] as const;

export type MatchupClass = (typeof MATCHUP_CLASSES)[number];
export type ClassVector = number[];

export interface MatchupParams {
  classes: string[];
  lastSeasonWeight: number;
  batterShrinkPa: number;
  pitcherShrinkBf: number;
  alpha: number;
  handFactors: Record<string, ClassVector>;
  countPriors: Record<string, ClassVector>;
}

export interface MatchupRates {
  generatedAt: string;
  season: number;
  league: ClassVector;
  batters: Record<string, ClassVector>;
  pitchers: Record<string, ClassVector>;
  /** Throwing hand per pitcher id (`L` / `R`). */
  pitchHands: Record<string, string>;
}

/** Shrunk per-class rates from raw class counts (n = counts summed). */
export function shrinkRates(counts: ClassVector, league: ClassVector, shrink: number): ClassVector {
  const n = counts.reduce((a, b) => a + b, 0);
  return counts.map((c, i) => (c + shrink * league[i]!) / (n + shrink));
}

function normalize(v: ClassVector): ClassVector {
  const sum = v.reduce((a, b) => a + b, 0);
  return sum > 0 ? v.map((x) => x / sum) : v;
}

/** Switch hitters bat opposite the pitcher; unknown sides return null. */
export function resolveBatSide(batSide: string | null | undefined, pitchHand: string | null | undefined): string | null {
  const b = (batSide ?? "").toUpperCase();
  const p = (pitchHand ?? "").toUpperCase();
  if (b === "S") return p === "L" ? "R" : p === "R" ? "L" : null;
  return b === "L" || b === "R" ? b : null;
}

export interface MatchupInput {
  batterId: number | null | undefined;
  pitcherId: number | null | undefined;
  batSide?: string | null;
  pitchHand?: string | null;
}

/**
 * Outcome probabilities at the start of the plate appearance (8 classes).
 * Unknown players fall back to league rates; unknown hands skip the platoon factor.
 */
export function matchupProbabilities(
  rates: MatchupRates,
  params: MatchupParams,
  input: MatchupInput,
): ClassVector {
  const league = rates.league;
  const batter = (input.batterId && rates.batters[String(input.batterId)]) || league;
  const pitcher = (input.pitcherId && rates.pitchers[String(input.pitcherId)]) || league;
  const pitchHand =
    (input.pitchHand ?? "").toUpperCase() ||
    (input.pitcherId ? rates.pitchHands[String(input.pitcherId)] : undefined) ||
    null;
  const side = resolveBatSide(input.batSide, pitchHand);
  const hand = side && pitchHand ? params.handFactors[`${side}${pitchHand}`] : undefined;

  return normalize(
    league.map((lg, i) => ((batter[i]! * pitcher[i]!) / lg) * (hand ? hand[i]! : 1)),
  );
}

/** How much more (or less) likely each outcome is than league average. */
export function matchupRatio(rates: MatchupRates, params: MatchupParams, input: MatchupInput): ClassVector {
  const probs = matchupProbabilities(rates, params, input);
  return probs.map((p, i) => p / rates.league[i]!);
}

/** Fitted count prior adjusted by a matchup ratio, as an 8-class distribution. */
export function countWithMatchup(
  params: MatchupParams,
  balls: number,
  strikes: number,
  ratio: ClassVector | null | undefined,
): ClassVector {
  const b = Math.max(0, Math.min(3, balls));
  const s = Math.max(0, Math.min(2, strikes));
  const prior = params.countPriors[`${b}-${s}`] ?? params.countPriors["0-0"]!;
  if (!ratio) return normalize(prior);
  return normalize(prior.map((p, i) => p * Math.pow(ratio[i]!, params.alpha)));
}
