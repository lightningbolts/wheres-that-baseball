import type { ParsedSearchQuery, SearchEntityKind } from "./types";

const TEAM_ALIASES: Record<string, string> = {
  ari: "AZ", arizona: "AZ", diamondbacks: "AZ", dbacks: "AZ", az: "AZ",
  atl: "ATL", atlanta: "ATL", braves: "ATL",
  bal: "BAL", baltimore: "BAL", orioles: "BAL",
  bos: "BOS", boston: "BOS", "red sox": "BOS",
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
  "gives", "gave", "give", "up", "allows", "allowed", "allow", "surrenders", "surrendered",
  "hits", "hit", "belts", "belted", "rips", "ripped", "smashes", "smashed", "launches",
  "off", "against", "versus", "vs", "over", "into",
  "beat", "beats", "beating", "defeat", "defeats", "defeated", "topped", "swept", "lost", "lose", "loses",
  "show", "me", "find", "all", "every", "any", "when", "where", "did", "does", "was", "were", "who", "what", "that", "this",
]);

const EVENT_PATTERNS: Array<{ re: RegExp; eventType: string; tokens: string[] }> = [
  { re: /\bgrand\s+slams?\b/i, eventType: "home_run", tokens: ["grand", "slam", "slams"] },
  { re: /\bhome\s*runs?\b|\bhomers?\b|\bhomered\b|\bhrs?\b/i, eventType: "home_run", tokens: ["home", "run", "runs", "homer", "homers", "homered", "hr", "hrs"] },
  { re: /\bdouble\s+plays?\b|\bgidp\b/i, eventType: "double_play", tokens: ["double", "play", "plays", "gidp"] },
  { re: /\bstrikeouts?\b|\bstrikes\s+out\b|\bstruck\s+out\b|\bfans\b|\bfanned\b|\bwhiffs?\b/i, eventType: "strikeout", tokens: ["strikeout", "strikeouts", "strikes", "struck", "out", "fans", "fanned", "whiff", "whiffs"] },
  { re: /\btriples?\b|\btripled\b/i, eventType: "triple", tokens: ["triple", "triples", "tripled"] },
  { re: /\bdoubles?\b|\bdoubled\b/i, eventType: "double", tokens: ["double", "doubles", "doubled"] },
  { re: /\bsingles?\b|\bsingled\b/i, eventType: "single", tokens: ["single", "singles", "singled"] },
  { re: /\bwalk(?!\s*-?\s*offs?\b)s?\b|\bwalked\b|\bbase\s+on\s+balls\b/i, eventType: "walk", tokens: ["walk", "walks", "walked", "base", "balls"] },
  { re: /\bstolen\s+bases?\b|\bsteals?\b|\bstole\b/i, eventType: "stolen_base", tokens: ["stolen", "base", "bases", "steal", "steals", "stole"] },
  { re: /\berrors?\b/i, eventType: "field_error", tokens: ["error", "errors"] },
];

function extractNameTokens(fragment: string, extraStrip: Set<string>): string[] {
  return fragment
    .toLowerCase()
    .split(/[^a-z0-9'.-]+/)
    .map((t) => t.replace(/^'+|'+$/g, "").trim())
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t) && !extraStrip.has(t) && !/^\d/.test(t));
}

function findTeamsInOrder(lower: string): Array<{ abbrev: string; index: number; alias: string }> {
  const found: Array<{ abbrev: string; index: number; alias: string }> = [];
  // Sort aliases longest-first so "red sox" matches before "sox"
  const aliases = Object.entries(TEAM_ALIASES).sort((a, b) => b[0].length - a[0].length);
  const occupied: Array<[number, number]> = [];

  for (const [alias, abbrev] of aliases) {
    const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const re = new RegExp(`\\b${escaped}\\b`, "gi");
    let m: RegExpExecArray | null;
    while ((m = re.exec(lower)) !== null) {
      const start = m.index;
      const end = start + m[0].length;
      if (occupied.some(([s, e]) => start < e && end > s)) continue;
      occupied.push([start, end]);
      found.push({ abbrev, index: start, alias });
    }
  }

  found.sort((a, b) => a.index - b.index);
  // Deduplicate by abbrev preserving order
  const seen = new Set<string>();
  return found.filter((f) => {
    if (seen.has(f.abbrev)) return false;
    seen.add(f.abbrev);
    return true;
  });
}

