"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import type { SearchEntityKind, SearchResponse } from "@/lib/search/types";
import { cn } from "@/lib/utils";

const KIND_BADGE: Record<SearchEntityKind, string> = {
  play: "bg-amber-500/15 text-amber-900 border-amber-700/30 dark:text-amber-300 dark:border-amber-500/30",
  player: "bg-emerald-500/15 text-emerald-900 border-emerald-700/30 dark:text-emerald-300 dark:border-emerald-500/30",
  team: "bg-sky-500/15 text-sky-900 border-sky-700/30 dark:text-sky-300 dark:border-sky-500/30",
  game: "bg-indigo-500/15 text-indigo-400 border-indigo-500/30",
  page: "bg-slate-500/15 text-slate-400 border-slate-500/30",
};

function SearchIcon({ className }: { className?: string }) {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className={className}
    >
      <circle cx="11" cy="11" r="8" />
      <path d="m21 21-4.3-4.3" />
    </svg>
  );
}

export function SearchCommand() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<SearchResponse | null>(null);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((prev) => !prev);
      } else if (e.key === "Escape") {
        setOpen(false);
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (open) {
      setSelectedIndex(0);
      setTimeout(() => inputRef.current?.focus(), 10);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const ctrl = new AbortController();
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetch(
          `/api/search?q=${encodeURIComponent(query)}&limit=12&live=1`,
          { signal: ctrl.signal },
        );
        if (!res.ok) return;
        const body = (await res.json()) as SearchResponse;
        setData(body);
        setSelectedIndex(0);
      } catch {
        // Ignore abort
      } finally {
        setLoading(false);
      }
    }, 140);

    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [open, query]);

  const results = data?.results ?? [];

  const submitFullSearch = () => {
    setOpen(false);
    router.push(`/search?q=${encodeURIComponent(query)}`);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Search baseball (Cmd+K)"
        className="flex h-8 shrink-0 items-center gap-1.5 rounded-md border border-border bg-surface px-2.5 text-xs text-secondary transition-colors hover:bg-hover hover:text-foreground"
      >
        <SearchIcon />
        <span className="hidden sm:inline">Search</span>
        <kbd className="hidden rounded border border-border px-1 py-0.5 font-mono text-[10px] text-muted md:inline">
          ⌘K
        </kbd>
      </button>

      {open ? (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 px-4 pt-20 backdrop-blur-[2px]"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Global baseball search"
            className="w-full max-w-2xl overflow-hidden rounded-xl border border-border bg-surface-elevated shadow-2xl"
          >
            <div className="flex items-center gap-2 border-b border-border px-4 py-3">
              <SearchIcon className="text-muted" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "ArrowDown") {
                    e.preventDefault();
                    setSelectedIndex((i) => Math.min(results.length - 1, i + 1));
                  } else if (e.key === "ArrowUp") {
                    e.preventDefault();
                    setSelectedIndex((i) => Math.max(0, i - 1));
                  } else if (e.key === "Enter") {
                    e.preventDefault();
                    const picked = results[selectedIndex];
                    if (picked) {
                      setOpen(false);
                      router.push(picked.href);
                    } else {
                      submitFullSearch();
                    }
                  }
                }}
                placeholder='Search plays, players, teams, games (e.g. "walk-off HR 9th NYY")...'
                className="w-full bg-transparent text-sm text-foreground placeholder:text-muted focus:outline-none"
              />
              {loading ? (
                <span className="text-[11px] text-muted">Searching…</span>
              ) : (
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="rounded border border-border px-1.5 py-0.5 font-mono text-[10px] text-muted hover:text-foreground"
                >
                  ESC
                </button>
              )}
            </div>

            <div className="max-h-[420px] overflow-y-auto p-2">
              {results.length === 0 ? (
                <div className="px-4 py-8 text-center text-xs text-muted">
                  {loading ? "Searching baseball database & live feeds…" : "No matching results yet. Try a player, team, game, or play."}
                </div>
              ) : (
                results.map((item, idx) => (
                  <Link
                    key={item.id}
                    href={item.href}
                    onClick={() => setOpen(false)}
                    className={cn(
                      "flex items-start justify-between gap-3 rounded-lg px-3 py-2.5 text-xs transition-colors",
                      idx === selectedIndex
                        ? "bg-hover text-foreground"
                        : "text-secondary hover:bg-hover hover:text-foreground",
                    )}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span
                          className={cn(
                            "rounded border px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase",
                            KIND_BADGE[item.kind],
                          )}
                        >
                          {item.kind}
                        </span>
                        {item.isLive ? (
                          <span className="rounded bg-rose-500/20 px-1.5 py-0.5 text-[9px] font-semibold text-rose-900 dark:text-rose-300">
                            LIVE
                          </span>
                        ) : null}
                        <span className="truncate font-semibold text-foreground">{item.title}</span>
                      </div>
                      <p className="mt-1 line-clamp-1 text-[11px] text-muted">{item.snippet}</p>
                    </div>
                    <span className="shrink-0 font-mono text-[10px] text-muted">
                      {item.subtitle}
                    </span>
                  </Link>
                ))
              )}
            </div>

            <div className="flex items-center justify-between border-t border-border bg-surface px-4 py-2 text-[11px] text-muted">
              <span>
                {data ? `${data.total} matches · ${data.latencyMs}ms` : "Type to search everything"}
                {data && data.liveGamesSearched > 0
                  ? ` · ${data.liveGamesSearched} live games indexed`
                  : ""}
              </span>
              <button
                type="button"
                onClick={submitFullSearch}
                className="font-medium text-foreground hover:underline"
              >
                Open full search →
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
