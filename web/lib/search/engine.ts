import type { ParsedSearchQuery, SearchDocument, SearchEntityKind, SearchResult } from "./types";

const KIND_WEIGHT: Record<SearchEntityKind, number> = {
  player: 1.25,
  team: 1.15,
  play: 1.05,
  game: 1.05,
  page: 0.95,
};

export interface SearchFilterOptions {
  type?: SearchEntityKind | "all";
  season?: number;
  team?: string;
  liveOnly?: boolean;
  limit?: number;
}

/** Fast bounded Damerau-Levenshtein distance (treats adjacent transpositions like ie/ei as 1 edit). */
export function editDistanceBounded(a: string, b: string, maxDist: number): number {
  if (a === b) return 0;
  const la = a.length;
  const lb = b.length;
  if (Math.abs(la - lb) > maxDist) return maxDist + 1;

  let prev2 = new Array<number>(lb + 1).fill(0);
  let prev = new Array<number>(lb + 1);
  let curr = new Array<number>(lb + 1);
  for (let j = 0; j <= lb; j += 1) prev[j] = j;

  for (let i = 1; i <= la; i += 1) {
    curr[0] = i;
    let rowMin = i;
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= lb; j += 1) {
      const cb = b.charCodeAt(j - 1);
      const cost = ca === cb ? 0 : 1;
      let v = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
      if (i > 1 && j > 1 && ca === b.charCodeAt(j - 2) && a.charCodeAt(i - 2) === cb) {
        v = Math.min(v, prev2[j - 2] + 1);
      }
      curr[j] = v;
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > maxDist) return maxDist + 1;
    const tmp = prev2;
    prev2 = prev;
    prev = curr;
    curr = tmp;
  }
  return prev[lb];
}

function tokenMatchesText(term: string, text: string): "exact" | "fuzzy" | "none" {
  if (!text) return "none";
  if (text.includes(term)) return "exact";
  if (term.length < 4) return "none";
  const maxDist = term.length >= 7 ? 2 : 1;
  const words = text.split(/[^a-z0-9]+/);
  for (const w of words) {
    if (!w || Math.abs(w.length - term.length) > maxDist) continue;
    // Require same first letter for short 4-char fuzzy matches to avoid noise
    if (term.length <= 4 && w[0] !== term[0]) continue;
    if (editDistanceBounded(term, w, maxDist) <= maxDist) return "fuzzy";
  }
  return "none";
}

function matchesEventType(docEvent: string | undefined, targetEvent: string): boolean {
  if (!docEvent) return false;
  const e = docEvent.toLowerCase();
  if (targetEvent === "double") return e === "double";
  if (targetEvent === "single") return e === "single";
  if (targetEvent === "triple") return e === "triple";
  if (targetEvent === "home_run") return e === "home_run";
  if (targetEvent === "walk") return e === "walk" || e === "intent_walk";
  if (targetEvent === "strikeout") return e === "strikeout" || e === "strikeout_double_play";
  if (targetEvent === "double_play") return e.includes("double_play");
  if (targetEvent === "stolen_base") return e.startsWith("stolen_base");
  return e === targetEvent || e.includes(targetEvent);
}

