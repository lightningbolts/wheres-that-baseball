/**
 * Game Performance Scoring Math & Category Grading Engine.
 *
 * Normalizes each metric against MLB team-game baselines using z-scores,
 * computes 0-100 category scores (50 = league average, 15 = 1 SD), reweights
 * gracefully when Statcast tracking is partial, and derives overall game
 * score + letter grade (A+ through F).
 */

import {
  PERFORMANCE_CATEGORIES,
  type CategoryScore,
  type GamePerformanceRecord,
  type PerformanceCategoryId,
  type PerformanceGrade,
  type TeamGamePerformance,
  type TeamGameRawMetrics,
} from "./types";

export const PERFORMANCE_SCORING_VERSION = "v1.0";

export interface MetricBaseline {
  mean: number;
  sd: number;
  /** True when lower values represent better performance (e.g. runsAllowed, chaseRate, errors). */
  lowerIsBetter?: boolean;
}

/**
 * Empirically anchored MLB team-game baselines (9-inning game averages & SDs).
 */
export const DEFAULT_BASELINES: Record<string, MetricBaseline> = {
  // Offense
  runs: { mean: 4.45, sd: 3.15 },
  woba: { mean: 0.312, sd: 0.095 },
  xbhRate: { mean: 0.082, sd: 0.055 },

  // Pitching
  runsAllowed: { mean: 4.45, sd: 3.15, lowerIsBetter: true },
  pitchingKMinusBb: { mean: 0.14, sd: 0.115 },
  oppHrRate: { mean: 0.031, sd: 0.034, lowerIsBetter: true },
  oppHitRate: { mean: 0.215, sd: 0.075, lowerIsBetter: true },

  // Discipline & Contact
  chaseRate: { mean: 0.285, sd: 0.085, lowerIsBetter: true },
  whiffRate: { mean: 0.25, sd: 0.09, lowerIsBetter: true },
  hardHitRate: { mean: 0.395, sd: 0.125 },
  barrelRate: { mean: 0.08, sd: 0.07 },

  // Defense
  errors: { mean: 0.54, sd: 0.78, lowerIsBetter: true },
  doublePlays: { mean: 0.82, sd: 0.88 },
  bipOutsRate: { mean: 0.705, sd: 0.085 },

  // Baserunning
  netBaserunning: { mean: 0.35, sd: 1.05 },

  // Clutch & Leverage
  rispAvg: { mean: 0.252, sd: 0.185 },
  lateRunDiff: { mean: 0.0, sd: 1.95 },
};

export function scoreToGrade(score: number): PerformanceGrade {
  if (score >= 85) return "A+";
  if (score >= 75) return "A";
  if (score >= 65) return "B";
  if (score >= 45) return "C";
  if (score >= 30) return "D";
  return "F";
}

export function clampScore(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value * 10) / 10));
}

function metricZ(value: number | null | undefined, key: string): number | null {
  if (value == null || !Number.isFinite(value)) return null;
  const base = DEFAULT_BASELINES[key];
  if (!base || base.sd <= 0) return null;
  const raw = (value - base.mean) / base.sd;
  const signed = base.lowerIsBetter ? -raw : raw;
  // Cap extreme single-game outliers at +/- 3.5 SD so one noisy stat can't dominate
  return Math.max(-3.5, Math.min(3.5, signed));
}

function combineWeightedZ(
  parts: Array<{ z: number | null; weight: number }>,
): { zScore: number; coverage: number } {
  let totalWeight = 0;
  let availableWeight = 0;
  let weightedSum = 0;

  for (const part of parts) {
    totalWeight += part.weight;
    if (part.z != null && Number.isFinite(part.z)) {
      availableWeight += part.weight;
      weightedSum += part.z * part.weight;
    }
  }

  if (availableWeight <= 0 || totalWeight <= 0) {
    return { zScore: 0, coverage: 0 };
  }

  // Re-standardize slightly because averaging correlated z-scores shrinks variance
  const rawZ = weightedSum / availableWeight;
  const varianceBoost = parts.length > 1 ? 1.15 : 1.0;
  return {
    zScore: Math.max(-3.33, Math.min(3.33, rawZ * varianceBoost)),
    coverage: Math.round((availableWeight / totalWeight) * 100) / 100,
  };
}

function fmtPct(v: number | null): string {
  if (v == null || !Number.isFinite(v)) return "—";
  return `${(v * 100).toFixed(1)}%`;
}

