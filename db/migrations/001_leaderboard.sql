BEGIN;

CREATE TABLE IF NOT EXISTS sushi_runs (
  id uuid PRIMARY KEY,
  player_name text NOT NULL CHECK (char_length(player_name) BETWEEN 2 AND 24),
  name_key text NOT NULL,
  seed bigint NOT NULL CHECK (seed BETWEEN 0 AND 4294967295),
  rules_version smallint NOT NULL CHECK (rules_version > 0),
  state jsonb,
  next_tick bigint NOT NULL DEFAULT 0 CHECK (next_tick >= 0),
  height_m bigint NOT NULL DEFAULT 0 CHECK (height_m >= 0),
  time_to_peak_ms bigint NOT NULL DEFAULT 0 CHECK (time_to_peak_ms >= 0),
  duration_ms bigint NOT NULL DEFAULT 0 CHECK (duration_ms >= time_to_peak_ms),
  updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS sushi_runs_updated_at ON sushi_runs (updated_at);

CREATE TABLE IF NOT EXISTS sushi_leaderboard (
  name_key text PRIMARY KEY,
  player_name text NOT NULL CHECK (char_length(player_name) BETWEEN 2 AND 24),
  height_m bigint NOT NULL CHECK (height_m >= 0),
  time_to_peak_ms bigint NOT NULL CHECK (time_to_peak_ms >= 0),
  recorded_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS sushi_leaderboard_ranking
  ON sushi_leaderboard (height_m DESC, time_to_peak_ms, recorded_at, name_key);

COMMIT;
