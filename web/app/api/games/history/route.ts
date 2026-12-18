import { NextResponse } from "next/server";

import { publicApiCacheHeaders } from "@/lib/apiCacheHeaders";
import type { Game } from "@/types/database";

const MLB_SCHEDULE_BASE = "https://statsapi.mlb.com/api/v1/schedule";

interface MlbScheduleGame {
  gamePk: number;
  officialDate?: string;
  gameDate?: string;
  season?: string;
  gameType?: string;
  status?: { abstractGameState?: string; detailedState?: string };
  venue?: { id?: number; name?: string };
  teams?: {
    away?: {
      score?: number;
      team?: { id?: number; name?: string; abbreviation?: string };
    };
    home?: {
      score?: number;
      team?: { id?: number; name?: string; abbreviation?: string };
    };
  };
}

function mapMlbGame(g: MlbScheduleGame): Game {
  const gameDate = g.officialDate ?? g.gameDate?.slice(0, 10) ?? "";
  return {
    game_pk: g.gamePk,
    game_date: gameDate,
    season: Number.parseInt(g.season ?? gameDate.slice(0, 4), 10) || 2026,
    game_type: g.gameType ?? "R",
    status: g.status?.abstractGameState ?? "Final",
    status_detail: g.status?.detailedState ?? null,
    away_team_id: g.teams?.away?.team?.id ?? 0,
    away_team_name: g.teams?.away?.team?.name ?? "Away",
    away_team_abbrev: g.teams?.away?.team?.abbreviation ?? "AWY",
    home_team_id: g.teams?.home?.team?.id ?? 0,
    home_team_name: g.teams?.home?.team?.name ?? "Home",
    home_team_abbrev: g.teams?.home?.team?.abbreviation ?? "HME",
    away_score: g.teams?.away?.score ?? null,
    home_score: g.teams?.home?.score ?? null,
    venue_id: g.venue?.id ?? null,
    venue_name: g.venue?.name ?? null,
    official_date: gameDate,
    game_state: null,
    box_score: null,
    feed_synced_at: null,
    updated_at: new Date().toISOString(),
  };
}

/**
 * Historical MLB schedule fallback for 2024, 2025, 2026 (by date or by team+season).
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const date = searchParams.get("date");
  const teamIdParam = searchParams.get("teamId");
  const seasonParam = searchParams.get("season");

  const url = new URL(MLB_SCHEDULE_BASE);
  url.searchParams.set("sportId", "1");
  url.searchParams.set("gameTypes", "R,F,D,L,W");
  url.searchParams.set("hydrate", "team,linescore,venue");

  if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
    url.searchParams.set("date", date);
  } else if (teamIdParam && seasonParam) {
    const teamId = Number.parseInt(teamIdParam, 10);
    const season = Number.parseInt(seasonParam, 10);
    if (!Number.isFinite(teamId) || !Number.isFinite(season) || season < 2000) {
      return NextResponse.json({ error: "Invalid teamId or season" }, { status: 400 });
    }
    url.searchParams.set("teamId", String(teamId));
    url.searchParams.set("season", String(season));
  } else {
    return NextResponse.json(
      { error: "Provide either date=YYYY-MM-DD or teamId+season" },
      { status: 400 },
    );
  }

  try {
    const response = await fetch(url.toString(), { next: { revalidate: 3600 } });
    if (!response.ok) {
      return NextResponse.json(
        { error: `MLB schedule returned ${response.status}`, games: [] },
        { status: 502 },
      );
    }
    const data = (await response.json()) as {
      dates?: Array<{ games?: MlbScheduleGame[] }>;
    };
    const seen = new Set<number>();
    const games: Game[] = [];
    for (const day of data.dates ?? []) {
      for (const raw of day.games ?? []) {
        if (!raw.gamePk || seen.has(raw.gamePk)) continue;
        seen.add(raw.gamePk);
        games.push(mapMlbGame(raw));
      }
    }
    if (teamIdParam) {
      games.sort((a, b) => b.game_date.localeCompare(a.game_date));
    } else {
      games.sort((a, b) => a.away_team_name.localeCompare(b.away_team_name));
    }
    return NextResponse.json(
      { games, source: "mlb-history" },
      { headers: publicApiCacheHeaders(3600, ["date", "teamId", "season"]) },
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to fetch historical schedule";
    return NextResponse.json({ error: message, games: [] }, { status: 502 });
  }
}
