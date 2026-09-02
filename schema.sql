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
