import { describe, expect, it } from "vitest";

import params from "@/data/matchup/params.json";

import {
  countWithMatchup,
  matchupProbabilities,
  matchupRatio,
  resolveBatSide,
  shrinkRates,
  type MatchupParams,
  type MatchupRates,
} from "./matchupModel";
import { predictClientOutcomeOdds } from "./clientPredictor";

const P = params as MatchupParams;
const league = [0.22, 0.09, 0.01, 0.14, 0.045, 0.004, 0.031, 0.46];
const rates: MatchupRates = {
  generatedAt: "2026-12-03T00:00:00Z",
  season: 2026,
  league,
  batters: {
    // power hitter: more K, BB, HR
    "1": [0.28, 0.13, 0.01, 0.12, 0.045, 0.003, 0.06, 0.352],
  },
  pitchers: {
    // strikeout pitcher
    "2": [0.32, 0.07, 0.01, 0.12, 0.04, 0.003, 0.025, 0.412],
  },
  pitchHands: { "2": "R" },
};
const sum = (v: number[]) => v.reduce((a, b) => a + b, 0);

describe("matchup model", () => {
  it("returns league rates for unknown players and no hand", () => {
    const p = matchupProbabilities(rates, P, { batterId: 99, pitcherId: 98 });
    p.forEach((v, i) => expect(v).toBeCloseTo(league[i]!, 6));
  });

  it("stacks a strikeout hitter and a strikeout pitcher (log5)", () => {
    const p = matchupProbabilities(rates, { ...P, handFactors: {} }, { batterId: 1, pitcherId: 2 });
    expect(sum(p)).toBeCloseTo(1, 9);
    expect(p[0]).toBeGreaterThan(0.32);
  });

  it("uses the pitcher's hand from the rates file and resolves switch hitters", () => {
    expect(resolveBatSide("S", "R")).toBe("L");
    expect(resolveBatSide("S", "L")).toBe("R");
    expect(resolveBatSide(null, "R")).toBeNull();
    const sameSide = matchupProbabilities(rates, P, { batterId: 1, pitcherId: 2, batSide: "R" });
    const opposite = matchupProbabilities(rates, P, { batterId: 1, pitcherId: 2, batSide: "L" });
    // Platoon edge: fewer strikeouts and more walks against an opposite-hand pitcher.
    expect(opposite[0]).toBeLessThan(sameSide[0]!);
    expect(opposite[1]).toBeGreaterThan(sameSide[1]!);
  });

  it("shrinks small samples toward league", () => {
    const r = shrinkRates([5, 0, 0, 0, 0, 0, 0, 5], league, 200);
    expect(r[0]).toBeGreaterThan(league[0]!);
    expect(r[0]).toBeLessThan(0.3);
    expect(sum(r)).toBeCloseTo(1, 9);
  });

  it("scales the count prior by the matchup ratio", () => {
    const ratio = matchupRatio(rates, P, { batterId: 1, pitcherId: 2, batSide: "R" });
    const plain = countWithMatchup(P, 1, 2, null);
    const withMatchup = countWithMatchup(P, 1, 2, ratio);
    expect(sum(withMatchup)).toBeCloseTo(1, 9);
    expect(withMatchup[0]).toBeGreaterThan(plain[0]!);
  });

  it("feeds the client predictor", () => {
    const situation = { outs: 0, onFirst: false, onSecond: false, onThird: false };
    const ratio = matchupRatio(rates, P, { batterId: 1, pitcherId: 2, batSide: "R" });
    const base = predictClientOutcomeOdds(0, 0, 0, 1, situation);
    const boosted = predictClientOutcomeOdds(0, 0, 0, 1, situation, ratio);
    expect(boosted.strikeout).toBeGreaterThan(base.strikeout);
    expect(boosted.home_run).toBeGreaterThan(base.home_run);
  });
});
