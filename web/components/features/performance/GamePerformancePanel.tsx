"use client";

import { useEffect, useState } from "react";

import { Skeleton } from "@/components/ui/Skeleton";
import { TeamLogo } from "@/components/ui/TeamLogo";
import {
  TEAM_POINTS_PER_RUN,
  type GameRatingsResult,
  type TeamGameRating,
} from "@/lib/performance/ratings";
import {
  PERFORMANCE_CATEGORIES,
  type GamePerformanceRecord,
  type PerformanceGrade,
  type TeamGamePerformance,
} from "@/lib/performance/types";
import { cn } from "@/lib/utils";

export function gradeBadgeClass(grade: PerformanceGrade): string {
  switch (grade) {
    case "A+":
      return "border-emerald-700/35 bg-emerald-500/15 text-emerald-900 dark:border-emerald-500/40 dark:text-emerald-300";
    case "A":
      return "border-emerald-700/30 bg-emerald-500/12 text-emerald-800 dark:border-emerald-500/30 dark:text-emerald-300";
    case "B":
      return "border-sky-700/30 bg-sky-500/12 text-sky-900 dark:border-sky-500/30 dark:text-sky-300";
    case "C":
      return "border-border bg-surface-elevated text-foreground";
    case "D":
      return "border-amber-700/35 bg-amber-500/15 text-amber-900 dark:border-amber-500/30 dark:text-amber-300";
    case "F":
      return "border-rose-700/35 bg-rose-500/15 text-rose-900 dark:border-rose-500/30 dark:text-rose-300";
  }
}

export function scoreBarColor(score: number): string {
  if (score >= 75) return "bg-emerald-500";
  if (score >= 65) return "bg-sky-500";
  if (score >= 45) return "bg-zinc-400 dark:bg-zinc-500";
  if (score >= 30) return "bg-amber-500";
  return "bg-rose-500";
}

function TeamOverallCard({ side }: { side: TeamGamePerformance }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-surface p-3">
      <div className="flex min-w-0 items-center gap-2.5">
        <TeamLogo teamId={side.teamId} size={32} />
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="truncate text-sm font-medium text-foreground">{side.teamName}</span>
            <span className="text-[11px] uppercase tracking-wide text-muted">
              {side.isHome ? "Home" : "Away"}
            </span>
          </div>
          <p className="text-xs text-muted">
            {side.won ? "W" : "L"} {side.runsFor}-{side.runsAgainst} · Coverage{" "}
            {Math.round(side.coverage * 100)}%
          </p>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <span className="font-mono text-xl font-semibold tabular-nums text-foreground">
          {side.overallScore.toFixed(1)}
        </span>
        <span
          className={cn(
            "inline-flex min-w-[2.25rem] items-center justify-center rounded-md border px-2 py-0.5 font-mono text-xs font-semibold",
            gradeBadgeClass(side.overallGrade),
          )}
        >
          {side.overallGrade}
        </span>
      </div>
    </div>
  );
}

function formatSigned(value: number, digits = 2): string {
  const fixed = value.toFixed(digits);
  return value > 0 ? `+${fixed}` : fixed;
}

function TeamRatingSummary({ team }: { team: TeamGameRating }) {
  return (
    <div className="space-y-1.5 rounded-md border border-border/70 bg-surface-elevated/40 p-2.5 text-xs">
      <div className="flex items-center justify-between gap-2">
        <span className="font-medium text-foreground">{team.teamAbbrev}</span>
        <span
          className={cn(
            "rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold",
            gradeBadgeClass(team.overallGrade),
          )}
        >
          {team.overallScore.toFixed(1)} ({team.overallGrade})
        </span>
      </div>
      <div className="grid grid-cols-3 gap-2 font-mono text-[11px] tabular-nums">
        <div>
          <p className="text-[10px] uppercase text-subtle">Actual</p>
          <p className="text-foreground">{team.actualScore.toFixed(1)}</p>
          <p className="text-[10px] text-muted">{formatSigned(team.actualRunValue)} r</p>
        </div>
        <div>
          <p className="text-[10px] uppercase text-subtle">Expected</p>
          <p className="text-foreground">{team.expectedScore.toFixed(1)}</p>
          <p className="text-[10px] text-muted">{formatSigned(team.expectedRunValue)} r</p>
        </div>
        <div>
          <p className="text-[10px] uppercase text-subtle">Luck Δ</p>
          <p
            className={cn(
              team.luckDelta >= 0
                ? "text-emerald-600 dark:text-emerald-400"
                : "text-rose-600 dark:text-rose-400",
            )}
          >
            {formatSigned(team.luckDelta)} r
          </p>
          <p className="text-[10px] text-muted">
            {formatSigned(team.luckDelta * TEAM_POINTS_PER_RUN, 1)} pts
          </p>
        </div>
      </div>
    </div>
  );
}