function roleTermsMatch(terms: readonly string[], name: string | undefined): boolean {
  if (!name) return false;
  const lower = name.toLowerCase();
  for (const t of terms) {
    if (tokenMatchesText(t, lower) === "none") return false;
  }
  return true;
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
  const explicitTeam = options.team?.toUpperCase();
  const targetTeams = explicitTeam ? [explicitTeam] : parsed.teams;
  const targetType = options.type && options.type !== "all" ? options.type : undefined;
  const requireLive = options.liveOnly || false;
  const phrase = parsed.raw.toLowerCase();

  const hasPlayFilter = Boolean(
    parsed.eventType ||
      parsed.inning ||
      parsed.halfInning ||
      parsed.extraInnings ||
      parsed.walkOff ||
      parsed.grandSlam ||
      parsed.basesLoaded ||
      parsed.risp ||
      parsed.twoOuts ||
      parsed.pitcherTerms?.length ||
      parsed.batterTerms?.length,
  );
  const hasGameOutcomeFilter = Boolean(parsed.winnerTeam || parsed.loserTeam || (parsed.awayTeam && parsed.homeTeam));

  const scored: SearchResult[] = [];

  for (const doc of docs) {
    if (targetSeason && doc.season && doc.season !== targetSeason) continue;
    if (requireLive && !doc.isLive) continue;

    // Multi-team filtering
    if (targetTeams.length >= 2) {
      if (doc.kind !== "game" && doc.kind !== "play") continue;
      const docTeams = new Set(
        [doc.teamAbbrev, doc.opponentAbbrev, doc.awayAbbrev, doc.homeAbbrev]
          .filter(Boolean)
          .map((t) => t!.toUpperCase()),
      );
      if (!targetTeams.every((t) => docTeams.has(t))) continue;
    } else if (targetTeams.length === 1) {
      const t = targetTeams[0];
      if (
        doc.kind !== "page" &&
        doc.teamAbbrev?.toUpperCase() !== t &&
        doc.opponentAbbrev?.toUpperCase() !== t &&
        doc.awayAbbrev?.toUpperCase() !== t &&
        doc.homeAbbrev?.toUpperCase() !== t
      ) {
        continue;
      }
    }

    // Winner / Loser / Home / Away game outcome filters
    if (hasGameOutcomeFilter) {
      if (doc.kind !== "game") continue;
      if (parsed.winnerTeam && doc.winnerAbbrev?.toUpperCase() !== parsed.winnerTeam) continue;
      if (parsed.loserTeam && doc.loserAbbrev?.toUpperCase() !== parsed.loserTeam) continue;
      if (parsed.awayTeam && doc.awayAbbrev?.toUpperCase() !== parsed.awayTeam) continue;
      if (parsed.homeTeam && doc.homeAbbrev?.toUpperCase() !== parsed.homeTeam) continue;
    }

    if (hasPlayFilter && doc.kind !== "play") continue;

    // Structured natural-language filters on plays
    if (doc.kind === "play") {
      if (parsed.eventType && !matchesEventType(doc.eventType, parsed.eventType)) continue;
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
      if (parsed.pitcherTerms?.length && !roleTermsMatch(parsed.pitcherTerms, doc.pitcherName)) {
        continue;
      }
      if (parsed.batterTerms?.length && !roleTermsMatch(parsed.batterTerms, doc.batterName)) {
        continue;
      }
    }

    const haystack = doc.searchText;
    const titleLower = doc.title.toLowerCase();

    const matchedTerms: string[] = [];
    let score = 0;

    // Role-matched queries already verified pitcherTerms & batterTerms above
    const remainingTerms =
      parsed.pitcherTerms?.length || parsed.batterTerms?.length ? [] : parsed.terms;

    if (remainingTerms.length === 0) {
      score = 4;
    } else {
      for (const term of remainingTerms) {
        if (titleLower === term) {
          score += 12;
          matchedTerms.push(term);
        } else {
          const titleMatch = tokenMatchesText(term, titleLower);
          if (titleMatch === "exact") {
            score += 6;
            matchedTerms.push(term);
          } else if (titleMatch === "fuzzy") {
            score += 4.5;
            matchedTerms.push(term);
          } else {
            const bodyMatch = tokenMatchesText(term, haystack);
            if (bodyMatch === "exact") {
              score += 2.5;
              matchedTerms.push(term);
            } else if (bodyMatch === "fuzzy") {
              score += 1.8;
              matchedTerms.push(term);
            }
          }
        }
      }
      if (matchedTerms.length === 0) continue;
      const coverage = matchedTerms.length / remainingTerms.length;
      if (remainingTerms.length >= 2 && coverage < 0.6) continue;
      score *= 0.5 + coverage;
      if (phrase.length >= 3 && titleLower.includes(phrase)) score += 8;
      if (phrase.length >= 4 && haystack.includes(phrase)) score += 4;
    }

    if (parsed.kindHint === doc.kind) score += 3;
    if (hasPlayFilter && doc.kind === "play") score += 4;
    if (hasGameOutcomeFilter && doc.kind === "game") score += 5;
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
