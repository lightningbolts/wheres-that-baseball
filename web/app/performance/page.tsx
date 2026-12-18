import { Suspense } from "react";
import type { Metadata } from "next";

import { PerformanceBrowser } from "@/components/features/performance/PerformanceBrowser";
import { DEFAULT_SEASON, parseSeason } from "@/lib/seasons";

export const metadata: Metadata = {
  title: "Game Performance Tracker | Where's That Baseball",
  description:
    "Categorized MLB game performance grades across Offense, Pitching, Discipline & Contact, Defense, Baserunning, and Clutch.",
};

interface PerformancePageProps {
  searchParams?: Promise<{ season?: string }>;
}

export default async function PerformancePage({ searchParams }: PerformancePageProps) {
  const params = (await searchParams) ?? {};
  const initialSeason = params.season ? parseSeason(params.season, DEFAULT_SEASON) : undefined;
  return (
    <Suspense>
      <PerformanceBrowser initialSeason={initialSeason} />
    </Suspense>
  );
}
