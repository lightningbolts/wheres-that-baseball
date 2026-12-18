import type { RatingAspectId, RatingGrade } from "./ratings";

export function gradeBadgeClass(grade: RatingGrade): string {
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

/** High-contrast WCAG-friendly text classes for both light and dark modes. */
export function scoreTextClass(score: number): string {
  if (score >= 75) return "font-semibold text-emerald-800 dark:text-emerald-400";
  if (score >= 60) return "font-medium text-sky-800 dark:text-sky-400";
  if (score >= 45) return "text-foreground";
  if (score >= 30) return "font-medium text-amber-800 dark:text-amber-400";
  return "font-semibold text-rose-800 dark:text-rose-400";
}

export function runValueTextClass(rv: number): string {
  if (rv > 0) return "font-medium text-emerald-800 dark:text-emerald-400";
  if (rv < 0) return "font-medium text-rose-800 dark:text-rose-400";
  return "text-foreground";
}

export function scoreBarClass(score: number): string {
  if (score >= 75) return "bg-emerald-600 dark:bg-emerald-500";
  if (score >= 60) return "bg-sky-600 dark:bg-sky-500";
  if (score >= 45) return "bg-zinc-500 dark:bg-zinc-400";
  if (score >= 30) return "bg-amber-600 dark:bg-amber-500";
  return "bg-rose-600 dark:bg-rose-500";
}

export const ASPECT_META: Record<
  RatingAspectId,
  { label: string; short: string; description: string; group: "Hitting & Fielding" | "Pitching" }
> = {
  offense: {
    label: "Offense",
    short: "OFF",
    description: "Run creation from RE24 actual outcomes blended with EV/LA/spray-angle xRV.",
    group: "Hitting & Fielding",
  },
  fielding: {
    label: "Fielding",
    short: "FLD",
    description: "Defensive out conversion vs. expected contact plus putouts, assists, and error avoidance.",
    group: "Hitting & Fielding",
  },
  baserunning: {
    label: "Baserunning",
    short: "BSR",
    description: "Net stolen-base, caught-stealing, and pickoff run value.",
    group: "Hitting & Fielding",
  },
  location: {
    label: "Location",
    short: "LOC",
    description: "Zone edge/corner command, chases, and called strikes weighted by count leverage.",
    group: "Pitching",
  },
  stuff: {
    label: "Stuff",
    short: "STF",
    description: "Velocity, spin, vertical/horizontal break vs. pitch-type baseline, and whiffs.",
    group: "Pitching",
  },
  pitching: {
    label: "Pitching",
    short: "PIT",
    description: "Overall run prevention blending actual RE24 allowed and expected contact allowed.",
    group: "Pitching",
  },
};

export function fmtSigned(v: number, digits = 2): string {
  const s = Math.abs(v).toFixed(digits);
  return v > 0 ? `+${s}` : v < 0 ? `-${s}` : s;
}
