-- One review for each finished booking, so only people who had a wash can write one.
CREATE TABLE reviews (
  booking_id uuid PRIMARY KEY REFERENCES bookings(id),
  location_id uuid NOT NULL REFERENCES business_locations(id),
  customer_id uuid NOT NULL REFERENCES users(id),
  stars int NOT NULL CHECK (stars BETWEEN 1 AND 5),
  comment text,
  reply text,
  replied_at timestamptz,
  -- Hidden by the WashOut team. It then counts for nothing.
  hidden_at timestamptz,
  created_at timestamptz NOT NULL
);
CREATE INDEX ON reviews (location_id, created_at DESC);

CREATE TABLE favourites (
  user_id uuid NOT NULL REFERENCES users(id),
  location_id uuid NOT NULL REFERENCES business_locations(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, location_id)
);

-- A free wash after so many finished washes, worth up to loyalty_max_kes. Stamps are counted from the bookings themselves, starting at loyalty_since.
ALTER TABLE businesses ADD COLUMN loyalty_every int CHECK (loyalty_every BETWEEN 2 AND 20),
  ADD COLUMN loyalty_max_kes int CHECK (loyalty_max_kes BETWEEN 50 AND 100000),
  ADD COLUMN loyalty_since timestamptz,
  ADD CONSTRAINT loyalty_complete CHECK ((loyalty_every IS NULL) = (loyalty_max_kes IS NULL) AND (loyalty_every IS NULL OR loyalty_since IS NOT NULL));
-- What a free wash took off the price. total_kes is what is left to pay.
ALTER TABLE bookings ADD COLUMN reward_kes int NOT NULL DEFAULT 0 CHECK (reward_kes >= 0);
