import path from "node:path";

import { readDataJson } from "@/lib/dataFile";
import type {
  CompactGamePerformanceEntry,
  SeasonPerformanceReport,
} from "@/lib/performance/types";

import { getCatalogDocuments } from "./catalog";
import type { SearchDocument } from "./types";

const INDEX_SEASONS = [2026, 2025] as const;

let cachedStaticDocs: SearchDocument[] | null = null;
let cachedLiveDocs: SearchDocument[] = [];
let cachedLiveAt = 0;
let cachedLiveGames = 0;
const LIVE_TTL_MS = 30_000;

interface CalibratedTeamItem {
  teamId: number;
  teamAbbrev: string;
  teamName: string;
  wins: number;
  losses: number;
  overallScore: number;
  overallGrade: string;
  totalRunValue: number;
  aspects: {
    offense: number;
    pitching: number;
    location: number;
    stuff: number;
  };
}

interface CalibratedPlayerItem {
  playerId: number;
  playerName: string;
  teamId: number;
  teamAbbrev: string;
  role: "batter" | "pitcher" | "two-way";
  games: number;
  overallScore: number;
  combinedRunValue: number;
}

interface CompactIndexedPlay {
  g: number;
  d: string;
  a: string;
  h: string;
  i: number;
  hf: "T" | "B";
  e: string;
  ev: string;
  b: string;
  bid: number;
  p: string;
  t: string;
  o: string;
  desc: string;
  fl: number;
}

interface SeasonCalibratedFile {
  teams: CalibratedTeamItem[];
  players: CalibratedPlayerItem[];
}

