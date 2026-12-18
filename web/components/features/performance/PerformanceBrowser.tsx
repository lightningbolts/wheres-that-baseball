"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

import { AppNav } from "@/components/features/AppNav";
import { SeasonSelector } from "@/components/features/SeasonSelector";
import { gradeBadgeClass } from "@/components/features/performance/GamePerformancePanel";
import { Skeleton } from "@/components/ui/Skeleton";
import { TeamLogo } from "@/components/ui/TeamLogo";
import { Tooltip } from "@/components/ui/Tooltip";
import type { RatingAspectId } from "@/lib/performance/ratings";
import type {
  SeasonPlayerRatingSummary,
  SeasonTeamRatingSummary,
} from "@/lib/performance/seasonRatings";
import type {
  CompactGamePerformanceEntry,
  SeasonPerformanceReport,
} from "@/lib/performance/types";
import { DEFAULT_SEASON, parseSeason } from "@/lib/seasons";
import { cn } from "@/lib/utils";

type ViewTab = "teams" | "hitters" | "pitchers" | "games";
type RollingWindow = "season" | "20" | "10" | "5";
type TeamSortKey =
  | "overallScore"
  | "actualScore"
  | "expectedScore"
  | "luckDeltaPerGame"
  | "totalRunValue"
  | RatingAspectId;
type PlayerSortKey =
  | "overallScore"
  | "actualScore"
  | "expectedScore"
  | "luckDelta"
  | "combinedRunValue"
  | "rolling10"
  | "rolling5"
  | RatingAspectId;
type GameTab = "top" | "bottom" | "competitive";

function fmtSigned(v: number, digits = 2): string {
  const s = Math.abs(v).toFixed(digits);
  return v > 0 ? `+${s}` : v < 0 ? `-${s}` : s;
}

function scoreColor(score: number): string {
  if (score >= 75) return "font-semibold text-emerald-800 dark:text-emerald-400";
  if (score >= 60) return "font-medium text-sky-800 dark:text-sky-400";
  if (score >= 45) return "text-foreground";
  if (score >= 30) return "font-medium text-amber-800 dark:text-amber-400";
  return "font-semibold text-rose-800 dark:text-rose-400";
}

function barColor(score: number): string {
  if (score >= 75) return "bg-emerald-600 dark:bg-emerald-500";
  if (score >= 60) return "bg-sky-600 dark:bg-sky-500";
  if (score >= 45) return "bg-zinc-500 dark:bg-zinc-400";
  if (score >= 30) return "bg-amber-600 dark:bg-amber-500";
  return "bg-rose-600 dark:bg-rose-500";
}

function TrendBars({ scores }: { scores: number[] }) {
  if (scores.length === 0) return <span className="text-secondary">—</span>;
  return (
    <div className="flex h-6 items-end gap-0.5" aria-label={`Recent ${scores.length} games trend`}>
      {scores.map((s, idx) => (
        <span
          key={idx}
          title={`Game ${idx + 1}: ${s.toFixed(1)}`}
          className={cn("block w-1.5 rounded-t-sm", barColor(s))}
          style={{ height: `${Math.max(4, Math.round((Math.min(100, Math.max(0, s)) / 100) * 24))}px` }}
        />
      ))}
    </div>
  );
}

function GameHighlightRow({ game }: { game: CompactGamePerformanceEntry }) {
  const awayScore = game.awayRating?.overallScore ?? game.awayOverall;
  const homeScore = game.homeRating?.overallScore ?? game.homeOverall;
  return (
    <Link
      href={`/games/${game.gamePk}`}
      className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 px-4 py-3 text-xs transition-colors hover:bg-hover last:border-b-0"
    >
      <div className="flex items-center gap-3">
        <span className="font-mono text-[11px] text-muted">{game.gameDate}</span>
        <div className="flex items-center gap-1.5 font-medium text-foreground">
          <TeamLogo teamId={game.awayId} size={18} />
          <span>{game.awayAbbrev}</span>
          <span className="font-mono tabular-nums">{game.awayRuns}</span>
          <span
            className={cn(
              "rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold",
              gradeBadgeClass(game.awayGrade),
            )}
          >
            {awayScore.toFixed(1)}
          </span>
          <span className="text-muted">@</span>
          <TeamLogo teamId={game.homeId} size={18} />
          <span>{game.homeAbbrev}</span>
          <span className="font-mono tabular-nums">{game.homeRuns}</span>
          <span
            className={cn(
              "rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold",
              gradeBadgeClass(game.homeGrade),
            )}
          >
            {homeScore.toFixed(1)}
          </span>
        </div>
      </div>
      <div className="flex items-center gap-3 text-muted">
        <span className="font-mono text-[11px]">Comp {game.competitiveness.toFixed(0)}</span>
        <span>Inspect →</span>
      </div>
    </Link>
  );
}

