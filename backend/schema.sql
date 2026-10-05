CREATE TABLE reports (
    id                 BIGINT GENERATED ALWAYS AS IDENTITY (START WITH 60) PRIMARY KEY,
    reference          TEXT NOT NULL UNIQUE,
    lat                DOUBLE PRECISION NOT NULL,
    lng                DOUBLE PRECISION NOT NULL,
    street             TEXT,
    suburb             TEXT NOT NULL,
    suburb_key         TEXT NOT NULL,
    council            TEXT NOT NULL,
    reason             TEXT NOT NULL,
    reported_at        TIMESTAMPTZ NOT NULL,
    baseline_supports  INTEGER NOT NULL DEFAULT 0,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT reports_lat_range CHECK (lat BETWEEN -38.6 AND -37.45),
    CONSTRAINT reports_lng_range CHECK (lng BETWEEN 144.15 AND 145.65),
    CONSTRAINT reports_reference_format CHECK (reference ~ '^GM-[0-9]{4,}$'),
    CONSTRAINT reports_supports_positive CHECK (baseline_supports >= 0)
);

CREATE INDEX reports_reported_at_idx ON reports (reported_at);
CREATE INDEX reports_suburb_key_idx ON reports (suburb_key);

CREATE TABLE spot_supports (
    spot_id      VARCHAR(40) NOT NULL,
    client_hash  CHAR(32) NOT NULL,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    PRIMARY KEY (spot_id, client_hash)
);

-- Epic 7: Plant at home / Describe your spot (POST /api/plants)
-- Plant-at-home API (POST /api/plants). Append to backend/schema.sql; safe to run more than once.

-- One row per request: rate limiting, the daily model-call cap, and cost/health monitoring.
-- The resident's description is never stored; the client is stored only as sha256(ip + salt).
CREATE TABLE IF NOT EXISTS plant_requests (
  id          bigserial PRIMARY KEY,
  client_hash char(64) NOT NULL,      -- sha256(ip + fixed salt), never the raw IP
  created_at  timestamptz NOT NULL DEFAULT now(),
  model_ms    integer,               -- NULL = no model call was made; 0 = call claimed, not finished
  tokens_in   integer,
  tokens_out  integer,
  outcome     text NOT NULL          -- ok / empty / model_error / invalid_output / rate_limited
                                     -- (+ pending while in flight, error for an unexpected failure)
);
CREATE INDEX IF NOT EXISTS plant_requests_client_idx  ON plant_requests (client_hash, created_at);
CREATE INDEX IF NOT EXISTS plant_requests_created_idx ON plant_requests (created_at);

-- Optional answer cache (PLANTS_CACHE_ENABLED). Keyed by a hash of the inputs, so the description
-- itself is not stored; the key also includes the plant table version, so edits to plants.json
-- invalidate old answers.
CREATE TABLE IF NOT EXISTS plant_cache (
  cache_key  char(64) PRIMARY KEY,
  response   jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS plant_cache_created_idx ON plant_cache (created_at);
