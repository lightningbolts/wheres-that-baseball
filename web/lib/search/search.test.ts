import { describe, expect, it } from "vitest";

import { getCatalogDocuments } from "./catalog";
import { scoreAndFilterDocuments } from "./engine";
import { parseSearchQuery } from "./queryParser";
import type { SearchDocument } from "./types";

describe("parseSearchQuery", () => {
  it("parses natural-language baseball intent cleanly", () => {
    const p = parseSearchQuery("walk-off HR in 9th inning yankees 2026 bases loaded");
    expect(p.walkOff).toBe(true);
    expect(p.eventType).toBe("home_run");
    expect(p.inning).toBe(9);
    expect(p.teamAbbrev).toBe("NYY");
    expect(p.season).toBe(2026);
    expect(p.basesLoaded).toBe(true);
  });

  it("detects live/realtime and pitcher hints", () => {
    const p = parseSearchQuery("live dodgers pitchers");
    expect(p.liveOnly).toBe(true);
    expect(p.teamAbbrev).toBe("LAD");
    expect(p.kindHint).toBe("player");
  });

  it("parses pitcher vs batter role queries and multi-team outcomes", () => {
    const p1 = parseSearchQuery("Brian Woo gives up a double to Dillion Dingler");
    expect(p1.eventType).toBe("double");
    expect(p1.pitcherTerms).toEqual(["brian", "woo"]);
    expect(p1.batterTerms).toEqual(["dillion", "dingler"]);

    const p2 = parseSearchQuery("Yankees beat Red Sox 2026");
    expect(p2.teams).toEqual(["NYY", "BOS"]);
    expect(p2.winnerTeam).toBe("NYY");
    expect(p2.loserTeam).toBe("BOS");
    expect(p2.season).toBe(2026);
  });
});

describe("scoreAndFilterDocuments", () => {
  const sampleDocs: SearchDocument[] = [
    ...getCatalogDocuments(),
    {
      id: "player-2026-592450",
      kind: "player",
      title: "Aaron Judge",
      subtitle: "Hitter · NYY · 2026",
      snippet: "Rating 88.2 · +74.1 R",
      href: "/players/592450",
      season: 2026,
      teamAbbrev: "NYY",
      rating: 88.2,
      tags: ["nyy", "hitter", "2026"],
      searchText: "aaron judge nyy hitter 2026 rating 88.2",
    },
    {
      id: "play-1",
      kind: "play",
      title: "Home Run — Aaron Judge",
      subtitle: "Bot 9 · BOS @ NYY",
      snippet: "Aaron Judge hits a walk-off grand slam home run with bases loaded.",
      href: "/games/1",
      season: 2026,
      teamAbbrev: "NYY",
      opponentAbbrev: "BOS",
      eventType: "home_run",
      inning: 9,
      halfInning: "bottom",
      isLive: true,
      tags: ["nyy", "bos", "home_run", "live", "walk-off", "grand slam", "bases loaded"],
      searchText: "aaron judge hits a walk-off grand slam home run with bases loaded bot 9 nyy bos live",
    },
  ];

  it("matches natural-language walk-off grand slam query to the right play", () => {
    const parsed = parseSearchQuery("walk-off grand slam 9th nyy 2026");
    const res = scoreAndFilterDocuments(sampleDocs, parsed, { type: "play" });
    expect(res.results.length).toBeGreaterThan(0);
    expect(res.results[0].id).toBe("play-1");
  });

  it("ranks player match ahead of generic pages", () => {
    const parsed = parseSearchQuery("Aaron Judge");
    const res = scoreAndFilterDocuments(sampleDocs, parsed);
    expect(res.results[0].id).toBe("player-2026-592450");
    expect(res.counts.player).toBeGreaterThanOrEqual(1);
    expect(res.counts.play).toBeGreaterThanOrEqual(1);
  });

  it("matches fuzzy typos on pitcher/batter role queries and exact double eventType", () => {
    const docs: SearchDocument[] = [
      {
        id: "play-double",
        kind: "play",
        title: "Double — Dillon Dingler",
        subtitle: "Top 4 · DET @ SEA · 2026-08-05",
        snippet: "Dillon Dingler doubles on a line drive to left field.",
        href: "/games/823106",
        season: 2026,
        eventType: "double",
        batterName: "Dillon Dingler",
        pitcherName: "Bryan Woo",
        tags: ["det", "sea", "double"],
        searchText: "double dillon dingler bryan woo det sea",
      },
      {
        id: "play-dp",
        kind: "play",
        title: "Grounded Into DP — Dillon Dingler",
        subtitle: "Top 6 · DET @ SEA · 2026-08-05",
        snippet: "Dillon Dingler grounds into a double play.",
        href: "/games/823106",
        season: 2026,
        eventType: "grounded_into_double_play",
        batterName: "Dillon Dingler",
        pitcherName: "Bryan Woo",
        tags: ["det", "sea", "grounded_into_double_play"],
        searchText: "grounded into double play dillon dingler bryan woo det sea",
      },
    ];
    const parsed = parseSearchQuery("Brian Woo gives up a double to Dillion Dingler");
    const res = scoreAndFilterDocuments(docs, parsed);
    expect(res.results).toHaveLength(1);
    expect(res.results[0].id).toBe("play-double");
  });
});
