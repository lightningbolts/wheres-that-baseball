import type { ParsedSearchQuery, SearchEntityKind } from "./types";

const TEAM_ALIASES: Record<string, string> = {
  ari: "AZ", arizona: "AZ", diamondbacks: "AZ", dbacks: "AZ", az: "AZ",
  atl: "ATL", atlanta: "ATL", braves: "ATL",
  bal: "BAL", baltimore: "BAL", orioles: "BAL", os: "BAL",
  bos: "BOS", boston: "BOS", "red sox": "BOS", sox: "BOS",
  chc: "CHC", cubs: "CHC",
  chw: "CWS", cws: "CWS", "white sox": "CWS",
  cin: "CIN", cincinnati: "CIN", reds: "CIN",
  cle: "CLE", cleveland: "CLE", guardians: "CLE",
  col: "COL", colorado: "COL", rockies: "COL",
  det: "DET", detroit: "DET", tigers: "DET",
  hou: "HOU", houston: "HOU", astros: "HOU",
  kc: "KC", "kansas city": "KC", royals: "KC",
  laa: "LAA", angels: "LAA", anaheim: "LAA",
  lad: "LAD", dodgers: "LAD",
  mia: "MIA", miami: "MIA", marlins: "MIA",
  mil: "MIL", milwaukee: "MIL", brewers: "MIL",
  min: "MIN", minnesota: "MIN", twins: "MIN",
  nym: "NYM", mets: "NYM",
  nyy: "NYY", yankees: "NYY", yanks: "NYY",
  ath: "ATH", oak: "ATH", oakland: "ATH", athletics: "ATH",
  phi: "PHI", philadelphia: "PHI", phillies: "PHI",
  pit: "PIT", pittsburgh: "PIT", pirates: "PIT",
  sd: "SD", "san diego": "SD", padres: "SD",
  sf: "SF", "san francisco": "SF", giants: "SF",
  sea: "SEA", seattle: "SEA", mariners: "SEA",
  stl: "STL", "st. louis": "STL", "st louis": "STL", cardinals: "STL", cards: "STL",
  tb: "TB", "tampa bay": "TB", rays: "TB",
  tex: "TEX", texas: "TEX", rangers: "TEX",
  tor: "TOR", toronto: "TOR", "blue jays": "TOR", jays: "TOR",
  wsh: "WSH", was: "WSH", washington: "WSH", nationals: "WSH", nats: "WSH",
};

const STOP_WORDS = new Set([
  "in", "the", "a", "an", "of", "for", "on", "at", "to", "with", "from", "by", "and", "or",
  "inning", "innings", "top", "bot", "bottom",
]);

