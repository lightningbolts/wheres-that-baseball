/**
 * SofaScore-style 0–100 Rating Engine with Real-World Run Value Bearing.
 *
 * Every rating (player or team, single game, rolling window, or season) is
 * anchored to runs above/below league average using BOTH:
 *   - Actual results (linear-weights / RE24 run value from play outcomes)
 *   - Expected results (xRV from Statcast EV/LA contact quality, pitch zone
 *     location, whiff/chase/velocity/movement stuff proxies)
 *
 * Scale conversion:
 *   - 50.0 = league average (0.00 runs above average)
 *   - Team game:   1.00 run = +4.0 rating points (clamped to [0, 100])
 *   - Player game: 1.00 run = +12.0 rating points (clamped to [0, 100])
 */

export const RATING_SCORING_VERSION = "v2.0-sofascore";
export const RATING_BASELINE = 50;
export const TEAM_POINTS_PER_RUN = 4.0;
export const PLAYER_POINTS_PER_RUN = 12.0;
export const ACTUAL_WEIGHT = 0.5;
export const EXPECTED_WEIGHT = 0.5;

export type HitterAspectId = "offense" | "fielding" | "baserunning";
export type PitcherAspectId = "location" | "stuff" | "pitching";
export type RatingAspectId = HitterAspectId | PitcherAspectId;

export type RatingGrade = "A+" | "A" | "B" | "C" | "D" | "F";

export interface AspectRating {
  aspect: RatingAspectId;
  /** Combined 0–100 SofaScore-style rating (blends actual + expected run value). */
  score: number;
  grade: RatingGrade;
  /** Actual-results 0–100 rating. */
  actualScore: number;
  /** Expected-results 0–100 rating (falls back to actualScore if no tracking data). */
  expectedScore: number;
  /** Real-world actual run value above average (+ = better for this player/team). */
  actualRunValue: number;
  /** Real-world expected run value above average (+ = better for this player/team). */
  expectedRunValue: number;
  /** Blended run value driving `score`. */
  combinedRunValue: number;
  /** Fraction of expected-model inputs available (0..1). */
  expectedCoverage: number;
}

export interface PlayRatingImpact {
  playIndex: number;
  inning: number;
  halfInning: "top" | "bottom";
  eventType: string;
  description: string;
  batterId: number;
  batterName: string;
  pitcherId: number;
  pitcherName: string;
  /** Batting team's actual run value delta (linear weights + runs scored context). */
  actualRunValue: number;
  /** Batting team's expected run value delta (EV/LA xwOBA proxy when tracked). */
  expectedRunValue: number;
  /** Blended run value delta for the batting side. */
  combinedRunValue: number;
  /** Rating-point impact on the batter (out of 100 scale). */
  batterDeltaScore: number;
  /** Rating-point impact on the pitcher (opposite sign, plus pitch-quality bonus). */
  pitcherDeltaScore: number;
  /** Rating-point impact on the batting team (team scale). */
  battingTeamDeltaScore: number;
  /** Rating-point impact on the fielding/pitching team (team scale). */
  fieldingTeamDeltaScore: number;
  /** Which aspect was primarily affected. */
  primaryAspect: RatingAspectId;
  /** Pitch-level location run value for this PA (pitcher perspective, + = good). */
  pitchLocationRunValue: number;
  /** Pitch-level stuff run value for this PA (pitcher perspective, + = good). */
  pitchStuffRunValue: number;
  /** Fielding credit run value for this PA (defense perspective, + = good). */
  fieldingRunValue: number;
  /** Baserunning run value for this PA (offense perspective, + = good). */
  baserunningRunValue: number;
}

export interface PlayerGameRating {
  playerId: number;
  playerName: string;
  teamId: number;
  teamAbbrev: string;
  role: "batter" | "pitcher" | "two-way";
  gamePk: number;
  gameDate: string;
  overallScore: number;
  overallGrade: RatingGrade;
  actualScore: number;
  expectedScore: number;
  actualRunValue: number;
  expectedRunValue: number;
  combinedRunValue: number;
  /** actualRunValue - expectedRunValue (positive = outperformed expected). */
  luckDelta: number;
  plateAppearances: number;
  battersFaced: number;
  pitchesThrown: number;
  aspects: Partial<Record<RatingAspectId, AspectRating>>;
}

export interface TeamGameRating {
  teamId: number;
  teamAbbrev: string;
  teamName: string;
  gamePk: number;
  gameDate: string;
  overallScore: number;
  overallGrade: RatingGrade;
  actualScore: number;
  expectedScore: number;
  actualRunValue: number;
  expectedRunValue: number;
  combinedRunValue: number;
  luckDelta: number;
  aspects: Record<RatingAspectId, AspectRating>;
}

export interface RollingRatingPoint {
  window: number;
  games: number;
  overallScore: number;
  actualScore: number;
  expectedScore: number;
  actualRunValue: number;
  expectedRunValue: number;
  combinedRunValue: number;
  aspects: Partial<Record<RatingAspectId, number>>;
}

export interface GameRatingsResult {
  gamePk: number;
  gameDate: string;
  season: number;
  scoringVersion: string;
  awayTeam: TeamGameRating;
  homeTeam: TeamGameRating;
  players: PlayerGameRating[];
  plays: PlayRatingImpact[];
}

export function clampRating(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value * 10) / 10));
}

export function roundRun(value: number): number {
  return Math.round(value * 1000) / 1000;
}

export function ratingToGrade(score: number): RatingGrade {
  if (score >= 85) return "A+";
  if (score >= 75) return "A";
  if (score >= 65) return "B";
  if (score >= 45) return "C";
  if (score >= 30) return "D";
  return "F";
}

/**
 * Convert runs above average to a 0–100 SofaScore-style rating.
 */
export function runsToRating(
  runValue: number,
  pointsPerRun: number = PLAYER_POINTS_PER_RUN,
): number {
  return clampRating(RATING_BASELINE + runValue * pointsPerRun);
}

/**
 * Convert a 0–100 rating back into its real-world run-value equivalent.
 */
export function ratingToRuns(
  score: number,
  pointsPerRun: number = PLAYER_POINTS_PER_RUN,
): number {
  if (pointsPerRun <= 0) return 0;
  return roundRun((score - RATING_BASELINE) / pointsPerRun);
}