function buildStaticDocuments(): SearchDocument[] {
  if (cachedStaticDocs) return cachedStaticDocs;
  const docs: SearchDocument[] = [...getCatalogDocuments()];
  const perfRoot = path.join(process.cwd(), "data", "performance");

  for (const season of INDEX_SEASONS) {
    const dir = path.join(perfRoot, String(season));
    const report = readDataJson<SeasonPerformanceReport>(path.join(dir, "summary.json"));
    const games = readDataJson<CompactGamePerformanceEntry[]>(path.join(dir, "games.json")) ?? [];
    const calibrated = readDataJson<SeasonCalibratedFile>(path.join(dir, "ratings.json"));

    if (calibrated?.teams?.length) {
      for (const t of calibrated.teams) {
        const snippet = `${season} · ${t.wins}-${t.losses} · Rating ${t.overallScore.toFixed(1)} (OFF ${t.aspects.offense.toFixed(1)}, PIT ${t.aspects.pitching.toFixed(1)}, LOC ${t.aspects.location.toFixed(1)}, STF ${t.aspects.stuff.toFixed(1)}) · ${t.totalRunValue >= 0 ? "+" : ""}${t.totalRunValue.toFixed(1)} R`;
        docs.push({
          id: `team-${season}-${t.teamId}`,
          kind: "team",
          title: t.teamName,
          subtitle: `Team · ${t.teamAbbrev} · ${season}`,
          snippet,
          href: `/performance?season=${season}`,
          season,
          teamAbbrev: t.teamAbbrev,
          teamId: t.teamId,
          rating: t.overallScore,
          tags: [t.teamAbbrev.toLowerCase(), "team", String(season), t.overallGrade.toLowerCase()],
          searchText: `${t.teamName} ${t.teamAbbrev} ${snippet}`.toLowerCase(),
        });
      }
    } else if (report?.teams?.length) {
      for (const t of report.teams) {
        const snippet = `${season} · ${t.wins}-${t.losses} · Grade ${t.overallGrade} (${t.avgOverall.toFixed(1)})`;
        docs.push({
          id: `team-${season}-${t.teamId}`,
          kind: "team",
          title: t.teamName,
          subtitle: `Team · ${t.teamAbbrev} · ${season}`,
          snippet,
          href: `/performance?season=${season}`,
          season,
          teamAbbrev: t.teamAbbrev,
          teamId: t.teamId,
          rating: t.avgOverall,
          tags: [t.teamAbbrev.toLowerCase(), "team", String(season)],
          searchText: `${t.teamName} ${t.teamAbbrev} ${snippet}`.toLowerCase(),
        });
      }
    }

    if (calibrated?.players?.length) {
      for (const p of calibrated.players) {
        const roleLabel =
          p.role === "two-way" ? "Two-Way" : p.role === "pitcher" ? "Pitcher" : "Hitter";
        const snippet = `${season} · ${p.teamAbbrev} · ${roleLabel} · Rating ${p.overallScore.toFixed(1)} (${p.combinedRunValue >= 0 ? "+" : ""}${p.combinedRunValue.toFixed(1)} R) · ${p.games} G`;
        docs.push({
          id: `player-${season}-${p.playerId}`,
          kind: "player",
          title: p.playerName,
          subtitle: `${roleLabel} · ${p.teamAbbrev} · ${season}`,
          snippet,
          href: `/players/${p.playerId}`,
          season,
          playerId: p.playerId,
          teamAbbrev: p.teamAbbrev,
          teamId: p.teamId,
          rating: p.overallScore,
          tags: [p.teamAbbrev.toLowerCase(), roleLabel.toLowerCase(), String(season)],
          searchText: `${p.playerName} ${p.teamAbbrev} ${roleLabel} ${snippet}`.toLowerCase(),
        });
      }
    }

    // Index historical notable plays (walk-offs, grand slams, HRs, bases-loaded, extra innings, etc.)
    const plays = readDataJson<CompactIndexedPlay[]>(
      path.join(process.cwd(), "data", "search", `plays-${season}.json`),
    ) ?? [];
    for (let pi = 0; pi < plays.length; pi += 1) {
      const p = plays[pi];
      const isWalkOff = (p.fl & 1) !== 0;
      const isGrandSlam = (p.fl & 2) !== 0;
      const basesLoaded = (p.fl & 4) !== 0;
      const risp = (p.fl & 8) !== 0;
      const twoOuts = (p.fl & 16) !== 0;
      const extraInnings = (p.fl & 32) !== 0;
      const halfWord = p.hf === "T" ? "Top" : "Bot";
      const halfFull = p.hf === "T" ? "top" : "bottom";
      const tags = [p.t.toLowerCase(), p.o.toLowerCase(), p.e, String(season)];
      if (isWalkOff) tags.push("walk-off", "walkoff");
      if (isGrandSlam) tags.push("grand slam");
      if (basesLoaded) tags.push("bases loaded");
      if (risp) tags.push("risp");
      if (twoOuts) tags.push("two outs");
      if (extraInnings) tags.push("extra innings");
      const labelPrefix = isWalkOff ? "Walk-off " : isGrandSlam ? "Grand Slam " : "";
      docs.push({
        id: `hist-play-${p.g}-${pi}`,
        kind: "play",
        title: `${labelPrefix}${p.ev} — ${p.b || p.t}`,
        subtitle: `${halfWord} ${p.i} · ${p.a} @ ${p.h} · ${p.d}`,
        snippet: p.desc,
        href: `/games/${p.g}`,
        season,
        date: p.d,
        gamePk: p.g,
        teamAbbrev: p.t,
        opponentAbbrev: p.o,
        awayAbbrev: p.a,
        homeAbbrev: p.h,
        playerId: p.bid || undefined,
        batterName: p.b,
        pitcherName: p.p,
        eventType: p.e,
        inning: p.i,
        halfInning: halfFull,
        rating: isWalkOff ? 95 : isGrandSlam ? 92 : p.e === "home_run" ? 78 : 60,
        tags,
        searchText: `${labelPrefix}${p.ev} ${p.desc} ${p.b} ${p.p} ${p.a} ${p.h} ${halfWord} ${halfFull} ${p.i} ${tags.join(" ")}`.toLowerCase(),
      });
    }

    // Index games (most recent / notable games stay crisp & fast)
    for (const g of games) {
      const title = `${g.awayAbbrev} ${g.awayRuns} @ ${g.homeAbbrev} ${g.homeRuns}`;
      const awayScore = g.awayRating?.overallScore ?? g.awayOverall;
      const homeScore = g.homeRating?.overallScore ?? g.homeOverall;
      const winnerAbbrev = g.awayRuns > g.homeRuns ? g.awayAbbrev : g.homeRuns > g.awayRuns ? g.homeAbbrev : undefined;
      const loserAbbrev = g.awayRuns > g.homeRuns ? g.homeAbbrev : g.homeRuns > g.awayRuns ? g.awayAbbrev : undefined;
      const snippet = `${g.gameDate} · ${g.awayAbbrev} ${awayScore.toFixed(1)} vs ${g.homeAbbrev} ${homeScore.toFixed(1)} · Comp ${g.competitiveness.toFixed(0)}`;
      docs.push({
        id: `game-${g.gamePk}`,
        kind: "game",
        title,
        subtitle: `Game · ${g.gameDate}`,
        snippet,
        href: `/games/${g.gamePk}`,
        season,
        date: g.gameDate,
        gamePk: g.gamePk,
        teamAbbrev: g.homeAbbrev,
        opponentAbbrev: g.awayAbbrev,
        awayAbbrev: g.awayAbbrev,
        homeAbbrev: g.homeAbbrev,
        winnerAbbrev,
        loserAbbrev,
        rating: Math.max(awayScore, homeScore),
        tags: [g.awayAbbrev.toLowerCase(), g.homeAbbrev.toLowerCase(), "game", String(season), g.gameDate],
        searchText: `${title} ${snippet} ${g.awayAbbrev} ${g.homeAbbrev} ${g.gameDate}`.toLowerCase(),
      });
    }
  }

  cachedStaticDocs = docs;
  return docs;
}

