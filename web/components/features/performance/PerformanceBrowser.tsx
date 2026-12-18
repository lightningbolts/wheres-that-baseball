"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

import { AppNav } from "@/components/features/AppNav";
import { SeasonSelector } from "@/components/features/SeasonSelector";
import { gradeBadgeClass } from "@/components/features/performance/GamePerformancePanel";
import { Skeleton } from "@/components/ui/Skeleton";
import { TeamLogo } from "@/components/ui/TeamLogo";
import {
  PERFORMANCE_CATEGORIES,
  type CompactGamePerformanceEntry,
  type PerformanceCategoryId,
  type SeasonPerformanceReport,
} from "@/lib/performance/types";
import { DEFAULT_SEASON, parseSeason } from "@/lib/seasons";
import { cn } from "@/lib/utils";

type SortKey = "avgOverall" | PerformanceCategoryId;
type GameTab = "top" | "bottom" | "competitive";

function GameHighlightRow({ game }: { game: CompactGamePerformanceEntry }) {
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
              "rounded border px-1 py-0.5 font-mono text-[10px] font-semibold",
              gradeBadgeClass(game.awayGrade),
            )}
          >
            {game.awayGrade} ({game.awayOverall.toFixed(0)})
          </span>
          <span className="text-muted">@</span>
          <TeamLogo teamId={game.homeId} size={18} />
          <span>{game.homeAbbrev}</span>
          <span className="font-mono tabular-nums">{game.homeRuns}</span>
          <span
            className={cn(
              "rounded border px-1 py-0.5 font-mono text-[10px] font-semibold",
              gradeBadgeClass(game.homeGrade),
            )}
          >
            {game.homeGrade} ({game.homeOverall.toFixed(0)})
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
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sortBy, setSortBy] = useState<SortKey>("avgOverall");
  const [gameTab, setGameTab] = useState<GameTab>("top");

  useEffect(() => {
    let active = true;
    setIsLoading(true);
    setError(null);
    fetch(`/api/performance?season=${season}`)
      .then(async (res) => {
        const body = (await res.json()) as {
          report?: SeasonPerformanceReport;
          availableSeasons?: number[];
          error?: string;
        };
        if (body.availableSeasons?.length && active) {
          setAvailableSeasons(body.availableSeasons);
        }
        if (!res.ok || !body.report) {
          throw new Error(body.error ?? `No performance data for ${season}`);
        }
        return body.report;
      })
      .then((rep) => {
        if (active) setReport(rep);
      })
      .catch((err: unknown) => {
        if (active) {
          setReport(null);
          setError(err instanceof Error ? err.message : "Failed to load performance data");
        }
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

  const sortedTeams = useMemo(() => {
    if (!report) return [];
    return [...report.teams].sort((a, b) => {
      if (sortBy === "avgOverall") return b.avgOverall - a.avgOverall;
      return b.categoryAverages[sortBy] - a.categoryAverages[sortBy];
    });
  }, [report, sortBy]);

  const highlightedGames = useMemo(() => {
    if (!report) return [];
    if (gameTab === "top") return report.topGames;
    if (gameTab === "bottom") return report.bottomGames;
    return report.mostCompetitiveGames;
  }, [report, gameTab]);

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <AppNav />

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 py-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-xl font-medium text-foreground">Game Performance Tracker</h1>
            <p className="mt-1 text-sm text-muted">
              Every MLB game graded 0–100 across 6 categories: Offense, Pitching, Discipline &amp;
              Contact, Defense, Baserunning, and Clutch.
            </p>
            {report && (
              <p className="mt-1.5 text-xs text-subtle">
                {report.gameCount.toLocaleString()} final games tracked in {report.season} · Scoring{" "}
                {report.scoringVersion} · 50 = league-average game
              </p>
            )}
          </div>
          <SeasonSelector
            season={season}
            onChange={handleSeasonChange}
            seasons={availableSeasons}
          />
        </div>

        {error && (
          <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-400">
            {error}
          </div>
        )}

        {isLoading ? (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} className="h-24 w-full rounded-xl" />
              ))}
            </div>
            <Skeleton className="h-96 w-full rounded-xl" />
          </div>
        ) : report ? (
          <>
            {/* Category Leaders */}
            <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {PERFORMANCE_CATEGORIES.map((cat) => {
                const top = report.categoryLeaders[cat.id]?.[0];
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setSortBy(cat.id)}
                    className={cn(
                      "flex flex-col gap-1.5 rounded-xl border p-3.5 text-left transition-colors",
                      sortBy === cat.id
                        ? "border-border-strong bg-surface-elevated"
                        : "border-border bg-surface hover:bg-hover",
                    )}
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-foreground">{cat.label}</span>
                      <span className="font-mono text-[11px] text-subtle">
                        {Math.round(cat.weight * 100)}%
                      </span>
                    </div>
                    <p className="text-[11px] text-muted">{cat.description}</p>
                    {top && (
                      <div className="mt-1 flex items-center justify-between pt-1 text-xs">
                        <span className="flex items-center gap-1.5 font-medium text-foreground">
                          <TeamLogo teamId={top.teamId} size={18} />
                          #1 {top.teamName}
                        </span>
                        <span className="font-mono tabular-nums text-emerald-500">
                          {top.avgScore.toFixed(1)}
                        </span>
                      </div>
                    )}
                  </button>
                );
              })}
            </section>

            {/* Team Season Rankings */}
            <section className="overflow-hidden rounded-xl border border-border bg-surface">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
                <h2 className="text-sm font-medium text-foreground">
                  Team Category Standings ({report.season})
                </h2>
                <button
                  type="button"
                  onClick={() => setSortBy("avgOverall")}
                  className={cn(
                    "rounded-md border px-2.5 py-1 text-xs transition-colors",
                    sortBy === "avgOverall"
                      ? "border-border-strong bg-surface-elevated text-foreground"
                      : "border-border text-muted hover:text-foreground",
                  )}
                >
                  Sort by Overall
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[780px] text-left text-xs">
                  <thead className="border-b border-border bg-surface-elevated/60 text-[11px] uppercase tracking-wide text-muted">
                    <tr>
                      <th className="px-3 py-2">#</th>
                      <th className="px-3 py-2">Team</th>
                      <th className="px-2 py-2 text-right">W-L</th>
                      <th className="px-2 py-2 text-right">Overall</th>
                      {PERFORMANCE_CATEGORIES.map((cat) => (
                        <th key={cat.id} className="px-2 py-2 text-right">
                          <button
                            type="button"
                            onClick={() => setSortBy(cat.id)}
                            className={cn(
                              "hover:text-foreground",
                              sortBy === cat.id && "font-semibold text-foreground underline",
                            )}
                          >
                            {cat.shortLabel}
                          </button>
                        </th>
                      ))}
                      <th className="px-3 py-2 text-right">Best Game</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {sortedTeams.map((team, idx) => (
                      <tr key={team.teamId} className="hover:bg-hover/60">
                        <td className="px-3 py-2 font-mono text-muted">{idx + 1}</td>
                        <td className="px-3 py-2">
                          <div className="flex items-center gap-2 font-medium text-foreground">
                            <TeamLogo teamId={team.teamId} size={20} />
                            <span>{team.teamName}</span>
                          </div>
                        </td>
                        <td className="px-2 py-2 text-right font-mono tabular-nums text-muted">
                          {team.wins}-{team.losses}
                        </td>
                        <td className="px-2 py-2 text-right">
                          <span className="mr-1.5 font-mono font-semibold tabular-nums text-foreground">
                            {team.avgOverall.toFixed(1)}
                          </span>
                          <span
                            className={cn(
                              "inline-block rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold",
                              gradeBadgeClass(team.overallGrade),
                            )}
                          >
                            {team.overallGrade}
                          </span>
                        </td>
                        {PERFORMANCE_CATEGORIES.map((cat) => (
                          <td
                            key={cat.id}
                            className={cn(
                              "px-2 py-2 text-right font-mono tabular-nums",
                              sortBy === cat.id ? "font-semibold text-foreground" : "text-secondary",
                            )}
                          >
                            {team.categoryAverages[cat.id].toFixed(1)}
                          </td>
                        ))}
                        <td className="px-3 py-2 text-right">
                          {team.bestGame ? (
                            <Link
                              href={`/games/${team.bestGame.gamePk}`}
                              className="font-mono text-[11px] text-sky-500 hover:underline"
                            >
                              {team.bestGame.score.toFixed(1)} vs {team.bestGame.opponentAbbrev}
                            </Link>
                          ) : (
                            "—"
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Notable Single-Game Performances */}
            <section className="overflow-hidden rounded-xl border border-border bg-surface">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
                <h2 className="text-sm font-medium text-foreground">Notable Single-Game Grades</h2>
                <div className="flex items-center gap-1">
                  {(
                    [
                      { id: "top", label: "Best Performances" },
                      { id: "bottom", label: "Roughest Games" },
                      { id: "competitive", label: "Most Competitive" },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setGameTab(tab.id)}
                      className={cn(
                        "rounded-md border px-2.5 py-1 text-xs transition-colors",
                        gameTab === tab.id
                          ? "border-border-strong bg-surface-elevated text-foreground"
                          : "border-border text-muted hover:text-foreground",
                      )}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                {highlightedGames.map((game) => (
                  <GameHighlightRow key={game.gamePk} game={game} />
                ))}
              </div>
            </section>
          </>
        ) : null}
      </main>
    </div>
  );
}