export function blendRunValues(
  actualRunValue: number,
  expectedRunValue: number | null | undefined,
  expectedCoverage = 1,
): number {
  if (expectedRunValue == null || !Number.isFinite(expectedRunValue) || expectedCoverage <= 0) {
    return roundRun(actualRunValue);
  }
  const effExpWeight = EXPECTED_WEIGHT * Math.max(0, Math.min(1, expectedCoverage));
  const effActWeight = 1 - effExpWeight;
  return roundRun(actualRunValue * effActWeight + expectedRunValue * effExpWeight);
}

export function buildAspectRating(
  aspect: RatingAspectId,
  actualRunValue: number,
  expectedRunValue: number | null,
  expectedCoverage: number,
  pointsPerRun: number,
): AspectRating {
  const safeActual = Number.isFinite(actualRunValue) ? roundRun(actualRunValue) : 0;
  const hasExpected = expectedRunValue != null && Number.isFinite(expectedRunValue) && expectedCoverage > 0;
  const safeExpected = hasExpected ? roundRun(expectedRunValue!) : safeActual;
  const cov = hasExpected ? Math.round(Math.max(0, Math.min(1, expectedCoverage)) * 100) / 100 : 0;
  const combined = blendRunValues(safeActual, hasExpected ? safeExpected : null, cov);
  const score = runsToRating(combined, pointsPerRun);
  return {
    aspect,
    score,
    grade: ratingToGrade(score),
    actualScore: runsToRating(safeActual, pointsPerRun),
    expectedScore: runsToRating(safeExpected, pointsPerRun),
    actualRunValue: safeActual,
    expectedRunValue: safeExpected,
    combinedRunValue: combined,
    expectedCoverage: cov,
  };
}

/**
 * Standard MLB 3-year venue run park factors keyed by MLB Stats API venue ID.
 * 1.00 = neutral, > 1.00 = hitter-friendly (e.g., Coors Field 1.14),
 * < 1.00 = pitcher-friendly (e.g., T-Mobile Park 0.91).
 */
export const VENUE_PARK_FACTORS: Record<number, number> = {
  1: 0.99,    // Angel Stadium
  2: 0.99,    // Oriole Park at Camden Yards
  3: 1.05,    // Fenway Park
  4: 1.01,    // Rate Field
  5: 0.98,    // Progressive Field
  7: 1.02,    // Kauffman Stadium
  10: 0.95,   // Oakland Coliseum
  12: 0.95,   // Tropicana Field
  14: 0.99,   // Rogers Centre
  15: 1.02,   // Chase Field
  17: 0.99,   // Wrigley Field
  19: 1.14,   // Coors Field
  22: 0.99,   // Dodger Stadium
  31: 0.98,   // PNC Park
  32: 0.99,   // American Family Field
  680: 0.91,  // T-Mobile Park
  2392: 1.0,  // Daikin Park (Minute Maid Park)
  2394: 0.96, // Comerica Park
  2395: 0.95, // Oracle Park
  2529: 1.02, // Sutter Health Park
  2602: 1.07, // Great American Ball Park
  2680: 0.96, // Petco Park
  2681: 1.03, // Citizens Bank Park
  2889: 0.97, // Busch Stadium
  3289: 0.96, // Citi Field
  3309: 0.99, // Nationals Park
  3312: 1.01, // Target Field
  3313: 1.02, // Yankee Stadium
  4169: 0.96, // loanDepot park
  4705: 1.01, // Truist Park
  5325: 1.03, // Globe Life Field
};

export function getParkFactor(venueId: number | null | undefined): number {
  if (venueId == null || !Number.isFinite(venueId)) return 1.0;
  return VENUE_PARK_FACTORS[venueId] ?? 1.0;
}

/**
 * Park-adjust an offense-perspective run value using venue run factor:
 * hitter-friendly parks (pf > 1) discount positive runs and amplify outs;
 * pitcher-friendly parks (pf < 1) credit positive runs and cushion outs.
 */
export function applyParkFactor(runValue: number, parkFactor: number): number {
  if (!Number.isFinite(runValue) || !Number.isFinite(parkFactor) || parkFactor <= 0 || parkFactor === 1) {
    return roundRun(runValue);
  }
  return roundRun(runValue > 0 ? runValue / parkFactor : runValue * parkFactor);
}

/**
 * Standard MLB 24 base-out Run Expectancy matrix (RE24).
 * Indexed by base mask bitfield (1B=1, 2B=2, 3B=4) -> [0 outs, 1 out, 2 outs].
 */
export const RE24_MATRIX: Record<number, readonly [number, number, number]> = {
  0: [0.481, 0.254, 0.098], // ---
  1: [0.859, 0.509, 0.224], // 1--
  2: [1.1, 0.664, 0.319],   // -2-
  3: [1.437, 0.884, 0.429], // 12-
  4: [1.35, 0.95, 0.353],   // --3
  5: [1.784, 1.13, 0.478],  // 1-3
  6: [1.964, 1.376, 0.58],  // -23
  7: [2.292, 1.541, 0.752], // 123
};

export function runExpectancy(baseMask: number, outs: number): number {
  if (outs >= 3) return 0;
  const o = Math.max(0, Math.min(2, outs));
  const row = RE24_MATRIX[baseMask & 7] ?? RE24_MATRIX[0];
  return row[o];
}

function baseCodeToMask(base: string | null | undefined): number {
  if (base === "1B") return 1;
  if (base === "2B") return 2;
  if (base === "3B") return 4;
  return 0;
}

/**
 * Compute exact RE24 play run value delta from MLB Stats API play object:
 *   RE24 = (runsScoredOnPlay + RE(after)) - RE(before)
 * Falls back to context-neutral linear weights if base/out state is absent.
 */
