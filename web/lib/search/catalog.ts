import type { SearchDocument } from "./types";

const STATIC_PAGES: ReadonlyArray<{
  id: string;
  title: string;
  subtitle: string;
  snippet: string;
  href: string;
  tags: string[];
}> = [
  {
    id: "page-live",
    title: "Live Scoreboard",
    subtitle: "Page · Today's MLB Games",
    snippet: "Real-time MLB scoreboard, win probabilities, and live at-bat predictions.",
    href: "/",
    tags: ["live", "scoreboard", "today", "predictions", "at-bat"],
  },
  {
    id: "page-performance",
    title: "Ratings & Performance",
    subtitle: "Page · SofaScore 0–100 Ratings",
    snippet: "Calibrated 0–100 ratings for teams, hitters (OFF/FLD/BSR), and pitchers (LOC/STF/PIT) using RE24 actual and expected run values.",
    href: "/performance",
    tags: ["ratings", "performance", "sofascore", "re24", "xrv", "stuff", "location", "rolling", "luck"],
  },
  {
    id: "page-projections",
    title: "2027 MLB Projections",
    subtitle: "Page · Monte Carlo Season Odds",
    snippet: "Projected standings, playoff odds, award chances, and player 0–100 ratings from thousands of simulated seasons.",
    href: "/projections",
    tags: ["projections", "2027", "standings", "playoffs", "war", "odds", "world series"],
  },
  {
    id: "page-games",
    title: "Season History",
    subtitle: "Page · Completed Games",
    snippet: "Browse completed games, box scores, pitch logs, and per-play performance breakdowns.",
    href: "/games",
    tags: ["history", "games", "box score", "results", "past"],
  },
  {
    id: "page-postseason",
    title: "Postseason Brackets",
    subtitle: "Page · Playoffs",
    snippet: "Interactive MLB postseason bracket, series matchups, and game-by-game results.",
    href: "/postseason",
    tags: ["postseason", "playoffs", "world series", "bracket", "october"],
  },
  {
    id: "page-players",
    title: "Players",
    subtitle: "Page · Player Profiles",
    snippet: "Search player profiles, Statcast percentiles, rolling form, and pitch spray charts.",
    href: "/players",
    tags: ["players", "profiles", "statcast", "percentiles", "hitters", "pitchers"],
  },
  {
    id: "page-ballparks",
    title: "Ballpark Hits",
    subtitle: "Page · Spray Charts & Park Factors",
    snippet: "Compare hit spray charts, fence dimensions, and venue effects across all MLB ballparks.",
    href: "/ballparks",
    tags: ["ballparks", "parks", "stadiums", "spray", "coors", "fenway", "park factor"],
  },
  {
    id: "page-nerd",
    title: "Nerd Standings",
    subtitle: "Page · Model Standings",
    snippet: "Alternative MLB standings driven by process stats, Statcast quality, and nerd metrics.",
    href: "/nerd",
    tags: ["nerd", "standings", "analytics", "leaderboard"],
  },
  {
    id: "page-respect",
    title: "Respect+",
    subtitle: "Page · Respect Index",
    snippet: "Pitcher and hitter Respect+ leaderboards measuring how opponents pitch to or challenge them.",
    href: "/respect",
    tags: ["respect", "respect+", "leaderboard", "discipline"],
  },
  {
    id: "page-breakouts",
    title: "2027 Breakouts",
    subtitle: "Page · Breakout Candidates",
    snippet: "Young hitters and pitchers flagged by ML models as breakout candidates for 2027.",
    href: "/breakouts",
    tags: ["breakouts", "sleepers", "prospects", "2027"],
  },
  {
    id: "page-play",
    title: "Play Ball",
    subtitle: "Page · 3D Baseball Simulator",
    snippet: "Play an interactive 3D baseball game or manage a full franchise season.",
    href: "/play",
    tags: ["play", "game", "3d", "simulator", "franchise"],
  },
  {
    id: "page-about",
    title: "About & Methodology",
    subtitle: "Page · Documentation",
    snippet: "How our at-bat prediction models, RE24 rating engine, park factors, and simulations work.",
    href: "/about",
    tags: ["about", "methodology", "docs", "re24", "park factor", "xrv", "help"],
  },
];

export function getCatalogDocuments(): SearchDocument[] {
  return STATIC_PAGES.map((p) => ({
    ...p,
    kind: "page" as const,
    searchText: `${p.title} ${p.subtitle} ${p.snippet} ${p.tags.join(" ")}`.toLowerCase(),
  }));
}