export function parseSearchQuery(rawInput: string): ParsedSearchQuery {
  const raw = rawInput.trim();
  const lower = raw.toLowerCase();
  const parsed: ParsedSearchQuery = { raw, terms: [], teams: [] };
  const structuredTokens = new Set<string>();

  // 1. Season (2024–2027)
  const seasonMatch = lower.match(/\b(202[4-7])\b/);
  if (seasonMatch) {
    parsed.season = Number.parseInt(seasonMatch[1], 10);
    structuredTokens.add(seasonMatch[1]);
  }

  // 2. All teams mentioned in order
  const teamHits = findTeamsInOrder(lower);
  parsed.teams = teamHits.map((t) => t.abbrev);
  if (parsed.teams.length > 0) {
    parsed.teamAbbrev = parsed.teams[0];
    for (const hit of teamHits) {
      for (const w of hit.alias.split(/\s+/)) structuredTokens.add(w);
    }
  }

  // 3. Multi-team game outcome / matchup intent
  if (parsed.teams.length >= 2) {
    const [t1, t2] = parsed.teams;
    if (/\b(?:beat|beats|beating|defeat|defeats|defeated|topped|swept)\b/i.test(lower)) {
      parsed.winnerTeam = t1;
      parsed.loserTeam = t2;
      parsed.kindHint = "game";
    } else if (/\b(?:lost\s+to|lose\s+to|loses\s+to)\b/i.test(lower)) {
      parsed.winnerTeam = t2;
      parsed.loserTeam = t1;
      parsed.kindHint = "game";
    } else if (/\b(?:at|@)\b/i.test(lower)) {
      parsed.awayTeam = t1;
      parsed.homeTeam = t2;
    }
  }

  // 4. Half inning & inning number
  if (/\b(?:bottom|bot)\b/i.test(lower)) parsed.halfInning = "bottom";
  else if (/\btop\b/i.test(lower)) parsed.halfInning = "top";

  const inningMatch =
    lower.match(/\b(\d{1,2})(?:st|nd|rd|th)(?:\s+inning)?\b/) ??
    lower.match(/\binning\s+(\d{1,2})\b/);
  if (inningMatch) {
    const n = Number.parseInt(inningMatch[1], 10);
    if (n >= 1 && n <= 20) {
      parsed.inning = n;
      structuredTokens.add(`${n}`);
      structuredTokens.add(`${n}st`);
      structuredTokens.add(`${n}nd`);
      structuredTokens.add(`${n}rd`);
      structuredTokens.add(`${n}th`);
    }
  }

  // 5. Situational modifiers
  if (/\bwalk[-\s]?offs?\b/i.test(lower)) {
    parsed.walkOff = true;
    for (const w of ["walk-off", "walk-offs", "walkoff", "walkoffs", "walk", "off"]) structuredTokens.add(w);
  }
  if (/\bgrand\s+slams?\b/i.test(lower)) {
    parsed.grandSlam = true;
    for (const w of ["grand", "slam", "slams"]) structuredTokens.add(w);
  }
  if (/\bbases\s+loaded\b/i.test(lower)) {
    parsed.basesLoaded = true;
    structuredTokens.add("bases");
    structuredTokens.add("loaded");
  }
  if (/\brisp\b|\bscoring\s+position\b/i.test(lower)) {
    parsed.risp = true;
    structuredTokens.add("risp");
  }
  if (/\b(?:two|2)\s+outs?\b/i.test(lower)) {
    parsed.twoOuts = true;
    for (const w of ["two", "out", "outs"]) structuredTokens.add(w);
  }
  if (/\bextra\s+innings?\b|\bextras\b/i.test(lower)) {
    parsed.extraInnings = true;
    structuredTokens.add("extra");
    structuredTokens.add("extras");
  }
  if (/\blive\b|\bright\s+now\b|\btoday\b/i.test(lower)) {
    parsed.liveOnly = true;
    structuredTokens.add("live");
  }

  // 6. Event type
  for (const pat of EVENT_PATTERNS) {
    if (pat.re.test(lower)) {
      parsed.eventType = pat.eventType;
      for (const tok of pat.tokens) structuredTokens.add(tok);
      break;
    }
  }

  // 7. Role-aware Pitcher vs Batter parsing
  // Pattern A: "<pitcher> gives up / allows / surrenders [a] <event> to <batter>"
  const givesUpMatch = lower.match(
    /^(.+?)\s+(?:gives?\s+up|gave\s+up|allows?|allowed|surrenders?|surrendered)\s+(.+?)\s+to\s+(.+)$/i,
  );
  if (givesUpMatch) {
    const pToks = extractNameTokens(givesUpMatch[1], structuredTokens);
    const bToks = extractNameTokens(givesUpMatch[3], structuredTokens);
    if (pToks.length > 0) parsed.pitcherTerms = pToks;
    if (bToks.length > 0) parsed.batterTerms = bToks;
  } else {
    // Pattern B: "<batter> ... off / against <pitcher>"
    const offMatch = lower.match(/^(.+?)\s+(?:off|against)\s+(.+)$/i);
    if (offMatch) {
      const bToks = extractNameTokens(offMatch[1], structuredTokens);
      const pToks = extractNameTokens(offMatch[2], structuredTokens);
      if (bToks.length > 0) parsed.batterTerms = bToks;
      if (pToks.length > 0) parsed.pitcherTerms = pToks;
    } else {
      // Pattern C: "<pitcher> strikes out / struck out / fans / walks <batter>"
      const kMatch = lower.match(
        /^(.+?)\s+(?:strikes?\s+out|struck\s+out|fans?|fanned|whiffs?|walks?|walked)\s+(.+)$/i,
      );
      if (kMatch) {
        const pToks = extractNameTokens(kMatch[1], structuredTokens);
        const bToks = extractNameTokens(kMatch[2], structuredTokens);
        if (pToks.length > 0) parsed.pitcherTerms = pToks;
        if (bToks.length > 0) parsed.batterTerms = bToks;
      }
    }
  }

  // 8. Optional kind hint
  if (!parsed.kindHint) {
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
  }

  parsed.terms = lower
    .split(/[^a-z0-9+.'-]+/)
    .map((t) => t.replace(/^'+|'+$/g, "").trim())
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t) && !structuredTokens.has(t));

  return parsed;
}