export function computePlayRe24Delta(
  play: {
    result?: { eventType?: string };
    about?: { outs?: number };
    count?: { outs?: number };
    runners?: Array<{
      movement?: {
        originBase?: string | null;
        start?: string | null;
        end?: string | null;
        isOut?: boolean;
      };
      details?: { isScoringEvent?: boolean };
    }>;
  },
  outsBefore: number,
): { re24: number; outsAfter: number; baseMaskBefore: number; baseMaskAfter: number } {
  const runners = Array.isArray(play?.runners) ? play.runners : [];
  let baseMaskBefore = 0;
  let baseMaskAfter = 0;
  let runsScored = 0;
  let outsRecorded = 0;

  for (const r of runners) {
    const mov = r?.movement;
    if (!mov) continue;
    baseMaskBefore |= baseCodeToMask(mov.originBase ?? mov.start);
    if (mov.isOut) {
      outsRecorded += 1;
    } else if (mov.end === "score" || r?.details?.isScoringEvent) {
      runsScored += 1;
    } else {
      baseMaskAfter |= baseCodeToMask(mov.end);
    }
  }

  const outsAfterRaw =
    typeof play?.count?.outs === "number" && Number.isFinite(play.count.outs)
      ? play.count.outs
      : outsBefore + outsRecorded;
  const outsAfter = Math.max(outsBefore, Math.min(3, outsAfterRaw));

  if (runners.length === 0 && outsRecorded === 0 && runsScored === 0) {
    const fallback = eventLinearRunValue(String(play?.result?.eventType ?? ""));
    return { re24: fallback, outsAfter, baseMaskBefore, baseMaskAfter };
  }

  const reBefore = runExpectancy(baseMaskBefore, outsBefore);
  const reAfter = runExpectancy(baseMaskAfter, outsAfter);
  return {
    re24: roundRun(runsScored + reAfter - reBefore),
    outsAfter,
    baseMaskBefore,
    baseMaskAfter,
  };
}

/**
 * Linear-weights run value per plate appearance event relative to league-avg PA (~0.00).
 * Anchored to standard MLB wOBA/RE24 event values (wOBA scale ≈ 1.21).
 */
export function eventLinearRunValue(eventType: string): number {
  const e = eventType.toLowerCase();
  if (e === "home_run") return 1.41;
  if (e === "triple") return 1.04;
  if (e === "double") return 0.76;
  if (e === "single") return 0.46;
  if (e === "walk" || e === "intent_walk") return 0.31;
  if (e === "hit_by_pitch") return 0.34;
  if (e === "field_error") return 0.36;
  if (e === "grounded_into_double_play" || e.includes("double_play")) return -0.78;
  if (e === "triple_play") return -1.35;
  if (e === "sac_fly") return 0.08;
  if (e === "sac_bunt") return -0.05;
  if (e === "strikeout") return -0.29;
  if (e === "field_out" || e === "force_out" || e === "fielders_choice_out") return -0.26;
  if (e === "fielders_choice") return -0.18;
  return 0;
}

/**
 * Expected run value (xRV) from Statcast exit velocity, launch angle, and
 * optional spray-angle/hit-coordinate geometry (approximates xwOBA minus
 * league-average .312 converted to runs via wOBA scale 1.21).
 */
export function expectedBipRunValue(
  launchSpeed: number | null | undefined,
  launchAngle: number | null | undefined,
  coord?: { coordX?: number | null; coordY?: number | null } | null,
  batSide?: string | null,
): number | null {
  if (launchSpeed == null || !Number.isFinite(launchSpeed)) return null;
  const ev = launchSpeed;
  const la = launchAngle != null && Number.isFinite(launchAngle) ? launchAngle : 12;

  let xwoba = 0.24;
  // Sweet spot boost around 10–30 degrees
  const sweetSpotDist = Math.abs(la - 20);
  const sweetSpotBonus = Math.max(0, 1 - sweetSpotDist / 26);

  if (ev >= 98) {
    // Barrel region
    const minLa = Math.max(8, 26 - (ev - 98) * 1.5);
    const maxLa = Math.min(50, 30 + (ev - 98) * 1.5);
    if (la >= minLa && la <= maxLa) {
      xwoba = 0.92 + Math.min(0.35, (ev - 98) * 0.025);
    } else if (la < 8) {
      xwoba = 0.34 + Math.min(0.18, (ev - 98) * 0.015);
    } else if (la > 50) {
      // Pop-ups rarely fall in regardless of EV
      xwoba = 0.08 + Math.max(0, 0.1 - (la - 50) * 0.008);
    } else {
      xwoba = 0.22 + sweetSpotBonus * 0.25;
    }
  } else if (ev >= 90) {
    xwoba = 0.28 + sweetSpotBonus * 0.24 + (ev - 90) * 0.012;
  } else if (ev >= 80) {
    xwoba = 0.2 + sweetSpotBonus * 0.14;
  } else {
    xwoba = 0.13 + sweetSpotBonus * 0.08;
  }

  // Spray-angle adjustment from MLB Statcast hit coordinates (home plate ~ (125, 199))
  if (
    coord &&
    typeof coord.coordX === "number" &&
    typeof coord.coordY === "number" &&
    Number.isFinite(coord.coordX) &&
    Number.isFinite(coord.coordY)
  ) {
    const dx = coord.coordX - 125;
    const dy = 199 - coord.coordY;
    const sprayDeg = Math.atan2(dx, Math.max(1, dy)) * (180 / Math.PI);
    const absSpray = Math.abs(sprayDeg);

    // Balls down the chalk lines (|spray| >= 28 deg) carry extra-base value
    if (absSpray >= 28 && ev >= 85 && la >= 0 && la <= 42) {
      xwoba += 0.05;
    }
    // Pulled fly balls carry shorter fences & higher HR probability
    const isPulled =
      batSide === "R" ? sprayDeg < -18 : batSide === "L" ? sprayDeg > 18 : false;
    if (isPulled && ev >= 94 && la >= 20 && la <= 38) {
      xwoba += 0.09;
    } else if (!isPulled && ev < 88 && la < 10 && absSpray < 20) {
      // Soft grounders up the middle / opposite get shifted out less often than pulled
      xwoba += 0.025;
    }
  }

  xwoba = Math.max(0.05, Math.min(1.85, xwoba));
  // Convert xwOBA delta relative to league average (.312) to runs using wOBA scale (1.21)
  return roundRun((xwoba - 0.312) / 1.21);
}

