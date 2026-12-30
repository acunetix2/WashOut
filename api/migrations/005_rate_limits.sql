-- Counts tries per phone, email, address or business. Replaces Redis.
CREATE TABLE rate_limits (
  key text PRIMARY KEY,
  count int NOT NULL,
  resets_at timestamptz NOT NULL
);
CREATE INDEX ON rate_limits (resets_at);
