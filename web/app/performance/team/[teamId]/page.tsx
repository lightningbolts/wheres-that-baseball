import { notFound } from "next/navigation";
import path from "node:path";
import type { Metadata } from "next";

import { TeamRatingDetail } from "@/components/features/performance/TeamRatingDetail";
import { readDataJson } from "@/lib/dataFile";
import type {
  SeasonPlayerRatingSummary,
  SeasonTeamRatingSummary,
} from "@/lib/performance/seasonRatings";
import {
  listAvailablePerformanceSeasons,
  loadSeasonPerformanceGames,
} from "@/lib/performance/store";
import { DEFAULT_SEASON, parseSeason } from "@/lib/seasons";

interface SeasonCalibratedFile {
  season: number;
  teams: SeasonTeamRatingSummary[];
  players: SeasonPlayerRatingSummary[];
}

function loadRatings(season: number): SeasonCalibratedFile | null {
  return readDataJson<SeasonCalibratedFile>(
    path.join(process.cwd(), "data", "performance", String(season), "ratings.json"),
  );
}

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ teamId: string }>;
  searchParams?: Promise<{ season?: string }>;
}): Promise<Metadata> {
  const { teamId: rawId } = await params;
  const sp = (await searchParams) ?? {};
  const season = sp.season ? parseSeason(sp.season, DEFAULT_SEASON) : DEFAULT_SEASON;
  const teamId = Number.parseInt(rawId, 10);
  const data = loadRatings(season);
  const team = data?.teams.find((t) => t.teamId === teamId);
  return {
    title: team
      ? `${team.teamName} (${season}) Ratings | Where's That Baseball`
      : "Team Ratings | Where's That Baseball",
  };
}

export default async function TeamPerformancePage({
  params,
  searchParams,
}: {
  params: Promise<{ teamId: string }>;
  searchParams?: Promise<{ season?: string }>;
}) {
  const { teamId: rawId } = await params;
  const sp = (await searchParams) ?? {};
  const availableSeasons = listAvailablePerformanceSeasons();
  const fallback = availableSeasons[0] ?? DEFAULT_SEASON;
  const season = sp.season ? parseSeason(sp.season, fallback) : fallback;
  const teamId = Number.parseInt(rawId, 10);
  if (!Number.isFinite(teamId)) notFound();

  const data = loadRatings(season);
  const team = data?.teams.find((t) => t.teamId === teamId);
  if (!data || !team) notFound();

  const teamPlayers = data.players.filter((p) => p.teamId === teamId);
  const hitters = teamPlayers
    .filter((p) => p.role === "batter" || p.role === "two-way")
    .sort((a, b) => b.overallScore - a.overallScore);
  const pitchers = teamPlayers
    .filter((p) => p.role === "pitcher" || p.role === "two-way")
    .sort((a, b) => b.overallScore - a.overallScore);

  const games = loadSeasonPerformanceGames(season)
    .filter((g) => g.awayId === teamId || g.homeId === teamId)
    .sort((a, b) => b.gameDate.localeCompare(a.gameDate));

  return (
    <TeamRatingDetail
      season={season}
      availableSeasons={availableSeasons}
      team={team}
      hitters={hitters}
      pitchers={pitchers}
      games={games}
    />
  );
}
