-- Predictions written by the ingestor for real-time frontend consumption.
-- Apply in Supabase SQL editor or via migration tooling.

CREATE TABLE IF NOT EXISTS predictions (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    game_pk                 INTEGER NOT NULL,
    timestamp               TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    batter_name             TEXT NOT NULL,
    pitcher_name            TEXT NOT NULL,
    inning                  INTEGER NOT NULL,
    balls                   INTEGER NOT NULL,
    strikes                 INTEGER NOT NULL,
    outs                    INTEGER NOT NULL,
    on_first                BOOLEAN NOT NULL DEFAULT FALSE,
    on_second               BOOLEAN NOT NULL DEFAULT FALSE,
    on_third                BOOLEAN NOT NULL DEFAULT FALSE,
    outcome_probabilities   JSONB NOT NULL,
    steal_probabilities     JSONB,

    CONSTRAINT predictions_outcome_probabilities_object
        CHECK (jsonb_typeof(outcome_probabilities) = 'object')
);

CREATE INDEX IF NOT EXISTS idx_predictions_game_pk_timestamp
    ON predictions (game_pk, timestamp DESC);

COMMENT ON TABLE predictions IS 'Live at-bat outcome probabilities produced by the ingestor.';
COMMENT ON COLUMN predictions.outcome_probabilities IS 'Map of outcome -> probability; keys: strikeout, walk, hit_by_pitch, single, double, triple, home_run, field_out, gidp, sac_fly, sac_bunt';
COMMENT ON COLUMN predictions.steal_probabilities IS 'Optional steal odds: steal_attempt, steal_success';

-- Migration for existing databases:
-- ALTER TABLE predictions ADD COLUMN IF NOT EXISTS steal_probabilities JSONB;

-- Season game history synced by the ingestor (live schedule) and scripts/fetch-season-games.mjs
CREATE TABLE IF NOT EXISTS games (
    game_pk             INTEGER PRIMARY KEY,
    game_date           DATE NOT NULL,
    season              INTEGER NOT NULL,
    game_type           TEXT NOT NULL DEFAULT 'R',
    status              TEXT NOT NULL,
    status_detail       TEXT,
    away_team_id        INTEGER NOT NULL,
    away_team_name      TEXT NOT NULL,
    away_team_abbrev    TEXT NOT NULL,
    home_team_id        INTEGER NOT NULL,
    home_team_name      TEXT NOT NULL,
    home_team_abbrev    TEXT NOT NULL,
    away_score          INTEGER,
    home_score          INTEGER,
    venue_id            INTEGER,
    venue_name          TEXT,
    official_date       DATE,
    game_state          JSONB,
    box_score           JSONB,
    feed_synced_at      TIMESTAMPTZ,
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_games_game_date ON games (game_date);
CREATE INDEX IF NOT EXISTS idx_games_away_team ON games (away_team_id, game_date DESC);
CREATE INDEX IF NOT EXISTS idx_games_home_team ON games (home_team_id, game_date DESC);
CREATE INDEX IF NOT EXISTS idx_games_season ON games (season, game_date DESC);

COMMENT ON TABLE games IS 'Regular-season MLB games synced from the Stats API schedule endpoint.';
COMMENT ON COLUMN games.game_state IS 'Parsed live feed (play-by-play, pitches, hit data) from MLB feed/live endpoint.';
COMMENT ON COLUMN games.box_score IS 'Parsed box score (linescore, batting/pitching lines, game info) from MLB feed/live endpoint.';

-- Migration for existing databases:
-- ALTER TABLE games ADD COLUMN IF NOT EXISTS box_score JSONB;

-- RLS (run in Supabase SQL editor after creating the table):
-- ALTER TABLE games ENABLE ROW LEVEL SECURITY;
-- CREATE POLICY "anon read games" ON games FOR SELECT TO anon USING (true);
-- CREATE POLICY "service role full access games" ON games FOR ALL TO service_role USING (true);

-- Game Performance Tracking System (categorized team-game grades + ML accuracy)
CREATE TABLE IF NOT EXISTS game_team_performance (
    game_pk             INTEGER NOT NULL,
    team_id             INTEGER NOT NULL,
    scoring_version     TEXT NOT NULL DEFAULT 'v1.0',
    season              INTEGER NOT NULL,
    game_date           DATE NOT NULL,
    team_abbrev         TEXT NOT NULL,
    opponent_id         INTEGER NOT NULL,
    opponent_abbrev     TEXT NOT NULL,
    is_home             BOOLEAN NOT NULL,
    runs_for            INTEGER NOT NULL,
    runs_against        INTEGER NOT NULL,
    won                 BOOLEAN NOT NULL,
    overall_score       NUMERIC(5, 1) NOT NULL,
    overall_grade       TEXT NOT NULL,
    offense_score       NUMERIC(5, 1) NOT NULL,
    pitching_score      NUMERIC(5, 1) NOT NULL,
    discipline_score    NUMERIC(5, 1) NOT NULL,
    defense_score       NUMERIC(5, 1) NOT NULL,
    baserunning_score   NUMERIC(5, 1) NOT NULL,
    clutch_score        NUMERIC(5, 1) NOT NULL,
    coverage            NUMERIC(4, 2) NOT NULL DEFAULT 1.00,
    competitiveness     NUMERIC(5, 1),
    metrics             JSONB NOT NULL DEFAULT '{}'::jsonb,
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    PRIMARY KEY (game_pk, team_id, scoring_version)
);

CREATE INDEX IF NOT EXISTS idx_game_team_perf_season_team
    ON game_team_performance (season, team_id, game_date DESC);

CREATE INDEX IF NOT EXISTS idx_game_team_perf_season_overall
    ON game_team_performance (season, overall_score DESC);

CREATE TABLE IF NOT EXISTS game_prediction_scores (
    game_pk             INTEGER NOT NULL,
    model_version       TEXT NOT NULL,
    season              INTEGER NOT NULL,
    game_date           DATE NOT NULL,
    sample_count        INTEGER NOT NULL,
    log_loss            NUMERIC(8, 5) NOT NULL,
    brier_score         NUMERIC(8, 5) NOT NULL,
    baseline_log_loss   NUMERIC(8, 5) NOT NULL,
    skill_score         NUMERIC(6, 2) NOT NULL,
    coverage            NUMERIC(4, 2) NOT NULL DEFAULT 1.00,
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    PRIMARY KEY (game_pk, model_version)
);

CREATE INDEX IF NOT EXISTS idx_game_pred_scores_season
    ON game_prediction_scores (season, game_date DESC);
