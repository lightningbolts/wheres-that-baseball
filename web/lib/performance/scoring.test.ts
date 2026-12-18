import { describe, expect, it } from "vitest";

import {
  computeGameCompetitiveness,
  gradeGamePredictions,
  scoreTeamGameCategories,
  scoreToGrade,
} from "./scoring";
import type { TeamGameRawMetrics } from "./types";

const AVERAGE_GAME: TeamGameRawMetrics = {
  runs: 4,
  hits: 8,
  xbh: 3,
  homeRuns: 1,
  walks: 3,
  strikeouts: 8,
  pa: 37,
  woba: 0.312,
  runsAllowed: 4,
  oppHits: 8,
  oppHomeRuns: 1,
  oppWalks: 3,
  oppStrikeouts: 8,
  oppPa: 37,
  pitchingKMinusBb: 0.14,
  chaseRate: 0.285,
  whiffRate: 0.25,
  hardHitRate: 0.395,
  barrelRate: 0.08,
  trackedPitches: 145,
  trackedBip: 25,
  errors: 0,
  doublePlays: 1,
  bipOutsRate: 0.705,
  stolenBases: 1,
  caughtStealing: 0,
  netBaserunning: 0.65,
  rispHits: 2,
  rispAtBats: 8,
  rispAvg: 0.25,
  lateRunDiff: 0,
};

describe("scoreTeamGameCategories", () => {
  it("grades a league-average game as a C around 50", () => {
    const res = scoreTeamGameCategories(AVERAGE_GAME);
    expect(res.overallScore).toBeGreaterThanOrEqual(45);
    expect(res.overallScore).toBeLessThanOrEqual(60);
    expect(res.overallGrade).toBe("C");
    expect(res.coverage).toBe(1);
  });

  it("grades a dominant all-around game as A or A+", () => {
    const dominant: TeamGameRawMetrics = {
      ...AVERAGE_GAME,
      runs: 11,
      hits: 15,
      xbh: 7,
      homeRuns: 4,
      woba: 0.485,
      runsAllowed: 0,
      oppHits: 3,
      oppHomeRuns: 0,
      oppStrikeouts: 14,
      oppWalks: 1,
      pitchingKMinusBb: 0.38,
      chaseRate: 0.16,
      whiffRate: 0.14,
      hardHitRate: 0.62,
      barrelRate: 0.22,
      errors: 0,
      doublePlays: 2,
      bipOutsRate: 0.85,
      stolenBases: 3,
      caughtStealing: 0,
      netBaserunning: 1.95,
      rispHits: 6,
      rispAtBats: 10,
      rispAvg: 0.6,
      lateRunDiff: 4,
    };
    const res = scoreTeamGameCategories(dominant);
    expect(res.overallScore).toBeGreaterThanOrEqual(75);
    expect(["A", "A+"]).toContain(res.overallGrade);
  });

  it("reweights gracefully when Statcast discipline data is missing", () => {
    const partial: TeamGameRawMetrics = {
      ...AVERAGE_GAME,
      chaseRate: null,
      whiffRate: null,
      hardHitRate: null,
      barrelRate: null,
    };
    const res = scoreTeamGameCategories(partial);
    expect(res.categories.discipline.coverage).toBe(0);
    expect(res.coverage).toBeLessThan(1);
    expect(res.coverage).toBeGreaterThan(0.8);
    expect(res.overallScore).toBeGreaterThan(40);
  });
});

describe("scoreToGrade & competitiveness", () => {
  it("maps scores to letter grades cleanly", () => {
    expect(scoreToGrade(90)).toBe("A+");
    expect(scoreToGrade(78)).toBe("A");
    expect(scoreToGrade(68)).toBe("B");
    expect(scoreToGrade(52)).toBe("C");
    expect(scoreToGrade(35)).toBe("D");
    expect(scoreToGrade(20)).toBe("F");
  });

  it("rates extra-inning 1-run games higher than blowouts", () => {
    const nailbiter = computeGameCompetitiveness(5, 4, 3, 11, 4);
    const blowout = computeGameCompetitiveness(12, 1, 0, 9, 0);
    expect(nailbiter).toBeGreaterThan(blowout);
    expect(nailbiter).toBeGreaterThanOrEqual(75);
  });
});

describe("gradeGamePredictions", () => {
  it("computes positive skill score when predictions beat baseline", () => {
    const result = gradeGamePredictions([
      { probs: { strikeout: 0.6, field_out: 0.3, single: 0.1 }, actual: "strikeout" },
      { probs: { strikeout: 0.2, field_out: 0.7, single: 0.1 }, actual: "field_out" },
    ]);
    expect(result).not.toBeNull();
    expect(result!.sampleCount).toBe(2);
    expect(result!.logLoss).toBeLessThan(0.6);
    expect(result!.skillScore).toBeGreaterThan(60);
  });
});
