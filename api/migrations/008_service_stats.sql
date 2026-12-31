-- How often each service was used, how often it failed and how long it took, by hour. For the charts on the system status page.
CREATE TABLE service_stats (
  service text NOT NULL,
  hour timestamptz NOT NULL,
  ok int NOT NULL DEFAULT 0,
  failed int NOT NULL DEFAULT 0,
  total_ms bigint NOT NULL DEFAULT 0,
  PRIMARY KEY (service, hour)
);
