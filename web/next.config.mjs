import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

const gameCacheExcludes = ["./data/nerd-stats/**/games/**", "./data/nerd-stats-local/**"];

const heavyDataExcludes = [
  ...gameCacheExcludes,
  "./data/nerd-stats/**/history/**",
  "./data/ballpark-hits/**",
  "./data/player-bip/**",
  "./data/player-pitch-bip/**",
];

const nerdStatsIncludes = [
  "./data/nerd-stats/**/summary.json",
  "./data/nerd-stats/**/summary.json.gz",
  "./data/nerd-stats/**/manifest.json",
  "./data/nerd-stats/**/manifest.json.gz",
  "./data/nerd-stats/**/counters.json",
  "./data/nerd-stats/**/counters.json.gz",
  "./data/nerd-stats/**/stats/**",
  "./data/nerd-stats/**/teams/**",
  "./data/nerd-stats/**/windows/**",
  "./data/nerd-stats/**/splits/**",
  "./data/nerd-stats/**/history/**",
];

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  turbopack: {
    root: dirname(fileURLToPath(import.meta.url)),
  },
  outputFileTracingExcludes: {
    "/**": gameCacheExcludes,
    "/api/cron/sync-schedule": heavyDataExcludes,
    "/api/games/**": heavyDataExcludes,
    "/api/game/**": heavyDataExcludes,
    "/api/gameday/**": heavyDataExcludes,
    "/api/matchup": heavyDataExcludes,
    "/api/predict": heavyDataExcludes,
    "/api/batter/**": heavyDataExcludes,
    "/api/performance": heavyDataExcludes,
    "/performance": heavyDataExcludes,
    "/api/ballparks/hits": [
      "./data/player-bip/**",
      "./data/player-pitch-bip/**",
      "./data/nerd-stats/**",
    ],
    "/api/players/**": [
      "./data/ballpark-hits/**",
      "./data/nerd-stats/**/games/**",
      "./data/nerd-stats/**/history/**",
      "./data/nerd-stats/**/windows/**",
      "./data/nerd-stats/**/splits/**",
      "./data/nerd-stats/**/stats/**",
      "./data/nerd-stats/**/teams/**",
    ],
    "/games/**": heavyDataExcludes,
    "/games": heavyDataExcludes,
    "/live/**": heavyDataExcludes,
    "/": heavyDataExcludes,
    "/ballparks/**": heavyDataExcludes,
    "/ballparks": heavyDataExcludes,
    "/nerd/**": gameCacheExcludes,
  },
  outputFileTracingIncludes: {
    "/api/nerd-stats": nerdStatsIncludes,
    "/api/nerd-stats/**": nerdStatsIncludes,
    "/api/performance": ["./data/performance/**"],
    // Slimmed season JSON only — keep under Vercel's 250MB uncompressed function limit.
    "/api/ballparks/hits": ["./data/ballpark-hits/**"],
    "/api/players/**": [
      "./data/player-bip/**",
      "./data/player-pitch-bip/**",
      "./data/nerd-stats/**/player-counters.json",
      "./data/nerd-stats/**/player-counters.json.gz",
      "./data/nerd-stats/**/players-index.json",
      "./data/nerd-stats/**/players-index.json.gz",
      "./data/nerd-stats/**/players/**",
      "./data/nerd-stats/**/counters.json",
      "./data/nerd-stats/**/counters.json.gz",
    ],
    "/nerd/**": [
      "./data/nerd-stats/**/summary.json",
      "./data/nerd-stats/**/summary.json.gz",
      "./data/nerd-stats/**/stats/**",
      "./data/nerd-stats/**/teams/**",
    ],
  },
};

export default nextConfig;