const SWING_CODES = new Set(["S", "F", "T", "X", "D", "E", "W", "M", "L", "Q", "R"]);
const WHIFF_CODES = new Set(["S", "T", "W", "M", "Q"]);
const CALLED_STRIKE_CODES = new Set(["C"]);
const BALL_CODES = new Set(["B", "*B", "H"]);

/**
 * Count-state leverage multiplier reflecting run-value swing per pitch
 * across hitter/pitcher counts (e.g., 3-2 full count > 0-0).
 */
export function countStateWeight(balls: number, strikes: number): number {
  const b = Math.max(0, Math.min(3, balls));
  const s = Math.max(0, Math.min(2, strikes));
  if (b === 3 && s === 2) return 1.45;
  if (b === 3 && s === 1) return 1.25;
  if (b === 2 && s === 2) return 1.2;
  if (b === 3 && s === 0) return 1.15;
  if (b === 0 && s === 2) return 1.1;
  if (b === 1 && s === 2) return 1.12;
  if (b === 2 && s === 1) return 1.08;
  return 1.0;
}

interface PitchBaseline {
  velo: number;
  spin: number;
  totalBreak: number;
}

const PITCH_BASELINES: Record<string, PitchBaseline> = {
  FF: { velo: 94.2, spin: 2290, totalBreak: 17.5 },
  SI: { velo: 93.4, spin: 2150, totalBreak: 18.0 },
  FC: { velo: 89.2, spin: 2380, totalBreak: 9.5 },
  SL: { velo: 85.4, spin: 2430, totalBreak: 8.5 },
  ST: { velo: 82.0, spin: 2620, totalBreak: 14.5 },
  CU: { velo: 79.0, spin: 2560, totalBreak: 17.5 },
  KC: { velo: 80.5, spin: 2520, totalBreak: 16.5 },
  CH: { velo: 85.0, spin: 1750, totalBreak: 16.0 },
  FS: { velo: 85.8, spin: 1380, totalBreak: 13.5 },
};

const DEFAULT_PITCH_BASELINE: PitchBaseline = { velo: 89.0, spin: 2250, totalBreak: 14.0 };

/**
 * Compute pitcher-perspective Location run value for a single pitch.
 * Rewards strikes on zone edges / called strikes / out-of-zone chases scaled by
 * count-state leverage; penalizes non-competitive misses and middle-middle pitches.
 */
export function pitchLocationRunValue(ev: {
  details?: { code?: string };
  pitchData?: { zone?: number };
  count?: { balls?: number; strikes?: number };
}): number {
  const code = String(ev?.details?.code ?? "");
  const zone = Number(ev?.pitchData?.zone ?? 0);
  const isSwing = SWING_CODES.has(code);
  const isWhiff = WHIFF_CODES.has(code);
  const isCalledStrike = CALLED_STRIKE_CODES.has(code);
  const isBall = BALL_CODES.has(code);
  const weight = countStateWeight(Number(ev?.count?.balls ?? 0), Number(ev?.count?.strikes ?? 0));

  let rv = 0;
  // Heart of the zone (5 = dead center)
  if (zone === 5) rv = isWhiff ? 0.012 : -0.025;
  // Shadow / corners (1, 3, 7, 9)
  else if (zone === 1 || zone === 3 || zone === 7 || zone === 9) {
    if (isCalledStrike || isWhiff) rv = 0.032;
    else if (isSwing) rv = 0.01;
    else rv = 0.015;
  }
  // Inner edge (2, 4, 6, 8)
  else if (zone >= 1 && zone <= 9) {
    if (isCalledStrike) rv = 0.022;
    else if (isWhiff) rv = 0.02;
    else rv = 0.004;
  }
  // Out of zone (11–14)
  else if (zone >= 11 && zone <= 14) {
    if (isWhiff) rv = 0.04;
    else if (isSwing) rv = 0.022;
    else if (isBall) rv = -0.018;
  }
  return roundRun(rv * weight);
}

/**
 * Compute pitcher-perspective Stuff run value for a single pitch from velocity,
 * spin/movement relative to its pitch-type baseline, and whiff generation.
 */
export function pitchStuffRunValue(ev: {
  details?: { code?: string; type?: { code?: string } };
  pitchData?: {
    startSpeed?: number;
    breaks?: { spinRate?: number; breakVerticalInduced?: number; breakHorizontal?: number };
  };
  count?: { balls?: number; strikes?: number };
}): number {
  const code = String(ev?.details?.code ?? "");
  const pitchType = String(ev?.details?.type?.code ?? "").toUpperCase();
  const base = PITCH_BASELINES[pitchType] ?? DEFAULT_PITCH_BASELINE;
  const isWhiff = WHIFF_CODES.has(code);
  const startSpeed = ev?.pitchData?.startSpeed;
  const spinRate = ev?.pitchData?.breaks?.spinRate;
  const ivb = ev?.pitchData?.breaks?.breakVerticalInduced;
  const hb = ev?.pitchData?.breaks?.breakHorizontal;
  const weight = countStateWeight(Number(ev?.count?.balls ?? 0), Number(ev?.count?.strikes ?? 0));

  let rv = 0;
  if (typeof startSpeed === "number" && Number.isFinite(startSpeed)) {
    // For changeups/splitters, velocity separation below fastball is normal; compare to pitch-type avg
    const veloSign = pitchType === "CH" || pitchType === "FS" ? 0.0012 : 0.0028;
    rv += Math.max(-0.02, Math.min(0.032, (startSpeed - base.velo) * veloSign));
  }
  if (typeof spinRate === "number" && Number.isFinite(spinRate)) {
    const spinSign = pitchType === "CH" || pitchType === "FS" ? -0.000012 : 0.000018;
    rv += Math.max(-0.012, Math.min(0.016, (spinRate - base.spin) * spinSign));
  }
  if (typeof ivb === "number" && typeof hb === "number" && Number.isFinite(ivb) && Number.isFinite(hb)) {
    const totalBreak = Math.hypot(ivb, hb);
    rv += Math.max(-0.012, Math.min(0.02, (totalBreak - base.totalBreak) * 0.002));
  }
  if (isWhiff) rv += 0.028 * weight;
  return roundRun(rv);
}

