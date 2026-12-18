"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

import { AppNav } from "@/components/features/AppNav";
import { Skeleton } from "@/components/ui/Skeleton";
import type { SearchEntityKind, SearchResponse } from "@/lib/search/types";
import { cn } from "@/lib/utils";

const KIND_TABS: Array<[SearchEntityKind | "all", string]> = [
  ["all", "All"],
  ["play", "Plays"],
  ["player", "Players"],
  ["team", "Teams"],
  ["game", "Games"],
  ["page", "Pages"],
];

const SUGGESTIONS = [
  "Aaron Judge",
  "Tarik Skubal",
  "Dodgers 2026",
  "walk-off HR 9th inning",
  "bases loaded strikeout",
  "RE24",
  "live",
];

export function SearchPageClient({ initialQuery = "" }: { initialQuery?: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [query, setQuery] = useState(initialQuery || searchParams.get("q") || "");
  const [type, setType] = useState<SearchEntityKind | "all">("all");
  const [season, setSeason] = useState<string>("");
  const [includeLive, setIncludeLive] = useState(true);
  const [data, setData] = useState<SearchResponse | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const ctrl = new AbortController();
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const params = new URLSearchParams();
        if (query.trim()) params.set("q", query.trim());
        params.set("type", type);
        if (season) params.set("season", season);
        params.set("live", includeLive ? "1" : "0");
        params.set("limit", "50");

        const res = await fetch(`/api/search?${params.toString()}`, { signal: ctrl.signal });
        if (!res.ok) return;
        const body = (await res.json()) as SearchResponse;
        setData(body);
      } catch {
        // Ignore abort
      } finally {
        setLoading(false);
      }
    }, 150);

    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [query, type, season, includeLive]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    router.replace(`/search?q=${encodeURIComponent(query)}`, { scroll: false });
  };

  const parsed = data?.parsed;
  const intentChips: string[] = [];
  if (parsed?.teams?.length) intentChips.push(`Teams: ${parsed.teams.join(" vs ")}`);
  if (parsed?.winnerTeam && parsed?.loserTeam) {
    intentChips.push(`${parsed.winnerTeam} beat ${parsed.loserTeam}`);
  }
  if (parsed?.pitcherTerms?.length) intentChips.push(`Pitcher: ${parsed.pitcherTerms.join(" ")}`);
  if (parsed?.batterTerms?.length) intentChips.push(`Batter: ${parsed.batterTerms.join(" ")}`);
  if (parsed?.season) intentChips.push(`Season: ${parsed.season}`);
  if (parsed?.eventType) intentChips.push(`Event: ${parsed.eventType}`);
  if (parsed?.halfInning) intentChips.push(parsed.halfInning === "bottom" ? "Bottom" : "Top");
  if (parsed?.inning) intentChips.push(`Inning: ${parsed.inning}`);
  if (parsed?.extraInnings) intentChips.push("Extra Innings");
  if (parsed?.walkOff) intentChips.push("Walk-off");
  if (parsed?.grandSlam) intentChips.push("Grand Slam");
  if (parsed?.basesLoaded) intentChips.push("Bases Loaded");
  if (parsed?.liveOnly) intentChips.push("Live Only");

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <AppNav />

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-5 px-4 py-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Baseball Search</h1>
          <p className="mt-1 text-sm text-secondary">
            Full-text &amp; natural-language search across plays, live events, players, teams,
            games, ratings, and pages.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-wrap gap-2">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder='Try "walk-off HR in 9th inning NYY", "Tarik Skubal", "LAD 2026", or "live"...'
            className="h-11 min-w-[260px] flex-1 rounded-lg border border-border bg-surface px-4 text-sm text-foreground placeholder:text-muted focus:outline-none focus:ring-1 focus:ring-foreground/30"
          />
          <select
            value={season}
            onChange={(e) => setSeason(e.target.value)}
            className="h-11 rounded-lg border border-border bg-surface px-3 text-xs text-foreground"
            aria-label="Filter by season"
          >
            <option value="">All Seasons</option>
            <option value="2026">2026</option>
            <option value="2025">2025</option>
          </select>
          <button
            type="button"
            onClick={() => setIncludeLive((v) => !v)}
            className={cn(
              "h-11 rounded-lg border px-3 text-xs font-medium transition-colors",
              includeLive
                ? "border-rose-700/40 bg-rose-500/15 text-rose-900 dark:border-rose-500/40 dark:text-rose-300"
                : "border-border bg-surface text-secondary hover:text-foreground",
            )}
          >
            {includeLive ? "● Realtime Live ON" : "Realtime Live OFF"}
          </button>
        </form>

        {/* Suggestions & Detected Intent */}
        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          {intentChips.length > 0 ? (
            <>
              <span className="text-muted">Detected:</span>
              {intentChips.map((chip) => (
                <span
                  key={chip}
                  className="rounded-full border border-emerald-700/35 bg-emerald-500/10 px-2.5 py-0.5 font-medium text-emerald-900 dark:border-emerald-500/30 dark:text-emerald-300"
                >
                  {chip}
                </span>
              ))}
            </>
          ) : (
            <>
              <span className="text-muted">Try:</span>
              {SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setQuery(s)}
                  className="rounded-full border border-border bg-surface px-2.5 py-0.5 text-secondary transition-colors hover:bg-hover hover:text-foreground"
                >
                  {s}
                </button>
              ))}
            </>
          )}
        </div>

        {/* Category Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex flex-wrap rounded-lg border border-border bg-surface p-1 text-xs">
            {KIND_TABS.map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setType(id)}
                className={cn(
                  "rounded-md px-3 py-1.5 font-medium transition-colors",
                  type === id
                    ? "bg-surface-elevated text-foreground shadow-sm"
                    : "text-secondary hover:text-foreground",
                )}
              >
                {label}
                {data ? (
                  <span className="ml-1.5 font-mono text-[10px] text-muted">
                    {data.counts[id]}
                  </span>
                ) : null}
              </button>
            ))}
          </div>

          {data ? (
            <span className="font-mono text-[11px] text-muted">
              {data.total} results · {data.latencyMs}ms
              {data.liveGamesSearched > 0 ? ` · ${data.liveGamesSearched} live feeds` : ""}
            </span>
          ) : null}
        </div>

        {loading && !data ? (
          <div className="space-y-2.5">
            <Skeleton className="h-16 w-full rounded-xl" />
            <Skeleton className="h-16 w-full rounded-xl" />
            <Skeleton className="h-16 w-full rounded-xl" />
          </div>
        ) : data && data.results.length > 0 ? (
          <div className="grid gap-2.5">
            {data.results.map((item) => (
              <Link
                key={item.id}
                href={item.href}
                className="flex flex-col gap-1 rounded-xl border border-border bg-surface p-4 transition-colors hover:bg-hover"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="rounded border border-border bg-surface-elevated px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-secondary">
                      {item.kind}
                    </span>
                    {item.isLive ? (
                      <span className="rounded bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-rose-900 dark:text-rose-300">
                        LIVE
                      </span>
                    ) : null}
                    <span className="text-sm font-semibold text-foreground">{item.title}</span>
                  </div>
                  <span className="font-mono text-[11px] text-muted">{item.subtitle}</span>
                </div>
                <p className="text-xs leading-relaxed text-secondary">{item.snippet}</p>
              </Link>
            ))}
          </div>
        ) : (
          <div className="rounded-xl border border-border bg-surface p-8 text-center text-sm text-muted">
            No matching baseball events, players, teams, or games found.
          </div>
        )}
      </main>
    </div>
  );
}
