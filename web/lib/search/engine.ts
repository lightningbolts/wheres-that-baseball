import type { ParsedSearchQuery, SearchDocument, SearchEntityKind, SearchResult } from "./types";

const KIND_WEIGHT: Record<SearchEntityKind, number> = {
  player: 1.25,
  team: 1.15,
  play: 1.05,
  game: 1.0,
  page: 0.95,
};

export interface SearchFilterOptions {
  type?: SearchEntityKind | "all";
  season?: number;
  team?: string;
  liveOnly?: boolean;
  limit?: number;
}

export function scoreAndFilterDocuments(
  docs: readonly SearchDocument[],
  parsed: ParsedSearchQuery,
  options: SearchFilterOptions = {},
): {
  results: SearchResult[];
  counts: Record<SearchEntityKind | "all", number>;
  total: number;
} {
  const counts: Record<SearchEntityKind | "all", number> = {
    all: 0,
    play: 0,
    player: 0,
    team: 0,
    game: 0,
    page: 0,
  };

  const targetSeason = options.season ?? parsed.season;
  const targetTeam = (options.team ?? parsed.teamAbbrev)?.toUpperCase();
  const targetType = options.type && options.type !== "all" ? options.type : undefined;
  const requireLive = options.liveOnly || false;
  const phrase = parsed.raw.toLowerCase();

  const scored: SearchResult[] = [];

  const hasPlayFilter = Boolean(
    parsed.eventType ||
      parsed.inning ||
      parsed.halfInning ||
      parsed.extraInnings ||
      parsed.walkOff ||
      parsed.grandSlam ||
      parsed.basesLoaded ||
      parsed.risp ||
      parsed.twoOuts,
  );

  for (const doc of docs) {
    if (targetSeason && doc.season && doc.season !== targetSeason) continue;
    if (
      targetTeam &&
      doc.kind !== "page" &&
      doc.teamAbbrev?.toUpperCase() !== targetTeam &&
      doc.opponentAbbrev?.toUpperCase() !== targetTeam
    ) {
      continue;
    }
    if (requireLive && !doc.isLive) continue;

    // If user entered a structured play query (e.g. "bottom of the 9th walkoff"),
    // exclude non-play docs that don't have inning/walkoff metadata
    if (hasPlayFilter && doc.kind !== "play") continue;

    // Structured natural-language filters on plays
    if (doc.kind === "play") {
      if (parsed.eventType && doc.eventType && !doc.eventType.includes(parsed.eventType)) {
        continue;
      }
      if (parsed.inning && doc.inning !== parsed.inning) continue;
      if (parsed.halfInning && doc.halfInning && doc.halfInning !== parsed.halfInning) continue;
      if (parsed.extraInnings && (doc.inning ?? 0) < 10) continue;
      if (
        parsed.walkOff &&
        !doc.tags.includes("walk-off") &&
        !doc.searchText.includes("walk-off") &&
        !doc.searchText.includes("walkoff") &&
        !doc.searchText.includes("walk off")
      ) {
        continue;
      }
      if (parsed.grandSlam && !doc.tags.includes("grand slam") && !doc.searchText.includes("grand slam")) {
        continue;
      }
      if (
        parsed.basesLoaded &&
        !doc.tags.includes("bases loaded") &&
        !doc.searchText.includes("bases loaded")
      ) {
        continue;
      }
      if (parsed.risp && !doc.tags.includes("risp") && !doc.searchText.includes("risp")) continue;
      if (parsed.twoOuts && !doc.tags.includes("two outs") && !doc.searchText.includes("2 outs")) {
        continue;
      }
    }

    const haystack = doc.searchText;
    const titleLower = doc.title.toLowerCase();

    // If query has no text terms, accept matching structured filters
    const matchedTerms: string[] = [];
    let score = 0;

    if (parsed.terms.length === 0) {
      score = 1;
    } else {
      for (const term of parsed.terms) {
        if (titleLower === term) {
          score += 12;
          matchedTerms.push(term);
        } else if (titleLower.includes(term)) {
          score += 6;
          matchedTerms.push(term);
        } else if (haystack.includes(term)) {
          score += 2.5;
          matchedTerms.push(term);
        } else if (doc.tags.some((t) => t.toLowerCase().includes(term))) {
          score += 3;
          matchedTerms.push(term);
        }
      }
      if (matchedTerms.length === 0) continue;
      // Require strong coverage for multi-term queries (allow slight flexibility)
      const coverage = matchedTerms.length / parsed.terms.length;
      if (parsed.terms.length >= 3 && coverage < 0.5) continue;
      score *= 0.5 + coverage;
      if (phrase.length >= 3 && titleLower.includes(phrase)) score += 8;
      if (phrase.length >= 4 && haystack.includes(phrase)) score += 4;
    }

    // Mild boosts for exact natural-language intent matches
    if (parsed.kindHint === doc.kind) score += 2.5;
    if (hasPlayFilter && doc.kind === "play") score += 4;
    if (doc.isLive) score += parsed.liveOnly ? 10 : 1.5;
    if (typeof doc.rating === "number") score += (doc.rating - 50) * 0.02;
    score *= KIND_WEIGHT[doc.kind];

    counts.all += 1;
    counts[doc.kind] += 1;

    if (targetType && doc.kind !== targetType) continue;

    scored.push({
      ...doc,
      score: Math.round(score * 100) / 100,
      matchedTerms,
    });
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return (b.date ?? "").localeCompare(a.date ?? "");
  });

  const limit = Math.max(1, Math.min(100, options.limit ?? 30));
  return {
    results: scored.slice(0, limit),
    counts,
    total: scored.length,
  };
}