/**
 * Compute rolling SofaScore ratings from an ordered list of game/entry snapshots.
 */
export function computeRollingRatings(
  entries: ReadonlyArray<{
    overallScore: number;
    actualScore: number;
    expectedScore: number;
    actualRunValue: number;
    expectedRunValue: number;
    combinedRunValue: number;
    aspects?: Partial<Record<RatingAspectId, { score: number } | number>>;
  }>,
  windows: readonly number[] = [5, 10, 20],
): RollingRatingPoint[] {
  if (entries.length === 0) return [];
  const results: RollingRatingPoint[] = [];

  for (const window of windows) {
    if (window <= 0) continue;
    const slice = entries.slice(-window);
    const n = slice.length;
    if (n === 0) continue;

    let overallSum = 0;
    let actualScoreSum = 0;
    let expectedScoreSum = 0;
    let actualRvSum = 0;
    let expectedRvSum = 0;
    let combinedRvSum = 0;
    const aspectSums: Partial<Record<RatingAspectId, number>> = {};
    const aspectCounts: Partial<Record<RatingAspectId, number>> = {};

    for (const item of slice) {
      overallSum += item.overallScore;
      actualScoreSum += item.actualScore;
      expectedScoreSum += item.expectedScore;
      actualRvSum += item.actualRunValue;
      expectedRvSum += item.expectedRunValue;
      combinedRvSum += item.combinedRunValue;

      if (item.aspects) {
        for (const [k, v] of Object.entries(item.aspects) as Array<
          [RatingAspectId, { score: number } | number | undefined]
        >) {
          if (v == null) continue;
          const score = typeof v === "number" ? v : v.score;
          if (!Number.isFinite(score)) continue;
          aspectSums[k] = (aspectSums[k] ?? 0) + score;
          aspectCounts[k] = (aspectCounts[k] ?? 0) + 1;
        }
      }
    }

    const aspects: Partial<Record<RatingAspectId, number>> = {};
    for (const [k, sum] of Object.entries(aspectSums) as Array<[RatingAspectId, number]>) {
      const cnt = aspectCounts[k] ?? 0;
      if (cnt > 0) aspects[k] = Math.round((sum / cnt) * 10) / 10;
    }

    results.push({
      window,
      games: n,
      overallScore: Math.round((overallSum / n) * 10) / 10,
      actualScore: Math.round((actualScoreSum / n) * 10) / 10,
      expectedScore: Math.round((expectedScoreSum / n) * 10) / 10,
      actualRunValue: roundRun(actualRvSum),
      expectedRunValue: roundRun(expectedRvSum),
      combinedRunValue: roundRun(combinedRvSum),
      aspects,
    });
  }

  return results;
}

interface PlayerAccum {
  playerId: number;
  playerName: string;
  teamId: number;
  teamAbbrev: string;
  pa: number;
  bf: number;
  pitches: number;
  batTrackedBip: number;
  pitTrackedBip: number;
  trackedPitches: number;
  hasFieldingCredit: boolean;
  hasBaserunningEvent: boolean;
  offActualRv: number;
  offExpectedRv: number;
  fldActualRv: number;
  fldExpectedRv: number;
  bsrActualRv: number;
  bsrExpectedRv: number;
  locActualRv: number;
  locExpectedRv: number;
  stuffActualRv: number;
  stuffExpectedRv: number;
  pitActualRv: number;
  pitExpectedRv: number;
}

function getOrCreatePlayer(
  map: Map<number, PlayerAccum>,
  playerId: number,
  playerName: string,
  teamId: number,
  teamAbbrev: string,
): PlayerAccum {
  let acc = map.get(playerId);
  const fallbackName = `Player ${playerId}`;
  if (!acc) {
    acc = {
      playerId,
      playerName: playerName || fallbackName,
      teamId,
      teamAbbrev,
      pa: 0,
      bf: 0,
      pitches: 0,
      batTrackedBip: 0,
      pitTrackedBip: 0,
      trackedPitches: 0,
      hasFieldingCredit: false,
      hasBaserunningEvent: false,
      offActualRv: 0,
      offExpectedRv: 0,
      fldActualRv: 0,
      fldExpectedRv: 0,
      bsrActualRv: 0,
      bsrExpectedRv: 0,
      locActualRv: 0,
      locExpectedRv: 0,
      stuffActualRv: 0,
      stuffExpectedRv: 0,
      pitActualRv: 0,
      pitExpectedRv: 0,
    };
    map.set(playerId, acc);
  } else if (playerName && (!acc.playerName || acc.playerName === fallbackName)) {
    acc.playerName = playerName;
  }
  return acc;
}

function isPlateAppearanceEvent(eventType: string): boolean {
  if (!eventType) return false;
  const e = eventType.toLowerCase();
  if (
    e.startsWith("caught_stealing") ||
    e.startsWith("pickoff") ||
    e.startsWith("stolen_base") ||
    e === "wild_pitch" ||
    e === "passed_ball" ||
    e === "balk" ||
    e === "other_advance" ||
    e === "defensive_indiff" ||
    e === "game_advisory" ||
    e === "ejection" ||
    e === "runner_double_play" ||
    e === "cs_double_play"
  ) {
    return false;
  }
  return true;
}

