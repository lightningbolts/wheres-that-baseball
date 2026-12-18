import type { Metadata } from "next";

import { AttackLeaderboard } from "@/components/features/AttackLeaderboard";
import report2025 from "@/data/newstats/attack-2025.json";
import report2026 from "@/data/newstats/attack-2026.json";
import type { AttackReport } from "@/lib/mlb/respect";

const REPORTS: Record<number, AttackReport> = {
  2026: report2026 as AttackReport,
  2025: report2025 as AttackReport,
};
const AVAILABLE_ATTACK_SEASONS = [2026, 2025] as const;

export const metadata: Metadata = {
  title: `Attack+ (2025–2026): Which MLB Pitchers Challenge Hitters | Where's That Baseball`,
  description: `Attack+ measures how often each MLB pitcher throws strikes and pitches in the heart of the zone compared with what the count, base state, score, ballpark and hitter would predict.`,
};

interface AttackPageProps {
  searchParams?: Promise<{ season?: string }>;
}

export default async function AttackPage({ searchParams }: AttackPageProps) {
  const params = (await searchParams) ?? {};
  const requested = Number.parseInt(params.season ?? "", 10);
  const season = requested in REPORTS ? requested : 2026;
  return (
    <AttackLeaderboard
      report={REPORTS[season]}
      availableSeasons={[...AVAILABLE_ATTACK_SEASONS]}
    />
  );
}
