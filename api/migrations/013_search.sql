-- More kinds of work to search for, and what a car wash has on site.
ALTER TABLE services DROP CONSTRAINT services_kind_check;
ALTER TABLE services ADD CONSTRAINT services_kind_check CHECK (kind IN ('exterior','interior','full','detailing','waxing','polishing','upholstery','carpet','mats','engine','other'));
ALTER TABLE business_locations ADD COLUMN amenities text[] NOT NULL DEFAULT '{}'
  CHECK (amenities <@ ARRAY['shop','cafe','waiting','wifi','toilets','parts','tyres']);