function finalizePlayer(
  acc: PlayerAccum,
  gamePk: number,
  gameDate: string,
): PlayerGameRating {
  const isBatter = acc.pa > 0 || acc.hasBaserunningEvent;
  const isPitcher = acc.bf > 0 || acc.pitches > 0;
  const role: PlayerGameRating["role"] =
    isBatter && isPitcher ? "two-way" : isPitcher ? "pitcher" : "batter";

  const batBipCov = acc.pa > 0 ? Math.min(1, acc.batTrackedBip / Math.max(1, acc.pa * 0.65)) : 0;
  const pitBipCov = acc.bf > 0 ? Math.min(1, acc.pitTrackedBip / Math.max(1, acc.bf * 0.65)) : 0;
  const pitchCov = acc.pitches > 0 ? Math.min(1, acc.trackedPitches / acc.pitches) : 0;

  const aspects: Partial<Record<RatingAspectId, AspectRating>> = {};
  let actualTotal = 0;
  let expectedTotal = 0;

  if (isBatter) {
    const off = buildAspectRating(
      "offense",
      acc.offActualRv,
      acc.batTrackedBip > 0 ? acc.offExpectedRv : null,
      batBipCov,
      PLAYER_POINTS_PER_RUN,
    );
    const fld = buildAspectRating(
      "fielding",
      acc.fldActualRv,
      acc.fldExpectedRv !== 0 ? acc.fldExpectedRv : null,
      acc.fldExpectedRv !== 0 ? 0.6 : 0,
      PLAYER_POINTS_PER_RUN,
    );
    const bsr = buildAspectRating(
      "baserunning",
      acc.bsrActualRv,
      acc.bsrExpectedRv !== 0 ? acc.bsrExpectedRv : null,
      acc.bsrExpectedRv !== 0 ? 0.5 : 0,
      PLAYER_POINTS_PER_RUN,
    );
    aspects.offense = off;
    aspects.fielding = fld;
    aspects.baserunning = bsr;
    actualTotal += off.actualRunValue + fld.actualRunValue + bsr.actualRunValue;
    expectedTotal += off.expectedRunValue + fld.expectedRunValue + bsr.expectedRunValue;
  } else if (acc.hasFieldingCredit) {
    const fld = buildAspectRating(
      "fielding",
      acc.fldActualRv,
      acc.fldExpectedRv !== 0 ? acc.fldExpectedRv : null,
      acc.fldExpectedRv !== 0 ? 0.6 : 0,
      PLAYER_POINTS_PER_RUN,
    );
    aspects.fielding = fld;
    actualTotal += fld.actualRunValue;
    expectedTotal += fld.expectedRunValue;
  }

  if (isPitcher) {
    const loc = buildAspectRating(
      "location",
      acc.locActualRv,
      acc.trackedPitches > 0 ? acc.locExpectedRv : null,
      pitchCov,
      PLAYER_POINTS_PER_RUN,
    );
    const stuff = buildAspectRating(
      "stuff",
      acc.stuffActualRv,
      acc.trackedPitches > 0 ? acc.stuffExpectedRv : null,
      pitchCov,
      PLAYER_POINTS_PER_RUN,
    );
    const pit = buildAspectRating(
      "pitching",
      acc.pitActualRv,
      acc.pitTrackedBip > 0 || acc.trackedPitches > 0 ? acc.pitExpectedRv : null,
      Math.max(pitBipCov, pitchCov * 0.7),
      PLAYER_POINTS_PER_RUN,
    );
    aspects.location = loc;
    aspects.stuff = stuff;
    aspects.pitching = pit;
    actualTotal += pit.actualRunValue + loc.actualRunValue * 0.35 + stuff.actualRunValue * 0.35;
    expectedTotal += pit.expectedRunValue + loc.expectedRunValue * 0.35 + stuff.expectedRunValue * 0.35;
  }

  const combinedTotal = blendRunValues(actualTotal, expectedTotal, 1);
  const overallScore = runsToRating(combinedTotal, PLAYER_POINTS_PER_RUN);

  return {
    playerId: acc.playerId,
    playerName: acc.playerName,
    teamId: acc.teamId,
    teamAbbrev: acc.teamAbbrev,
    role,
    gamePk,
    gameDate,
    overallScore,
    overallGrade: ratingToGrade(overallScore),
    actualScore: runsToRating(actualTotal, PLAYER_POINTS_PER_RUN),
    expectedScore: runsToRating(expectedTotal, PLAYER_POINTS_PER_RUN),
    actualRunValue: roundRun(actualTotal),
    expectedRunValue: roundRun(expectedTotal),
    combinedRunValue: combinedTotal,
    luckDelta: roundRun(actualTotal - expectedTotal),
    plateAppearances: acc.pa,
    battersFaced: acc.bf,
    pitchesThrown: acc.pitches,
    aspects,
  };
}

/**
 * Extract SofaScore-style 0–100 player & team ratings plus per-play impact
 * deltas directly from an MLB Stats API v1.1 live feed JSON.
 */
