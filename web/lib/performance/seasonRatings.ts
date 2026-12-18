/**
 * Season-level calibrated SofaScore 0–100 rating aggregation for BOTH teams and
 * individual players (batters + pitchers), anchored to real-world run values
 * AND empirically centered/scaled so:
 *   - League average = 50.0 across every aspect and overall
 *   - +1 SD = 65.0, +2 SD = 80.0, -1 SD = 35.0, -2 SD = 20.0 (clamped [0, 100])
 *   - Raw actualRunValue, expectedRunValue, combinedRunValue, and luckDelta
 *     are preserved untouched so every rating retains direct real-world run bearing.
 */

import {
  clampRating,
  ratingToGrade,
  roundRun,
  type GameRatingsResult,
  type RatingAspectId,
  type RatingGrade,
} from "./ratings";

export interface RatingHistoryPoint {
  /** MLB gamePk for linking directly to /games/[gamePk]. */
  g: number;
  /** Official game date YYYY-MM-DD. */
  d: string;
  /** Single-game 0–100 rating. */
  s: number;
  /** Rolling 10-game smoothed 0–100 rating up to this game. */
  r: number;
}

export interface SeasonTeamRatingSummary {
  teamId: number;
  teamAbbrev: string;
  teamName: string;
  games: number;
  wins: number;
  losses: number;
  overallScore: number;
  overallGrade: RatingGrade;
  actualScore: number;
  expectedScore: number;
  /** Runs per game above league average (actual / expected / combined). */
  actualRunValuePerGame: number;
  expectedRunValuePerGame: number;
  combinedRunValuePerGame: number;
  /** Total season runs above average. */
  totalRunValue: number;
  luckDeltaPerGame: number;
  aspects: Record<RatingAspectId, number>;
  recentForm: number[];
  gameHistory: RatingHistoryPoint[];
  rolling5: number;
  rolling10: number;
  rolling20: number;
}

export interface SeasonPlayerRatingSummary {
  playerId: number;
  playerName: string;
  teamId: number;
  teamAbbrev: string;
  role: "batter" | "pitcher" | "two-way";
  games: number;
  plateAppearances: number;
  battersFaced: number;
  pitchesThrown: number;
  overallScore: number;
  overallGrade: RatingGrade;
  actualScore: number;
  expectedScore: number;
  /** Total season runs above league average. */
  actualRunValue: number;
  expectedRunValue: number;
  combinedRunValue: number;
  luckDelta: number;
  /** Per-game average runs above average. */
  runValuePerGame: number;
  aspects: Partial<Record<RatingAspectId, number>>;
  recentForm: number[];
  gameHistory: RatingHistoryPoint[];
  rolling5: number;
  rolling10: number;
}

function mean(vals: number[]): number {
  if (vals.length === 0) return 0;
  let sum = 0;
  for (const v of vals) sum += v;
  return sum / vals.length;
}

function stdDev(vals: number[], avg: number): number {
  if (vals.length < 2) return 1;
  let sumSq = 0;
  for (const v of vals) {
    const d = v - avg;
    sumSq += d * d;
  }
  const sd = Math.sqrt(sumSq / vals.length);
  return sd > 1e-6 ? sd : 1;
}

function zToScore(val: number, avg: number, sd: number, spread = 15): number {
  return clampRating(50 + spread * ((val - avg) / sd));
}

function buildHistorySeries(
  games: ReadonlyArray<{ gamePk: number; gameDate: string }>,
  scores: readonly number[],
  windowSize = 10,
): RatingHistoryPoint[] {
  const out: RatingHistoryPoint[] = [];
  let sum = 0;
  for (let i = 0; i < games.length; i += 1) {
    const s = scores[i] ?? 50;
    sum += s;
    if (i >= windowSize) sum -= scores[i - windowSize] ?? 50;
    const count = Math.min(i + 1, windowSize);
    out.push({
      g: games[i].gamePk,
      d: games[i].gameDate,
      s,
      r: Math.round((sum / count) * 10) / 10,
    });
  }
  return out;
}

