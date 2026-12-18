import { describe, expect, it } from "vitest";
import contracts from "@/data/game/franchise-contracts.json";
import projFile from "@/data/game/franchise-proj.json";
import rosters from "@/data/game/rosters.json";
import type { RosterFile } from "@/lib/game/types";
import type { ContractFile } from "./contracts";
import type { ProjectionFile } from "./projections";
import { isHuman } from "./roster";
import {
  addRun,
  clampRating,
  computeHitterRating,
  computePitcherRating,
  computeTeamRating,
  dist,
  emptyRuns,
  mergeRuns,
  openingDayLeague,
  simulateOnce,
  summarize,
} from "./seasonProjection";

describe("dist", () => {
  it("computes mean, sd, percentiles and a histogram that sums to ~1000‰", () => {
    const xs = Array.from({ length: 1001 }, (_, i) => i / 10);
    const d = dist(xs, { bins: 20 });
    expect(d.mean).toBeCloseTo(50, 5);
    expect(d.pct[3]).toBeCloseTo(50, 5);
    expect(d.pct[0]).toBeCloseTo(5, 5);
    expect(d.pct[6]).toBeCloseTo(95, 5);
    expect(d.sd).toBeCloseTo(28.9, 0);
    const total = d.hist!.n.reduce((a, b) => a + b, 0);
    expect(total).toBeGreaterThan(990);
    expect(total).toBeLessThan(1010);
  });
});

describe("projected 0-100 ratings", () => {
  it("clamps values strictly to [0, 100] and handles non-finite inputs", () => {
    expect(clampRating(-25)).toBe(0);
    expect(clampRating(142.8)).toBe(100);
    expect(clampRating(50)).toBe(50);
    expect(clampRating(Number.NaN)).toBe(50);
  });

  it("anchors team, hitter, and pitcher league averages at ~50", () => {
    const teamAvg = computeTeamRating(720, 720);
    expect(teamAvg.overall).toBe(50);
    expect(teamAvg.runValue).toBe(0);

    const hitterAvg = computeHitterRating({ woba: 0.315, war: 2.0, pa: 600, def: 0, bsr: 0 });
    expect(hitterAvg.overall).toBe(50);
    expect(hitterAvg.offense).toBe(50);
    expect(hitterAvg.fielding).toBe(50);
    expect(hitterAvg.baserunning).toBe(50);

    const pitcherAvg = computePitcherRating({ era: 4.15, fip: 4.15, kPct: 0.225, bbPct: 0.085, war: 1.5, ip: 150 });
    expect(pitcherAvg.overall).toBe(50);
    expect(pitcherAvg.location).toBe(50);
    expect(pitcherAvg.stuff).toBe(50);
    expect(pitcherAvg.pitching).toBe(50);
  });

  it("rates strong hitters, pitchers, and teams above 50 and clamps extremes", () => {
    const strongTeam = computeTeamRating(850, 650);
    expect(strongTeam.overall).toBeGreaterThan(50);
    expect(strongTeam.runValue).toBe(200);

    const starHitter = computeHitterRating({ woba: 0.410, war: 7.5, pa: 650, def: 5, bsr: 3 });
    expect(starHitter.overall).toBeGreaterThan(50);
    expect(starHitter.overall).toBeLessThanOrEqual(100);
    expect(starHitter.offense!).toBeGreaterThan(50);

    const acePitcher = computePitcherRating({ era: 2.65, fip: 2.75, kPct: 0.32, bbPct: 0.05, stuff: 120, war: 6.0, ip: 200 });
    expect(acePitcher.overall).toBeGreaterThan(50);
    expect(acePitcher.overall).toBeLessThanOrEqual(100);
    expect(acePitcher.stuff!).toBeGreaterThan(50);
    expect(acePitcher.location!).toBeGreaterThan(50);
    expect(acePitcher.pitching!).toBeGreaterThan(50);
  });
});

describe("season projection", () => {
  const base = openingDayLeague(rosters as unknown as RosterFile, {
    proj: projFile as unknown as ProjectionFile,
    contracts: contracts as unknown as ContractFile,
    seed: 2027,
  });

  it("is neutral: real two-way usage, honest FA flags, no club treated as human", () => {
    const ohtani = base.players[660271];
    expect(ohtani.twoWay).toBe(true);
    expect(ohtani.pit).toBeDefined();
    expect(base.teams[119].rotation).toContain(660271);
    const hoerner = Object.values(base.players).find((p) => p.name === "Nico Hoerner");
    expect(hoerner?.marketSigned).toBeUndefined();
    expect(Object.values(base.players).some((p) => p.marketSigned)).toBe(true);
    expect(isHuman(base, 147)).toBe(false);
  });

  it("simulates whole seasons, and merged parts equal one combined run", { timeout: 120_000 }, () => {
    const a = emptyRuns();
    const b = emptyRuns();
    const all = emptyRuns();
    for (let i = 0; i < 4; i += 1) {
      const r = simulateOnce(base, 1000 + i);
      const games = r.teams.reduce((s, t) => s + t.w, 0);
      expect(games).toBe(81 * 30);
      expect(r.teams.filter((t) => t.reach === 5)).toHaveLength(1);
      expect(r.teams.filter((t) => t.reach >= 1)).toHaveLength(12);
      addRun(i < 2 ? a : b, r);
      addRun(all, r);
    }
    const merged = mergeRuns([a, b]);
    expect(merged.sims).toBe(4);
    const s1 = summarize(merged, base, { minPa: 1, minOuts: 1 });
    const s2 = summarize(all, base, { minPa: 1, minOuts: 1 });
    expect(s1.teams).toEqual(s2.teams);
    expect(s1.hitters.slice(0, 50)).toEqual(s2.hitters.slice(0, 50));
    const ws = s1.teams.reduce((s, t) => s + t.ws, 0);
    expect(ws).toBeCloseTo(1, 5);
    const playoffs = s1.teams.reduce((s, t) => s + t.playoffs, 0);
    expect(playoffs).toBeCloseTo(12, 5);
    const judge = s1.hitters.find((h) => h.name === "Aaron Judge");
    expect(judge?.team).toBe(147);
    expect(judge!.pa.mean).toBeGreaterThan(400);
    // One league leader per stat and league in every run.
    for (const [k, list] of Object.entries(s1.leaders)) expect(list.reduce((a, x) => a + x.p, 0), k).toBeCloseTo(1, 5);
  });
});
