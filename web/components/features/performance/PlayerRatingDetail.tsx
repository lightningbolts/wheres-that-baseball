import Link from "next/link";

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
import type { SeasonPlayerRatingSummary } from "@/lib/performance/seasonRatings";
import { cn } from "@/lib/utils";

const ALL_ASPECTS: readonly RatingAspectId[] = [
  "offense",
  "fielding",
  "baserunning",
  "location",
  "stuff",
  "pitching",
];

export function PlayerRatingDetail({
  season,
  availableSeasons,
  player,
  otherSeasons,
}: {
  season: number;
  availableSeasons: number[];
  player: SeasonPlayerRatingSummary;
  otherSeasons: Array<{ season: number; data: SeasonPlayerRatingSummary }>;
}) {
  const roleLabel =
    player.role === "two-way" ? "Two-Way" : player.role === "pitcher" ? "Pitcher" : "Hitter";
  const presentAspects = ALL_ASPECTS.filter((a) => player.aspects[a] != null);

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <AppNav />

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 py-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <TeamLogo teamId={player.teamId} size={48} />
            <div>
              <div className="flex items-center gap-2 text-xs text-secondary">
                <Link
                  href={`/performance?season=${season}`}
                  className="hover:text-foreground hover:underline"
                >
                  ← Ratings &amp; Performance
                </Link>
                <span>·</span>
                <Link
                  href={`/performance/team/${player.teamId}?season=${season}`}
                  className="hover:text-foreground hover:underline"
                >
                  {player.teamAbbrev} Team Page
                </Link>
              </div>
              <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-foreground">
                {player.playerName}
              </h1>
              <div className="mt-0.5 flex flex-wrap items-center gap-2 text-sm text-secondary">
                <span>
                  {season} · {roleLabel} · {player.games} G
                </span>
                <span>·</span>
                <Link
                  href={`/players/${player.playerId}`}
                  className="font-medium text-sky-800 hover:underline dark:text-sky-400"
                >
                  Full Statcast Profile →
                </Link>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {availableSeasons.map((yr) => (
              <Link
                key={yr}
                href={`/performance/player/${player.playerId}?season=${yr}`}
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

        {/* KPI Cards */}
        <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <div className="rounded-xl border border-border bg-surface p-4">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-secondary">
              Overall
            </div>
            <div className="mt-1.5 flex items-baseline gap-2">
              <span className={cn("font-mono text-2xl font-bold", scoreTextClass(player.overallScore))}>
                {player.overallScore.toFixed(1)}
              </span>
              <span
                className={cn(
                  "rounded border px-1.5 py-0.5 font-mono text-[10px] font-bold",
                  gradeBadgeClass(player.overallGrade),
                )}
              >
                {player.overallGrade}
              </span>
            </div>
          </div>

          <div className="rounded-xl border border-border bg-surface p-4">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-secondary">
              Actual (RE24)
            </div>
            <div className={cn("mt-1.5 font-mono text-2xl font-bold", scoreTextClass(player.actualScore))}>
              {player.actualScore.toFixed(1)}
            </div>
            <div className={cn("font-mono text-[11px]", runValueTextClass(player.actualRunValue))}>
              {fmtSigned(player.actualRunValue, 1)} R
            </div>
          </div>

          <div className="rounded-xl border border-border bg-surface p-4">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-secondary">
              Expected (xRV)
            </div>
            <div className={cn("mt-1.5 font-mono text-2xl font-bold", scoreTextClass(player.expectedScore))}>
              {player.expectedScore.toFixed(1)}
            </div>
            <div className={cn("font-mono text-[11px]", runValueTextClass(player.expectedRunValue))}>
              {fmtSigned(player.expectedRunValue, 1)} R
            </div>
          </div>

          <div className="rounded-xl border border-border bg-surface p-4">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-secondary">
              Total Runs
            </div>
            <div className={cn("mt-1.5 font-mono text-2xl font-bold", runValueTextClass(player.combinedRunValue))}>
              {fmtSigned(player.combinedRunValue, 1)}
            </div>
            <div className="font-mono text-[11px] text-secondary">
              {fmtSigned(player.runValuePerGame, 2)} R/G
            </div>
          </div>

          <div className="rounded-xl border border-border bg-surface p-4">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-secondary">
              Luck Δ
            </div>
            <div className={cn("mt-1.5 font-mono text-2xl font-bold", runValueTextClass(player.luckDelta))}>
              {fmtSigned(player.luckDelta, 1)}
            </div>
            <div className="text-[11px] text-secondary">Actual − Expected</div>
          </div>

          <div className="rounded-xl border border-border bg-surface p-4">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-secondary">
              Volume
            </div>
            <div className="mt-1.5 font-mono text-lg font-bold text-foreground">
              {player.role === "pitcher"
                ? `${player.battersFaced} BF`
                : `${player.plateAppearances} PA`}
            </div>
            <div className="font-mono text-[11px] text-secondary">
              {player.pitchesThrown > 0 ? `${player.pitchesThrown} pitches` : `${player.games} games`}
            </div>
          </div>
        </section>

        {/* Aspect Breakdown */}
        <section className="rounded-xl border border-border bg-surface p-5">
          <h2 className="text-sm font-semibold text-foreground">Detailed Aspect Breakdown</h2>
          <div className="mt-4 grid gap-4 md:grid-cols-3">
            {presentAspects.map((aspect) => {
              const meta = ASPECT_META[aspect];
              const score = player.aspects[aspect] ?? 50;
              return (
                <div key={aspect} className="rounded-lg border border-border/70 bg-surface-elevated p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-foreground">
                      {meta.label}{" "}
                      <span className="font-mono text-[10px] font-normal text-secondary">
                        ({meta.short})
                      </span>
                    </span>
                    <span className={cn("font-mono text-xl font-bold", scoreTextClass(score))}>
                      {score.toFixed(1)}
                    </span>
                  </div>
                  <div className="mt-2.5 h-2.5 w-full overflow-hidden rounded-full bg-border">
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

        {/* Rolling Form */}
        <section className="grid gap-4 md:grid-cols-2">
          <div className="rounded-xl border border-border bg-surface p-5">
            <h2 className="text-sm font-semibold text-foreground">Rolling Form</h2>
            <div className="mt-4 grid grid-cols-3 gap-3 text-center">
              <div className="rounded-lg border border-border/70 bg-surface-elevated p-3">
                <div className="text-[10px] font-semibold uppercase text-secondary">Season</div>
                <div className={cn("mt-1 font-mono text-xl font-bold", scoreTextClass(player.overallScore))}>
                  {player.overallScore.toFixed(1)}
                </div>
              </div>
              <div className="rounded-lg border border-border/70 bg-surface-elevated p-3">
                <div className="text-[10px] font-semibold uppercase text-secondary">Last 10</div>
                <div className={cn("mt-1 font-mono text-xl font-bold", scoreTextClass(player.rolling10))}>
                  {player.rolling10.toFixed(1)}
                </div>
              </div>
              <div className="rounded-lg border border-border/70 bg-surface-elevated p-3">
                <div className="text-[10px] font-semibold uppercase text-secondary">Last 5</div>
                <div className={cn("mt-1 font-mono text-xl font-bold", scoreTextClass(player.rolling5))}>
                  {player.rolling5.toFixed(1)}
                </div>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-border bg-surface p-5">
            <h2 className="text-sm font-semibold text-foreground">Last 10 Games Trend</h2>
            <div className="mt-4 flex h-24 items-end gap-1.5">
              {player.recentForm.map((s, idx) => (
                <div key={idx} className="flex flex-1 flex-col items-center gap-1">
                  <span className={cn("font-mono text-[9px]", scoreTextClass(s))}>
                    {s.toFixed(0)}
                  </span>
                  <div
                    className={cn("w-full rounded-t-sm", scoreBarClass(s))}
                    style={{ height: `${Math.max(12, Math.min(100, s))}%` }}
                  />
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Multi-Season Comparison */}
        {otherSeasons.length > 0 ? (
          <section className="overflow-x-auto rounded-xl border border-border bg-surface">
            <div className="border-b border-border px-4 py-3">
              <h2 className="text-sm font-semibold text-foreground">Season-by-Season History</h2>
            </div>
            <table className="w-full min-w-[600px] border-collapse text-xs">
              <thead>
                <tr className="border-b border-border bg-surface-elevated text-left text-[11px] font-semibold uppercase tracking-wide text-secondary">
                  <th className="px-4 py-2.5">Season</th>
                  <th className="px-2 py-2.5">Team</th>
                  <th className="px-2 py-2.5 text-right">G</th>
                  <th className="px-2 py-2.5 text-right">OVR</th>
                  <th className="px-2 py-2.5 text-right">ACT</th>
                  <th className="px-2 py-2.5 text-right">EXP</th>
                  <th className="px-2 py-2.5 text-right">RUNS</th>
                  <th className="px-4 py-2.5 text-right">LUCK</th>
                </tr>
              </thead>
              <tbody>
                {otherSeasons.map(({ season: yr, data: d }) => (
                  <tr
                    key={yr}
                    className={cn(
                      "border-b border-border/60 last:border-b-0",
                      yr === season ? "bg-surface-elevated/60 font-semibold" : "hover:bg-hover",
                    )}
                  >
                    <td className="px-4 py-2 font-mono">
                      <Link
                        href={`/performance/player/${player.playerId}?season=${yr}`}
                        className="text-foreground hover:underline"
                      >
                        {yr}
                      </Link>
                    </td>
                    <td className="px-2 py-2 font-mono text-secondary">{d.teamAbbrev}</td>
                    <td className="px-2 py-2 text-right font-mono text-secondary">{d.games}</td>
                    <td className={cn("px-2 py-2 text-right font-mono", scoreTextClass(d.overallScore))}>
                      {d.overallScore.toFixed(1)}
                    </td>
                    <td className={cn("px-2 py-2 text-right font-mono", scoreTextClass(d.actualScore))}>
                      {d.actualScore.toFixed(1)}
                    </td>
                    <td className={cn("px-2 py-2 text-right font-mono", scoreTextClass(d.expectedScore))}>
                      {d.expectedScore.toFixed(1)}
                    </td>
                    <td className={cn("px-2 py-2 text-right font-mono", runValueTextClass(d.combinedRunValue))}>
                      {fmtSigned(d.combinedRunValue, 1)}
                    </td>
                    <td className="px-4 py-2 text-right font-mono text-foreground">
                      {fmtSigned(d.luckDelta, 1)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        ) : null}
      </main>
    </div>
  );
}
