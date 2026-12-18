import { Suspense } from "react";

import { PlayersBrowser } from "@/components/features/PlayersBrowser";
import { DEFAULT_SEASON, parseSeason } from "@/lib/seasons";

interface PlayersPageProps {
  searchParams?: Promise<{ season?: string }>;
}

export default async function PlayersPage({ searchParams }: PlayersPageProps) {
  const params = (await searchParams) ?? {};
  const initialSeason = parseSeason(params.season, DEFAULT_SEASON);
  return (
    <Suspense>
      <PlayersBrowser initialSeason={initialSeason} />
    </Suspense>
  );
}
