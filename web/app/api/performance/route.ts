import { NextResponse } from "next/server";

import { publicApiCacheHeaders } from "@/lib/apiCacheHeaders";
import {
  listAvailablePerformanceSeasons,
  loadSeasonPerformanceGames,
  loadSeasonPerformanceReport,
} from "@/lib/performance/store";
import { DEFAULT_SEASON, parseSeason } from "@/lib/seasons";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const seasonParam = searchParams.get("season");
  const teamIdParam = searchParams.get("teamId");
  const includeGames = searchParams.get("includeGames") === "1";

  const availableSeasons = listAvailablePerformanceSeasons();
  const fallbackSeason = availableSeasons[0] ?? DEFAULT_SEASON;
  const season = seasonParam ? parseSeason(seasonParam, fallbackSeason) : fallbackSeason;

  const report = loadSeasonPerformanceReport(season);
  if (!report) {
    return NextResponse.json(
      {
        error: `No precomputed performance data for ${season}`,
        season,
        availableSeasons,
      },
      { status: 404, headers: publicApiCacheHeaders(60, ["season", "teamId", "includeGames"]) },
    );
  }

  let games = includeGames || teamIdParam ? loadSeasonPerformanceGames(season) : undefined;
  if (games && teamIdParam) {
    const teamId = Number.parseInt(teamIdParam, 10);
    if (Number.isFinite(teamId)) {
      games = games.filter((g) => g.awayId === teamId || g.homeId === teamId);
    }
  }

  return NextResponse.json(
    {
      report,
      availableSeasons,
      games,
    },
    { headers: publicApiCacheHeaders(300, ["season", "teamId", "includeGames"]) },
  );
}
