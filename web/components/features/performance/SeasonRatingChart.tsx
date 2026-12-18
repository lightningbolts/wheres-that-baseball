"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

import { scoreTextClass } from "@/lib/performance/ratingColors";
import type { RatingHistoryPoint } from "@/lib/performance/seasonRatings";
import { cn } from "@/lib/utils";

type RangeMode = "all" | "30" | "10";

const W = 820;
const H = 230;
const PAD_L = 36;
const PAD_R = 16;
const PAD_T = 16;
const PAD_B = 28;
const PLOT_W = W - PAD_L - PAD_R;
const PLOT_H = H - PAD_T - PAD_B;

function barFill(score: number): string {
  if (score >= 75) return "#059669"; // emerald-600
  if (score >= 60) return "#0284c7"; // sky-600
  if (score >= 45) return "#71717a"; // zinc-500
  if (score >= 30) return "#d97706"; // amber-600
  return "#e11d48"; // rose-600
}

function shortDate(iso: string): string {
  if (!iso || iso.length < 10) return iso;
  const [, m, d] = iso.split("-");
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const mi = Number.parseInt(m, 10) - 1;
  return `${months[mi] ?? m} ${Number.parseInt(d, 10)}`;
}

export function SeasonRatingChart({
  title = "Season Rating Trajectory",
  history,
  fallbackRecent,
}: {
  title?: string;
  history?: RatingHistoryPoint[];
  fallbackRecent?: number[];
}) {
  const [range, setRange] = useState<RangeMode>("all");
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const fullPoints: RatingHistoryPoint[] = useMemo(() => {
    if (history && history.length > 0) return history;
    if (!fallbackRecent || fallbackRecent.length === 0) return [];
    return fallbackRecent.map((s, i) => ({
      g: 0,
      d: `Game ${i + 1}`,
      s,
      r: s,
    }));
  }, [history, fallbackRecent]);

  const points = useMemo(() => {
    if (range === "10") return fullPoints.slice(-10);
    if (range === "30") return fullPoints.slice(-30);
    return fullPoints;
  }, [fullPoints, range]);

  const yOf = (score: number) => PAD_T + PLOT_H * (1 - Math.max(0, Math.min(100, score)) / 100);
  const xOf = (idx: number, n: number) =>
    n <= 1 ? PAD_L + PLOT_W / 2 : PAD_L + (idx / (n - 1)) * PLOT_W;

  const linePath = useMemo(() => {
    if (points.length === 0) return "";
    return points
      .map((pt, i) => `${i === 0 ? "M" : "L"}${xOf(i, points.length).toFixed(1)},${yOf(pt.r).toFixed(1)}`)
      .join(" ");
  }, [points]);

  const xTicks = useMemo(() => {
    const n = points.length;
    if (n === 0) return [];
    const count = Math.min(6, n);
    const idxs: number[] = [];
    for (let k = 0; k < count; k += 1) {
      idxs.push(Math.round((k * (n - 1)) / Math.max(1, count - 1)));
    }
    return [...new Set(idxs)];
  }, [points]);

  const activePoint =
    hoveredIdx != null && points[hoveredIdx]
      ? points[hoveredIdx]
      : points[points.length - 1] ?? null;

  const barWidth = Math.max(2, Math.min(28, PLOT_W / Math.max(1, points.length) - 1.5));

  return (
    <section className="rounded-xl border border-border bg-surface p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-foreground">{title}</h2>
          <p className="mt-0.5 text-[11px] text-secondary">
            Bars = individual game ratings (0–100) · Line = 10-game rolling average · Dashed = 50.0
            league avg
          </p>
        </div>

        <div className="inline-flex rounded-lg border border-border bg-background p-0.5 text-xs">
          {(
            [
              ["all", `Full Season (${fullPoints.length})`],
              ["30", "Last 30"],
              ["10", "Last 10"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setRange(id);
                setHoveredIdx(null);
              }}
              className={cn(
                "rounded-md px-2.5 py-1 font-medium transition-colors",
                range === id
                  ? "bg-surface-elevated text-foreground"
                  : "text-secondary hover:text-foreground",
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Live readout bar */}
      {activePoint ? (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/70 bg-surface-elevated px-3 py-1.5 text-xs">
          <div className="flex flex-wrap items-center gap-3 font-mono">
            <span className="font-semibold text-foreground">{shortDate(activePoint.d)}</span>
            <span>
              Game:{" "}
              <strong className={scoreTextClass(activePoint.s)}>{activePoint.s.toFixed(1)}</strong>
            </span>
            <span>
              10G Rolling:{" "}
              <strong className={scoreTextClass(activePoint.r)}>{activePoint.r.toFixed(1)}</strong>
            </span>
          </div>
          {activePoint.g > 0 ? (
            <Link
              href={`/games/${activePoint.g}`}
              className="text-[11px] font-medium text-sky-800 hover:underline dark:text-sky-400"
            >
              Inspect game →
            </Link>
          ) : null}
        </div>
      ) : null}

      {points.length === 0 ? (
        <div className="mt-4 py-10 text-center text-xs text-secondary">
          No game history available for this season.
        </div>
      ) : (
        <div className="mt-3 w-full overflow-x-auto">
          <svg
            viewBox={`0 0 ${W} ${H}`}
            className="h-[220px] w-full min-w-[520px] select-none"
            role="img"
            aria-label={`${title} across ${points.length} games`}
            onMouseLeave={() => setHoveredIdx(null)}
          >
            {/* Horizontal gridlines + Y labels */}
            {[0, 25, 50, 75, 100].map((tick) => {
              const y = yOf(tick);
              const isMid = tick === 50;
              return (
                <g key={tick}>
                  <line
                    x1={PAD_L}
                    x2={W - PAD_R}
                    y1={y}
                    y2={y}
                    stroke="currentColor"
                    strokeOpacity={isMid ? 0.45 : 0.14}
                    strokeWidth={isMid ? 1.25 : 1}
                    strokeDasharray={isMid ? "4 4" : undefined}
                  />
                  <text
                    x={PAD_L - 6}
                    y={y + 3}
                    textAnchor="end"
                    fontSize="10"
                    fill="currentColor"
                    opacity={isMid ? 0.85 : 0.55}
                    className="font-mono"
                  >
                    {tick}
                  </text>
                </g>
              );
            })}

            {/* Individual game bars */}
            {points.map((pt, i) => {
              const cx = xOf(i, points.length);
              const y = yOf(pt.s);
              const h = Math.max(2, yOf(0) - y);
              const isHover = hoveredIdx === i;
              return (
                <g key={`${pt.g}-${i}`}>
                  <rect
                    x={cx - barWidth / 2}
                    y={y}
                    width={barWidth}
                    height={h}
                    fill={barFill(pt.s)}
                    fillOpacity={isHover ? 0.95 : 0.42}
                    rx={1}
                  />
                  {/* Invisible wide hit-area for effortless hover */}
                  <rect
                    x={cx - Math.max(4, PLOT_W / Math.max(1, points.length) / 2)}
                    y={PAD_T}
                    width={Math.max(8, PLOT_W / Math.max(1, points.length))}
                    height={PLOT_H}
                    fill="transparent"
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredIdx(i)}
                  />
                </g>
              );
            })}

            {/* Rolling 10-game smoothed line */}
            {points.length > 1 ? (
              <path
                d={linePath}
                fill="none"
                stroke="currentColor"
                strokeWidth={2.25}
                strokeLinejoin="round"
                strokeLinecap="round"
                className="pointer-events-none text-foreground"
              />
            ) : null}

            {/* Active hover crosshair & point */}
            {hoveredIdx != null && points[hoveredIdx] ? (
              <g className="pointer-events-none">
                <line
                  x1={xOf(hoveredIdx, points.length)}
                  x2={xOf(hoveredIdx, points.length)}
                  y1={PAD_T}
                  y2={yOf(0)}
                  stroke="currentColor"
                  strokeOpacity={0.35}
                  strokeDasharray="2 2"
                />
                <circle
                  cx={xOf(hoveredIdx, points.length)}
                  cy={yOf(points[hoveredIdx].r)}
                  r={4.5}
                  fill="currentColor"
                  className="text-foreground"
                />
              </g>
            ) : null}

            {/* X-axis date labels */}
            {xTicks.map((idx) => (
              <text
                key={idx}
                x={xOf(idx, points.length)}
                y={H - 8}
                textAnchor="middle"
                fontSize="10"
                fill="currentColor"
                opacity={0.65}
                className="font-mono"
              >
                {shortDate(points[idx].d)}
              </text>
            ))}
          </svg>
        </div>
      )}
    </section>
  );
}
