import { describe, expect, it } from "vitest";

import {
  PLAYER_POINTS_PER_RUN,
  TEAM_POINTS_PER_RUN,
  applyParkFactor,
  blendRunValues,
  buildAspectRating,
  computePlayRe24Delta,
  computeRollingRatings,
  countStateWeight,
  eventLinearRunValue,
  expectedBipRunValue,
  extractGameRatingsFromRawFeed,
  getParkFactor,
  pitchLocationRunValue,
  pitchStuffRunValue,
  ratingToRuns,
  runExpectancy,
  runsToRating,
} from "./ratings";

describe("SofaScore 0-100 rating math", () => {
  it("anchors 50 to 0 runs and round-trips real-world run values", () => {
    expect(runsToRating(0, PLAYER_POINTS_PER_RUN)).toBe(50);
    expect(runsToRating(1, PLAYER_POINTS_PER_RUN)).toBe(62);
    expect(ratingToRuns(62, PLAYER_POINTS_PER_RUN)).toBe(1);
    expect(runsToRating(2.5, TEAM_POINTS_PER_RUN)).toBe(60);
    expect(ratingToRuns(60, TEAM_POINTS_PER_RUN)).toBe(2.5);
  });

  it("clamps extreme values to [0, 100]", () => {
    expect(runsToRating(100, PLAYER_POINTS_PER_RUN)).toBe(100);
    expect(runsToRating(-100, PLAYER_POINTS_PER_RUN)).toBe(0);
  });

  it("blends actual and expected run values with graceful fallback", () => {
    expect(blendRunValues(1.0, 0.2, 1)).toBe(0.6);
    expect(blendRunValues(1.0, null, 0)).toBe(1.0);
    const aspect = buildAspectRating("offense", 1.0, 0.4, 1, PLAYER_POINTS_PER_RUN);
    expect(aspect.actualRunValue).toBe(1);
    expect(aspect.expectedRunValue).toBe(0.4);
    expect(aspect.combinedRunValue).toBe(0.7);
    expect(aspect.score).toBe(runsToRating(0.7, PLAYER_POINTS_PER_RUN));
  });

  it("rewards barrels higher than weak contact in expectedBipRunValue", () => {
    const barrel = expectedBipRunValue(108, 26);
    const weak = expectedBipRunValue(74, -12);
    expect(barrel).not.toBeNull();
    expect(weak).not.toBeNull();
    expect(barrel!).toBeGreaterThan(0.5);
    expect(weak!).toBeLessThan(0);
    expect(eventLinearRunValue("home_run")).toBeGreaterThan(eventLinearRunValue("single"));
    expect(eventLinearRunValue("strikeout")).toBeLessThan(0);
  });

  it("rewards pulled fly balls higher than center fly balls and penalizes pop-ups", () => {
    const pulled = expectedBipRunValue(98, 28, { coordX: 55, coordY: 70 }, "R");
    const center = expectedBipRunValue(98, 28, { coordX: 125, coordY: 70 }, "R");
    const popup = expectedBipRunValue(100, 62);
    expect(pulled!).toBeGreaterThan(center!);
    expect(popup!).toBeLessThan(0);
  });

  it("uses pitch-type baselines and count-state leverage", () => {
    expect(countStateWeight(3, 2)).toBeGreaterThan(countStateWeight(0, 0));
    const lowSpinCH = pitchStuffRunValue({
      details: { code: "S", type: { code: "CH" } },
      pitchData: { startSpeed: 84, breaks: { spinRate: 1450, breakVerticalInduced: 8, breakHorizontal: 15 } },
      count: { balls: 3, strikes: 2 },
    });
    const highSpinFF = pitchStuffRunValue({
      details: { code: "S", type: { code: "FF" } },
      pitchData: { startSpeed: 98, breaks: { spinRate: 2550, breakVerticalInduced: 18, breakHorizontal: 7 } },
      count: { balls: 0, strikes: 0 },
    });
    expect(lowSpinCH).toBeGreaterThan(0.03);
    expect(highSpinFF).toBeGreaterThan(0.03);

    const fullCountCorner = pitchLocationRunValue({
      details: { code: "C" },
      pitchData: { zone: 9 },
      count: { balls: 3, strikes: 2 },
    });
    const firstPitchCorner = pitchLocationRunValue({
      details: { code: "C" },
      pitchData: { zone: 9 },
      count: { balls: 0, strikes: 0 },
    });
    expect(fullCountCorner).toBeGreaterThan(firstPitchCorner);
  });

  it("computes exact 24 base-out RE24 deltas for bases-loaded vs bases-empty plays", () => {
    expect(runExpectancy(7, 0)).toBeGreaterThan(runExpectancy(0, 0));
    expect(runExpectancy(7, 3)).toBe(0);

    const grandSlam = computePlayRe24Delta(
      {
        result: { eventType: "home_run" },
        runners: [
          { movement: { originBase: null, end: "score" }, details: { isScoringEvent: true } },
          { movement: { originBase: "1B", end: "score" }, details: { isScoringEvent: true } },
          { movement: { originBase: "2B", end: "score" }, details: { isScoringEvent: true } },
          { movement: { originBase: "3B", end: "score" }, details: { isScoringEvent: true } },
        ],
      },
      0,
    );
    const soloHr = computePlayRe24Delta(
      {
        result: { eventType: "home_run" },
        runners: [{ movement: { originBase: null, end: "score" }, details: { isScoringEvent: true } }],
      },
      0,
    );
    expect(grandSlam.re24).toBeGreaterThan(soloHr.re24);
    expect(grandSlam.re24).toBeGreaterThan(2.0);
  });

  it("applies venue park factors symmetrically to hitter- and pitcher-friendly parks", () => {
    const coors = getParkFactor(19);
    const seattle = getParkFactor(680);
    expect(coors).toBeGreaterThan(1.05);
    expect(seattle).toBeLessThan(0.95);
    expect(getParkFactor(99999)).toBe(1.0);
    // Same +1.00 run event is worth less at Coors than in neutral or Seattle
    expect(applyParkFactor(1.0, coors)).toBeLessThan(1.0);
    expect(applyParkFactor(1.0, seattle)).toBeGreaterThan(1.0);
    // Out (-0.30 R) is punished more at Coors than at T-Mobile
    expect(applyParkFactor(-0.3, coors)).toBeLessThan(applyParkFactor(-0.3, seattle));
  });
});

