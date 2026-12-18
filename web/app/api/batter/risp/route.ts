import { NextResponse } from "next/server";

import { withNetlifyQueryVary } from "@/lib/apiCacheHeaders";
import { fetchBatterRispStats } from "@/lib/mlb/batterStats";

export const dynamic = "force-dynamic";
export const revalidate = 3600;

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const batterId = Number(searchParams.get("batterId"));
  const seasonParam = searchParams.get("season");
  const parsedSeason = seasonParam ? Number.parseInt(seasonParam, 10) : undefined;
  const season =
    parsedSeason != null && Number.isFinite(parsedSeason) && parsedSeason >= 2000
      ? parsedSeason
      : undefined;

  if (!Number.isFinite(batterId) || batterId <= 0) {
    return NextResponse.json({ error: "Invalid batter ID" }, { status: 400 });
  }

  try {
    const stats = await fetchBatterRispStats(batterId, season);
    return NextResponse.json(
      { stats },
      {
        headers: withNetlifyQueryVary(
          { "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=600" },
          ["batterId", "season"],
        ),
      },
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to fetch RISP stats";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
