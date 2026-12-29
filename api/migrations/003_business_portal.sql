ALTER TABLE businesses
  ADD COLUMN registration_number text,
  ADD COLUMN review_note text,
  ADD COLUMN submitted_at timestamptz;

-- An invite is tied to a phone number and only becomes a staff record when that person accepts it.
CREATE TABLE business_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses(id),
  phone text NOT NULL CHECK (phone ~ '^\+254[17][0-9]{8}$'),
  role text NOT NULL CHECK (role IN ('manager','front_desk','supervisor','wash_bay')),
  invited_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (business_id, phone)
);
CREATE INDEX ON business_invites (phone);

ALTER TABLE bookings ADD COLUMN assigned_staff_id uuid REFERENCES business_staff(id);
ALTER TABLE booking_events DROP CONSTRAINT booking_events_type_check,
  ADD CONSTRAINT booking_events_type_check CHECK (type IN ('status','rescheduled','assigned'));
CREATE UNIQUE INDEX walk_in_request_once ON bookings (location_id, request_key) WHERE source = 'walk_in';
