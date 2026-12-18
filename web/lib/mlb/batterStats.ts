import type { BatterHittingLine, BatterRispStats } from "@/types/mlb-live";

import { cachedStatsFetch } from "@/lib/mlb/statsCache";

const MLB_STATS_BASE = "https://statsapi.mlb.com/api/v1";

interface HittingStatRaw {
  atBats?: number;
  hits?: number;
  homeRuns?: number;
  strikeOuts?: number;
  baseOnBalls?: number;
  plateAppearances?: number;
  avg?: string;
  ops?: string;
}

interface StatSplitsResponse {
  stats?: Array<{
    splits?: Array<{ season?: string; stat?: HittingStatRaw }>;
  }>;
}

function parseHittingLine(stat: HittingStatRaw): BatterHittingLine {
  return {
    plateAppearances: stat.plateAppearances ?? 0,
    atBats: stat.atBats ?? 0,
    hits: stat.hits ?? 0,
    homeRuns: stat.homeRuns ?? 0,
    strikeOuts: stat.strikeOuts ?? 0,
    walks: stat.baseOnBalls ?? 0,
    avg: stat.avg ?? ".---",
    ops: stat.ops ?? ".---",
  };
}

export async function fetchBatterRispStats(
  batterId: number,
  season?: number,
): Promise<BatterRispStats | null> {
  const key = season ? ["risp", String(batterId), String(season)] : ["risp", String(batterId)];
  return cachedStatsFetch(key, async () => {
    const url = new URL(`${MLB_STATS_BASE}/people/${batterId}/stats`);
    url.searchParams.set("stats", "statSplits");
    url.searchParams.set("group", "hitting");
    url.searchParams.set("sitCodes", "risp");
    if (season && Number.isFinite(season) && season >= 2000) {
      url.searchParams.set("season", String(season));
    }

    const response = await fetch(url, { cache: "no-store" });
    if (!response.ok) {
      throw new Error(`MLB RISP stats failed: ${response.status}`);
    }

    const data = (await response.json()) as StatSplitsResponse;
    const splits = data.stats?.[0]?.splits ?? [];
    const split = season
      ? splits.find((s) => s.season === String(season))
      : splits[0];
    if (!split?.stat) return null;

    return {
      batterId,
      season: split.season ?? (season ? String(season) : ""),
      ...parseHittingLine(split.stat),
    };
  });
}