const EVENT_PATTERNS: Array<{ re: RegExp; eventType: string }> = [
  { re: /\bgrand\s+slams?\b/i, eventType: "home_run" },
  { re: /\bhome\s*runs?\b|\bhomers?\b|\bhrs?\b/i, eventType: "home_run" },
  { re: /\bstrikeouts?\b|\bstruck\s+out\b|\bk's\b/i, eventType: "strikeout" },
  { re: /\btriples?\b/i, eventType: "triple" },
  { re: /\bdoubles?\b/i, eventType: "double" },
  { re: /\bsingles?\b/i, eventType: "single" },
  { re: /\bwalk(?!\s*-?\s*offs?\b)s?\b|\bbase\s+on\s+balls\b/i, eventType: "walk" },
  { re: /\bstolen\s+bases?\b|\bsteals?\b/i, eventType: "stolen_base" },
  { re: /\bdouble\s+plays?\b|\bgidp\b/i, eventType: "double_play" },
  { re: /\berrors?\b/i, eventType: "field_error" },
];

export function parseSearchQuery(rawInput: string): ParsedSearchQuery {
  const raw = rawInput.trim();
  const lower = raw.toLowerCase();
  const parsed: ParsedSearchQuery = { raw, terms: [] };

  // Season (2024–2027)
  const seasonMatch = lower.match(/\b(202[4-7])\b/);
  if (seasonMatch) parsed.season = Number.parseInt(seasonMatch[1], 10);

  // Team alias (check multi-word aliases first)
  for (const [alias, abbrev] of Object.entries(TEAM_ALIASES)) {
    if (alias.includes(" ") && lower.includes(alias)) {
      parsed.teamAbbrev = abbrev;
      break;
    }
  }
  if (!parsed.teamAbbrev) {
    const words = lower.split(/[^a-z0-9]+/).filter(Boolean);
    for (const w of words) {
      if (TEAM_ALIASES[w]) {
        parsed.teamAbbrev = TEAM_ALIASES[w];
        break;
      }
    }
  }

  // Half inning (top vs bottom)
  if (/\b(?:bottom|bot)\b/i.test(lower)) parsed.halfInning = "bottom";
  else if (/\btop\b/i.test(lower)) parsed.halfInning = "top";

  // Situational / natural-language modifiers
  if (/\bwalk[-\s]?offs?\b/i.test(lower)) parsed.walkOff = true;
  if (/\bgrand\s+slams?\b/i.test(lower)) parsed.grandSlam = true;
  if (/\bbases\s+loaded\b/i.test(lower)) parsed.basesLoaded = true;
  if (/\brisp\b|\bscoring\s+position\b/i.test(lower)) parsed.risp = true;
  if (/\b(?:two|2)\s+outs?\b/i.test(lower)) parsed.twoOuts = true;
  if (/\bextra\s+innings?\b|\bextras\b/i.test(lower)) parsed.extraInnings = true;
  if (/\blive\b|\bright\s+now\b|\btoday\b/i.test(lower)) parsed.liveOnly = true;

  // Specific inning (e.g., "9th", "inning 7", "8th inning")
  const inningMatch =
    lower.match(/\b(\d{1,2})(?:st|nd|rd|th)(?:\s+inning)?\b/) ??
    lower.match(/\binning\s+(\d{1,2})\b/);
  if (inningMatch) {
    const n = Number.parseInt(inningMatch[1], 10);
    if (n >= 1 && n <= 20) parsed.inning = n;
  }

  // Event type
  for (const pat of EVENT_PATTERNS) {
    if (pat.re.test(lower)) {
      parsed.eventType = pat.eventType;
      break;
    }
  }

  // Optional kind hint
  const kindHints: Array<[RegExp, SearchEntityKind]> = [
    [/\bplayers?\b|\bbatters?\b|\bhitters?\b|\bpitchers?\b/i, "player"],
    [/\bgames?\b|\bmatchups?\b|\bscores?\b/i, "game"],
    [/\bplays?\b|\bpitches?\b/i, "play"],
    [/\bteams?\b|\bstandings?\b/i, "team"],
  ];
  for (const [re, kind] of kindHints) {
    if (re.test(lower)) {
      parsed.kindHint = kind;
      break;
    }
  }

  // Remove tokens already captured by structured filters so e.g.
  // "bottom of the 9th walkoff" matches purely on structure without failing literal text check.
  const structuredTokens = new Set<string>();
  if (parsed.season) structuredTokens.add(String(parsed.season));
  if (parsed.inning) {
    const n = parsed.inning;
    structuredTokens.add(`${n}`);
    structuredTokens.add(`${n}st`);
    structuredTokens.add(`${n}nd`);
    structuredTokens.add(`${n}rd`);
    structuredTokens.add(`${n}th`);
  }
  if (parsed.walkOff) {
    structuredTokens.add("walk-off");
    structuredTokens.add("walk-offs");
    structuredTokens.add("walkoff");
    structuredTokens.add("walkoffs");
    structuredTokens.add("walk");
    structuredTokens.add("off");
  }
  if (parsed.grandSlam) {
    structuredTokens.add("grand");
    structuredTokens.add("slam");
    structuredTokens.add("slams");
  }
  if (parsed.basesLoaded) {
    structuredTokens.add("bases");
    structuredTokens.add("loaded");
  }
  if (parsed.extraInnings) {
    structuredTokens.add("extra");
    structuredTokens.add("extras");
  }
  if (parsed.twoOuts) {
    structuredTokens.add("two");
    structuredTokens.add("out");
    structuredTokens.add("outs");
  }
  if (parsed.risp) structuredTokens.add("risp");
  if (parsed.liveOnly) structuredTokens.add("live");

  parsed.terms = lower
    .split(/[^a-z0-9+.-]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t) && !structuredTokens.has(t));

  return parsed;
}
