CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  phone text NOT NULL UNIQUE CHECK (phone ~ '^\+254[17][0-9]{8}$'),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended')),
  platform_role text CHECK (platform_role IN ('admin','support')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE customer_profiles (
  user_id uuid PRIMARY KEY REFERENCES users(id),
  full_name text NOT NULL,
  privacy_accepted_at timestamptz NOT NULL,
  privacy_version text NOT NULL
);
CREATE TABLE otp_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  phone text NOT NULL,
  code_hash text NOT NULL,
  attempts int NOT NULL DEFAULT 0,
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON otp_codes (phone, created_at DESC);
CREATE TABLE refresh_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id),
  family_id uuid NOT NULL,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON refresh_tokens (family_id);

CREATE TABLE vehicle_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  sort int NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true
);
CREATE TABLE vehicles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES users(id),
  registration text NOT NULL,
  make text NOT NULL,
  model text NOT NULL,
  category_id uuid NOT NULL REFERENCES vehicle_categories(id),
  notes text,
  is_primary boolean NOT NULL DEFAULT false,
  archived_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX vehicles_registration_once ON vehicles (customer_id, registration) WHERE archived_at IS NULL;
CREATE UNIQUE INDEX vehicles_one_primary ON vehicles (customer_id) WHERE is_primary AND archived_at IS NULL;

CREATE TABLE businesses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  contact_name text NOT NULL,
  phone text NOT NULL,
  email text,
  description text,
  status text NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft','submitted','info_requested','approved','rejected','suspended')),
  last_reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
-- Booking rules are per location. A NULL cut-off means the provider has not set one,
-- so customers cannot change that booking themselves and are asked to call instead.
CREATE TABLE business_locations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses(id),
  name text NOT NULL,
  area text NOT NULL,
  address text NOT NULL,
  lat double precision NOT NULL CHECK (lat BETWEEN -90 AND 90),
  lng double precision NOT NULL CHECK (lng BETWEEN -180 AND 180),
  slot_interval_minutes int NOT NULL DEFAULT 30 CHECK (slot_interval_minutes BETWEEN 5 AND 240),
  booking_window_days int NOT NULL DEFAULT 14 CHECK (booking_window_days BETWEEN 1 AND 90),
  confirmation_mode text NOT NULL DEFAULT 'instant' CHECK (confirmation_mode IN ('instant','manual')),
  cancel_cutoff_minutes int CHECK (cancel_cutoff_minutes >= 0),
  reschedule_cutoff_minutes int CHECK (reschedule_cutoff_minutes >= 0),
  photo_path text,
  active boolean NOT NULL DEFAULT true
);
CREATE INDEX ON business_locations (business_id);
CREATE TABLE location_hours (
  location_id uuid NOT NULL REFERENCES business_locations(id),
  weekday int NOT NULL CHECK (weekday BETWEEN 0 AND 6),
  opens time NOT NULL,
  closes time NOT NULL CHECK (closes > opens),
  PRIMARY KEY (location_id, weekday)
);
CREATE TABLE business_staff (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses(id),
  user_id uuid NOT NULL REFERENCES users(id),
  role text NOT NULL CHECK (role IN ('owner','manager','front_desk','supervisor','wash_bay')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('invited','active','removed')),
  UNIQUE (business_id, user_id)
);
CREATE TABLE services (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses(id),
  kind text NOT NULL CHECK (kind IN ('exterior','interior','full','detailing','waxing','polishing','upholstery','other')),
  name text NOT NULL,
  inclusions text NOT NULL,
  duration_minutes int NOT NULL CHECK (duration_minutes BETWEEN 5 AND 720),
  sort int NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true
);
CREATE INDEX ON services (business_id);
CREATE TABLE service_prices (
  service_id uuid NOT NULL REFERENCES services(id),
  location_id uuid NOT NULL REFERENCES business_locations(id),
  category_id uuid NOT NULL REFERENCES vehicle_categories(id),
  price_kes int NOT NULL CHECK (price_kes >= 0),
  PRIMARY KEY (service_id, location_id, category_id)
);
CREATE TABLE wash_bays (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  location_id uuid NOT NULL REFERENCES business_locations(id),
  name text NOT NULL,
  active boolean NOT NULL DEFAULT true,
  UNIQUE (location_id, name)
);

CREATE TABLE bookings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reference text NOT NULL UNIQUE,
  source text NOT NULL CHECK (source IN ('app','walk_in')),
  location_id uuid NOT NULL REFERENCES business_locations(id),
  bay_id uuid NOT NULL REFERENCES wash_bays(id),
  customer_id uuid REFERENCES users(id),
  vehicle_id uuid REFERENCES vehicles(id),
  walk_in_name text,
  walk_in_phone text,
  registration text NOT NULL,
  vehicle_label text NOT NULL,
  category_id uuid NOT NULL REFERENCES vehicle_categories(id),
  status text NOT NULL CHECK (status IN ('pending_confirmation','confirmed','vehicle_received','waiting','washing',
    'quality_inspection','completed','ready_for_collection','collected','cancelled')),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL CHECK (ends_at > starts_at),
  total_kes int NOT NULL CHECK (total_kes >= 0),
  cancel_reason text,
  request_key text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (source = 'walk_in' OR (customer_id IS NOT NULL AND vehicle_id IS NOT NULL)),
  UNIQUE (customer_id, request_key),
  -- The database itself refuses two active bookings in one bay at overlapping times.
  CONSTRAINT bookings_no_bay_overlap EXCLUDE USING gist (bay_id WITH =, tstzrange(starts_at, ends_at) WITH &&)
    WHERE (status IN ('pending_confirmation','confirmed','vehicle_received','waiting','washing','quality_inspection'))
);
CREATE INDEX ON bookings (customer_id, starts_at DESC);
CREATE INDEX ON bookings (location_id, starts_at);
CREATE TABLE booking_services (
  booking_id uuid NOT NULL REFERENCES bookings(id),
  service_id uuid NOT NULL REFERENCES services(id),
  name text NOT NULL,
  kind text NOT NULL,
  price_kes int NOT NULL,
  duration_minutes int NOT NULL,
  PRIMARY KEY (booking_id, service_id)
);
CREATE TABLE booking_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  booking_id uuid NOT NULL REFERENCES bookings(id),
  type text NOT NULL CHECK (type IN ('status','rescheduled')),
  from_status text,
  to_status text NOT NULL,
  actor_user_id uuid REFERENCES users(id),
  actor_role text NOT NULL,
  details jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON booking_events (booking_id, id);
CREATE TABLE notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id),
  booking_id uuid REFERENCES bookings(id),
  title text NOT NULL,
  body text NOT NULL,
  sms_status text NOT NULL DEFAULT 'pending' CHECK (sms_status IN ('pending','sent','failed')),
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON notifications (user_id, created_at DESC);
CREATE TABLE audit_logs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_user_id uuid REFERENCES users(id),
  action text NOT NULL,
  target_type text NOT NULL,
  target_id text NOT NULL,
  reason text,
  details jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE settings (key text PRIMARY KEY, value jsonb NOT NULL);

CREATE FUNCTION refuse_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION '% is append-only', TG_TABLE_NAME; END $$;
CREATE TRIGGER booking_events_append_only BEFORE UPDATE OR DELETE ON booking_events
  FOR EACH ROW EXECUTE FUNCTION refuse_change();
CREATE TRIGGER audit_logs_append_only BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION refuse_change();
