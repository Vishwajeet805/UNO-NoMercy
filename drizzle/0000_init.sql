-- UNO No Mercy multiplayer schema (idempotent)
CREATE TABLE IF NOT EXISTS rooms (
  code          text PRIMARY KEY,
  host_id       uuid,
  status        text NOT NULL DEFAULT 'lobby',          -- lobby | playing | closed
  settings      jsonb NOT NULL,                          -- room configuration (host settings)
  rev           integer NOT NULL DEFAULT 0,              -- bumped on every change; clients poll this
  created_at    timestamptz NOT NULL DEFAULT now(),
  last_activity timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS players (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_code  text NOT NULL REFERENCES rooms(code) ON DELETE CASCADE,
  nickname   text NOT NULL,
  token_hash text NOT NULL,                              -- sha256 of the secret token; the token itself is never stored
  seat       integer NOT NULL,
  ready      boolean NOT NULL DEFAULT false,
  is_host    boolean NOT NULL DEFAULT false,
  "left"     boolean NOT NULL DEFAULT false,
  joined_at  timestamptz NOT NULL DEFAULT now(),
  last_seen  timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS players_room_nick ON players (room_code, lower(nickname)) WHERE NOT "left";
CREATE UNIQUE INDEX IF NOT EXISTS players_token ON players (token_hash);
CREATE INDEX IF NOT EXISTS players_room ON players (room_code);
CREATE TABLE IF NOT EXISTS games (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_code  text NOT NULL REFERENCES rooms(code) ON DELETE CASCADE,
  state      jsonb NOT NULL,                             -- full server-side state incl. hands + draw pile (never sent to clients)
  status     text NOT NULL DEFAULT 'active',             -- active | finished
  round      integer NOT NULL DEFAULT 1,
  started_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  ended_at   timestamptz
);
CREATE INDEX IF NOT EXISTS games_room ON games (room_code, status);
CREATE TABLE IF NOT EXISTS game_history (
  id           serial PRIMARY KEY,
  room_code    text NOT NULL REFERENCES rooms(code) ON DELETE CASCADE,
  game_id      uuid,
  round        integer NOT NULL,
  winner_name  text NOT NULL,
  points       integer NOT NULL DEFAULT 0,
  player_count integer NOT NULL,
  summary      jsonb,
  finished_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS game_history_room ON game_history (room_code, finished_at DESC);
CREATE TABLE IF NOT EXISTS player_stats (
  player_id    uuid PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
  room_code    text NOT NULL REFERENCES rooms(code) ON DELETE CASCADE,
  nickname     text NOT NULL,
  games_played integer NOT NULL DEFAULT 0,
  wins         integer NOT NULL DEFAULT 0,
  points       integer NOT NULL DEFAULT 0,
  knockouts    integer NOT NULL DEFAULT 0              -- times this player was knocked out by the Mercy rule
);
CREATE INDEX IF NOT EXISTS rooms_activity ON rooms (last_activity);
