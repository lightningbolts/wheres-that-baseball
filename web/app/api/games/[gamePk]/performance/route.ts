import { NextResponse } from "next/server";

import { publicApiCacheHeaders } from "@/lib/apiCacheHeaders";
import { extractGamePerformanceFromRawFeed } from "@/lib/performance/extractGame";

const MLB_LIVE_FEED_URL = (gamePk: number) =>
  `https://statsapi.mlb.com/api/v1.1/game/${gamePk}/feed/live`;

/**
 * Compute and return full categorized performance breakdown for any MLB gamePk
 * (2024, 2025, 2026, or any completed MLB game).
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ gamePk: string }> },
) {
  const { gamePk: rawPk } = await context.params;
  const gamePk = Number.parseInt(rawPk, 10);
  if (!Number.isFinite(gamePk) || gamePk <= 0) {
    return NextResponse.json({ error: "Invalid gamePk" }, { status: 400 });
  }

  try {
    const response = await fetch(MLB_LIVE_FEED_URL(gamePk), {
      next: { revalidate: 3600 },
    });
    if (!response.ok) {
      return NextResponse.json(
        { error: `MLB feed returned ${response.status}` },
        { status: 502 },
      );
    }
    const feed = await response.json();
    const performance = extractGamePerformanceFromRawFeed(feed);
    if (!performance) {
      return NextResponse.json(
        { error: "Performance grades are available once the game is Final." },
        { status: 404 },
      );
    }
    return NextResponse.json(
      { performance },
      { headers: publicApiCacheHeaders(3600, []) },
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to compute game performance";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
