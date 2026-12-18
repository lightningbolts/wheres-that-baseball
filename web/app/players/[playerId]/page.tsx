import { Suspense } from "react";

import { PlayerDetailView } from "@/components/features/PlayerDetailView";
import { DEFAULT_SEASON, parseSeason } from "@/lib/seasons";

type PageProps = {
  params: Promise<{ playerId: string }>;
  searchParams?: Promise<{ season?: string }>;
};

export default async function PlayerPage({ params, searchParams }: PageProps) {
  const { playerId: raw } = await params;
  const sp = (await searchParams) ?? {};
  const playerId = Number.parseInt(raw, 10);
  const initialSeason = parseSeason(sp.season, DEFAULT_SEASON);

  if (!Number.isFinite(playerId) || playerId <= 0) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background text-sm text-muted">
        Invalid player
      </div>
    );
  }

  return (
    <Suspense>
      <PlayerDetailView playerId={playerId} initialSeason={initialSeason} />
    </Suspense>
  );
}
