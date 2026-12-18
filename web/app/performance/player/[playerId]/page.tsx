import { notFound } from "next/navigation";
import path from "node:path";
import type { Metadata } from "next";

import { PlayerRatingDetail } from "@/components/features/performance/PlayerRatingDetail";
import { readDataJson } from "@/lib/dataFile";
import type { SeasonPlayerRatingSummary } from "@/lib/performance/seasonRatings";
import { listAvailablePerformanceSeasons } from "@/lib/performance/store";
import { DEFAULT_SEASON, parseSeason } from "@/lib/seasons";

interface SeasonCalibratedFile {
  season: number;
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
  params: Promise<{ playerId: string }>;
  searchParams?: Promise<{ season?: string }>;
}): Promise<Metadata> {
  const { playerId: rawId } = await params;
  const sp = (await searchParams) ?? {};
  const season = sp.season ? parseSeason(sp.season, DEFAULT_SEASON) : DEFAULT_SEASON;
  const playerId = Number.parseInt(rawId, 10);
  const data = loadRatings(season);
  const player = data?.players.find((p) => p.playerId === playerId);
  return {
    title: player
      ? `${player.playerName} (${season}) Ratings | Where's That Baseball`
      : "Player Ratings | Where's That Baseball",
  };
}

export default async function PlayerPerformancePage({
  params,
  searchParams,
}: {
  params: Promise<{ playerId: string }>;
  searchParams?: Promise<{ season?: string }>;
}) {
  const { playerId: rawId } = await params;
  const sp = (await searchParams) ?? {};
  const availableSeasons = listAvailablePerformanceSeasons();
  const fallback = availableSeasons[0] ?? DEFAULT_SEASON;
  const season = sp.season ? parseSeason(sp.season, fallback) : fallback;
  const playerId = Number.parseInt(rawId, 10);
  if (!Number.isFinite(playerId)) notFound();

  const data = loadRatings(season);
  const player = data?.players.find((p) => p.playerId === playerId);
  if (!player) notFound();

  const otherSeasons: Array<{ season: number; data: SeasonPlayerRatingSummary }> = [];
  for (const yr of availableSeasons) {
    const r = loadRatings(yr);
    const match = r?.players.find((p) => p.playerId === playerId);
    if (match) otherSeasons.push({ season: yr, data: match });
  }

  return (
    <PlayerRatingDetail
      season={season}
      availableSeasons={availableSeasons}
      player={player}
      otherSeasons={otherSeasons}
    />
  );
}
