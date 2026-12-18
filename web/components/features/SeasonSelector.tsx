"use client";

import { AVAILABLE_SEASONS } from "@/lib/seasons";
import { cn } from "@/lib/utils";

interface SeasonSelectorProps {
  season: number;
  onChange: (season: number) => void;
  seasons?: readonly number[];
  label?: string;
  className?: string;
  size?: "sm" | "md";
}

export function SeasonSelector({
  season,
  onChange,
  seasons = AVAILABLE_SEASONS,
  label = "Season",
  className,
  size = "sm",
}: SeasonSelectorProps) {
  return (
    <div className={cn("inline-flex items-center gap-1.5", className)}>
      {label ? (
        <span className="text-[11px] font-medium uppercase tracking-wide text-subtle">
          {label}
        </span>
      ) : null}
      <div
        role="group"
        aria-label={label || "Select season"}
        className="inline-flex items-center rounded-md border border-border bg-surface p-0.5"
      >
        {seasons.map((yr) => {
          const active = yr === season;
          return (
            <button
              key={yr}
              type="button"
              onClick={() => onChange(yr)}
              aria-pressed={active}
              className={cn(
                "rounded font-mono tabular-nums transition-colors",
                size === "sm" ? "px-2 py-1 text-xs" : "px-2.5 py-1.5 text-sm",
                active
                  ? "bg-surface-elevated font-medium text-foreground shadow-sm"
                  : "text-secondary hover:bg-hover hover:text-foreground",
              )}
            >
              {yr}
            </button>
          );
        })}
      </div>
    </div>
  );
}
