-- Several photos for each location. business_locations.photo_path stays as the cover, which lists and bookings show.
CREATE TABLE location_photos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  location_id uuid NOT NULL REFERENCES business_locations(id) ON DELETE CASCADE,
  path text NOT NULL UNIQUE,
  -- Lowest first. The first one is the cover.
  sort int NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON location_photos (location_id, sort);
INSERT INTO location_photos (location_id, path, sort) SELECT id, photo_path, 1 FROM business_locations WHERE photo_path IS NOT NULL ON CONFLICT DO NOTHING;

ALTER TABLE customer_profiles ADD COLUMN photo_path text;
