"use client";

import Link from "next/link";
import { useState } from "react";

import { AppNav } from "@/components/features/AppNav";
import { gradeBadgeClass } from "@/components/features/performance/GamePerformancePanel";
import { TeamLogo } from "@/components/ui/TeamLogo";
import {
  ASPECT_META,
  fmtSigned,
  runValueTextClass,
  scoreBarClass,
  scoreTextClass,
} from "@/lib/performance/ratingColors";
import type { RatingAspectId } from "@/lib/performance/ratings";
import type {
  SeasonPlayerRatingSummary,
  SeasonTeamRatingSummary,
} from "@/lib/performance/seasonRatings";
import type { CompactGamePerformanceEntry } from "@/lib/performance/types";
import { cn } from "@/lib/utils";

const ALL_ASPECTS: readonly RatingAspectId[] = [
  "offense",
  "fielding",
  "baserunning",
  "location",
  "stuff",
  "pitching",
];

export function TeamRatingDetail({
  season,
  availableSeasons,
  team,
  hitters,
  pitchers,
  games,
}: {
  season: number;
  availableSeasons: number[];
  team: SeasonTeamRatingSummary;
  hitters: SeasonPlayerRatingSummary[];
  pitchers: SeasonPlayerRatingSummary[];
  games: CompactGamePerformanceEntry[];
}) {
  const [rosterTab, setRosterTab] = useState<"hitters" | "pitchers">("hitters");
  const roster = rosterTab === "hitters" ? hitters : pitchers;

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <AppNav />

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 py-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <TeamLogo teamId={team.teamId} size={52} />
            <div>
              <Link
                href={`/performance?season=${season}`}
                className="text-xs font-medium text-secondary hover:text-foreground hover:underline"
              >
                ← Back to Ratings &amp; Performance
              </Link>
              <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-foreground">
                {team.teamName}
              </h1>
              <p className="text-sm text-secondary">
                {season} Season · {team.wins}-{team.losses} ({team.games} G)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {availableSeasons.map((yr) => (
              <Link
                key={yr}
                href={`/performance/team/${team.teamId}?season=${yr}`}
                className={cn(
                  "rounded-md border px-3 py-1.5 text-xs font-medium transition-colors",
                  yr === season
                    ? "border-foreground/30 bg-surface-elevated text-foreground"
                    : "border-border bg-surface text-secondary hover:bg-hover hover:text-foreground",
                )}
              >
                {yr}
              </Link>
            ))}
          </div>
        </div>

        {/* Summary KPI Cards */}
        <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <div className="rounded-xl border border-border bg-surface p-4">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-secondary">
              Overall
            </div>
            <div className="mt-1.5 flex items-baseline gap-2">
              <span className={cn("font-mono text-2xl font-bold", scoreTextClass(team.overallScore))}>
                {team.overallScore.toFixed(1)}
              </span>
              <span
                className={cn(
                  "rounded border px-1.5 py-0.5 font-mono text-[10px] font-bold",
                  gradeBadgeClass(team.overallGrade),
                )}
              >
                {team.overallGrade}
              </span>
            </div>
          </div>

          <div className="rounded-xl border border-border bg-surface p-4">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-secondary">
              Actual (RE24)
            </div>
            <div className={cn("mt-1.5 font-mono text-2xl font-bold", scoreTextClass(team.actualScore))}>
              {team.actualScore.toFixed(1)}
            </div>
            <div className={cn("font-mono text-[11px]", runValueTextClass(team.actualRunValuePerGame))}>
              {fmtSigned(team.actualRunValuePerGame, 2)} R/G
            </div>
          </div>

          <div className="rounded-xl border border-border bg-surface p-4">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-secondary">
              Expected (xRV)
            </div>
            <div className={cn("mt-1.5 font-mono text-2xl font-bold", scoreTextClass(team.expectedScore))}>
              {team.expectedScore.toFixed(1)}
            </div>
            <div className={cn("font-mono text-[11px]", runValueTextClass(team.expectedRunValuePerGame))}>
              {fmtSigned(team.expectedRunValuePerGame, 2)} R/G
            </div>
          </div>

          <div className="rounded-xl border border-border bg-surface p-4">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-secondary">
              Total Runs
            </div>
            <div className={cn("mt-1.5 font-mono text-2xl font-bold", runValueTextClass(team.totalRunValue))}>
              {fmtSigned(team.totalRunValue, 1)}
            </div>
            <div className="font-mono text-[11px] text-secondary">
              {fmtSigned(team.combinedRunValuePerGame, 2)} R/G
            </div>
          </div>

          <div className="rounded-xl border border-border bg-surface p-4">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-secondary">
              Luck Δ / G
            </div>
            <div className={cn("mt-1.5 font-mono text-2xl font-bold", runValueTextClass(team.luckDeltaPerGame))}>
              {fmtSigned(team.luckDeltaPerGame, 2)}
            </div>
            <div className="text-[11px] text-secondary">Actual − Expected</div>
          </div>

          <div className="rounded-xl border border-border bg-surface p-4">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-secondary">
              Rolling Form
            </div>
            <div className="mt-1.5 flex items-baseline gap-2 font-mono text-sm">
              <span className={scoreTextClass(team.rolling5)}>L5: {team.rolling5.toFixed(1)}</span>
              <span className="text-secondary">|</span>
              <span className={scoreTextClass(team.rolling10)}>L10: {team.rolling10.toFixed(1)}</span>
            </div>
            <div className="mt-1 font-mono text-[11px] text-secondary">
              L20: {team.rolling20.toFixed(1)}
            </div>
          </div>
        </section>

        {/* All 6 Aspects Breakdown */}
        <section className="rounded-xl border border-border bg-surface p-5">
          <h2 className="text-sm font-semibold text-foreground">All 6 Rating Aspects</h2>
          <div className="mt-4 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {ALL_ASPECTS.map((aspect) => {
              const meta = ASPECT_META[aspect];
              const score = team.aspects[aspect];
              return (
                <div key={aspect} className="rounded-lg border border-border/70 bg-surface-elevated p-3.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-foreground">
                      {meta.label}{" "}
                      <span className="font-mono text-[10px] font-normal text-secondary">
                        ({meta.short})
                      </span>
                    </span>
                    <span className={cn("font-mono text-lg font-bold", scoreTextClass(score))}>
                      {score.toFixed(1)}
                    </span>
                  </div>
                  <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-border">
                    <div
                      className={cn("h-full rounded-full", scoreBarClass(score))}
                      style={{ width: `${Math.max(3, Math.min(100, score))}%` }}
                    />
                  </div>
                  <p className="mt-2 text-[11px] leading-snug text-secondary">{meta.description}</p>
                </div>
              );
            })}
          </div>
        </section>

        {/* Recent 10-Game Trend */}
        <section className="rounded-xl border border-border bg-surface p-5">
          <h2 className="text-sm font-semibold text-foreground">Last 10 Games Rating Trend</h2>
          <div className="mt-4 flex h-28 items-end gap-2">
            {team.recentForm.map((s, idx) => (
              <div key={idx} className="flex flex-1 flex-col items-center gap-1">
                <span className={cn("font-mono text-[10px]", scoreTextClass(s))}>
                  {s.toFixed(0)}
                </span>
                <div
                  className={cn("w-full max-w-[44px] rounded-t-md", scoreBarClass(s))}
                  style={{ height: `${Math.max(12, Math.min(100, s))}%` }}
                />
              </div>
            ))}
          </div>
        </section>

        {/* Team Roster Ratings */}
        <section className="rounded-xl border border-border bg-surface">
          <div className="flex items-center justify-between border-b border-border px-4 py-3">
            <h2 className="text-sm font-semibold text-foreground">Roster Ratings</h2>
            <div className="inline-flex rounded-lg border border-border bg-background p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setRosterTab("hitters")}
                className={cn(
                  "rounded-md px-3 py-1 font-medium transition-colors",
                  rosterTab === "hitters"
                    ? "bg-surface-elevated text-foreground"
                    : "text-secondary hover:text-foreground",
                )}
              >
                Hitters ({hitters.length})
              </button>
              <button
                type="button"
                onClick={() => setRosterTab("pitchers")}
                className={cn(
                  "rounded-md px-3 py-1 font-medium transition-colors",
                  rosterTab === "pitchers"
                    ? "bg-surface-elevated text-foreground"
                    : "text-secondary hover:text-foreground",
                )}
              >
                Pitchers ({pitchers.length})
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] border-collapse text-xs">
              <thead>
                <tr className="border-b border-border bg-surface-elevated text-left text-[11px] font-semibold uppercase tracking-wide text-secondary">
                  <th className="px-4 py-2.5">Player</th>
                  <th className="px-2 py-2.5 text-right">G</th>
                  <th className="px-2 py-2.5 text-right">{rosterTab === "hitters" ? "PA" : "BF"}</th>
                  <th className="px-2 py-2.5 text-right">OVR</th>
                  <th className="px-2 py-2.5 text-right">ACT</th>
                  <th className="px-2 py-2.5 text-right">EXP</th>
                  <th className="px-2 py-2.5 text-right">RUNS</th>
                  <th className="px-2 py-2.5 text-right">LUCK</th>
                  <th className="px-2 py-2.5 text-right">{rosterTab === "hitters" ? "OFF" : "LOC"}</th>
                  <th className="px-2 py-2.5 text-right">{rosterTab === "hitters" ? "FLD" : "STF"}</th>
                  <th className="px-2 py-2.5 text-right">{rosterTab === "hitters" ? "BSR" : "PIT"}</th>
                  <th className="px-2 py-2.5 text-right">L10</th>
                  <th className="px-4 py-2.5 text-right">L5</th>
                </tr>
              </thead>
              <tbody>
                {roster.map((p) => {
                  const a1 = rosterTab === "hitters" ? p.aspects.offense : p.aspects.location;
                  const a2 = rosterTab === "hitters" ? p.aspects.fielding : p.aspects.stuff;
                  const a3 = rosterTab === "hitters" ? p.aspects.baserunning : p.aspects.pitching;
                  return (
                    <tr
                      key={p.playerId}
                      className="border-b border-border/60 transition-colors hover:bg-hover last:border-b-0"
                    >
                      <td className="px-4 py-2 font-medium">
                        <Link
                          href={`/performance/player/${p.playerId}?season=${season}`}
                          className="text-foreground hover:underline"
                        >
                          {p.playerName}
                        </Link>
                      </td>
                      <td className="px-2 py-2 text-right font-mono text-secondary">{p.games}</td>
                      <td className="px-2 py-2 text-right font-mono text-secondary">
                        {rosterTab === "hitters" ? p.plateAppearances : p.battersFaced}
                      </td>
                      <td className="px-2 py-2 text-right">
                        <span
                          className={cn(
                            "rounded border px-1.5 py-0.5 font-mono text-[11px] font-bold",
                            gradeBadgeClass(p.overallGrade),
                          )}
                        >
                          {p.overallScore.toFixed(1)}
                        </span>
                      </td>
                      <td className={cn("px-2 py-2 text-right font-mono", scoreTextClass(p.actualScore))}>
                        {p.actualScore.toFixed(1)}
                      </td>
                      <td className={cn("px-2 py-2 text-right font-mono", scoreTextClass(p.expectedScore))}>
                        {p.expectedScore.toFixed(1)}
                      </td>
                      <td className={cn("px-2 py-2 text-right font-mono", runValueTextClass(p.combinedRunValue))}>
                        {fmtSigned(p.combinedRunValue, 1)}
                      </td>
                      <td className="px-2 py-2 text-right font-mono text-foreground">
                        {fmtSigned(p.luckDelta, 1)}
                      </td>
                      <td className={cn("px-2 py-2 text-right font-mono", scoreTextClass(a1 ?? 50))}>
                        {a1 != null ? a1.toFixed(1) : "—"}
                      </td>
                      <td className={cn("px-2 py-2 text-right font-mono", scoreTextClass(a2 ?? 50))}>
                        {a2 != null ? a2.toFixed(1) : "—"}
                      </td>
                      <td className={cn("px-2 py-2 text-right font-mono", scoreTextClass(a3 ?? 50))}>
                        {a3 != null ? a3.toFixed(1) : "—"}
                      </td>
                      <td className={cn("px-2 py-2 text-right font-mono", scoreTextClass(p.rolling10))}>
                        {p.rolling10.toFixed(1)}
                      </td>
                      <td className={cn("px-4 py-2 text-right font-mono", scoreTextClass(p.rolling5))}>
                        {p.rolling5.toFixed(1)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* Recent Games */}
        <section className="rounded-xl border border-border bg-surface">
          <div className="border-b border-border px-4 py-3">
            <h2 className="text-sm font-semibold text-foreground">Recent Games ({games.length})</h2>
          </div>
          <div>
            {games.slice(0, 15).map((g) => {
              const isHome = g.homeId === team.teamId;
              const myRuns = isHome ? g.homeRuns : g.awayRuns;
              const oppRuns = isHome ? g.awayRuns : g.homeRuns;
              const oppAbbrev = isHome ? g.awayAbbrev : g.homeAbbrev;
              const myRating = isHome ? g.homeRating?.overallScore : g.awayRating?.overallScore;
              const won = myRuns > oppRuns;
              return (
                <Link
                  key={g.gamePk}
                  href={`/games/${g.gamePk}`}
                  className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 px-4 py-2.5 text-xs transition-colors hover:bg-hover last:border-b-0"
                >
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-[11px] text-secondary">{g.gameDate}</span>
                    <span className="font-semibold text-foreground">
                      {isHome ? "vs" : "@"} {oppAbbrev}
                    </span>
                    <span
                      className={cn(
                        "font-mono font-semibold",
                        won
                          ? "text-emerald-800 dark:text-emerald-400"
                          : "text-rose-800 dark:text-rose-400",
                      )}
                    >
                      {won ? "W" : "L"} {myRuns}-{oppRuns}
                    </span>
                  </div>
                  <div className="flex items-center gap-3 font-mono text-[11px]">
                    {myRating != null ? (
                      <span className={scoreTextClass(myRating)}>
                        Game Rating: {myRating.toFixed(1)}
                      </span>
                    ) : null}
                    <span className="text-secondary">Inspect →</span>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>
      </main>
    </div>
  );
}