export function PerformanceBrowser({ initialSeason }: { initialSeason?: number }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [season, setSeason] = useState<number>(
    initialSeason ?? parseSeason(searchParams.get("season"), DEFAULT_SEASON),
  );
  const [availableSeasons, setAvailableSeasons] = useState<number[]>([2026, 2025]);
  const [report, setReport] = useState<SeasonPerformanceReport | null>(null);
  const [calibratedTeams, setCalibratedTeams] = useState<SeasonTeamRatingSummary[]>([]);
  const [players, setPlayers] = useState<SeasonPlayerRatingSummary[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [view, setView] = useState<ViewTab>("teams");
  const [rollingWindow, setRollingWindow] = useState<RollingWindow>("season");
  const [teamSort, setTeamSort] = useState<TeamSortKey>("overallScore");
  const [playerSort, setPlayerSort] = useState<PlayerSortKey>("overallScore");
  const [query, setQuery] = useState("");
  const [gameTab, setGameTab] = useState<GameTab>("top");

  useEffect(() => {
    let active = true;
    setIsLoading(true);
    setError(null);
    fetch(`/api/performance?season=${season}`)
      .then(async (res) => {
        const body = (await res.json()) as {
          report?: SeasonPerformanceReport;
          calibratedTeams?: SeasonTeamRatingSummary[];
          players?: SeasonPlayerRatingSummary[];
          availableSeasons?: number[];
          error?: string;
        };
        if (body.availableSeasons?.length && active) {
          setAvailableSeasons(body.availableSeasons);
        }
        if (!res.ok || !body.report) {
          throw new Error(body.error ?? `No performance data for ${season}`);
        }
        return body;
      })
      .then((body) => {
        if (!active) return;
        setReport(body.report ?? null);
        setCalibratedTeams(body.calibratedTeams ?? []);
        setPlayers(body.players ?? []);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setReport(null);
        setCalibratedTeams([]);
        setPlayers([]);
        setError(err instanceof Error ? err.message : "Failed to load performance data");
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [season]);

  const handleSeasonChange = (nextSeason: number) => {
    setSeason(nextSeason);
    router.replace(`/performance?season=${nextSeason}`, { scroll: false });
  };

  const getTeamDisplayedScore = (t: SeasonTeamRatingSummary): number => {
    if (rollingWindow === "5") return t.rolling5;
    if (rollingWindow === "10") return t.rolling10;
    if (rollingWindow === "20") return t.rolling20;
    return t.overallScore;
  };

  const sortedTeams = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q
      ? calibratedTeams.filter(
          (t) =>
            t.teamAbbrev.toLowerCase().includes(q) ||
            t.teamName.toLowerCase().includes(q),
        )
      : [...calibratedTeams];
    return list.sort((a, b) => {
      if (teamSort === "overallScore") {
        if (rollingWindow === "5") return b.rolling5 - a.rolling5;
        if (rollingWindow === "10") return b.rolling10 - a.rolling10;
        if (rollingWindow === "20") return b.rolling20 - a.rolling20;
        return b.overallScore - a.overallScore;
      }
      if (
        teamSort === "actualScore" ||
        teamSort === "expectedScore" ||
        teamSort === "luckDeltaPerGame" ||
        teamSort === "totalRunValue"
      ) {
        return b[teamSort] - a[teamSort];
      }
      return b.aspects[teamSort] - a.aspects[teamSort];
    });
  }, [calibratedTeams, query, teamSort, rollingWindow]);

  const filteredPlayers = useMemo(() => {
    const roleMatch = (p: SeasonPlayerRatingSummary) =>
      view === "hitters"
        ? p.role === "batter" || p.role === "two-way"
        : p.role === "pitcher" || p.role === "two-way";
    const q = query.trim().toLowerCase();
    return players
      .filter((p) => roleMatch(p))
      .filter((p) =>
        q
          ? p.playerName.toLowerCase().includes(q) ||
            p.teamAbbrev.toLowerCase().includes(q)
          : true,
      )
      .sort((a, b) => {
        if (
          playerSort === "overallScore" ||
          playerSort === "actualScore" ||
          playerSort === "expectedScore" ||
          playerSort === "luckDelta" ||
          playerSort === "combinedRunValue" ||
          playerSort === "rolling10" ||
          playerSort === "rolling5"
        ) {
          return b[playerSort] - a[playerSort];
        }
        return (b.aspects[playerSort] ?? 0) - (a.aspects[playerSort] ?? 0);
      });
  }, [players, view, query, playerSort]);

  const gameList = useMemo(() => {
    if (!report) return [];
    if (gameTab === "bottom") return report.bottomGames;
    if (gameTab === "competitive") return report.mostCompetitiveGames;
    return report.topGames;
  }, [report, gameTab]);

  const hittersCount = useMemo(
    () => players.filter((p) => p.role === "batter" || p.role === "two-way").length,
    [players],
  );
  const pitchersCount = useMemo(
    () => players.filter((p) => p.role === "pitcher" || p.role === "two-way").length,
    [players],
  );

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <AppNav />

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-5 px-4 py-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Ratings &amp; Performance</h1>
            <p className="mt-1 text-sm text-secondary">
              Calibrated SofaScore-style 0–100 ratings for teams and individual players, blending
              exact 24 base-out RE24 actual results with expected contact/pitch quality.
            </p>
          </div>
          <SeasonSelector
            season={season}
            onChange={handleSeasonChange}
            seasons={availableSeasons}
          />
        </div>

        {/* Scale Legend & Empirical Validation Strip */}
        <section className="grid gap-3 rounded-xl border border-border bg-surface p-4 text-xs md:grid-cols-4">
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-wider text-muted">
              0–100 Scale (Calibrated)
            </div>
            <p className="mt-1 text-secondary">
              <strong className="text-foreground">50.0</strong> = league avg ·{" "}
              <strong className="text-emerald-800 dark:text-emerald-400">65+</strong> = +1 SD ·{" "}
              <strong className="text-emerald-800 dark:text-emerald-400">80+</strong> = elite (+2 SD) ·{" "}
              <strong className="text-rose-800 dark:text-rose-400">&lt;35</strong> = −1 SD.
            </p>
          </div>
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-wider text-muted">
              Actual vs Expected
            </div>
            <p className="mt-1 text-secondary">
              50% <strong className="text-foreground">RE24 actual</strong> + 50%{" "}
              <strong className="text-foreground">expected</strong> (EV/LA/spray xRV, pitch-type
              stuff, zone/count location).
            </p>
          </div>
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-wider text-muted">
              Hitter / Pitcher Aspects
            </div>
            <p className="mt-1 text-secondary">
              Hitters: <strong>OFF · FLD · BSR</strong>. Pitchers: <strong>LOC · STF · PIT</strong>.
            </p>
          </div>
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-wider text-muted">
              Verified Signal (2025–26)
            </div>
            <p className="mt-1 font-mono text-[11px] text-secondary">
              In-season Win% r=<strong className="text-emerald-800 dark:text-emerald-400">0.89</strong> · YoY 25→26 r=
              <strong className="text-emerald-800 dark:text-emerald-400">0.64</strong>
            </p>
          </div>
        </section>

        {/* Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-lg border border-border bg-surface p-1 text-xs">
            {(
              [
                ["teams", `Teams (${calibratedTeams.length})`],
                ["hitters", `Hitters (${hittersCount})`],
                ["pitchers", `Pitchers (${pitchersCount})`],
                ["games", "Games"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setView(id);
                  if (id === "teams") setTeamSort("overallScore");
                  else if (id === "hitters" || id === "pitchers") setPlayerSort("overallScore");
                }}
                className={cn(
                  "rounded-md px-3 py-1.5 font-medium transition-colors",
                  view === id
                    ? "bg-surface-elevated text-foreground shadow-sm"
                    : "text-secondary hover:text-foreground",
                )}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {view === "teams" ? (
              <div className="inline-flex rounded-lg border border-border bg-surface p-1 text-xs">
                {(
                  [
                    ["season", "Season"],
                    ["20", "Last 20"],
                    ["10", "Last 10"],
                    ["5", "Last 5"],
                  ] as const
                ).map(([w, lbl]) => (
                  <button
                    key={w}
                    type="button"
                    onClick={() => setRollingWindow(w)}
                    className={cn(
                      "rounded-md px-2.5 py-1 font-medium transition-colors",
                      rollingWindow === w
                        ? "bg-surface-elevated text-foreground"
                        : "text-secondary hover:text-foreground",
                    )}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            ) : null}

            {view !== "games" ? (
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={view === "teams" ? "Filter team..." : "Search player or team..."}
                className="h-8 w-48 rounded-md border border-border bg-surface px-2.5 text-xs text-foreground placeholder:text-muted focus:outline-none focus:ring-1 focus:ring-foreground/30"
              />
            ) : null}
          </div>
        </div>

        {isLoading ? (
          <div className="space-y-3">
            <Skeleton className="h-12 w-full rounded-xl" />
            <Skeleton className="h-72 w-full rounded-xl" />
          </div>
        ) : error ? (
          <div className="rounded-xl border border-rose-700/30 bg-rose-500/10 p-6 text-sm text-rose-900 dark:text-rose-300">
            {error}
          </div>
        ) : view === "teams" ? (
          <div className="overflow-x-auto rounded-xl border border-border bg-surface">
            <table className="w-full min-w-[900px] border-collapse text-xs">
              <thead>
                <tr className="border-b text-left text-[11px] font-semibold uppercase tracking-wide">
                  <th className="px-3 py-2.5">Team</th>
                  <th className="px-2 py-2.5 text-right">W-L</th>
                  {(
                    [
                      ["overallScore", rollingWindow === "season" ? "OVR" : `L${rollingWindow}`],
                      ["actualScore", "ACT"],
                      ["expectedScore", "EXP"],
                      ["totalRunValue", "RUNS"],
                      ["luckDeltaPerGame", "LUCK/G"],
                      ["offense", "OFF"],
                      ["fielding", "FLD"],
                      ["baserunning", "BSR"],
                      ["location", "LOC"],
                      ["stuff", "STF"],
                      ["pitching", "PIT"],
                    ] as Array<[TeamSortKey, string]>
                  ).map(([key, label]) => (
                    <th key={key} className="px-2 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => setTeamSort(key)}
                        className={cn(
                          "hover:opacity-100 opacity-90",
                          teamSort === key && "opacity-100 underline underline-offset-2",
                        )}
                      >
                        {label}
                      </button>
                    </th>
                  ))}
                  <th className="px-3 py-2.5 text-right">Trend (L10)</th>
                </tr>
              </thead>
              <tbody>
                {sortedTeams.map((t, i) => {
                  const shown = getTeamDisplayedScore(t);
                  return (
                    <tr
                      key={t.teamId}
                      className="border-b border-border/60 transition-colors hover:bg-hover last:border-b-0"
                    >
                      <td className="px-3 py-2.5">
                        <Link
                          href={`/performance/team/${t.teamId}?season=${season}`}
                          className="flex items-center gap-2 font-medium text-foreground hover:underline"
                        >
                          <span className="w-4 font-mono text-[10px] text-secondary">{i + 1}</span>
                          <TeamLogo teamId={t.teamId} size={20} />
                          <span>{t.teamName}</span>
                        </Link>
                      </td>
                      <td className="px-2 py-2.5 text-right font-mono tabular-nums text-secondary">
                        {t.wins}-{t.losses}
                      </td>
                      <td className="px-2 py-2.5 text-right">
                        <Tooltip
                          label={`${t.teamAbbrev} Rating: ${shown.toFixed(1)} (${t.overallGrade})`}
                          description={`Runs/G: ${fmtSigned(t.combinedRunValuePerGame)} · Season total: ${fmtSigned(t.totalRunValue, 1)} R`}
                          side="top"
                        >
                          <span
                            className={cn(
                              "rounded border px-1.5 py-0.5 font-mono text-[11px] font-bold tabular-nums",
                              gradeBadgeClass(t.overallGrade),
                            )}
                          >
                            {shown.toFixed(1)}
                          </span>
                        </Tooltip>
                      </td>
                      <td className={cn("px-2 py-2.5 text-right font-mono tabular-nums", scoreColor(t.actualScore))}>
                        {t.actualScore.toFixed(1)}
                      </td>
                      <td className={cn("px-2 py-2.5 text-right font-mono tabular-nums", scoreColor(t.expectedScore))}>
                        {t.expectedScore.toFixed(1)}
                      </td>
                      <td className={cn("px-2 py-2.5 text-right font-mono tabular-nums", t.totalRunValue >= 0 ? "font-medium text-emerald-800 dark:text-emerald-400" : "font-medium text-rose-800 dark:text-rose-400")}>
                        {fmtSigned(t.totalRunValue, 1)}
                      </td>
                      <td className="px-2 py-2.5 text-right font-mono tabular-nums text-foreground">
                        {fmtSigned(t.luckDeltaPerGame, 2)}
                      </td>
                      <td className={cn("px-2 py-2.5 text-right font-mono tabular-nums", scoreColor(t.aspects.offense))}>
                        {t.aspects.offense.toFixed(1)}
                      </td>
                      <td className={cn("px-2 py-2.5 text-right font-mono tabular-nums", scoreColor(t.aspects.fielding))}>
                        {t.aspects.fielding.toFixed(1)}
                      </td>
                      <td className={cn("px-2 py-2.5 text-right font-mono tabular-nums", scoreColor(t.aspects.baserunning))}>
                        {t.aspects.baserunning.toFixed(1)}
                      </td>
                      <td className={cn("px-2 py-2.5 text-right font-mono tabular-nums", scoreColor(t.aspects.location))}>
                        {t.aspects.location.toFixed(1)}
                      </td>
                      <td className={cn("px-2 py-2.5 text-right font-mono tabular-nums", scoreColor(t.aspects.stuff))}>
                        {t.aspects.stuff.toFixed(1)}
                      </td>
                      <td className={cn("px-2 py-2.5 text-right font-mono tabular-nums", scoreColor(t.aspects.pitching))}>
                        {t.aspects.pitching.toFixed(1)}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex justify-end">
                          <TrendBars scores={t.recentForm} />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : view === "hitters" || view === "pitchers" ? (
          <div className="overflow-x-auto rounded-xl border border-border bg-surface">
            <table className="w-full min-w-[860px] border-collapse text-xs">
              <thead>
                <tr className="border-b text-left text-[11px] font-semibold uppercase tracking-wide">
                  <th className="px-3 py-2.5">Player</th>
                  <th className="px-2 py-2.5">Tm</th>
                  <th className="px-2 py-2.5 text-right">{view === "hitters" ? "PA" : "BF"}</th>
                  {(
                    [
                      ["overallScore", "OVR"],
                      ["actualScore", "ACT"],
                      ["expectedScore", "EXP"],
                      ["combinedRunValue", "RUNS"],
                      ["luckDelta", "LUCK"],
                      ...(view === "hitters"
                        ? ([
                            ["offense", "OFF"],
                            ["fielding", "FLD"],
                            ["baserunning", "BSR"],
                          ] as const)
                        : ([
                            ["location", "LOC"],
                            ["stuff", "STF"],
                            ["pitching", "PIT"],
                          ] as const)),
                      ["rolling10", "L10"],
                      ["rolling5", "L5"],
                    ] as Array<[PlayerSortKey, string]>
                  ).map(([key, label]) => (
                    <th key={key} className="px-2 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => setPlayerSort(key)}
                        className={cn(
                          "hover:opacity-100 opacity-90",
                          playerSort === key && "opacity-100 underline underline-offset-2",
                        )}
                      >
                        {label}
                      </button>
                    </th>
                  ))}
                  <th className="px-3 py-2.5 text-right">Trend</th>
                </tr>
              </thead>
              <tbody>
                {filteredPlayers.slice(0, 150).map((p, i) => {
                  const asp1 = view === "hitters" ? p.aspects.offense : p.aspects.location;
                  const asp2 = view === "hitters" ? p.aspects.fielding : p.aspects.stuff;
                  const asp3 = view === "hitters" ? p.aspects.baserunning : p.aspects.pitching;
                  return (
                    <tr
                      key={p.playerId}
                      className="border-b border-border/60 transition-colors hover:bg-hover last:border-b-0"
                    >
                      <td className="px-3 py-2">
                        <Link
                          href={`/performance/player/${p.playerId}?season=${season}`}
                          className="flex items-center gap-2 font-medium text-foreground hover:underline"
                        >
                          <span className="w-5 font-mono text-[10px] text-secondary">{i + 1}</span>
                          <span>{p.playerName}</span>
                        </Link>
                      </td>
                      <td className="px-2 py-2 font-mono text-[11px] text-secondary">
                        {p.teamAbbrev}
                      </td>
                      <td className="px-2 py-2 text-right font-mono tabular-nums text-secondary">
                        {view === "hitters" ? p.plateAppearances : p.battersFaced}
                      </td>
                      <td className="px-2 py-2 text-right">
                        <span
                          className={cn(
                            "rounded border px-1.5 py-0.5 font-mono text-[11px] font-bold tabular-nums",
                            gradeBadgeClass(p.overallGrade),
                          )}
                        >
                          {p.overallScore.toFixed(1)}
                        </span>
                      </td>
                      <td className={cn("px-2 py-2 text-right font-mono tabular-nums", scoreColor(p.actualScore))}>
                        {p.actualScore.toFixed(1)}
                      </td>
                      <td className={cn("px-2 py-2 text-right font-mono tabular-nums", scoreColor(p.expectedScore))}>
                        {p.expectedScore.toFixed(1)}
                      </td>
                      <td className={cn("px-2 py-2 text-right font-mono tabular-nums", p.combinedRunValue >= 0 ? "font-medium text-emerald-800 dark:text-emerald-400" : "font-medium text-rose-800 dark:text-rose-400")}>
                        {fmtSigned(p.combinedRunValue, 1)}
                      </td>
                      <td className="px-2 py-2 text-right font-mono tabular-nums text-foreground">
                        {fmtSigned(p.luckDelta, 1)}
                      </td>
                      <td className={cn("px-2 py-2 text-right font-mono tabular-nums", scoreColor(asp1 ?? 50))}>
                        {asp1 != null ? asp1.toFixed(1) : "—"}
                      </td>
                      <td className={cn("px-2 py-2 text-right font-mono tabular-nums", scoreColor(asp2 ?? 50))}>
                        {asp2 != null ? asp2.toFixed(1) : "—"}
                      </td>
                      <td className={cn("px-2 py-2 text-right font-mono tabular-nums", scoreColor(asp3 ?? 50))}>
                        {asp3 != null ? asp3.toFixed(1) : "—"}
                      </td>
                      <td className={cn("px-2 py-2 text-right font-mono tabular-nums", scoreColor(p.rolling10))}>
                        {p.rolling10.toFixed(1)}
                      </td>
                      <td className={cn("px-2 py-2 text-right font-mono tabular-nums", scoreColor(p.rolling5))}>
                        {p.rolling5.toFixed(1)}
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex justify-end">
                          <TrendBars scores={p.recentForm} />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {filteredPlayers.length > 150 ? (
              <div className="border-t border-border px-4 py-2 text-center text-[11px] text-muted">
                Showing top 150 of {filteredPlayers.length} players. Use search to find a specific player.
              </div>
            ) : null}
          </div>
        ) : (
          <div className="rounded-xl border border-border bg-surface">
            <div className="flex items-center gap-1 border-b border-border px-4 py-2.5 text-xs">
              {(
                [
                  ["top", "Top Performances"],
                  ["bottom", "Lowest Performances"],
                  ["competitive", "Most Competitive"],
                ] as const
              ).map(([tab, label]) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setGameTab(tab)}
                  className={cn(
                    "rounded-md px-2.5 py-1 font-medium transition-colors",
                    gameTab === tab
                      ? "bg-surface-elevated text-foreground"
                      : "text-secondary hover:text-foreground",
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
            <div>
              {gameList.map((g) => (
                <GameHighlightRow key={g.gamePk} game={g} />
              ))}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