describe("computeRollingRatings", () => {
  it("computes rolling windows accurately", () => {
    const entries = [50, 60, 70, 80, 90, 100].map((s, i) => ({
      overallScore: s,
      actualScore: s,
      expectedScore: s - 2,
      actualRunValue: (s - 50) / 10,
      expectedRunValue: (s - 52) / 10,
      combinedRunValue: (s - 51) / 10,
      aspects: { offense: s, fielding: 50 + i },
    }));
    const rolling = computeRollingRatings(entries, [3, 5]);
    expect(rolling).toHaveLength(2);
    expect(rolling[0].window).toBe(3);
    expect(rolling[0].overallScore).toBe(90);
    expect(rolling[1].window).toBe(5);
    expect(rolling[1].overallScore).toBe(80);
  });
});

describe("extractGameRatingsFromRawFeed", () => {
  it("extracts team, player, aspect, and per-play impact deltas", () => {
    const feed = {
      gamePk: 777001,
      gameData: {
        game: { pk: 777001, season: "2026" },
        datetime: { officialDate: "2026-06-01" },
        teams: {
          away: { id: 147, abbreviation: "NYY", name: "New York Yankees" },
          home: { id: 111, abbreviation: "BOS", name: "Boston Red Sox" },
        },
      },
      liveData: {
        plays: {
          allPlays: [
            {
              about: { inning: 1, halfInning: "top" },
              result: { eventType: "home_run", description: "Aaron Judge homers." },
              matchup: {
                batter: { id: 592450, fullName: "Aaron Judge" },
                pitcher: { id: 600001, fullName: "Ace Pitcher" },
              },
              playEvents: [
                {
                  isPitch: true,
                  details: { code: "X" },
                  pitchData: {
                    zone: 5,
                    startSpeed: 96,
                    breaks: { spinRate: 2400, breakVerticalInduced: 17, breakHorizontal: 8 },
                  },
                  hitData: { launchSpeed: 112, launchAngle: 25 },
                },
              ],
              runners: [],
            },
            {
              about: { inning: 1, halfInning: "bottom" },
              result: { eventType: "strikeout", description: "Batter strikes out." },
              matchup: {
                batter: { id: 600002, fullName: "Red Sox Batter" },
                pitcher: { id: 543037, fullName: "Gerrit Cole" },
              },
              playEvents: [
                {
                  isPitch: true,
                  details: { code: "S" },
                  pitchData: {
                    zone: 11,
                    startSpeed: 98,
                    breaks: { spinRate: 2550, breakVerticalInduced: 18, breakHorizontal: 6 },
                  },
                },
              ],
              runners: [],
            },
          ],
        },
      },
    };

    const res = extractGameRatingsFromRawFeed(feed);
    expect(res).not.toBeNull();
    expect(res!.plays).toHaveLength(2);
    expect(res!.awayTeam.aspects.offense.score).toBeGreaterThan(50);
    expect(res!.plays[0].batterDeltaScore).toBeGreaterThan(0);
    expect(res!.plays[0].pitcherDeltaScore).toBeLessThan(0);

    const judge = res!.players.find((p) => p.playerId === 592450);
    const cole = res!.players.find((p) => p.playerId === 543037);
    expect(judge?.role).toBe("batter");
    expect(judge?.aspects.offense?.score).toBeGreaterThan(60);
    expect(cole?.role).toBe("pitcher");
    expect(cole?.aspects.stuff?.score).toBeGreaterThan(50);
    expect(cole?.aspects.location?.score).toBeGreaterThan(50);
  });
});
