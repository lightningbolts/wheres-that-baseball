/**
 * Aggregate per-game categorized performance AND calibrated v2.0 SofaScore
 * team + player 0–100 ratings across all cached MLB raw feeds into compact
 * season JSON files under web/data/performance/{season}/.
 *
 * Usage:
 *   npm run aggregate-game-performance -- --seasons=2025,2026
 */

import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { extractGamePerformanceFromRawFeed } from "../lib/performance/extractGame";
import { extractGameRatingsFromRawFeed, type GameRatingsResult } from "../lib/performance/ratings";
import { buildSeasonCalibratedRatings } from "../lib/performance/seasonRatings";
import { writeSeasonPerformanceStore } from "../lib/performance/store";
import type { GamePerformanceRecord } from "../lib/performance/types";

const __dirname = dirname(fileURLToPath(import.meta.url));
const WEB_ROOT = join(__dirname, "..");
const REPO_ROOT = join(WEB_ROOT, "..");
const FEEDS_DIR = join(REPO_ROOT, "ml-engine", "data", "mlb_feeds");

function parseSeasonsArg(): Set<number> | null {
  const arg = process.argv.find((a) => a.startsWith("--seasons="));
  if (!arg) return null;
  const years = arg
    .slice("--seasons=".length)
    .split(",")
    .map((s) => Number.parseInt(s.trim(), 10))
    .filter((n) => Number.isFinite(n));
  return years.length > 0 ? new Set(years) : null;
}

function main() {
  if (!existsSync(FEEDS_DIR)) {
    console.error(`Missing raw MLB feeds directory: ${FEEDS_DIR}`);
    process.exit(1);
  }

  const targetSeasons = parseSeasonsArg();
  const files = readdirSync(FEEDS_DIR).filter((f) => f.endsWith(".json"));
  console.log(`Scanning ${files.length} raw MLB feeds in ${FEEDS_DIR}...`);

  const bySeason = new Map<number, GamePerformanceRecord[]>();
  const ratingsBySeason = new Map<
    number,
    Array<{
      gamePk: number;
      gameDate: string;
      awayRuns: number;
      homeRuns: number;
      ratings: GameRatingsResult;
    }>
  >();
  let skipped = 0;

  for (let i = 0; i < files.length; i += 1) {
    const filePath = join(FEEDS_DIR, files[i]);
    try {
      const raw = JSON.parse(readFileSync(filePath, "utf8"));
      const season = Number(raw?.gameData?.game?.season ?? 0);
      if (!season || (targetSeasons && !targetSeasons.has(season))) {
        continue;
      }
      const record = extractGamePerformanceFromRawFeed(raw);
      if (!record) {
        skipped += 1;
        continue;
      }
      const list = bySeason.get(record.season) ?? [];
      list.push(record);
      bySeason.set(record.season, list);

      const gameRatings = extractGameRatingsFromRawFeed(raw);
      if (gameRatings) {
        const rList = ratingsBySeason.get(record.season) ?? [];
        rList.push({
          gamePk: record.gamePk,
          gameDate: record.gameDate,
          awayRuns: record.away.runsFor,
          homeRuns: record.home.runsFor,
          ratings: gameRatings,
        });
        ratingsBySeason.set(record.season, rList);
      }
    } catch {
      skipped += 1;
    }

    if ((i + 1) % 1000 === 0) {
      console.log(`  Processed ${i + 1}/${files.length} feeds...`);
    }
  }

  for (const [season, records] of [...bySeason.entries()].sort((a, b) => a[0] - b[0])) {
    const res = writeSeasonPerformanceStore(season, records);
    const rList = ratingsBySeason.get(season) ?? [];
    const calibrated = buildSeasonCalibratedRatings(rList);
    const outDir = join(WEB_ROOT, "data", "performance", String(season));
    mkdirSync(outDir, { recursive: true });
    const ratingsPath = join(outDir, "ratings.json");
    writeFileSync(
      ratingsPath,
      JSON.stringify({
        season,
        generatedAt: new Date().toISOString(),
        gameCount: rList.length,
        teams: calibrated.teams,
        players: calibrated.players,
      }),
      "utf8",
    );
    console.log(
      `Season ${season}: wrote ${res.gameCount} games, ${calibrated.teams.length} calibrated teams, ${calibrated.players.length} players -> ${ratingsPath}`,
    );
  }

  console.log(`Done. Skipped ${skipped} non-final or incomplete feeds.`);
}

main();
