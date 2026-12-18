import { NextResponse } from "next/server";

import { withNetlifyQueryVary } from "@/lib/apiCacheHeaders";
import {
  MATCHUP_CLASSES,
  matchupProbabilities,
  matchupRatio,
  type MatchupParams,
  type MatchupRates,
} from "@/lib/predictions/matchupModel";
import paramsJson from "@/data/matchup/params.json";
import ratesJson from "@/data/matchup/rates.json";

export const dynamic = "force-dynamic";

const params = paramsJson as MatchupParams;
const rates = ratesJson as MatchupRates;

/**
 * log5 + platoon matchup for one batter vs one pitcher. Returns the
 * plate-appearance-start probabilities and the per-outcome ratio to league
 * average that the client multiplies into its count table.
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const batterId = Number(searchParams.get("batterId"));
  const pitcherId = Number(searchParams.get("pitcherId"));
  if (!Number.isFinite(batterId) || batterId <= 0 || !Number.isFinite(pitcherId) || pitcherId <= 0) {
    return NextResponse.json({ error: "batterId and pitcherId are required" }, { status: 400 });
  }
  const input = {
    batterId,
    pitcherId,
    batSide: searchParams.get("batSide"),
    pitchHand: searchParams.get("pitchHand"),
  };

  const probs = matchupProbabilities(rates, params, input);
  const ratio = matchupRatio(rates, params, input);
  const byClass = (v: number[]) =>
    Object.fromEntries(MATCHUP_CLASSES.map((c, i) => [c, Math.round(v[i]! * 1e4) / 1e4]));

  return NextResponse.json(
    {
      batterId,
      pitcherId,
      known: { batter: String(batterId) in rates.batters, pitcher: String(pitcherId) in rates.pitchers },
      pitchHand: input.pitchHand || rates.pitchHands[String(pitcherId)] || null,
      probabilities: byClass(probs),
      ratio: byClass(ratio),
      ratesGeneratedAt: rates.generatedAt,
    },
    {
      headers: withNetlifyQueryVary(
        { "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=600" },
        ["batterId", "pitcherId", "batSide", "pitchHand"],
      ),
    },
  );
}
