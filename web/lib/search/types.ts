export type SearchEntityKind = "play" | "player" | "team" | "game" | "page";

export interface SearchDocument {
  id: string;
  kind: SearchEntityKind;
  title: string;
  subtitle: string;
  snippet: string;
  href: string;
  season?: number;
  date?: string;
  teamAbbrev?: string;
  teamId?: number;
  opponentAbbrev?: string;
  playerId?: number;
  gamePk?: number;
  rating?: number;
  eventType?: string;
  inning?: number;
  halfInning?: "top" | "bottom";
  isLive?: boolean;
  tags: string[];
  searchText: string;
}

export interface ParsedSearchQuery {
  raw: string;
  terms: string[];
  season?: number;
  teamAbbrev?: string;
  eventType?: string;
  inning?: number;
  halfInning?: "top" | "bottom";
  extraInnings?: boolean;
  walkOff?: boolean;
  basesLoaded?: boolean;
  risp?: boolean;
  grandSlam?: boolean;
  twoOuts?: boolean;
  kindHint?: SearchEntityKind;
  liveOnly?: boolean;
}

export interface SearchResult extends SearchDocument {
  score: number;
  matchedTerms: string[];
}

export interface SearchResponse {
  query: string;
  parsed: ParsedSearchQuery;
  results: SearchResult[];
  counts: Record<SearchEntityKind | "all", number>;
  total: number;
  latencyMs: number;
  liveGamesSearched: number;
}
