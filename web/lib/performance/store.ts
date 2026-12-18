/**
 * Storage & aggregation helpers for the Game Performance Tracking System.
 *
 * Uses `readDataJson` so both plain `.json` (dev) and `.json.gz` (Netlify build)
 * load transparently.
 */

import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { readDataJson } from "@/lib/dataFile";

import { PERFORMANCE_SCORING_VERSION, scoreToGrade } from "./scoring";
import {
  PERFORMANCE_CATEGORIES,
  type CompactGamePerformanceEntry,
  type CompactTeamRating,
  type GamePerformanceRecord,
  type PerformanceCategoryId,
  type PerformanceGrade,
  type SeasonPerformanceReport,
  type TeamGamePerformance,
  type TeamSeasonPerformanceSummary,
} from "./types";
import type { TeamGameRating } from "./ratings";

function toCompactTeamRating(r: TeamGameRating | undefined): CompactTeamRating | undefined {
  if (!r) return undefined;
  return {
    overallScore: r.overallScore,
    actualScore: r.actualScore,
    expectedScore: r.expectedScore,
    actualRunValue: r.actualRunValue,
    expectedRunValue: r.expectedRunValue,
    combinedRunValue: r.combinedRunValue,
    aspects: {
      offense: r.aspects.offense.score,
      fielding: r.aspects.fielding.score,
      baserunning: r.aspects.baserunning.score,
      location: r.aspects.location.score,
      stuff: r.aspects.stuff.score,
      pitching: r.aspects.pitching.score,
    },
  };
}

const PERF_ROOT = () => join(process.cwd(), "data", "performance");

function seasonDir(season: number): string {
  return join(PERF_ROOT(), String(season));
}

export function listAvailablePerformanceSeasons(): number[] {
  const root = PERF_ROOT();
  if (!existsSync(root)) return [];
  const seasons: number[] = [];
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const yr = Number.parseInt(entry.name, 10);
    if (Number.isFinite(yr) && yr >= 2000) {
      const summary = join(root, entry.name, "summary.json");
      const summaryGz = `${summary}.gz`;
      if (existsSync(summary) || existsSync(summaryGz)) {
        seasons.push(yr);
      }
    }
  }
  return seasons.sort((a, b) => b - a);
}

export function loadSeasonPerformanceReport(season: number): SeasonPerformanceReport | null {
  return readDataJson<SeasonPerformanceReport>(join(seasonDir(season), "summary.json"));
}

export function loadSeasonPerformanceGames(season: number): CompactGamePerformanceEntry[] {
  return readDataJson<CompactGamePerformanceEntry[]>(join(seasonDir(season), "games.json")) ?? [];
}

export function toCompactEntry(record: GamePerformanceRecord): CompactGamePerformanceEntry {
  const awayCats = {} as Record<PerformanceCategoryId, number>;
  const homeCats = {} as Record<PerformanceCategoryId, number>;
  for (const cat of PERFORMANCE_CATEGORIES) {
    awayCats[cat.id] = record.away.categories[cat.id].score;
    homeCats[cat.id] = record.home.categories[cat.id].score;
  }
  return {
    gamePk: record.gamePk,
    gameDate: record.gameDate,
    awayId: record.away.teamId,
    awayAbbrev: record.away.teamAbbrev,
    homeId: record.home.teamId,
    homeAbbrev: record.home.teamAbbrev,
    awayRuns: record.away.runsFor,
    homeRuns: record.home.runsFor,
    awayOverall: record.away.overallScore,
    awayGrade: record.away.overallGrade,
    homeOverall: record.home.overallScore,
    homeGrade: record.home.overallGrade,
    awayCats,
    homeCats,
    ...(record.awayRating ? { awayRating: toCompactTeamRating(record.awayRating) } : {}),
    ...(record.homeRating ? { homeRating: toCompactTeamRating(record.homeRating) } : {}),
    competitiveness: record.competitiveness,
  };
}

function emptyGradeCounts(): Record<PerformanceGrade, number> {
  return { "A+": 0, A: 0, B: 0, C: 0, D: 0, F: 0 };
}

