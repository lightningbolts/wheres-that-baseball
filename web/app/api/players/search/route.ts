import { NextResponse } from "next/server";

import { publicApiCacheHeaders } from "@/lib/apiCacheHeaders";
import type { PlayerBipIndexEntry, PlayerProfileRole } from "@/lib/mlb/playerBip";
import { searchPlayerBipIndex } from "@/lib/mlb/playerBipStore";
import {
  mergePlayerSearchIndexes,
  searchPlayerPitchBipIndex,
} from "@/lib/mlb/playerPitchBipStore";
import { getTeamById } from "@/lib/mlb/teams";
import { DEFAULT_SEASON, parseSeason } from "@/lib/seasons";

export const dynamic = "force-dynamic";

const SEARCH_CACHE_VARY = ["q", "season", "limit"] as const;

interface MlbRosterCache {
  fetchedAt: number;
  players: PlayerBipIndexEntry[];
}

const mlbRosterCache = new Map<number, MlbRosterCache>();
const ROSTER_TTL_MS = 6 * 60 * 60 * 1000;

async function fetchSeasonRosterFallback(season: number): Promise<PlayerBipIndexEntry[]> {
  const cached = mlbRosterCache.get(season);
  if (cached && Date.now() - cached.fetchedAt < ROSTER_TTL_MS) {
    return cached.players;
  }

  try {
    const res = await fetch(
      `https://statsapi.mlb.com/api/v1/sports/1/players?season=${season}`,
      { next: { revalidate: 21600 } },
    );
    if (!res.ok) return cached?.players ?? [];
    const data = (await res.json()) as {
      people?: Array<{
        id?: number;
        fullName?: string;
        currentTeam?: { id?: number };
        primaryPosition?: { code?: string; abbreviation?: string };
      }>;
    };
    const players: PlayerBipIndexEntry[] = [];
    for (const p of data.people ?? []) {
      if (!p.id || !p.fullName) continue;
      const teamId = p.currentTeam?.id ?? null;
      const team = teamId ? getTeamById(teamId) : null;
      const posCode = p.primaryPosition?.code ?? "";
      const roles: PlayerProfileRole[] =
        posCode === "1" ? ["pitcher"] : posCode === "Y" ? ["batter", "pitcher"] : ["batter"];
      players.push({
        playerId: p.id,
        name: p.fullName,
        teamId,
        teamAbbrev: team?.abbrev ?? null,
        bipCount: 0,
        hitCount: 0,
        venueCount: 0,
        roles,
      });
    }
    players.sort((a, b) => a.name.localeCompare(b.name));
    mlbRosterCache.set(season, { fetchedAt: Date.now(), players });
    return players;
  } catch {
    return cached?.players ?? [];
  }
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const q = searchParams.get("q") ?? "";
  const seasonParam = searchParams.get("season");
  const season = seasonParam ? parseSeason(seasonParam, DEFAULT_SEASON) : DEFAULT_SEASON;
  const limitParam = searchParams.get("limit");
  const limit = limitParam ? Number.parseInt(limitParam, 10) : 10;
  const capped = Number.isFinite(limit) && limit > 0 ? Math.min(limit, 25) : 10;

  if (!Number.isFinite(season) || season < 2000) {
    return NextResponse.json({ error: "Invalid season" }, { status: 400 });
  }

  // Over-fetch each index so merged/deduped results still fill the limit.
  const fetchLimit = Math.min(capped * 3, 40);
  const batters = searchPlayerBipIndex(season, q, fetchLimit);
  const pitchers = searchPlayerPitchBipIndex(season, q, fetchLimit);
  let players = mergePlayerSearchIndexes(batters, pitchers, capped);

  // For historical seasons (e.g. 2024, 2025) without local BIP files, fall back to MLB Stats API roster
  if (players.length === 0) {
    const roster = await fetchSeasonRosterFallback(season);
    const needle = q.trim().toLowerCase();
    const filtered = needle
      ? roster.filter(
          (p) =>
            p.name.toLowerCase().includes(needle) ||
            (p.teamAbbrev?.toLowerCase().includes(needle) ?? false),
        )
      : roster;
    players = filtered.slice(0, capped);
  }

  return NextResponse.json(
    { season, players },
    { headers: publicApiCacheHeaders(60, [...SEARCH_CACHE_VARY]) },
  );
}