interface TeamAcc {
  teamId: number;
  teamAbbrev: string;
  teamName: string;
  wins: number;
  losses: number;
  games: Array<{
    gameDate: string;
    gamePk: number;
    actRv: number;
    expRv: number;
    combRv: number;
    aspectRvs: Record<RatingAspectId, number>;
  }>;
}

interface PlayerAcc {
  playerId: number;
  playerName: string;
  teamId: number;
  teamAbbrev: string;
  pa: number;
  bf: number;
  pitches: number;
  games: Array<{
    gameDate: string;
    gamePk: number;
    actRv: number;
    expRv: number;
    combRv: number;
    off?: number;
    fld?: number;
    bsr?: number;
    loc?: number;
    stf?: number;
    pit?: number;
  }>;
}

const ALL_ASPECTS: readonly RatingAspectId[] = [
  "offense",
  "fielding",
  "baserunning",
  "location",
  "stuff",
  "pitching",
];

/**
 * Aggregate a full season of GameRatingsResult into calibrated 0–100 team &
 * player summaries (centered at 50.0 with empirical SD = 15 pts).
 */
export function buildSeasonCalibratedRatings(
  records: ReadonlyArray<{
    gamePk: number;
    gameDate: string;
    awayRuns: number;
    homeRuns: number;
    ratings: GameRatingsResult;
  }>,
): {
  teams: SeasonTeamRatingSummary[];
  players: SeasonPlayerRatingSummary[];
} {
  const sorted = [...records].sort((a, b) =>
    a.gameDate === b.gameDate ? a.gamePk - b.gamePk : a.gameDate.localeCompare(b.gameDate),
  );

  const teamMap = new Map<number, TeamAcc>();
  const playerMap = new Map<number, PlayerAcc>();

  for (const rec of sorted) {
    const r = rec.ratings;
    const sides = [
      { team: r.awayTeam, won: rec.awayRuns > rec.homeRuns },
      { team: r.homeTeam, won: rec.homeRuns > rec.awayRuns },
    ];
    for (const { team, won } of sides) {
      if (!team.teamId) continue;
      let acc = teamMap.get(team.teamId);
      if (!acc) {
        acc = {
          teamId: team.teamId,
          teamAbbrev: team.teamAbbrev,
          teamName: team.teamName,
          wins: 0,
          losses: 0,
          games: [],
        };
        teamMap.set(team.teamId, acc);
      }
      if (won) acc.wins += 1;
      else acc.losses += 1;
      acc.teamAbbrev = team.teamAbbrev;
      acc.teamName = team.teamName;
      acc.games.push({
        gameDate: rec.gameDate,
        gamePk: rec.gamePk,
        actRv: team.actualRunValue,
        expRv: team.expectedRunValue,
        combRv: team.combinedRunValue,
        aspectRvs: {
          offense: team.aspects.offense.combinedRunValue,
          fielding: team.aspects.fielding.combinedRunValue,
          baserunning: team.aspects.baserunning.combinedRunValue,
          location: team.aspects.location.combinedRunValue,
          stuff: team.aspects.stuff.combinedRunValue,
          pitching: team.aspects.pitching.combinedRunValue,
        },
      });
    }

    for (const p of r.players) {
      if (!p.playerId) continue;
      let acc = playerMap.get(p.playerId);
      if (!acc) {
        acc = {
          playerId: p.playerId,
          playerName: p.playerName,
          teamId: p.teamId,
          teamAbbrev: p.teamAbbrev,
          pa: 0,
          bf: 0,
          pitches: 0,
          games: [],
        };
        playerMap.set(p.playerId, acc);
      }
      if (p.playerName && !p.playerName.startsWith("Player ")) {
        acc.playerName = p.playerName;
      }
      acc.teamId = p.teamId;
      acc.teamAbbrev = p.teamAbbrev;
      acc.pa += p.plateAppearances;
      acc.bf += p.battersFaced;
      acc.pitches += p.pitchesThrown;
      acc.games.push({
        gameDate: rec.gameDate,
        gamePk: rec.gamePk,
        actRv: p.actualRunValue,
        expRv: p.expectedRunValue,
        combRv: p.combinedRunValue,
        off: p.aspects.offense?.combinedRunValue,
        fld: p.aspects.fielding?.combinedRunValue,
        bsr: p.aspects.baserunning?.combinedRunValue,
        loc: p.aspects.location?.combinedRunValue,
        stf: p.aspects.stuff?.combinedRunValue,
        pit: p.aspects.pitching?.combinedRunValue,
      });
    }
  }

  // ── 1. Calibrate Teams ────────────────────────────────────────────────────
  const teamRaw = [...teamMap.values()].map((t) => {
    const n = Math.max(1, t.games.length);
    const actPg = mean(t.games.map((g) => g.actRv));
    const expPg = mean(t.games.map((g) => g.expRv));
    const combPg = mean(t.games.map((g) => g.combRv));
    const aspPg = {} as Record<RatingAspectId, number>;
    for (const a of ALL_ASPECTS) {
      aspPg[a] = mean(t.games.map((g) => g.aspectRvs[a]));
    }
    return { t, n, actPg, expPg, combPg, aspPg, totalRv: combPg * n };
  });

  const tCombMean = mean(teamRaw.map((x) => x.combPg));
  const tCombSd = stdDev(teamRaw.map((x) => x.combPg), tCombMean);
  const tActMean = mean(teamRaw.map((x) => x.actPg));
  const tActSd = stdDev(teamRaw.map((x) => x.actPg), tActMean);
  const tExpMean = mean(teamRaw.map((x) => x.expPg));
  const tExpSd = stdDev(teamRaw.map((x) => x.expPg), tExpMean);

  const tAspStats = {} as Record<RatingAspectId, { m: number; s: number }>;
  for (const a of ALL_ASPECTS) {
    const vals = teamRaw.map((x) => x.aspPg[a]);
    const m = mean(vals);
    tAspStats[a] = { m, s: stdDev(vals, m) };
  }

  // Single-game team SD for rolling form / recent games
  const allTeamGameComb = teamRaw.flatMap((x) => x.t.games.map((g) => g.combRv));
  const tgMean = mean(allTeamGameComb);
  const tgSd = stdDev(allTeamGameComb, tgMean);

  const teams: SeasonTeamRatingSummary[] = teamRaw
    .map((x) => {
      const overallScore = zToScore(x.combPg, tCombMean, tCombSd);
      const aspects = {} as Record<RatingAspectId, number>;
      for (const a of ALL_ASPECTS) {
        aspects[a] = zToScore(x.aspPg[a], tAspStats[a].m, tAspStats[a].s);
      }
      const gameScores = x.t.games.map((g) => zToScore(g.combRv, tgMean, tgSd));
      const roll = (k: number) => {
        const sl = x.t.games.slice(-k);
        const avgRv = mean(sl.map((g) => g.combRv));
        return zToScore(avgRv, tCombMean, tCombSd * Math.sqrt(x.n / Math.max(1, sl.length)) * 0.55 + tCombSd * 0.45);
      };
      return {
        teamId: x.t.teamId,
        teamAbbrev: x.t.teamAbbrev,
        teamName: x.t.teamName,
        games: x.t.games.length,
        wins: x.t.wins,
        losses: x.t.losses,
        overallScore,
        overallGrade: ratingToGrade(overallScore),
        actualScore: zToScore(x.actPg, tActMean, tActSd),
        expectedScore: zToScore(x.expPg, tExpMean, tExpSd),
        actualRunValuePerGame: roundRun(x.actPg - tActMean),
        expectedRunValuePerGame: roundRun(x.expPg - tExpMean),
        combinedRunValuePerGame: roundRun(x.combPg - tCombMean),
        totalRunValue: roundRun((x.combPg - tCombMean) * x.t.games.length),
        luckDeltaPerGame: roundRun((x.actPg - tActMean) - (x.expPg - tExpMean)),
        aspects,
        recentForm: gameScores.slice(-10),
        gameHistory: buildHistorySeries(x.t.games, gameScores, 10),
        rolling5: roll(5),
        rolling10: roll(10),
        rolling20: roll(20),
      };
    })
    .sort((a, b) => b.overallScore - a.overallScore);

  // ── 2. Calibrate Players (separately for batters vs pitchers!) ────────────
  // Filter to meaningful sample sizes so compact JSON stays fast for Netlify
  const batterRaw: Array<{
    p: PlayerAcc;
    actTot: number;
    expTot: number;
    combTot: number;
    off: number;
    fld: number;
    bsr: number;
  }> = [];
  const pitcherRaw: Array<{
    p: PlayerAcc;
    actTot: number;
    expTot: number;
    combTot: number;
    loc: number;
    stf: number;
    pit: number;
  }> = [];

  for (const p of playerMap.values()) {
    const isBat = p.pa >= 40;
    const isPit = p.bf >= 40;
    if (!isBat && !isPit) continue;

    let actTot = 0;
    let expTot = 0;
    let combTot = 0;
    let off = 0;
    let fld = 0;
    let bsr = 0;
    let loc = 0;
    let stf = 0;
    let pit = 0;

    for (const g of p.games) {
      actTot += g.actRv;
      expTot += g.expRv;
      combTot += g.combRv;
      if (g.off != null) off += g.off;
      if (g.fld != null) fld += g.fld;
      if (g.bsr != null) bsr += g.bsr;
      if (g.loc != null) loc += g.loc;
      if (g.stf != null) stf += g.stf;
      if (g.pit != null) pit += g.pit;
    }

    if (isBat && p.pa >= p.bf) {
      batterRaw.push({ p, actTot, expTot, combTot, off, fld, bsr });
    } else if (isPit) {
      pitcherRaw.push({ p, actTot, expTot, combTot, loc, stf, pit });
    } else if (isBat) {
      batterRaw.push({ p, actTot, expTot, combTot, off, fld, bsr });
    }
  }

  const players: SeasonPlayerRatingSummary[] = [];

  // Calibrate batters (per-PA rates centered at 0, scaled so SD = 15 pts around 50)
  if (batterRaw.length > 0) {
    const bCombRate = batterRaw.map((x) => x.combTot / Math.max(1, x.p.pa));
    const bActRate = batterRaw.map((x) => x.actTot / Math.max(1, x.p.pa));
    const bExpRate = batterRaw.map((x) => x.expTot / Math.max(1, x.p.pa));
    const bOffRate = batterRaw.map((x) => x.off / Math.max(1, x.p.pa));
    const bFldRate = batterRaw.map((x) => x.fld / Math.max(1, x.p.games.length));
    const bBsrRate = batterRaw.map((x) => x.bsr / Math.max(1, x.p.games.length));

    const cm = mean(bCombRate), cs = stdDev(bCombRate, cm);
    const am = mean(bActRate), as_ = stdDev(bActRate, am);
    const em = mean(bExpRate), es = stdDev(bExpRate, em);
    const om = mean(bOffRate), os = stdDev(bOffRate, om);
    const fm = mean(bFldRate), fs = stdDev(bFldRate, fm);
    const bm = mean(bBsrRate), bs = stdDev(bBsrRate, bm);

    for (let i = 0; i < batterRaw.length; i += 1) {
      const x = batterRaw[i];
      const overallScore = zToScore(bCombRate[i], cm, cs);
      const actRv = roundRun(x.actTot - am * x.p.pa);
      const expRv = roundRun(x.expTot - em * x.p.pa);
      const combRv = roundRun(x.combTot - cm * x.p.pa);
      const gScores = x.p.games.map((g) => zToScore(g.combRv, cm * 4, cs * 9));
      const roll = (k: number) => {
        const sl = gScores.slice(-k);
        return Math.round(mean(sl) * 10) / 10;
      };
      players.push({
        playerId: x.p.playerId,
        playerName: x.p.playerName,
        teamId: x.p.teamId,
        teamAbbrev: x.p.teamAbbrev,
        role: x.p.bf >= 40 ? "two-way" : "batter",
        games: x.p.games.length,
        plateAppearances: x.p.pa,
        battersFaced: x.p.bf,
        pitchesThrown: x.p.pitches,
        overallScore,
        overallGrade: ratingToGrade(overallScore),
        actualScore: zToScore(bActRate[i], am, as_),
        expectedScore: zToScore(bExpRate[i], em, es),
        actualRunValue: actRv,
        expectedRunValue: expRv,
        combinedRunValue: combRv,
        luckDelta: roundRun(actRv - expRv),
        runValuePerGame: roundRun(combRv / Math.max(1, x.p.games.length)),
        aspects: {
          offense: zToScore(bOffRate[i], om, os),
          fielding: zToScore(bFldRate[i], fm, fs),
          baserunning: zToScore(bBsrRate[i], bm, bs),
        },
        recentForm: gScores.slice(-10),
        gameHistory: buildHistorySeries(x.p.games, gScores, 10),
        rolling5: roll(5),
        rolling10: roll(10),
      });
    }
  }

  // Calibrate pitchers (per-BF rates centered at 0, scaled so SD = 15 pts around 50)
  if (pitcherRaw.length > 0) {
    const pCombRate = pitcherRaw.map((x) => x.combTot / Math.max(1, x.p.bf));
    const pActRate = pitcherRaw.map((x) => x.actTot / Math.max(1, x.p.bf));
    const pExpRate = pitcherRaw.map((x) => x.expTot / Math.max(1, x.p.bf));
    const pLocRate = pitcherRaw.map((x) => x.loc / Math.max(1, x.p.pitches));
    const pStfRate = pitcherRaw.map((x) => x.stf / Math.max(1, x.p.pitches));
    const pPitRate = pitcherRaw.map((x) => x.pit / Math.max(1, x.p.bf));

    const cm = mean(pCombRate), cs = stdDev(pCombRate, cm);
    const am = mean(pActRate), as_ = stdDev(pActRate, am);
    const em = mean(pExpRate), es = stdDev(pExpRate, em);
    const lm = mean(pLocRate), ls = stdDev(pLocRate, lm);
    const sm = mean(pStfRate), ss = stdDev(pStfRate, sm);
    const pm = mean(pPitRate), ps = stdDev(pPitRate, pm);

    for (let i = 0; i < pitcherRaw.length; i += 1) {
      const x = pitcherRaw[i];
      const overallScore = zToScore(pCombRate[i], cm, cs);
      const actRv = roundRun(x.actTot - am * x.p.bf);
      const expRv = roundRun(x.expTot - em * x.p.bf);
      const combRv = roundRun(x.combTot - cm * x.p.bf);
      const gScores = x.p.games.map((g) => zToScore(g.combRv, cm * 12, cs * 28));
      const roll = (k: number) => {
        const sl = gScores.slice(-k);
        return Math.round(mean(sl) * 10) / 10;
      };
      players.push({
        playerId: x.p.playerId,
        playerName: x.p.playerName,
        teamId: x.p.teamId,
        teamAbbrev: x.p.teamAbbrev,
        role: x.p.pa >= 40 ? "two-way" : "pitcher",
        games: x.p.games.length,
        plateAppearances: x.p.pa,
        battersFaced: x.p.bf,
        pitchesThrown: x.p.pitches,
        overallScore,
        overallGrade: ratingToGrade(overallScore),
        actualScore: zToScore(pActRate[i], am, as_),
        expectedScore: zToScore(pExpRate[i], em, es),
        actualRunValue: actRv,
        expectedRunValue: expRv,
        combinedRunValue: combRv,
        luckDelta: roundRun(actRv - expRv),
        runValuePerGame: roundRun(combRv / Math.max(1, x.p.games.length)),
        aspects: {
          location: zToScore(pLocRate[i], lm, ls),
          stuff: zToScore(pStfRate[i], sm, ss),
          pitching: zToScore(pPitRate[i], pm, ps),
        },
        recentForm: gScores.slice(-10),
        gameHistory: buildHistorySeries(x.p.games, gScores, 10),
        rolling5: roll(5),
        rolling10: roll(10),
      });
    }
  }

  players.sort((a, b) => b.overallScore - a.overallScore);
  return { teams, players };
}