export function scoreTeamGameCategories(raw: TeamGameRawMetrics): {
  categories: Record<PerformanceCategoryId, CategoryScore>;
  overallScore: number;
  overallGrade: PerformanceGrade;
  coverage: number;
} {
  const xbhRate = raw.pa > 0 ? raw.xbh / raw.pa : null;
  const oppHrRate = raw.oppPa > 0 ? raw.oppHomeRuns / raw.oppPa : null;
  const oppHitRate = raw.oppPa > 0 ? raw.oppHits / raw.oppPa : null;

  const offComb = combineWeightedZ([
    { z: metricZ(raw.runs, "runs"), weight: 0.4 },
    { z: metricZ(raw.woba, "woba"), weight: 0.4 },
    { z: metricZ(xbhRate, "xbhRate"), weight: 0.2 },
  ]);

  const pitComb = combineWeightedZ([
    { z: metricZ(raw.runsAllowed, "runsAllowed"), weight: 0.4 },
    { z: metricZ(raw.pitchingKMinusBb, "pitchingKMinusBb"), weight: 0.3 },
    { z: metricZ(oppHrRate, "oppHrRate"), weight: 0.15 },
    { z: metricZ(oppHitRate, "oppHitRate"), weight: 0.15 },
  ]);

  const discComb = combineWeightedZ([
    { z: metricZ(raw.chaseRate, "chaseRate"), weight: 0.25 },
    { z: metricZ(raw.whiffRate, "whiffRate"), weight: 0.25 },
    { z: metricZ(raw.hardHitRate, "hardHitRate"), weight: 0.3 },
    { z: metricZ(raw.barrelRate, "barrelRate"), weight: 0.2 },
  ]);

  const defComb = combineWeightedZ([
    { z: metricZ(raw.errors, "errors"), weight: 0.4 },
    { z: metricZ(raw.doublePlays, "doublePlays"), weight: 0.25 },
    { z: metricZ(raw.bipOutsRate, "bipOutsRate"), weight: 0.35 },
  ]);

  const bsrComb = combineWeightedZ([
    { z: metricZ(raw.netBaserunning, "netBaserunning"), weight: 1.0 },
  ]);

  // Shrink RISP AVG when RISP ABs are small
  const shrunkRisp =
    raw.rispAtBats > 0 && raw.rispAvg != null
      ? (raw.rispHits + 4 * 0.252) / (raw.rispAtBats + 4)
      : null;

  const cltComb = combineWeightedZ([
    { z: metricZ(shrunkRisp, "rispAvg"), weight: 0.5 },
    { z: metricZ(raw.lateRunDiff, "lateRunDiff"), weight: 0.5 },
  ]);

  const makeCat = (
    category: PerformanceCategoryId,
    comb: { zScore: number; coverage: number },
    highlights: string[],
  ): CategoryScore => {
    const score = clampScore(50 + 15 * comb.zScore);
    return {
      category,
      score,
      grade: scoreToGrade(score),
      zScore: Math.round(comb.zScore * 100) / 100,
      coverage: comb.coverage,
      highlights,
    };
  };

  const categories: Record<PerformanceCategoryId, CategoryScore> = {
    offense: makeCat("offense", offComb, [
      `${raw.runs} R, ${raw.hits} H, ${raw.xbh} XBH (${raw.homeRuns} HR)`,
      `.${Math.round(raw.woba * 1000).toString().padStart(3, "0")} wOBA`,
    ]),
    pitching: makeCat("pitching", pitComb, [
      `${raw.runsAllowed} R allowed, ${raw.oppStrikeouts} K / ${raw.oppWalks} BB`,
      `${(raw.pitchingKMinusBb * 100).toFixed(1)}% K-BB, ${raw.oppHomeRuns} HR allowed`,
    ]),
    discipline: makeCat("discipline", discComb, [
      `Chase ${fmtPct(raw.chaseRate)} · Whiff ${fmtPct(raw.whiffRate)}`,
      `Hard-Hit ${fmtPct(raw.hardHitRate)} · Barrel ${fmtPct(raw.barrelRate)}`,
    ]),
    defense: makeCat("defense", defComb, [
      `${raw.errors} E · ${raw.doublePlays} DP`,
      `BIP Out Rate ${fmtPct(raw.bipOutsRate)}`,
    ]),
    baserunning: makeCat("baserunning", bsrComb, [
      `${raw.stolenBases} SB / ${raw.caughtStealing} CS`,
      `Net value ${raw.netBaserunning >= 0 ? "+" : ""}${raw.netBaserunning.toFixed(1)}`,
    ]),
    clutch: makeCat("clutch", cltComb, [
      raw.rispAtBats > 0 ? `RISP ${raw.rispHits}-for-${raw.rispAtBats}` : "No RISP ABs",
      `7th+ run diff ${raw.lateRunDiff >= 0 ? "+" : ""}${raw.lateRunDiff}`,
    ]),
  };

  // Weighted overall across categories with >0 coverage (gracefully reweights missing categories)
  let activeWeight = 0;
  let totalWeight = 0;
  let weightedScore = 0;
  for (const def of PERFORMANCE_CATEGORIES) {
    totalWeight += def.weight;
    const cat = categories[def.id];
    if (cat.coverage > 0) {
      activeWeight += def.weight;
      weightedScore += cat.score * def.weight;
    }
  }

  const overallScore = activeWeight > 0 ? clampScore(weightedScore / activeWeight) : 50;
  const coverage = totalWeight > 0 ? Math.round((activeWeight / totalWeight) * 100) / 100 : 0;

  return {
    categories,
    overallScore,
    overallGrade: scoreToGrade(overallScore),
    coverage,
  };
}