interface ScheduleGame {
  gamePk: number;
  gameDate?: string;
  officialDate?: string;
  status?: { abstractGameState?: string; detailedState?: string };
  teams?: {
    away?: { team?: { id?: number; name?: string; abbreviation?: string }; score?: number };
    home?: { team?: { id?: number; name?: string; abbreviation?: string }; score?: number };
  };
}

/**
 * Fetch realtime MLB games & play-by-play events for today's slate (30s TTL cache).
 */
export async function loadRealtimePlayDocuments(): Promise<{
  docs: SearchDocument[];
  gamesSearched: number;
}> {
  if (Date.now() - cachedLiveAt < LIVE_TTL_MS && cachedLiveDocs.length > 0) {
    return { docs: cachedLiveDocs, gamesSearched: cachedLiveGames };
  }

  try {
    const today = new Date().toISOString().slice(0, 10);
    const schedRes = await fetch(
      `https://statsapi.mlb.com/api/v1/schedule?sportId=1&date=${today}&hydrate=team`,
      { next: { revalidate: 30 } },
    );
    if (!schedRes.ok) return { docs: cachedLiveDocs, gamesSearched: 0 };
    const schedJson = (await schedRes.json()) as {
      dates?: Array<{ games?: ScheduleGame[] }>;
    };
    const todayGames = schedJson.dates?.[0]?.games ?? [];
    const activeGames = todayGames.filter((g) => {
      const s = g.status?.abstractGameState;
      return s === "Live" || s === "Final";
    });

    const liveDocs: SearchDocument[] = [];
    const slice = activeGames.slice(0, 10);

    await Promise.all(
      slice.map(async (g) => {
        const awayAbbrev = g.teams?.away?.team?.abbreviation ?? "AWY";
        const homeAbbrev = g.teams?.home?.team?.abbreviation ?? "HME";
        const awayRuns = g.teams?.away?.score ?? 0;
        const homeRuns = g.teams?.home?.score ?? 0;
        const isLive = g.status?.abstractGameState === "Live";
        const gameDate = g.officialDate ?? today;

        liveDocs.push({
          id: `live-game-${g.gamePk}`,
          kind: "game",
          title: `${awayAbbrev} ${awayRuns} @ ${homeAbbrev} ${homeRuns}`,
          subtitle: `${isLive ? "LIVE" : "Final"} · ${g.status?.detailedState ?? gameDate}`,
          snippet: `${g.teams?.away?.team?.name ?? awayAbbrev} at ${g.teams?.home?.team?.name ?? homeAbbrev}`,
          href: isLive ? `/live/${g.gamePk}` : `/games/${g.gamePk}`,
          date: gameDate,
          gamePk: g.gamePk,
          teamAbbrev: homeAbbrev,
          opponentAbbrev: awayAbbrev,
          isLive,
          tags: [awayAbbrev.toLowerCase(), homeAbbrev.toLowerCase(), isLive ? "live" : "final", "today"],
          searchText: `${awayAbbrev} ${homeAbbrev} ${g.teams?.away?.team?.name ?? ""} ${g.teams?.home?.team?.name ?? ""} ${isLive ? "live" : "final"} today`.toLowerCase(),
        });

        try {
          const feedRes = await fetch(
            `https://statsapi.mlb.com/api/v1.1/game/${g.gamePk}/feed/live`,
            { next: { revalidate: 20 } },
          );
          if (!feedRes.ok) return;
          const feed = (await feedRes.json()) as {
            liveData?: {
              plays?: {
                allPlays?: Array<{
                  about?: { inning?: number; halfInning?: string; atBatIndex?: number };
                  result?: { eventType?: string; event?: string; description?: string };
                  matchup?: {
                    batter?: { id?: number; fullName?: string };
                    pitcher?: { id?: number; fullName?: string };
                  };
                  runners?: Array<{ movement?: { originBase?: string | null } }>;
                }>;
              };
            };
          };
          const plays = feed.liveData?.plays?.allPlays ?? [];
          for (const p of plays.slice(-45)) {
            const desc = p.result?.description ?? "";
            if (!desc) continue;
            const inning = Number(p.about?.inning ?? 1);
            const half = p.about?.halfInning === "top" ? "Top" : "Bot";
            const batTeam = p.about?.halfInning === "top" ? awayAbbrev : homeAbbrev;
            const fldTeam = p.about?.halfInning === "top" ? homeAbbrev : awayAbbrev;
            const eventType = String(p.result?.eventType ?? "").toLowerCase();
            const runners = p.runners ?? [];
            const origins = new Set(runners.map((r) => r.movement?.originBase).filter(Boolean));
            const basesLoaded = origins.has("1B") && origins.has("2B") && origins.has("3B");
            const situ = basesLoaded ? " bases loaded" : origins.has("2B") || origins.has("3B") ? " risp" : "";
            const batterName = p.matchup?.batter?.fullName ?? "";
            const pitcherName = p.matchup?.pitcher?.fullName ?? "";

            liveDocs.push({
              id: `play-${g.gamePk}-${p.about?.atBatIndex ?? inning}`,
              kind: "play",
              title: `${p.result?.event ?? eventType} — ${batterName || batTeam}`,
              subtitle: `${isLive ? "LIVE · " : ""}${half} ${inning} · ${awayAbbrev} @ ${homeAbbrev}`,
              snippet: desc,
              href: isLive ? `/live/${g.gamePk}` : `/games/${g.gamePk}`,
              date: gameDate,
              gamePk: g.gamePk,
              teamAbbrev: batTeam,
              opponentAbbrev: fldTeam,
              awayAbbrev,
              homeAbbrev,
              playerId: p.matchup?.batter?.id,
              batterName,
              pitcherName,
              eventType,
              inning,
              halfInning: p.about?.halfInning === "top" ? "top" : "bottom",
              isLive,
              tags: [
                batTeam.toLowerCase(),
                fldTeam.toLowerCase(),
                eventType,
                isLive ? "live" : "final",
                ...(basesLoaded ? ["bases loaded"] : []),
              ],
              searchText: `${desc} ${p.result?.event ?? ""} ${batterName} ${pitcherName} ${awayAbbrev} ${homeAbbrev} ${half} ${inning}${situ} ${isLive ? "live" : ""}`.toLowerCase(),
            });
          }
        } catch {
          // Skip individual feed failure
        }
      }),
    );

    cachedLiveDocs = liveDocs;
    cachedLiveGames = slice.length;
    cachedLiveAt = Date.now();
    return { docs: liveDocs, gamesSearched: slice.length };
  } catch {
    return { docs: cachedLiveDocs, gamesSearched: 0 };
  }
}

export async function getSearchCorpus(includeLive: boolean): Promise<{
  docs: SearchDocument[];
  liveGamesSearched: number;
}> {
  const staticDocs = buildStaticDocuments();
  if (!includeLive) {
    return { docs: staticDocs, liveGamesSearched: 0 };
  }
  const live = await loadRealtimePlayDocuments();
  return {
    docs: [...live.docs, ...staticDocs],
    liveGamesSearched: live.gamesSearched,
  };
}
