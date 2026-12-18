/**
 * Build compact searchable historical play indexes from all cached MLB feeds
 * under ml-engine/data/mlb_feeds/ -> web/data/search/plays-{season}.json.
 *
 * Indexes real walk-offs, grand slams, home runs, bases-loaded events,
 * extra-inning key plays, triples, stolen bases, and double plays across
 * 2025 and 2026 so full-text & natural-language search works immediately
 * even in the offseason when zero live games are active.
 *
 * Usage:
 *   npx tsx scripts/build-search-plays.ts
 */

import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const WEB_ROOT = join(__dirname, "..");
const REPO_ROOT = join(WEB_ROOT, "..");
const FEEDS_DIR = join(REPO_ROOT, "ml-engine", "data", "mlb_feeds");
const OUT_DIR = join(WEB_ROOT, "data", "search");

export interface CompactIndexedPlay {
  g: number; // gamePk
  d: string; // gameDate YYYY-MM-DD
  a: string; // away abbrev
  h: string; // home abbrev
  i: number; // inning
  hf: "T" | "B"; // half inning
  e: string; // eventType
  ev: string; // event label
  b: string; // batter name
  bid: number; // batter id
  p: string; // pitcher name
  t: string; // batting team abbrev
  o: string; // fielding team abbrev
  desc: string; // play description
  fl: number; // bitmask: 1=walkOff, 2=grandSlam, 4=basesLoaded, 8=risp, 16=twoOuts, 32=extraInnings
}

const INTERESTING_EVENTS = new Set([
  "home_run",
  "triple",
  "double",
  "stolen_base_2b",
  "stolen_base_3b",
  "stolen_base_home",
  "triple_play",
  "grounded_into_double_play",
  "strikeout_double_play",
  "field_error",
]);

function main() {
  if (!existsSync(FEEDS_DIR)) {
    console.error(`Missing feeds dir: ${FEEDS_DIR}`);
    process.exit(1);
  }
  mkdirSync(OUT_DIR, { recursive: true });

  const files = readdirSync(FEEDS_DIR).filter((f) => f.endsWith(".json"));
  const bySeason = new Map<number, CompactIndexedPlay[]>();
  let totalWalkOffs = 0;
  let totalSlams = 0;
  let totalHRs = 0;

  for (let idx = 0; idx < files.length; idx += 1) {
    try {
      const raw = JSON.parse(readFileSync(join(FEEDS_DIR, files[idx]), "utf8"));
      if (raw?.gameData?.status?.abstractGameState !== "Final") continue;
      const season = Number(raw?.gameData?.game?.season ?? 0);
      if (season !== 2025 && season !== 2026) continue;

      const gamePk = Number(raw.gamePk ?? raw?.gameData?.game?.pk ?? 0);
      const gameDate = String(raw?.gameData?.datetime?.officialDate ?? "");
      const away = String(raw?.gameData?.teams?.away?.abbreviation ?? "AWY");
      const home = String(raw?.gameData?.teams?.home?.abbreviation ?? "HME");
      const allPlays = raw?.liveData?.plays?.allPlays;
      if (!Array.isArray(allPlays) || allPlays.length === 0) continue;

      const list = bySeason.get(season) ?? [];
      let prevAway = 0;
      let prevHome = 0;

      for (let pi = 0; pi < allPlays.length; pi += 1) {
        const play = allPlays[pi];
        const about = play?.about ?? {};
        const result = play?.result ?? {};
        const matchup = play?.matchup ?? {};
        const desc = String(result.description ?? "").trim();
        const eventType = String(result.eventType ?? "").toLowerCase();
        const eventLabel = String(result.event ?? eventType);
        const inning = Number(about.inning ?? 1);
        const isTop = about.halfInning === "top" || about.isTopInning === true;
        const awayAfter = Number(result.awayScore ?? prevAway);
        const homeAfter = Number(result.homeScore ?? prevHome);
        const scored = awayAfter - prevAway + (homeAfter - prevHome);
        const isLastPlay = pi === allPlays.length - 1;
        const isWalkOff =
          !isTop &&
          inning >= 9 &&
          isLastPlay &&
          homeAfter > awayAfter &&
          homeAfter > prevHome;

        prevAway = awayAfter;
        prevHome = homeAfter;

        if (!desc) continue;

        const runners = Array.isArray(play?.runners) ? play.runners : [];
        const origins = new Set(
          runners
            .map((r: { movement?: { originBase?: string | null } }) => r?.movement?.originBase)
            .filter(Boolean),
        );
        const basesLoaded = origins.has("1B") && origins.has("2B") && origins.has("3B");
        const risp = origins.has("2B") || origins.has("3B");
        const isGrandSlam = eventType === "home_run" && basesLoaded;
        const outsBefore = Number(about.outs ?? play?.count?.outs ?? 0);
        const twoOuts = outsBefore === 2;
        const extraInnings = inning >= 10;

        // Keep every walk-off, grand slam, HR, bases-loaded play, extra-inning scoring play,
        // and other high-value events.
        const keep =
          isWalkOff ||
          isGrandSlam ||
          eventType === "home_run" ||
          (basesLoaded && (scored > 0 || eventType === "strikeout" || eventType.includes("double_play"))) ||
          (extraInnings && scored > 0) ||
          INTERESTING_EVENTS.has(eventType);

        if (!keep) continue;

        let flags = 0;
        if (isWalkOff) { flags |= 1; totalWalkOffs += 1; }
        if (isGrandSlam) { flags |= 2; totalSlams += 1; }
        if (basesLoaded) flags |= 4;
        if (risp) flags |= 8;
        if (twoOuts) flags |= 16;
        if (extraInnings) flags |= 32;
        if (eventType === "home_run") totalHRs += 1;

        list.push({
          g: gamePk,
          d: gameDate,
          a: away,
          h: home,
          i: inning,
          hf: isTop ? "T" : "B",
          e: eventType,
          ev: eventLabel,
          b: String(matchup?.batter?.fullName ?? ""),
          bid: Number(matchup?.batter?.id ?? 0),
          p: String(matchup?.pitcher?.fullName ?? ""),
          t: isTop ? away : home,
          o: isTop ? home : away,
          desc,
          fl: flags,
        });
      }

      bySeason.set(season, list);
    } catch {
      // Skip malformed feed
    }
    if ((idx + 1) % 1000 === 0) {
      console.log(`  Scanned ${idx + 1}/${files.length} feeds...`);
    }
  }

  for (const [season, plays] of [...bySeason.entries()].sort((a, b) => a[0] - b[0])) {
    // Keep file compact & deterministic (most recent first)
    plays.sort((a, b) => (b.d === a.d ? b.g - a.g : b.d.localeCompare(a.d)));
    const outPath = join(OUT_DIR, `plays-${season}.json`);
    writeFileSync(outPath, JSON.stringify(plays), "utf8");
    console.log(`Season ${season}: wrote ${plays.length} searchable plays -> ${outPath}`);
  }
  console.log(`Totals: ${totalWalkOffs} walk-offs, ${totalSlams} grand slams, ${totalHRs} HRs.`);
}

main();
