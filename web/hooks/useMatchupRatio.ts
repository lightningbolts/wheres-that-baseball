"use client";

import { useEffect, useState } from "react";

import { MATCHUP_CLASSES, type ClassVector } from "@/lib/predictions/matchupModel";

const cache = new Map<string, ClassVector>();

/**
 * Per-outcome log5 + platoon ratio vs league for the current batter/pitcher,
 * fetched once per pairing. Returns null until loaded (or on failure), in
 * which case the count table is used alone.
 */
export function useMatchupRatio(
  batterId: number | null | undefined,
  pitcherId: number | null | undefined,
  batSide: string | null | undefined,
): ClassVector | null {
  const key = batterId && pitcherId ? `${batterId}-${pitcherId}-${batSide ?? ""}` : null;
  const [loaded, setLoaded] = useState<{ key: string; ratio: ClassVector } | null>(null);

  useEffect(() => {
    if (!key || cache.has(key)) return;
    const controller = new AbortController();
    const url = new URL("/api/matchup/odds", window.location.origin);
    url.searchParams.set("batterId", String(batterId));
    url.searchParams.set("pitcherId", String(pitcherId));
    if (batSide) url.searchParams.set("batSide", batSide);

    fetch(url, { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((body: { ratio?: Record<string, number> } | null) => {
        if (!body?.ratio) return;
        const ratio = MATCHUP_CLASSES.map((c) => body.ratio![c] ?? 1);
        cache.set(key, ratio);
        setLoaded({ key, ratio });
      })
      .catch(() => {});
    return () => controller.abort();
  }, [key, batterId, pitcherId, batSide]);

  if (!key) return null;
  return cache.get(key) ?? (loaded?.key === key ? loaded.ratio : null);
}
