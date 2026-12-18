"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { AppNav } from "@/components/features/AppNav";
import { SeasonSelector } from "@/components/features/SeasonSelector";
import { TeamLogo } from "@/components/ui/TeamLogo";
import { usePlayerSearch } from "@/hooks/usePlayerBip";
import type { PlayerBipIndexEntry, PlayerProfileRole } from "@/lib/mlb/playerBip";
import { DEFAULT_SEASON } from "@/lib/seasons";

function roleLabel(roles: PlayerProfileRole[] | undefined): string {
  const set = new Set(roles ?? []);
  if (set.has("batter") && set.has("pitcher")) return "Both";
  if (set.has("pitcher")) return "Pitcher";
  return "Batter";
}

function PlayerSearchBox({
  query,
  onQueryChange,
  suggestions,
  isLoading,
  onSelect,
}: {
  query: string;
  onQueryChange: (value: string) => void;
  suggestions: PlayerBipIndexEntry[];
  isLoading: boolean;
  onSelect: (player: PlayerBipIndexEntry) => void;
}) {
  const [open, setOpen] = useState(false);

  return (
    <div className="relative w-full max-w-xl">
      <label className="sr-only" htmlFor="player-search">
        Search players
      </label>
      <input
        id="player-search"
        type="search"
        value={query}
        onChange={(e) => {
          onQueryChange(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => {
          window.setTimeout(() => setOpen(false), 150);
        }}
        placeholder="Search players by name…"
        autoComplete="off"
        className="h-11 w-full rounded-lg border border-border bg-surface px-3 text-sm text-foreground outline-none ring-0 placeholder:text-subtle focus:border-border-strong"
      />
      {open && (suggestions.length > 0 || isLoading || query.trim()) ? (
        <ul className="absolute z-20 mt-1 max-h-72 w-full overflow-y-auto rounded-lg border border-border bg-surface shadow-lg">
          {isLoading && suggestions.length === 0 ? (
            <li className="px-3 py-2 text-xs text-muted">Searching…</li>
          ) : null}
          {!isLoading && suggestions.length === 0 && query.trim() ? (
            <li className="px-3 py-2 text-xs text-muted">No players found</li>
          ) : null}
          {suggestions.map((player) => (
            <li key={player.playerId}>
              <button
                type="button"
                className="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-hover"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  onSelect(player);
                  setOpen(false);
                }}
              >
                {player.teamId ? <TeamLogo teamId={player.teamId} size={28} /> : null}
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="block truncate text-[13px] font-medium text-foreground">
                      {player.name}
                    </span>
                    <span className="shrink-0 rounded border border-border px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-muted">
                      {roleLabel(player.roles)}
                    </span>
                  </span>
                  <span className="text-[11px] text-muted">
                    <span className="sm:hidden">
                      {player.teamAbbrev ?? "—"} · {player.bipCount} BIP · {player.venueCount} parks
                    </span>
                    <span className="hidden sm:inline">
                      {player.teamAbbrev ?? "—"} · {player.bipCount} BIP · {player.hitCount} hits ·{" "}
                      {player.venueCount} parks
                    </span>
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

export function PlayersBrowser({ initialSeason = DEFAULT_SEASON }: { initialSeason?: number }) {
  const router = useRouter();
  const [season, setSeason] = useState(initialSeason);
  const { query, setQuery, suggestions, isLoading } = usePlayerSearch(season);

  const handleSeasonChange = (nextSeason: number) => {
    setSeason(nextSeason);
    router.replace(`/players?season=${nextSeason}`, { scroll: false });
  };

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <AppNav />
      <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-3 py-6 sm:px-4 sm:py-8">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-xl font-medium text-foreground sm:text-2xl">Players</h1>
            <p className="mt-2 max-w-2xl text-[13px] text-muted sm:text-sm">
              Search for a batter or pitcher across 2024–2026 — season hitting/pitching lines,
              spray charts and trajectories for balls in play, plus nerd standings contribution.
            </p>
          </div>
          <SeasonSelector season={season} onChange={handleSeasonChange} />
        </div>

        <div className="mt-5 sm:mt-6">
          <PlayerSearchBox
            query={query}
            onQueryChange={setQuery}
            suggestions={suggestions}
            isLoading={isLoading}
            onSelect={(player) => {
              setQuery(player.name);
              router.push(`/players/${player.playerId}?season=${season}`);
            }}
          />
        </div>

        <div className="mt-8 rounded-xl border border-border bg-surface px-4 py-10 text-center sm:mt-10 sm:px-6 sm:py-12">
          <p className="text-sm text-secondary">
            Start typing a player name to explore season BIP.
          </p>
          <p className="mt-2 text-xs text-muted">
            Suggestions include batters and pitchers.{" "}
            <Link href="/nerd" className="underline-offset-2 hover:underline">
              Nerd standings
            </Link>{" "}
            attribution appears on each player page.
          </p>
        </div>
      </div>
    </div>
  );
}
