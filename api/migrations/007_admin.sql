-- Three kinds of WashOut staff. What each may do is in api/src/lib/adminAccess.ts.
ALTER TABLE users DROP CONSTRAINT users_platform_role_check,
  ADD CONSTRAINT users_platform_role_check CHECK (platform_role IN ('admin','finance','support'));

-- Private notes the WashOut team keeps about a business or customer.
CREATE TABLE admin_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  target_type text NOT NULL CHECK (target_type IN ('business','user')),
  target_id uuid NOT NULL,
  body text NOT NULL,
  author_id uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON admin_notes (target_type, target_id, created_at DESC);

-- The last time each outside service worked or failed, and recent failures, for the system status page.
CREATE TABLE service_health (service text PRIMARY KEY, last_ok_at timestamptz, last_error_at timestamptz, last_error text);
CREATE TABLE system_errors (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  service text NOT NULL,
  message text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON system_errors (created_at DESC);
CREATE INDEX ON audit_logs (target_type, target_id);
CREATE INDEX ON bookings (starts_at);