export function buildSeasonPerformanceReport(
  season: number,
  records: GamePerformanceRecord[],
): { report: SeasonPerformanceReport; compactGames: CompactGamePerformanceEntry[] } {
  const sorted = [...records].sort((a, b) =>
    a.gameDate === b.gameDate ? a.gamePk - b.gamePk : a.gameDate.localeCompare(b.gameDate),
  );

  const byTeam = new Map<number, TeamGamePerformance[]>();
  const compactGames: CompactGamePerformanceEntry[] = [];

  for (const rec of sorted) {
    compactGames.push(toCompactEntry(rec));
    for (const side of [rec.away, rec.home]) {
      if (!side.teamId) continue;
      const list = byTeam.get(side.teamId) ?? [];
      list.push(side);
      byTeam.set(side.teamId, list);
    }
  }

  const teams: TeamSeasonPerformanceSummary[] = [];
  for (const [teamId, games] of byTeam.entries()) {
    const n = games.length;
    if (n === 0) continue;
    const latest = games[n - 1];
    let wins = 0;
    let overallSum = 0;
    const catSums: Record<PerformanceCategoryId, number> = {
      offense: 0,
      pitching: 0,
      discipline: 0,
      defense: 0,
      baserunning: 0,
      clutch: 0,
    };
    const gradeCounts = emptyGradeCounts();
    let best: TeamGamePerformance = games[0];
    let worst: TeamGamePerformance = games[0];

    for (const g of games) {
      if (g.won) wins += 1;
      overallSum += g.overallScore;
      gradeCounts[g.overallGrade] += 1;
      for (const cat of PERFORMANCE_CATEGORIES) {
        catSums[cat.id] += g.categories[cat.id].score;
      }
      if (g.overallScore > best.overallScore) best = g;
      if (g.overallScore < worst.overallScore) worst = g;
    }

    const avgOverall = Math.round((overallSum / n) * 10) / 10;
    const categoryAverages = {} as Record<PerformanceCategoryId, number>;
    for (const cat of PERFORMANCE_CATEGORIES) {
      categoryAverages[cat.id] = Math.round((catSums[cat.id] / n) * 10) / 10;
    }

    const fmtGameRef = (g: TeamGamePerformance) => ({
      gamePk: g.gamePk,
      gameDate: g.gameDate,
      opponentAbbrev: g.opponentAbbrev,
      score: g.overallScore,
      grade: g.overallGrade,
      result: `${g.won ? "W" : "L"} ${g.runsFor}-${g.runsAgainst}`,
    });

    teams.push({
      teamId,
      teamAbbrev: latest.teamAbbrev,
      teamName: latest.teamName,
      games: n,
      wins,
      losses: n - wins,
      avgOverall,
      overallGrade: scoreToGrade(avgOverall),
      categoryAverages,
      gradeCounts,
      bestGame: fmtGameRef(best),
      worstGame: fmtGameRef(worst),
      recentForm: games.slice(-10).map((g) => g.overallScore),
    });
  }

  teams.sort((a, b) => b.avgOverall - a.avgOverall);

  const categoryLeaders = {} as SeasonPerformanceReport["categoryLeaders"];
  for (const cat of PERFORMANCE_CATEGORIES) {
    categoryLeaders[cat.id] = [...teams]
      .sort((a, b) => b.categoryAverages[cat.id] - a.categoryAverages[cat.id])
      .slice(0, 5)
      .map((t) => ({
        teamId: t.teamId,
        teamAbbrev: t.teamAbbrev,
        teamName: t.teamName,
        avgScore: t.categoryAverages[cat.id],
      }));
  }

  const maxSideScore = (g: CompactGamePerformanceEntry) => Math.max(g.awayOverall, g.homeOverall);
  const minSideScore = (g: CompactGamePerformanceEntry) => Math.min(g.awayOverall, g.homeOverall);

  const topGames = [...compactGames]
    .sort((a, b) => maxSideScore(b) - maxSideScore(a))
    .slice(0, 20);
  const bottomGames = [...compactGames]
    .sort((a, b) => minSideScore(a) - minSideScore(b))
    .slice(0, 20);
  const mostCompetitiveGames = [...compactGames]
    .sort((a, b) => b.competitiveness - a.competitiveness)
    .slice(0, 20);

  const report: SeasonPerformanceReport = {
    season,
    scoringVersion: PERFORMANCE_SCORING_VERSION,
    generatedAt: new Date().toISOString(),
    gameCount: compactGames.length,
    teams,
    topGames,
    bottomGames,
    mostCompetitiveGames,
    categoryLeaders,
  };

  return { report, compactGames };
}

export function writeSeasonPerformanceStore(
  season: number,
  records: GamePerformanceRecord[],
): { summaryPath: string; gamesPath: string; gameCount: number } {
  const dir = seasonDir(season);
  mkdirSync(dir, { recursive: true });
  const { report, compactGames } = buildSeasonPerformanceReport(season, records);
  const summaryPath = join(dir, "summary.json");
  const gamesPath = join(dir, "games.json");
  writeFileSync(summaryPath, JSON.stringify(report, null, 2));
  writeFileSync(gamesPath, JSON.stringify(compactGames));
  return { summaryPath, gamesPath, gameCount: compactGames.length };
}