/**
 * Competitiveness score (0-100) measuring closeness and late-game tension.
 */
export function computeGameCompetitiveness(
  awayRuns: number,
  homeRuns: number,
  leadChanges: number,
  inningsPlayed: number,
  lateRunsTotal: number,
): number {
  const margin = Math.abs(awayRuns - homeRuns);
  const closeness = Math.max(0, 60 - margin * 12);
  const drama = Math.min(25, leadChanges * 7 + (inningsPlayed > 9 ? 12 : 0));
  const lateAction = Math.min(15, lateRunsTotal * 3);
  return clampScore(closeness + drama + lateAction);
}

/**
 * Grade ML prediction accuracy on a game (separate from team baseball grade).
 */
export function gradeGamePredictions(
  predictions: Array<{ probs: Record<string, number>; actual: string }>,
  baselineLogLoss = 1.621,
  modelVersion = "at_bat_v2_calibrated",
) {
  if (predictions.length === 0) return null;
  const eps = 1e-12;
  let llSum = 0;
  let brierSum = 0;

  for (const { probs, actual } of predictions) {
    const pActual = Math.max(eps, Math.min(1, probs[actual] ?? eps));
    llSum += -Math.log(pActual);

    let rowBrier = 0;
    for (const [k, p] of Object.entries(probs)) {
      const y = k === actual ? 1 : 0;
      rowBrier += (p - y) * (p - y);
    }
    brierSum += rowBrier;
  }

  const n = predictions.length;
  const logLoss = Math.round((llSum / n) * 10000) / 10000;
  const brierScore = Math.round((brierSum / n) * 10000) / 10000;
  const skillScore = Math.round(100 * (1 - logLoss / baselineLogLoss) * 10) / 10;

  return {
    sampleCount: n,
    logLoss,
    brierScore,
    baselineLogLoss,
    skillScore,
    modelVersion,
  };
}

export function buildTeamGamePerformance(params: {
  gamePk: number;
  gameDate: string;
  season: number;
  teamId: number;
  teamAbbrev: string;
  teamName: string;
  opponentId: number;
  opponentAbbrev: string;
  isHome: boolean;
  raw: TeamGameRawMetrics;
}): TeamGamePerformance {
  const scored = scoreTeamGameCategories(params.raw);
  return {
    gamePk: params.gamePk,
    gameDate: params.gameDate,
    season: params.season,
    teamId: params.teamId,
    teamAbbrev: params.teamAbbrev,
    teamName: params.teamName,
    opponentId: params.opponentId,
    opponentAbbrev: params.opponentAbbrev,
    isHome: params.isHome,
    runsFor: params.raw.runs,
    runsAgainst: params.raw.runsAllowed,
    won: params.raw.runs > params.raw.runsAllowed,
    overallScore: scored.overallScore,
    overallGrade: scored.overallGrade,
    coverage: scored.coverage,
    categories: scored.categories,
    raw: params.raw,
  };
}

export function buildGamePerformanceRecord(params: {
  gamePk: number;
  gameDate: string;
  season: number;
  venueName: string | null;
  away: TeamGamePerformance;
  home: TeamGamePerformance;
  leadChanges: number;
  inningsPlayed: number;
  lateRunsTotal: number;
}): GamePerformanceRecord {
  const scoreDiff =
    Math.round(Math.abs(params.home.overallScore - params.away.overallScore) * 10) / 10;
  const competitiveness = computeGameCompetitiveness(
    params.away.runsFor,
    params.home.runsFor,
    params.leadChanges,
    params.inningsPlayed,
    params.lateRunsTotal,
  );
  return {
    gamePk: params.gamePk,
    gameDate: params.gameDate,
    season: params.season,
    venueName: params.venueName,
    away: params.away,
    home: params.home,
    scoreDiff,
    competitiveness,
  };
}