export function extractGameRatingsFromRawFeed(feed: any): GameRatingsResult | null {
  const gameData = feed?.gameData;
  const liveData = feed?.liveData;
  const allPlays = liveData?.plays?.allPlays;
  if (!gameData || !Array.isArray(allPlays) || allPlays.length === 0) return null;

  const gamePk = Number(feed.gamePk ?? gameData?.game?.pk ?? 0);
  const gameDate = String(gameData?.datetime?.officialDate ?? "");
  const season = Number(gameData?.game?.season ?? (gameDate ? Number(gameDate.slice(0, 4)) : 0));
  if (!gamePk || !gameDate || !season) return null;

  const awayTeam = gameData?.teams?.away ?? {};
  const homeTeam = gameData?.teams?.home ?? {};
  const venueId = Number(gameData?.venue?.id ?? 0);
  const parkFactor = getParkFactor(venueId);
  const awayId = Number(awayTeam.id ?? 0);
  const homeId = Number(homeTeam.id ?? 0);
  const awayAbbrev = String(awayTeam.abbreviation ?? "AWY");
  const homeAbbrev = String(homeTeam.abbreviation ?? "HME");
  const awayName = String(awayTeam.name ?? "Away");
  const homeName = String(homeTeam.name ?? "Home");

  const playerMap = new Map<number, PlayerAccum>();
  const plays: PlayRatingImpact[] = [];

    const emptyTeamRv = () => ({
    offA: 0, offE: 0,
    fldA: 0, fldE: 0,
    bsrA: 0, bsrE: 0,
    locA: 0, locE: 0,
    stuffA: 0, stuffE: 0,
    pitA: 0, pitE: 0,
    batBip: 0, pitBip: 0, pitches: 0, pa: 0, bf: 0,
  });

  const awayRv = emptyTeamRv();
  const homeRv = emptyTeamRv();
  let halfKey = "";
  let currentOuts = 0;
  const playerNames = new Map<number, string>();
  const rawPlayers = gameData?.players;
  if (rawPlayers && typeof rawPlayers === "object") {
    for (const p of Object.values(rawPlayers) as Array<{ id?: number; fullName?: string }>) {
      if (p?.id && p?.fullName) playerNames.set(Number(p.id), String(p.fullName));
    }
  }

  for (let i = 0; i < allPlays.length; i += 1) {
    const play = allPlays[i];
    const about = play?.about ?? {};
    const result = play?.result ?? {};
    const matchup = play?.matchup ?? {};
    const isTop = about.halfInning === "top" || about.isTopInning === true;
    const playHalfKey = `${Number(about.inning ?? 1)}-${isTop ? "T" : "B"}`;
    if (playHalfKey !== halfKey) {
      halfKey = playHalfKey;
      currentOuts = 0;
    }

    const batTeamRv = isTop ? awayRv : homeRv;
    const fldTeamRv = isTop ? homeRv : awayRv;
    const batTeamId = isTop ? awayId : homeId;
    const fldTeamId = isTop ? homeId : awayId;
    const batTeamAbbrev = isTop ? awayAbbrev : homeAbbrev;
    const fldTeamAbbrev = isTop ? homeAbbrev : awayAbbrev;

    const batterId = Number(matchup?.batter?.id ?? 0);
    const batterName = String(matchup?.batter?.fullName ?? "");
    const pitcherId = Number(matchup?.pitcher?.id ?? 0);
    const pitcherName = String(matchup?.pitcher?.fullName ?? "");
    const eventType = String(result.eventType ?? "").toLowerCase();
    const description = String(result.description ?? eventType);

    const re24Info = computePlayRe24Delta(play, currentOuts);
    currentOuts = re24Info.outsAfter >= 3 ? 3 : re24Info.outsAfter;
    const rawActualRv = re24Info.re24;
    const actualRv = applyParkFactor(rawActualRv, parkFactor);

    // Pitch-level location, stuff, and BIP expected run value
    let playLocRv = 0;
    let playStuffRv = 0;
    let playExpBipRv: number | null = null;
    let playPitches = 0;
    const playEvents = Array.isArray(play?.playEvents) ? play.playEvents : [];

    for (const ev of playEvents) {
      if (!ev?.isPitch) continue;
      playPitches += 1;
      playLocRv += pitchLocationRunValue(ev);
      playStuffRv += pitchStuffRunValue(ev);
      const hitData = ev?.hitData;
      if (hitData && typeof hitData.launchSpeed === "number") {
        const xrv = expectedBipRunValue(
          hitData.launchSpeed,
          hitData.launchAngle,
          hitData.coordinates,
          matchup?.batSide?.code,
        );
        if (xrv != null) playExpBipRv = applyParkFactor(xrv, parkFactor);
      }
    }

    playLocRv = roundRun(playLocRv);
    playStuffRv = roundRun(playStuffRv);
    const expectedRv = playExpBipRv ?? actualRv;
    const combinedRv = blendRunValues(actualRv, playExpBipRv, playExpBipRv != null ? 1 : 0);

    // Baserunning & fielding credits from runners / credits
    let bsrRv = 0;
    let fldRv = 0;
    const runners = Array.isArray(play?.runners) ? play.runners : [];
    for (const r of runners) {
      const movEvent = String(r?.details?.eventType ?? "").toLowerCase();
      if (movEvent === "stolen_base_2b" || movEvent === "stolen_base_3b" || movEvent === "stolen_base_home") {
        bsrRv += 0.2;
      } else if (movEvent === "caught_stealing_2b" || movEvent === "caught_stealing_3b" || movEvent === "caught_stealing_home") {
        bsrRv -= 0.42;
        fldRv += 0.25;
      } else if (movEvent === "pickoff_1b" || movEvent === "pickoff_2b" || movEvent === "pickoff_3b") {
        bsrRv -= 0.38;
        fldRv += 0.25;
      }

      const credits = Array.isArray(r?.credits) ? r.credits : [];
      for (const c of credits) {
        const pid = Number(c?.player?.id ?? 0);
        const cname = String(c?.player?.fullName ?? "");
        const credit = String(c?.credit ?? "");
        let delta = 0;
        if (credit === "f_putout") delta = 0.035;
        else if (credit === "f_assist") delta = 0.05;
        else if (credit === "f_fielding_error" || credit === "f_throwing_error") delta = -0.35;
        if (delta !== 0) {
          fldRv += delta;
          if (pid) {
            const resolvedName = cname || playerNames.get(pid) || "";
            const fp = getOrCreatePlayer(playerMap, pid, resolvedName, fldTeamId, fldTeamAbbrev);
            fp.hasFieldingCredit = true;
            fp.fldActualRv += delta;
            fp.fldExpectedRv += delta * 0.85;
          }
        }
      }
    }
    if (eventType === "field_error" && fldRv >= 0) {
      fldRv -= 0.36;
    }
    if (playExpBipRv != null && eventType !== "home_run" && eventType !== "strikeout") {
      // Defense out-conversion value vs expected contact outcome
      const defDiff = roundRun((playExpBipRv - actualRv) * 0.5);
      fldRv += defDiff;
    }

    bsrRv = roundRun(bsrRv);
    fldRv = roundRun(fldRv);

    const isCompletedPa = isPlateAppearanceEvent(eventType);

    // Update team accumulators
    if (isCompletedPa) {
      batTeamRv.pa += 1;
      fldTeamRv.bf += 1;
    }
    batTeamRv.offA += actualRv;
    batTeamRv.offE += expectedRv;
    batTeamRv.bsrA += bsrRv;
    batTeamRv.bsrE += bsrRv;
    if (playExpBipRv != null) {
      batTeamRv.batBip += 1;
      fldTeamRv.pitBip += 1;
    }

    fldTeamRv.pitA += -actualRv;
    fldTeamRv.pitE += -expectedRv;
    fldTeamRv.locA += playLocRv;
    fldTeamRv.locE += playLocRv;
    fldTeamRv.stuffA += playStuffRv;
    fldTeamRv.stuffE += playStuffRv;
    fldTeamRv.fldA += fldRv;
    fldTeamRv.fldE += fldRv * 0.85;
    fldTeamRv.pitches += playPitches;

    // Update player accumulators
    if (batterId && (isCompletedPa || bsrRv !== 0)) {
      const bp = getOrCreatePlayer(
        playerMap,
        batterId,
        batterName || playerNames.get(batterId) || "",
        batTeamId,
        batTeamAbbrev,
      );
      if (isCompletedPa) {
        bp.pa += 1;
        bp.offActualRv += actualRv;
        bp.offExpectedRv += expectedRv;
        if (playExpBipRv != null) bp.batTrackedBip += 1;
      }
      if (bsrRv !== 0) {
        bp.hasBaserunningEvent = true;
        bp.bsrActualRv += bsrRv;
        bp.bsrExpectedRv += bsrRv;
      }
    }
    if (pitcherId) {
      const pp = getOrCreatePlayer(
        playerMap,
        pitcherId,
        pitcherName || playerNames.get(pitcherId) || "",
        fldTeamId,
        fldTeamAbbrev,
      );
      if (isCompletedPa) {
        pp.bf += 1;
        pp.pitActualRv += -actualRv;
        pp.pitExpectedRv += -expectedRv;
        if (playExpBipRv != null) pp.pitTrackedBip += 1;
      }
      pp.pitches += playPitches;
      pp.trackedPitches += playPitches;
      pp.locActualRv += playLocRv;
      pp.locExpectedRv += playLocRv;
      pp.stuffActualRv += playStuffRv;
      pp.stuffExpectedRv += playStuffRv;
    }

    const primaryAspect: RatingAspectId =
      Math.abs(bsrRv) >= 0.18
        ? "baserunning"
        : Math.abs(fldRv) >= 0.25
          ? "fielding"
          : Math.abs(playStuffRv) > Math.abs(playLocRv) && Math.abs(playStuffRv) >= 0.08
            ? "stuff"
            : Math.abs(playLocRv) >= 0.08
              ? "location"
              : eventType === "strikeout"
                ? "pitching"
                : "offense";

    plays.push({
      playIndex: i,
      inning: Number(about.inning ?? 1),
      halfInning: isTop ? "top" : "bottom",
      eventType,
      description,
      batterId,
      batterName,
      pitcherId,
      pitcherName,
      actualRunValue: roundRun(actualRv),
      expectedRunValue: roundRun(expectedRv),
      combinedRunValue: combinedRv,
      batterDeltaScore: Math.round((combinedRv + bsrRv) * PLAYER_POINTS_PER_RUN * 10) / 10,
      pitcherDeltaScore:
        Math.round((-combinedRv + (playLocRv + playStuffRv) * 0.35) * PLAYER_POINTS_PER_RUN * 10) / 10,
      battingTeamDeltaScore: Math.round((combinedRv + bsrRv) * TEAM_POINTS_PER_RUN * 10) / 10,
      fieldingTeamDeltaScore:
        Math.round((-combinedRv + fldRv + (playLocRv + playStuffRv) * 0.2) * TEAM_POINTS_PER_RUN * 10) / 10,
      primaryAspect,
      pitchLocationRunValue: playLocRv,
      pitchStuffRunValue: playStuffRv,
      fieldingRunValue: fldRv,
      baserunningRunValue: bsrRv,
    });
  }

  const buildTeam = (
    teamId: number,
    teamAbbrev: string,
    teamName: string,
    rv: ReturnType<typeof emptyTeamRv>,
  ): TeamGameRating => {
    const batBipCov = rv.pa > 0 ? Math.min(1, rv.batBip / Math.max(1, rv.pa * 0.65)) : 0;
    const pitBipCov = rv.bf > 0 ? Math.min(1, rv.pitBip / Math.max(1, rv.bf * 0.65)) : 0;
    const pitchCov = rv.pitches > 0 ? 1 : 0;
    const aspects: Record<RatingAspectId, AspectRating> = {
      offense: buildAspectRating("offense", rv.offA, rv.batBip > 0 ? rv.offE : null, batBipCov, TEAM_POINTS_PER_RUN),
      fielding: buildAspectRating("fielding", rv.fldA, rv.fldE, 0.75, TEAM_POINTS_PER_RUN),
      baserunning: buildAspectRating("baserunning", rv.bsrA, rv.bsrE, 0.5, TEAM_POINTS_PER_RUN),
      location: buildAspectRating("location", rv.locA, rv.pitches > 0 ? rv.locE : null, pitchCov, TEAM_POINTS_PER_RUN),
      stuff: buildAspectRating("stuff", rv.stuffA, rv.pitches > 0 ? rv.stuffE : null, pitchCov, TEAM_POINTS_PER_RUN),
      pitching: buildAspectRating("pitching", rv.pitA, rv.pitBip > 0 ? rv.pitE : null, pitBipCov, TEAM_POINTS_PER_RUN),
    };
    const actualTotal = roundRun(rv.offA + rv.pitA + rv.fldA + rv.bsrA + (rv.locA + rv.stuffA) * 0.2);
    const expectedTotal = roundRun(rv.offE + rv.pitE + rv.fldE + rv.bsrE + (rv.locE + rv.stuffE) * 0.2);
    const combinedTotal = blendRunValues(actualTotal, expectedTotal, Math.max(batBipCov, pitBipCov, pitchCov * 0.5));
    const overallScore = runsToRating(combinedTotal, TEAM_POINTS_PER_RUN);
    return {
      teamId,
      teamAbbrev,
      teamName,
      gamePk,
      gameDate,
      overallScore,
      overallGrade: ratingToGrade(overallScore),
      actualScore: runsToRating(actualTotal, TEAM_POINTS_PER_RUN),
      expectedScore: runsToRating(expectedTotal, TEAM_POINTS_PER_RUN),
      actualRunValue: actualTotal,
      expectedRunValue: expectedTotal,
      combinedRunValue: combinedTotal,
      luckDelta: roundRun(actualTotal - expectedTotal),
      aspects,
    };
  };

  const players = [...playerMap.values()]
    .map((acc) => finalizePlayer(acc, gamePk, gameDate))
    .sort((a, b) => b.overallScore - a.overallScore);

  return {
    gamePk,
    gameDate,
    season,
    scoringVersion: RATING_SCORING_VERSION,
    awayTeam: buildTeam(awayId, awayAbbrev, awayName, awayRv),
    homeTeam: buildTeam(homeId, homeAbbrev, homeName, homeRv),
    players,
    plays,
  };
}
