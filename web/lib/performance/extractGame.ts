/**
 * Extract TeamGameRawMetrics and GamePerformanceRecord directly from an MLB
 * Stats API v1.1 live feed JSON (either from local cache or live API fetch).
 */

import { extractGameRatingsFromRawFeed } from "./ratings";
import { buildGamePerformanceRecord, buildTeamGamePerformance } from "./scoring";
import type { GamePerformanceRecord, TeamGameRawMetrics } from "./types";

interface SideAccum {
  runs: number;
  hits: number;
  singles: number;
  doubles: number;
  triples: number;
  homeRuns: number;
  walks: number;
  hbp: number;
  strikeouts: number;
  pa: number;
  ab: number;

  // Discipline & Contact (batting)
  outOfZonePitches: number;
  chases: number;
  swings: number;
  whiffs: number;
  trackedBip: number;
  hardHits: number;
  barrels: number;
  trackedPitches: number;

  // Defense (fielding when this team is on defense)
  errors: number;
  doublePlays: number;
  defBip: number;
  defBipOuts: number;

  // Baserunning
  stolenBases: number;
  caughtStealing: number;

  // Clutch
  rispHits: number;
  rispAtBats: number;
  lateRunsFor: number;
  lateRunsAgainst: number;
}

function emptySide(): SideAccum {
  return {
    runs: 0,
    hits: 0,
    singles: 0,
    doubles: 0,
    triples: 0,
    homeRuns: 0,
    walks: 0,
    hbp: 0,
    strikeouts: 0,
    pa: 0,
    ab: 0,
    outOfZonePitches: 0,
    chases: 0,
    swings: 0,
    whiffs: 0,
    trackedBip: 0,
    hardHits: 0,
    barrels: 0,
    trackedPitches: 0,
    errors: 0,
    doublePlays: 0,
    defBip: 0,
    defBipOuts: 0,
    stolenBases: 0,
    caughtStealing: 0,
    rispHits: 0,
    rispAtBats: 0,
    lateRunsFor: 0,
    lateRunsAgainst: 0,
  };
}

const SWING_CODES = new Set(["S", "F", "T", "X", "D", "E", "W", "M", "L", "Q", "R"]);
const WHIFF_CODES = new Set(["S", "T", "W", "M", "Q"]);

function isBarrel(ev: number, la: number): boolean {
  if (ev < 98) return false;
  const minLa = Math.max(8, 26 - (ev - 98) * 1.5);
  const maxLa = Math.min(50, 30 + (ev - 98) * 1.5);
  return la >= minLa && la <= maxLa;
}

function computeWoba(s: SideAccum): number {
  const denom = s.pa;
  if (denom <= 0) return 0.312;
  const num =
    0.69 * s.walks +
    0.72 * s.hbp +
    0.88 * s.singles +
    1.24 * s.doubles +
    1.56 * s.triples +
    2.0 * s.homeRuns;
  return Math.round((num / denom) * 1000) / 1000;
}

function toRawMetrics(off: SideAccum, opp: SideAccum): TeamGameRawMetrics {
  const oppPa = opp.pa;
  const pitchingKMinusBb = oppPa > 0 ? (opp.strikeouts - opp.walks) / oppPa : 0.14;
  const chaseRate = off.outOfZonePitches >= 5 ? off.chases / off.outOfZonePitches : null;
  const whiffRate = off.swings >= 5 ? off.whiffs / off.swings : null;
  const hardHitRate = off.trackedBip >= 3 ? off.hardHits / off.trackedBip : null;
  const barrelRate = off.trackedBip >= 3 ? off.barrels / off.trackedBip : null;
  const bipOutsRate = off.defBip >= 5 ? off.defBipOuts / off.defBip : null;
  const rispAvg = off.rispAtBats > 0 ? off.rispHits / off.rispAtBats : null;

  return {
    runs: off.runs,
    hits: off.hits,
    xbh: off.doubles + off.triples + off.homeRuns,
    homeRuns: off.homeRuns,
    walks: off.walks,
    strikeouts: off.strikeouts,
    pa: off.pa,
    woba: computeWoba(off),

    runsAllowed: opp.runs,
    oppHits: opp.hits,
    oppHomeRuns: opp.homeRuns,
    oppWalks: opp.walks,
    oppStrikeouts: opp.strikeouts,
    oppPa,
    pitchingKMinusBb,

    chaseRate,
    whiffRate,
    hardHitRate,
    barrelRate,
    trackedPitches: off.trackedPitches,
    trackedBip: off.trackedBip,

    errors: off.errors,
    doublePlays: off.doublePlays,
    bipOutsRate,

    stolenBases: off.stolenBases,
    caughtStealing: off.caughtStealing,
    netBaserunning: off.stolenBases * 0.65 - off.caughtStealing * 1.15,

    rispHits: off.rispHits,
    rispAtBats: off.rispAtBats,
    rispAvg,
    lateRunDiff: off.lateRunsFor - off.lateRunsAgainst,
  };
}

