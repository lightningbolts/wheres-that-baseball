/**
 * Daily build of per-player outcome rates for the log5 + platoon matchup model.
 *
 * Pulls MLB season totals (4 Stats API calls + 2 roster calls, no auth) for the
 * season and the one before, blends them with params.lastSeasonWeight, shrinks
 * each player toward league average, and writes data/matchup/rates.json.
 *
 *   npm run build-matchup-rates -- [--season=2027]
 *
 * Before the season's first game the current-season totals are empty, so the
 * rates come from last season alone.
 */

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import {
  MATCHUP_CLASSES,
  shrinkRates,
  type ClassVector,
  type MatchupParams,
  type MatchupRates,
} from "../lib/predictions/matchupModel";

const DATA_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "data", "matchup");
const API = "https://statsapi.mlb.com/api/v1";

interface SeasonStat {
  plateAppearances?: number;
  battersFaced?: number;
  strikeOuts?: number;
  baseOnBalls?: number;
  hitByPitch?: number;
  hits?: number;
  doubles?: number;
  triples?: number;
  homeRuns?: number;
}

interface StatsResponse {
  stats?: Array<{ splits?: Array<{ player?: { id?: number }; team?: { id?: number }; stat?: SeasonStat }> }>;
}

interface PlayersResponse {
  people?: Array<{ id: number; pitchHand?: { code?: string } }>;
}

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} → ${res.status}`);
  return (await res.json()) as T;
}

/** Class counts in MATCHUP_CLASSES order from one season line. */
function toCounts(stat: SeasonStat, role: "hitting" | "pitching"): ClassVector {
  const n = (role === "hitting" ? stat.plateAppearances : stat.battersFaced) ?? 0;
  const k = stat.strikeOuts ?? 0;
  const bb = stat.baseOnBalls ?? 0;
  const hbp = stat.hitByPitch ?? 0;
  const d = stat.doubles ?? 0;
  const t = stat.triples ?? 0;
  const hr = stat.homeRuns ?? 0;
  const single = Math.max(0, (stat.hits ?? 0) - d - t - hr);
  const out = Math.max(0, n - k - bb - hbp - single - d - t - hr);
  return [k, bb, hbp, single, d, t, hr, out];
}

async function seasonCounts(season: number, role: "hitting" | "pitching"): Promise<Map<number, ClassVector>> {
  const url = `${API}/stats?stats=season&group=${role}&season=${season}&playerPool=ALL&sportId=1&limit=5000`;
  const data = await getJson<StatsResponse>(url);
  const out = new Map<number, ClassVector>();
  for (const split of data.stats?.[0]?.splits ?? []) {
    const id = split.player?.id;
    if (!id || !split.stat) continue;
    const counts = toCounts(split.stat, role);
    const prev = out.get(id);
    // Traded players can appear once per team; sum them.
    out.set(id, prev ? prev.map((v, i) => v + counts[i]!) : counts);
  }
  return out;
}

function blend(cur: Map<number, ClassVector>, prev: Map<number, ClassVector>, w: number): Map<number, ClassVector> {
  const out = new Map<number, ClassVector>();
  for (const id of new Set([...cur.keys(), ...prev.keys()])) {
    const a = cur.get(id) ?? new Array(MATCHUP_CLASSES.length).fill(0);
    const b = prev.get(id) ?? new Array(MATCHUP_CLASSES.length).fill(0);
    out.set(id, a.map((v, i) => v + w * b[i]!));
  }
  return out;
}

const round = (v: number) => Math.round(v * 1e4) / 1e4;

async function main() {
  const arg = process.argv.find((a) => a.startsWith("--season="));
  const season = arg ? Number(arg.split("=")[1]) : new Date().getUTCFullYear();
  const params = JSON.parse(readFileSync(join(DATA_DIR, "params.json"), "utf8")) as MatchupParams;
  const w = params.lastSeasonWeight;

  const [hitCur, hitPrev, pitCur, pitPrev, rosterCur, rosterPrev] = await Promise.all([
    seasonCounts(season, "hitting"),
    seasonCounts(season - 1, "hitting"),
    seasonCounts(season, "pitching"),
    seasonCounts(season - 1, "pitching"),
    getJson<PlayersResponse>(`${API}/sports/1/players?season=${season}`).catch(() => ({ people: [] })),
    getJson<PlayersResponse>(`${API}/sports/1/players?season=${season - 1}`),
  ]);

  const hitters = blend(hitCur, hitPrev, w);
  const pitchers = blend(pitCur, pitPrev, w);

  const totals = new Array(MATCHUP_CLASSES.length).fill(0) as number[];
  for (const counts of hitters.values()) counts.forEach((v, i) => (totals[i]! += v));
  const totalPa = totals.reduce((a, b) => a + b, 0);
  if (totalPa < 50_000) throw new Error(`Only ${totalPa} league PAs — refusing to write rates`);
  const league = totals.map((v) => v / totalPa);

  const rates: MatchupRates = {
    generatedAt: new Date().toISOString(),
    season,
    league: league.map(round),
    batters: {},
    pitchers: {},
    pitchHands: {},
  };
  for (const [id, counts] of hitters) {
    rates.batters[id] = shrinkRates(counts, league, params.batterShrinkPa).map(round);
  }
  for (const [id, counts] of pitchers) {
    rates.pitchers[id] = shrinkRates(counts, league, params.pitcherShrinkBf).map(round);
  }
  for (const person of [...(rosterPrev.people ?? []), ...(rosterCur.people ?? [])]) {
    const hand = person.pitchHand?.code?.toUpperCase();
    if ((hand === "L" || hand === "R") && rates.pitchers[person.id]) rates.pitchHands[person.id] = hand;
  }

  writeFileSync(join(DATA_DIR, "rates.json"), JSON.stringify(rates) + "\n");
  console.log(
    `Matchup rates for ${season}: ${hitters.size} batters, ${pitchers.size} pitchers, ` +
      `${Math.round(totalPa)} weighted league PAs (current season ${hitCur.size} batters)`,
  );
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
