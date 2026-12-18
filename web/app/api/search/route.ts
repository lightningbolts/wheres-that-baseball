import { NextResponse } from "next/server";

import { publicApiCacheHeaders } from "@/lib/apiCacheHeaders";
import { scoreAndFilterDocuments } from "@/lib/search/engine";
import { parseSearchQuery } from "@/lib/search/queryParser";
import { getSearchCorpus } from "@/lib/search/serverIndex";
import type { SearchEntityKind, SearchResponse } from "@/lib/search/types";

const VALID_KINDS = new Set<string>(["all", "play", "player", "team", "game", "page"]);

export async function GET(request: Request) {
  const t0 = Date.now();
  const { searchParams } = new URL(request.url);
  const q = (searchParams.get("q") ?? "").trim();
  const typeParam = (searchParams.get("type") ?? "all").toLowerCase();
  const type = (VALID_KINDS.has(typeParam) ? typeParam : "all") as SearchEntityKind | "all";
  const seasonParam = searchParams.get("season");
  const season = seasonParam ? Number.parseInt(seasonParam, 10) : undefined;
  const team = searchParams.get("team") ?? undefined;
  const limitParam = searchParams.get("limit");
  const limit = limitParam ? Number.parseInt(limitParam, 10) : 30;
  const parsed = parseSearchQuery(q);
  const liveRequested =
    searchParams.get("live") === "1" ||
    Boolean(parsed.liveOnly) ||
    type === "play" ||
    Boolean(parsed.eventType) ||
    Boolean(parsed.walkOff) ||
    Boolean(parsed.basesLoaded);

  const { docs, liveGamesSearched } = await getSearchCorpus(liveRequested);
  const { results, counts, total } = scoreAndFilterDocuments(docs, parsed, {
    type,
    season: Number.isFinite(season) ? season : undefined,
    team,
    liveOnly: searchParams.get("liveOnly") === "1",
    limit: Number.isFinite(limit) ? limit : 30,
  });

  const payload: SearchResponse = {
    query: q,
    parsed,
    results,
    counts,
    total,
    latencyMs: Date.now() - t0,
    liveGamesSearched,
  };

  return NextResponse.json(payload, {
    headers: publicApiCacheHeaders(liveRequested ? 20 : 120, [
      "q",
      "type",
      "season",
      "team",
      "live",
      "liveOnly",
      "limit",
    ]),
  });
}