export function extractGamePerformanceFromRawFeed(feed: any): GamePerformanceRecord | null {
  const gameData = feed?.gameData;
  const liveData = feed?.liveData;
  const allPlays = liveData?.plays?.allPlays;
  if (!gameData || !Array.isArray(allPlays) || allPlays.length === 0) {
    return null;
  }

  const abstractState = gameData?.status?.abstractGameState;
  if (abstractState && abstractState !== "Final") {
    return null;
  }

  const gamePk = Number(feed.gamePk ?? gameData?.game?.pk ?? 0);
  const gameDate = String(gameData?.datetime?.officialDate ?? "");
  const season = Number(gameData?.game?.season ?? (gameDate ? Number(gameDate.slice(0, 4)) : 0));
  if (!gamePk || !gameDate || !season) return null;

  const awayTeam = gameData?.teams?.away ?? {};
  const homeTeam = gameData?.teams?.home ?? {};
  const venueName = gameData?.venue?.name ?? null;

  const away = emptySide();
  const home = emptySide();

  // Pull authoritative team totals from boxscore where available
  const boxTeams = liveData?.boxscore?.teams;
  const boxAwayBat = boxTeams?.away?.teamStats?.batting ?? {};
  const boxHomeBat = boxTeams?.home?.teamStats?.batting ?? {};
  const boxAwayFld = boxTeams?.away?.teamStats?.fielding ?? {};
  const boxHomeFld = boxTeams?.home?.teamStats?.fielding ?? {};

  away.errors = Number(boxAwayFld.errors ?? 0);
  home.errors = Number(boxHomeFld.errors ?? 0);
  away.stolenBases = Number(boxAwayBat.stolenBases ?? 0);
  away.caughtStealing = Number(boxAwayBat.caughtStealing ?? 0);
  home.stolenBases = Number(boxHomeBat.stolenBases ?? 0);
  home.caughtStealing = Number(boxHomeBat.caughtStealing ?? 0);

  let prevLeader = 0; // -1 away, 0 tie, 1 home
  let leadChanges = 0;
  let maxInning = 9;
  let lateRunsTotal = 0;
  let prevAwayScore = 0;
  let prevHomeScore = 0;

  for (const play of allPlays) {
    const about = play?.about ?? {};
    const result = play?.result ?? {};
    const inning = Number(about.inning ?? 1);
    if (inning > maxInning) maxInning = inning;
    const isTop = about.halfInning === "top" || about.isTopInning === true;
    const off = isTop ? away : home;
    const def = isTop ? home : away;

    const eventType = String(result.eventType ?? "").toLowerCase();
    const awayScoreAfter = Number(result.awayScore ?? prevAwayScore);
    const homeScoreAfter = Number(result.homeScore ?? prevHomeScore);
    const awayDelta = Math.max(0, awayScoreAfter - prevAwayScore);
    const homeDelta = Math.max(0, homeScoreAfter - prevHomeScore);

    if (inning >= 7 && (awayDelta > 0 || homeDelta > 0)) {
      away.lateRunsFor += awayDelta;
      home.lateRunsAgainst += awayDelta;
      home.lateRunsFor += homeDelta;
      away.lateRunsAgainst += homeDelta;
      lateRunsTotal += awayDelta + homeDelta;
    }

    const leader = awayScoreAfter > homeScoreAfter ? -1 : homeScoreAfter > awayScoreAfter ? 1 : 0;
    if (leader !== 0 && prevLeader !== 0 && leader !== prevLeader) {
      leadChanges += 1;
    }
    if (leader !== 0) prevLeader = leader;
    prevAwayScore = awayScoreAfter;
    prevHomeScore = homeScoreAfter;

    // Determine if runners were in scoring position BEFORE this PA
    const runners = Array.isArray(play?.runners) ? play.runners : [];
    const hadRisp = runners.some((r: { movement?: { originBase?: string | null } }) => {
      const origin = r?.movement?.originBase;
      return origin === "2B" || origin === "3B";
    });

    if (eventType) {
      const isWalk = eventType === "walk" || eventType === "intent_walk";
      const isHbp = eventType === "hit_by_pitch";
      const isSac = eventType === "sac_fly" || eventType === "sac_bunt" || eventType === "sac_fly_double_play";
      const isSingle = eventType === "single";
      const isDouble = eventType === "double";
      const isTriple = eventType === "triple";
      const isHr = eventType === "home_run";
      const isHit = isSingle || isDouble || isTriple || isHr;
      const isK = eventType === "strikeout" || eventType === "strikeout_double_play";
      const isDp = eventType.includes("double_play") || eventType === "grounded_into_double_play";
      const isOut =
        isK ||
        eventType.includes("out") ||
        isDp ||
        eventType === "fielders_choice" ||
        eventType === "fielders_choice_out" ||
        eventType === "field_error";

      if (isHit || isWalk || isHbp || isSac || isOut) {
        off.pa += 1;
        if (!isWalk && !isHbp && !isSac) {
          off.ab += 1;
          if (hadRisp) off.rispAtBats += 1;
        }
        if (isSingle) off.singles += 1;
        if (isDouble) off.doubles += 1;
        if (isTriple) off.triples += 1;
        if (isHr) off.homeRuns += 1;
        if (isHit) {
          off.hits += 1;
          if (hadRisp) off.rispHits += 1;
        }
        if (isWalk) off.walks += 1;
        if (isHbp) off.hbp += 1;
        if (isK) off.strikeouts += 1;
        if (isDp) def.doublePlays += 1;

        // Ball-in-play defense conversion (excluding HRs, Ks, walks, HBP)
        const isBip = (isHit && !isHr) || (isOut && !isK);
        if (isBip) {
          def.defBip += 1;
          if (isOut && eventType !== "field_error") {
            def.defBipOuts += 1;
          }
        }
      }
    }

    // Pitch-level discipline & Statcast contact quality
    const playEvents = Array.isArray(play?.playEvents) ? play.playEvents : [];
    for (const ev of playEvents) {
      if (!ev?.isPitch) continue;
      off.trackedPitches += 1;
      const code = String(ev?.details?.code ?? "");
      const zone = Number(ev?.pitchData?.zone ?? 0);
      const isSwing = SWING_CODES.has(code);
      const isWhiff = WHIFF_CODES.has(code);

      if (zone >= 11 && zone <= 14) {
        off.outOfZonePitches += 1;
        if (isSwing) off.chases += 1;
      }
      if (isSwing) {
        off.swings += 1;
        if (isWhiff) off.whiffs += 1;
      }

      const hitData = ev?.hitData;
      if (hitData && typeof hitData.launchSpeed === "number") {
        off.trackedBip += 1;
        if (hitData.launchSpeed >= 95) off.hardHits += 1;
        if (
          typeof hitData.launchAngle === "number" &&
          isBarrel(hitData.launchSpeed, hitData.launchAngle)
        ) {
          off.barrels += 1;
        }
      }
    }
  }

  // Authoritative final runs from linescore (fallback to play-by-play score)
  const lsTeams = liveData?.linescore?.teams;
  away.runs = Number(lsTeams?.away?.runs ?? prevAwayScore);
  home.runs = Number(lsTeams?.home?.runs ?? prevHomeScore);

  const awayRaw = toRawMetrics(away, home);
  const homeRaw = toRawMetrics(home, away);

  const awayPerf = buildTeamGamePerformance({
    gamePk,
    gameDate,
    season,
    teamId: Number(awayTeam.id ?? 0),
    teamAbbrev: String(awayTeam.abbreviation ?? "AWY"),
    teamName: String(awayTeam.name ?? "Away"),
    opponentId: Number(homeTeam.id ?? 0),
    opponentAbbrev: String(homeTeam.abbreviation ?? "HME"),
    isHome: false,
    raw: awayRaw,
  });

  const homePerf = buildTeamGamePerformance({
    gamePk,
    gameDate,
    season,
    teamId: Number(homeTeam.id ?? 0),
    teamAbbrev: String(homeTeam.abbreviation ?? "HME"),
    teamName: String(homeTeam.name ?? "Home"),
    opponentId: Number(awayTeam.id ?? 0),
    opponentAbbrev: String(awayTeam.abbreviation ?? "AWY"),
    isHome: true,
    raw: homeRaw,
  });

  const record = buildGamePerformanceRecord({
    gamePk,
    gameDate,
    season,
    venueName,
    away: awayPerf,
    home: homePerf,
    leadChanges,
    inningsPlayed: maxInning,
    lateRunsTotal,
  });

  const ratings = extractGameRatingsFromRawFeed(feed);
  if (ratings) {
    record.awayRating = ratings.awayTeam;
    record.homeRating = ratings.homeTeam;
  }

  return record;
}
