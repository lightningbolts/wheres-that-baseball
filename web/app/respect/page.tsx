import type { Metadata } from "next";

import { RespectLeaderboard } from "@/components/features/RespectLeaderboard";
import report2025 from "@/data/newstats/respect-2025.json";
import report2026 from "@/data/newstats/respect-2026.json";
import type { RespectReport } from "@/lib/mlb/respect";

const REPORTS: Record<number, RespectReport> = {
  2026: report2026 as RespectReport,
  2025: report2025 as RespectReport,
};
const AVAILABLE_RESPECT_SEASONS = [2026, 2025] as const;

export const metadata: Metadata = {
  title: `Respect+ (2025–2026): How Pitchers Change Their Plan for Each Hitter | Where's That Baseball`,
  description: `Respect+ measures how far pitchers move off their normal plan for each MLB hitter: fewer strikes, fewer pitches in the heart of the zone, fewer fastballs.`,
};

interface RespectPageProps {
  searchParams?: Promise<{ season?: string }>;
}

export default async function RespectPage({ searchParams }: RespectPageProps) {
  const params = (await searchParams) ?? {};
  const requested = Number.parseInt(params.season ?? "", 10);
  const season = requested in REPORTS ? requested : 2026;
  return (
    <RespectLeaderboard
      report={REPORTS[season]}
      availableSeasons={[...AVAILABLE_RESPECT_SEASONS]}
    />
  );
}
