import fs from "node:fs";
import path from "node:path";

import { NextResponse } from "next/server";

import { publicApiCacheHeaders } from "@/lib/apiCacheHeaders";
import { readDataJson } from "@/lib/dataFile";
import {
  computeRollingRatings,
  extractGameRatingsFromRawFeed,
  ratingToRuns,
  TEAM_POINTS_PER_RUN,
  type GameRatingsResult,
  type RollingRatingPoint,
} from "@/lib/performance/ratings";
import type {
  SeasonPlayerRatingSummary,
  SeasonTeamRatingSummary,
} from "@/lib/performance/seasonRatings";
import {
  listAvailablePerformanceSeasons,
  loadSeasonPerformanceGames,
  loadSeasonPerformanceReport,
} from "@/lib/performance/store";
import { DEFAULT_SEASON, parseSeason } from "@/lib/seasons";

async function loadGameRatings(gamePk: number): Promise<GameRatingsResult | null> {
  if (process.env.NODE_ENV !== "production") {
    const candidates = [
      path.resolve(/*turbopackIgnore: true*/ process.cwd(), "..", "ml-engine", "data", "mlb_feeds", `${gamePk}.json`),
      path.resolve(/*turbopackIgnore: true*/ process.cwd(), "ml-engine", "data", "mlb_feeds", `${gamePk}.json`),
    ];

    for (const feedPath of candidates) {
      try {
        if (!fs.existsSync(feedPath)) continue;
        const raw = JSON.parse(fs.readFileSync(feedPath, "utf8")) as unknown;
        const parsed = extractGameRatingsFromRawFeed(raw);
        if (parsed) return parsed;
      } catch {
        // Fall through to live feed fetch
      }
    }
  }

  try {
    const res = await fetch(`https://statsapi.mlb.com/api/v1.1/game/${gamePk}/feed/live`, {
      next: { revalidate: 3600 },
    });
    if (!res.ok) return null;
    const feed = (await res.json()) as unknown;
    return extractGameRatingsFromRawFeed(feed);
  } catch {
    return null;
  }
}

interface SeasonCalibratedFile {
  season: number;
  generatedAt: string;
  gameCount: number;
  teams: SeasonTeamRatingSummary[];
  players: SeasonPlayerRatingSummary[];
}

function loadSeasonCalibratedRatings(season: number): SeasonCalibratedFile | null {
  return readDataJson<SeasonCalibratedFile>(
    path.join(process.cwd(), "data", "performance", String(season), "ratings.json"),
  );
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const seasonParam = searchParams.get("season");
  const teamIdParam = searchParams.get("teamId");
  const gamePkParam = searchParams.get("gamePk");
  const playerIdParam = searchParams.get("playerId");
  const includeGames = searchParams.get("includeGames") === "1";

  const availableSeasons = listAvailablePerformanceSeasons();
  const fallbackSeason = availableSeasons[0] ?? DEFAULT_SEASON;
  const season = seasonParam ? parseSeason(seasonParam, fallbackSeason) : fallbackSeason;

  const parsedGamePk = gamePkParam ? Number.parseInt(gamePkParam, 10) : NaN;
  const ratings: GameRatingsResult | null | undefined =
    Number.isFinite(parsedGamePk) && parsedGamePk > 0
      ? await loadGameRatings(parsedGamePk)
      : undefined;

  const report = loadSeasonPerformanceReport(season);
  if (!report) {
    if (ratings !== undefined) {
      return NextResponse.json(
        {
          ratings,
          season,
          availableSeasons,
        },
        { headers: publicApiCacheHeaders(300, ["season", "teamId", "includeGames", "gamePk"]) },
      );
    }
    return NextResponse.json(
      {
        error: `No precomputed performance data for ${season}`,
        season,
        availableSeasons,
      },
      { status: 404, headers: publicApiCacheHeaders(60, ["season", "teamId", "includeGames", "gamePk"]) },
    );
  }

  let games = includeGames || teamIdParam ? loadSeasonPerformanceGames(season) : undefined;
  const teamId = teamIdParam ? Number.parseInt(teamIdParam, 10) : NaN;
  if (games && Number.isFinite(teamId)) {
    games = games.filter((g) => g.awayId === teamId || g.homeId === teamId);
  }

  let rollingRatings: RollingRatingPoint[] | undefined;
  if (games && games.length > 0) {
    const ordered = [...games].sort((a, b) => a.gameDate.localeCompare(b.gameDate));
    const entries = ordered.map((g) => {
      if (Number.isFinite(teamId)) {
        const isAway = g.awayId === teamId;
        const r = isAway ? g.awayRating : g.homeRating;
        if (r) {
          return {
            overallScore: r.overallScore,
            actualScore: r.actualScore,
            expectedScore: r.expectedScore,
            actualRunValue: r.actualRunValue,
            expectedRunValue: r.expectedRunValue,
            combinedRunValue: r.combinedRunValue,
            aspects: r.aspects,
          };
        }
        const score = isAway ? g.awayOverall : g.homeOverall;
        const rv = ratingToRuns(score, TEAM_POINTS_PER_RUN);
        return {
          overallScore: score,
          actualScore: score,
          expectedScore: score,
          actualRunValue: rv,
          expectedRunValue: rv,
          combinedRunValue: rv,
        };
      }
      if (g.awayRating && g.homeRating) {
        return {
          overallScore: (g.awayRating.overallScore + g.homeRating.overallScore) / 2,
          actualScore: (g.awayRating.actualScore + g.homeRating.actualScore) / 2,
          expectedScore: (g.awayRating.expectedScore + g.homeRating.expectedScore) / 2,
          actualRunValue: (g.awayRating.actualRunValue + g.homeRating.actualRunValue) / 2,
          expectedRunValue: (g.awayRating.expectedRunValue + g.homeRating.expectedRunValue) / 2,
          combinedRunValue: (g.awayRating.combinedRunValue + g.homeRating.combinedRunValue) / 2,
        };
      }
      const score = (g.awayOverall + g.homeOverall) / 2;
      const rv = ratingToRuns(score, TEAM_POINTS_PER_RUN);
      return {
        overallScore: score,
        actualScore: score,
        expectedScore: score,
        actualRunValue: rv,
        expectedRunValue: rv,
        combinedRunValue: rv,
      };
    });
    rollingRatings = computeRollingRatings(entries, [5, 10, 20]);
  }

  const calibrated = loadSeasonCalibratedRatings(season);
  const parsedPlayerId = playerIdParam ? Number.parseInt(playerIdParam, 10) : NaN;
  const playerRating =
    calibrated && Number.isFinite(parsedPlayerId)
      ? calibrated.players.find((p) => p.playerId === parsedPlayerId) ?? null
      : undefined;

  return NextResponse.json(
    {
      report,
      availableSeasons,
      games,
      ...(calibrated
        ? {
            calibratedTeams: calibrated.teams,
            players: calibrated.players,
          }
        : {}),
      ...(playerRating !== undefined ? { playerRating } : {}),
      ...(rollingRatings ? { rollingRatings } : {}),
      ...(ratings !== undefined ? { ratings } : {}),
    },
    { headers: publicApiCacheHeaders(300, ["season", "teamId", "includeGames", "gamePk", "playerId"]) },
  );
}
