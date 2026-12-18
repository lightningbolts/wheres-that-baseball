/**
 * Aggregate per-game categorized performance across all cached MLB raw feeds
 * into compact season JSON files under web/data/performance/{season}/.
 *
 * Usage:
 *   npx tsx scripts/aggregate-game-performance.ts --seasons=2025,2026
 */

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { extractGamePerformanceFromRawFeed } from "../lib/performance/extractGame";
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
    } catch {
      skipped += 1;
    }

    if ((i + 1) % 1000 === 0) {
      console.log(`  Processed ${i + 1}/${files.length} feeds...`);
    }
  }

  for (const [season, records] of [...bySeason.entries()].sort((a, b) => a[0] - b[0])) {
    const res = writeSeasonPerformanceStore(season, records);
    console.log(
      `Season ${season}: wrote ${res.gameCount} games -> ${res.summaryPath} & ${res.gamesPath}`,
    );
  }

  console.log(`Done. Skipped ${skipped} non-final or incomplete feeds.`);
}

main();