export function GamePerformancePanel({
  gamePk,
  ratings: ratingsProp,
}: {
  gamePk: number;
  ratings?: GameRatingsResult | null;
}) {
  const [data, setData] = useState<GamePerformanceRecord | null>(null);
  const [fetchedRatings, setFetchedRatings] = useState<GameRatingsResult | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const ratings = ratingsProp !== undefined ? ratingsProp : fetchedRatings;

  useEffect(() => {
    let active = true;
    setIsLoading(true);
    setError(null);
    fetch(`/api/games/${gamePk}/performance`)
      .then(async (res) => {
        const body = (await res.json()) as { performance?: GamePerformanceRecord; error?: string };
        if (!res.ok) throw new Error(body.error ?? "Failed to load game performance");
        return body.performance ?? null;
      })
      .then((perf) => {
        if (active) setData(perf);
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : "Unavailable");
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [gamePk]);

  useEffect(() => {
    if (ratingsProp !== undefined) return;
    let active = true;
    fetch(`/api/performance?gamePk=${gamePk}`)
      .then(async (res) => {
        if (!res.ok) return null;
        const body = (await res.json()) as { ratings?: GameRatingsResult | null };
        return body.ratings ?? null;
      })
      .then((res) => {
        if (active) setFetchedRatings(res);
      })
      .catch(() => {
        if (active) setFetchedRatings(null);
      });
    return () => {
      active = false;
    };
  }, [gamePk, ratingsProp]);

  if (isLoading) {
    return (
      <div className="space-y-3 p-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Skeleton className="h-20 w-full rounded-lg" />
          <Skeleton className="h-20 w-full rounded-lg" />
        </div>
        <Skeleton className="h-64 w-full rounded-lg" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="p-6 text-center text-sm text-muted">
        {error ?? "Performance breakdown is available once the game is Final."}
      </div>
    );
  }

  return (
    <div className="space-y-4 overflow-y-auto p-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <TeamOverallCard side={data.away} />
        <TeamOverallCard side={data.home} />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-surface px-3 py-2 text-xs text-muted">
        <span>
          Score Differential:{" "}
          <strong className="font-mono text-foreground">{data.scoreDiff.toFixed(1)} pts</strong>
        </span>
        <span>
          Competitiveness:{" "}
          <strong className="font-mono text-foreground">{data.competitiveness.toFixed(0)}/100</strong>
        </span>
        <span className="text-[11px] text-subtle">50 = MLB average game · 15 pts = 1 SD</span>
      </div>

      <div className="overflow-hidden rounded-lg border border-border bg-surface">
        <div className="border-b border-border px-3 py-2 text-xs font-medium text-muted">
          Category Breakdown
        </div>
        <div className="divide-y divide-border/70">
          {PERFORMANCE_CATEGORIES.map((def) => {
            const awayCat = data.away.categories[def.id];
            const homeCat = data.home.categories[def.id];
            return (
              <div key={def.id} className="grid gap-3 p-3 sm:grid-cols-[1fr_140px_1fr] sm:items-center">
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-foreground">{data.away.teamAbbrev}</span>
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono tabular-nums text-foreground">
                        {awayCat.score.toFixed(1)}
                      </span>
                      <span
                        className={cn(
                          "rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold",
                          gradeBadgeClass(awayCat.grade),
                        )}
                      >
                        {awayCat.grade}
                      </span>
                    </div>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-elevated">
                    <div
                      className={cn("h-full rounded-full", scoreBarColor(awayCat.score))}
                      style={{ width: `${Math.max(4, awayCat.score)}%` }}
                    />
                  </div>
                  <p className="text-[11px] text-muted">{awayCat.highlights.join(" · ")}</p>
                </div>

                <div className="text-center">
                  <p className="text-xs font-medium text-foreground">{def.label}</p>
                  <p className="text-[10px] text-subtle">{Math.round(def.weight * 100)}% weight</p>
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={cn(
                          "rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold",
                          gradeBadgeClass(homeCat.grade),
                        )}
                      >
                        {homeCat.grade}
                      </span>
                      <span className="font-mono tabular-nums text-foreground">
                        {homeCat.score.toFixed(1)}
                      </span>
                    </div>
                    <span className="font-medium text-foreground">{data.home.teamAbbrev}</span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-elevated">
                    <div
                      className={cn("h-full rounded-full", scoreBarColor(homeCat.score))}
                      style={{ width: `${Math.max(4, homeCat.score)}%` }}
                    />
                  </div>
                  <p className="text-right text-[11px] text-muted">
                    {homeCat.highlights.join(" · ")}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {ratings && (
        <div className="overflow-hidden rounded-lg border border-border bg-surface">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-3 py-2">
            <span className="text-xs font-medium text-foreground">
              Actual vs Expected &amp; Per-Play Rating Impact
            </span>
            <span className="font-mono text-[10px] text-subtle">
              50 = avg · +1.00 run = +{TEAM_POINTS_PER_RUN.toFixed(1)} team pts
            </span>
          </div>
          <div className="space-y-3 p-3">
            <div className="grid gap-2.5 sm:grid-cols-2">
              <TeamRatingSummary team={ratings.awayTeam} />
              <TeamRatingSummary team={ratings.homeTeam} />
            </div>

            {ratings.plays.length > 0 && (
              <div className="overflow-x-auto rounded-md border border-border/70">
                <table className="w-full min-w-[540px] text-left text-[11px]">
                  <thead className="border-b border-border bg-surface-elevated/60 text-[10px] uppercase tracking-wide text-muted">
                    <tr>
                      <th className="px-2.5 py-1.5">Inn</th>
                      <th className="px-2.5 py-1.5">Play</th>
                      <th className="px-2.5 py-1.5">Aspect</th>
                      <th className="px-2.5 py-1.5 text-right">Act / Exp RV</th>
                      <th className="px-2.5 py-1.5 text-right">Bat Δ</th>
                      <th className="px-2.5 py-1.5 text-right">Pit Δ</th>
                      <th className="px-2.5 py-1.5 text-right">Team Δ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/50">
                    {[...ratings.plays]
                      .sort((a, b) => Math.abs(b.combinedRunValue) - Math.abs(a.combinedRunValue))
                      .slice(0, 8)
                      .map((play) => (
                        <tr key={play.playIndex} className="hover:bg-hover/40">
                          <td className="px-2.5 py-1.5 font-mono text-muted">
                            {play.halfInning === "top" ? "T" : "B"}
                            {play.inning}
                          </td>
                          <td className="max-w-[220px] truncate px-2.5 py-1.5 text-foreground" title={play.description}>
                            <span className="font-medium">{play.batterName}</span>
                            <span className="text-muted"> vs {play.pitcherName}</span>
                          </td>
                          <td className="px-2.5 py-1.5">
                            <span className="rounded border border-border/80 bg-surface-elevated px-1.5 py-0.5 text-[10px] capitalize text-muted">
                              {play.primaryAspect}
                            </span>
                          </td>
                          <td className="px-2.5 py-1.5 text-right font-mono tabular-nums text-muted">
                            {formatSigned(play.actualRunValue)} / {formatSigned(play.expectedRunValue)}
                          </td>
                          <td
                            className={cn(
                              "px-2.5 py-1.5 text-right font-mono tabular-nums",
                              play.batterDeltaScore >= 0
                                ? "text-emerald-600 dark:text-emerald-400"
                                : "text-rose-600 dark:text-rose-400",
                            )}
                          >
                            {formatSigned(play.batterDeltaScore, 1)}
                          </td>
                          <td
                            className={cn(
                              "px-2.5 py-1.5 text-right font-mono tabular-nums",
                              play.pitcherDeltaScore >= 0
                                ? "text-emerald-600 dark:text-emerald-400"
                                : "text-rose-600 dark:text-rose-400",
                            )}
                          >
                            {formatSigned(play.pitcherDeltaScore, 1)}
                          </td>
                          <td className="px-2.5 py-1.5 text-right font-mono tabular-nums text-foreground">
                            {formatSigned(play.battingTeamDeltaScore, 1)}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
