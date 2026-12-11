-- Minimal Postgres tables supporting either cursor-based incremental sync
-- or transactional outbox delivery into VYG Profiles ($0/mo ClickHouse warehouse).

CREATE TABLE IF NOT EXISTS vyg_sync_checkpoints (
  stream_name TEXT PRIMARY KEY,
  cursor_updated_at TIMESTAMPTZ NOT NULL DEFAULT '1970-01-01T00:00:00Z',
  cursor_id TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS vyg_outbox_events (
  event_key TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  profile_id TEXT NOT NULL,
  payload JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  dispatched_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_vyg_outbox_pending
  ON vyg_outbox_events (created_at ASC)
  WHERE dispatched_at IS NULL;
