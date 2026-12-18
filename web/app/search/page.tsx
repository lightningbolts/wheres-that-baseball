import { Suspense } from "react";
import type { Metadata } from "next";

import { SearchPageClient } from "@/components/features/search/SearchPageClient";

export const metadata: Metadata = {
  title: "Search | Where's That Baseball",
  description:
    "Full-text and natural-language search across MLB plays, live games, players, teams, calibrated 0–100 ratings, and analytics pages.",
};

export default async function SearchPage({
  searchParams,
}: {
  searchParams?: Promise<{ q?: string }>;
}) {
  const params = (await searchParams) ?? {};
  return (
    <Suspense>
      <SearchPageClient initialQuery={params.q ?? ""} />
    </Suspense>
  );
}
