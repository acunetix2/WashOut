-- A new location lets customers cancel or move a booking up to 2 hours before. The car wash can change or remove this.
-- Locations that exist already keep what their owner chose.
ALTER TABLE business_locations ALTER COLUMN cancel_cutoff_minutes SET DEFAULT 120, ALTER COLUMN reschedule_cutoff_minutes SET DEFAULT 120;
