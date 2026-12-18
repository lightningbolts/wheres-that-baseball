/**
 * Brand-new Game Performance Tracking System — shared types.
 *
 * Tracks performance across all games and determines overall performance for
 * each game in terms of 6 distinct baseball categories (plus optional ML
 * prediction accuracy tracked separately).
 */

export type PerformanceCategoryId =
  | "offense"
  | "pitching"
  | "discipline"
  | "defense"
  | "baserunning"
  | "clutch";

export type PerformanceGrade = "A+" | "A" | "B" | "C" | "D" | "F";

export interface CategoryDefinition {
  id: PerformanceCategoryId;
  label: string;
  shortLabel: string;
  weight: number;
  description: string;
}

export const PERFORMANCE_CATEGORIES: readonly CategoryDefinition[] = [
  {
    id: "offense",
    label: "Offense",
    shortLabel: "OFF",
    weight: 0.3,
    description: "Run scoring, wOBA, extra-base power, and total bases.",
  },
  {
    id: "pitching",
    label: "Pitching",
    shortLabel: "PIT",
    weight: 0.3,
    description: "Run prevention, K-BB% dominance, HR suppression, and contact allowed.",
  },
  {
    id: "discipline",
    label: "Discipline & Contact",
    shortLabel: "DISC",
    weight: 0.15,
    description: "Chase avoidance, whiff avoidance, hard-hit rate (95+ mph), and barrels.",
  },
  {
    id: "defense",
    label: "Defense",
    shortLabel: "DEF",
    weight: 0.1,
    description: "Error avoidance, double plays turned, and balls-in-play out conversion.",
  },
  {
    id: "baserunning",
    label: "Baserunning",
    shortLabel: "BSR",
    weight: 0.05,
    description: "Net stolen-base value and extra bases taken on the basepaths.",
  },
  {
    id: "clutch",
    label: "Clutch & Leverage",
    shortLabel: "CLT",
    weight: 0.1,
    description: "RISP execution and late-inning (7th+) run differential.",
  },
] as const;

export interface CategoryScore {
  category: PerformanceCategoryId;
  /** Standardized 0-100 score (50 = league-average game). */
  score: number;
  grade: PerformanceGrade;
  /** Raw z-score before clipping to [0, 100]. */
  zScore: number;
  /** Fraction of category inputs present (0..1). */
  coverage: number;
  /** Human-readable highlights of the key drivers for this category. */
  highlights: string[];
}

export interface TeamGameRawMetrics {
  runs: number;
  hits: number;
  xbh: number;
  homeRuns: number;
  walks: number;
  strikeouts: number;
  pa: number;
  woba: number;

  runsAllowed: number;
  oppHits: number;
  oppHomeRuns: number;
  oppWalks: number;
  oppStrikeouts: number;
  oppPa: number;
  pitchingKMinusBb: number;

  chaseRate: number | null;
  whiffRate: number | null;
  hardHitRate: number | null;
  barrelRate: number | null;
  trackedPitches: number;
  trackedBip: number;

  errors: number;
  doublePlays: number;
  bipOutsRate: number | null;

  stolenBases: number;
  caughtStealing: number;
  netBaserunning: number;

  rispHits: number;
  rispAtBats: number;
  rispAvg: number | null;
  lateRunDiff: number;
}

export interface TeamGamePerformance {
  gamePk: number;
  gameDate: string;
  season: number;
  teamId: number;
  teamAbbrev: string;
  teamName: string;
  opponentId: number;
  opponentAbbrev: string;
  isHome: boolean;
  runsFor: number;
  runsAgainst: number;
  won: boolean;
  overallScore: number;
  overallGrade: PerformanceGrade;
  coverage: number;
  categories: Record<PerformanceCategoryId, CategoryScore>;
  raw: TeamGameRawMetrics;
}

export interface GameMlAccuracy {
  sampleCount: number;
  logLoss: number;
  brierScore: number;
  baselineLogLoss: number;
  skillScore: number;
  modelVersion: string;
}

import type { RatingAspectId, TeamGameRating } from "./ratings";

export interface CompactTeamRating {
  overallScore: number;
  actualScore: number;
  expectedScore: number;
  actualRunValue: number;
  expectedRunValue: number;
  combinedRunValue: number;
  aspects: Record<RatingAspectId, number>;
}

export interface GamePerformanceRecord {
  gamePk: number;
  gameDate: string;
  season: number;
  venueName: string | null;
  away: TeamGamePerformance;
  home: TeamGamePerformance;
  /** Overall game score differential (winner - loser or home - away). */
  scoreDiff: number;
  /** Competitiveness score 0-100 based on closeness & late-inning drama. */
  competitiveness: number;
  awayRating?: TeamGameRating;
  homeRating?: TeamGameRating;
  mlAccuracy?: GameMlAccuracy | null;
}

export interface TeamSeasonPerformanceSummary {
  teamId: number;
  teamAbbrev: string;
  teamName: string;
  games: number;
  wins: number;
  losses: number;
  avgOverall: number;
  overallGrade: PerformanceGrade;
  categoryAverages: Record<PerformanceCategoryId, number>;
  gradeCounts: Record<PerformanceGrade, number>;
  bestGame: {
    gamePk: number;
    gameDate: string;
    opponentAbbrev: string;
    score: number;
    grade: PerformanceGrade;
    result: string;
  } | null;
  worstGame: {
    gamePk: number;
    gameDate: string;
    opponentAbbrev: string;
    score: number;
    grade: PerformanceGrade;
    result: string;
  } | null;
  recentForm: number[];
}

export interface CompactGamePerformanceEntry {
  gamePk: number;
  gameDate: string;
  awayId: number;
  awayAbbrev: string;
  homeId: number;
  homeAbbrev: string;
  awayRuns: number;
  homeRuns: number;
  awayOverall: number;
  awayGrade: PerformanceGrade;
  homeOverall: number;
  homeGrade: PerformanceGrade;
  awayCats: Record<PerformanceCategoryId, number>;
  homeCats: Record<PerformanceCategoryId, number>;
  awayRating?: CompactTeamRating;
  homeRating?: CompactTeamRating;
  competitiveness: number;
}

export interface SeasonPerformanceReport {
  season: number;
  scoringVersion: string;
  generatedAt: string;
  gameCount: number;
  teams: TeamSeasonPerformanceSummary[];
  topGames: CompactGamePerformanceEntry[];
  bottomGames: CompactGamePerformanceEntry[];
  mostCompetitiveGames: CompactGamePerformanceEntry[];
  categoryLeaders: Record<PerformanceCategoryId, {
    teamId: number;
    teamAbbrev: string;
    teamName: string;
    avgScore: number;
  }[]>;
}
