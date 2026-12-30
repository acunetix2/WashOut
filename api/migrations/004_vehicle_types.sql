-- Vehicle types every WashOut database needs. Car washes price only the ones they accept.
INSERT INTO vehicle_categories (name, sort) VALUES
  ('Saloon', 0),
  ('SUV', 1),
  ('Pickup', 2),
  ('Hatchback', 3),
  ('Station wagon', 4),
  ('Van', 5),
  ('Matatu', 6),
  ('Bus', 7),
  ('Lorry', 8),
  ('Trailer', 9),
  ('Motorbike', 10),
  ('Tuk-tuk', 11),
  ('Tractor', 12),
  ('Construction machinery', 13),
  ('Other equipment', 14)
ON CONFLICT (name) DO UPDATE SET sort = EXCLUDED.sort;
