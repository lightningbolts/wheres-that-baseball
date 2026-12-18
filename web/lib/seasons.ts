/**
 * Shared season configuration for multi-season browsing (2026, 2025, 2024).
 */

export const AVAILABLE_SEASONS = [2026, 2025, 2024] as const;
export type SupportedSeason = (typeof AVAILABLE_SEASONS)[number];

/** Default historical/stats season (does not break on Jan 1 before next season starts). */
export const DEFAULT_SEASON: SupportedSeason = 2026;

export function parseSeason(
  value: string | number | null | undefined,
  fallback: number = DEFAULT_SEASON,
): number {
  if (typeof value === "number" && Number.isFinite(value) && value >= 2000 && value <= 2100) {
    return Math.trunc(value);
  }
  if (typeof value === "string") {
    const parsed = Number.parseInt(value, 10);
    if (Number.isFinite(parsed) && parsed >= 2000 && parsed <= 2100) {
      return parsed;
    }
  }
  return fallback;
}

export function defaultDateForSeason(season: number): string {
  if (season === 2024) return "2024-09-29";
  if (season === 2025) return "2025-09-28";
  if (season === 2026) return "2026-09-27";
  return `${season}-07-04`;
}

export function seasonDateBounds(season: number): { start: string; end: string } {
  return {
    start: `${season}-03-01`,
    end: `${season}-11-15`,
  };
}
