-- 1. Users (M1: Signup, Login, Fan/Admin roles)
CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  email VARCHAR(255) NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role VARCHAR(10) NOT NULL DEFAULT 'fan' CHECK (role IN ('fan', 'admin')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Matches (M2: Scoreboard; ID is VARCHAR so we can use "demo")
CREATE TABLE IF NOT EXISTS matches (
  id VARCHAR(50) PRIMARY KEY,
  title VARCHAR(160) NOT NULL,
  team_a VARCHAR(80) NOT NULL,
  team_b VARCHAR(80) NOT NULL,
  batting_team VARCHAR(80) NOT NULL,
  bowling_team VARCHAR(80) NOT NULL,
  total_overs INTEGER NOT NULL DEFAULT 20,
  status VARCHAR(20) NOT NULL DEFAULT 'live' CHECK (status IN ('upcoming', 'live', 'completed')),
  innings INTEGER NOT NULL DEFAULT 1,
  runs INTEGER NOT NULL DEFAULT 0,
  wickets INTEGER NOT NULL DEFAULT 0,
  legal_balls INTEGER NOT NULL DEFAULT 0,
  current_seq INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Balls (M2, M3, M6: Monotonic seq for WebSocket replay + AI commentary)
CREATE TABLE IF NOT EXISTS balls (
  id SERIAL PRIMARY KEY,
  match_id VARCHAR(50) NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  seq INTEGER NOT NULL,
  innings INTEGER NOT NULL DEFAULT 1,
  over_number INTEGER NOT NULL,
  ball_in_over INTEGER NOT NULL,
  batter VARCHAR(100) NOT NULL,
  bowler VARCHAR(100) NOT NULL,
  runs_off_bat INTEGER NOT NULL DEFAULT 0,
  extras INTEGER NOT NULL DEFAULT 0,
  extra_type VARCHAR(15) CHECK (extra_type IN ('wide', 'noball', 'bye', 'legbye')),
  total_runs INTEGER NOT NULL,
  is_legal BOOLEAN NOT NULL DEFAULT TRUE,
  is_wicket BOOLEAN NOT NULL DEFAULT FALSE,
  wicket_type VARCHAR(40),
  dismissed_batter VARCHAR(100),
  event_label VARCHAR(20) NOT NULL,
  commentary TEXT,
  score_runs INTEGER NOT NULL,
  score_wickets INTEGER NOT NULL,
  score_legal_balls INTEGER NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (match_id, seq)
);

-- 4. Predictions (M4: One prediction per fan per over, buckets 0-5 / 6-10 / 11+)
CREATE TABLE IF NOT EXISTS predictions (
  id SERIAL PRIMARY KEY,
  match_id VARCHAR(50) NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  over_number INTEGER NOT NULL,
  bucket VARCHAR(10) NOT NULL CHECK (bucket IN ('0-5', '6-10', '11+')),
  actual_runs INTEGER,
  points INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (match_id, user_id, over_number)
);

-- 5. Fan Chat Messages (M5: Stored only if AI moderation allows it)
CREATE TABLE IF NOT EXISTS chat_messages (
  id SERIAL PRIMARY KEY,
  match_id VARCHAR(50) NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  message TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Helpful indexes for fast lookups
CREATE INDEX IF NOT EXISTS idx_chat_match_created
  ON chat_messages (match_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_predictions_match_user
  ON predictions (match_id, user_id);

-- Seed the required "demo" match (safe to re-run!)
INSERT INTO matches (id, title, team_a, team_b, batting_team, bowling_team, total_overs, status)
VALUES ('demo', 'IND vs AUS — T20 Thriller (Demo)', 'IND', 'AUS', 'IND', 'AUS', 20, 'live')
ON CONFLICT (id) DO NOTHING;