-- =============================================================
-- GGIP Core Schema
-- =============================================================

-- Schema for organization
CREATE SCHEMA IF NOT EXISTS ggip;
SET search_path TO ggip, public;

-- -------------------------------------------------------------
-- Aircraft Positions (live ADS-B data)
-- -------------------------------------------------------------
CREATE TABLE IF NOT EXISTS aircraft_positions (
    id BIGSERIAL PRIMARY KEY,
    icao24 CHAR(6) NOT NULL,
    callsign VARCHAR(16),
    origin_country VARCHAR(64),
    location GEOMETRY(Point, 4326) NOT NULL,
    altitude FLOAT,
    velocity FLOAT,
    heading FLOAT,
    vertical_rate FLOAT,
    on_ground BOOLEAN DEFAULT FALSE,
    squawk VARCHAR(4),
    spi BOOLEAN DEFAULT FALSE,
    time_position BIGINT,
    last_contact TIMESTAMPTZ DEFAULT NOW(),
    source VARCHAR(32) DEFAULT 'opensky',
    ingested_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_aircraft_pos_location
    ON aircraft_positions USING GiST(location);
CREATE INDEX IF NOT EXISTS idx_aircraft_pos_icao24
    ON aircraft_positions(icao24);
CREATE INDEX IF NOT EXISTS idx_aircraft_pos_ingested
    ON aircraft_positions USING BRIN(ingested_at);
CREATE INDEX IF NOT EXISTS idx_aircraft_pos_last_contact
    ON aircraft_positions(last_contact);

-- -------------------------------------------------------------
-- Aircraft Tracks (historical trajectories)
-- -------------------------------------------------------------
CREATE TABLE IF NOT EXISTS aircraft_tracks (
    id BIGSERIAL PRIMARY KEY,
    icao24 CHAR(6) NOT NULL,
    callsign VARCHAR(16),
    track GEOMETRY(LineString, 4326),
    start_time TIMESTAMPTZ NOT NULL,
    end_time TIMESTAMPTZ NOT NULL,
    num_points INTEGER DEFAULT 0,
    source VARCHAR(32) DEFAULT 'opensky',
    ingested_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_aircraft_tracks_track
    ON aircraft_tracks USING GiST(track);
CREATE INDEX IF NOT EXISTS idx_aircraft_tracks_icao24
    ON aircraft_tracks(icao24);
CREATE INDEX IF NOT EXISTS idx_aircraft_tracks_time
    ON aircraft_tracks(start_time, end_time);

-- -------------------------------------------------------------
-- Weather Points (observations and forecasts)
-- -------------------------------------------------------------
CREATE TABLE IF NOT EXISTS weather_points (
    id BIGSERIAL PRIMARY KEY,
    location GEOMETRY(Point, 4326) NOT NULL,
    city_name VARCHAR(128),
    country_code CHAR(2),
    temperature_2m FLOAT,
    apparent_temperature FLOAT,
    relative_humidity_2m FLOAT,
    precipitation FLOAT,
    rain FLOAT,
    snowfall FLOAT,
    pressure_msl FLOAT,
    cloud_cover FLOAT,
    wind_speed_10m FLOAT,
    wind_direction_10m FLOAT,
    wind_gusts_10m FLOAT,
    weather_code INTEGER,
    is_forecast BOOLEAN DEFAULT FALSE,
    forecast_hours INTEGER,
    observation_time TIMESTAMPTZ NOT NULL,
    source VARCHAR(32) DEFAULT 'open-meteo',
    ingested_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_weather_points_location
    ON weather_points USING GiST(location);
CREATE INDEX IF NOT EXISTS idx_weather_points_time
    ON weather_points(observation_time);
CREATE INDEX IF NOT EXISTS idx_weather_points_city
    ON weather_points(city_name);

-- -------------------------------------------------------------
-- Weather Grids (for wind, precipitation raster layers)
-- -------------------------------------------------------------
CREATE TABLE IF NOT EXISTS weather_grids (
    id BIGSERIAL PRIMARY KEY,
    bbox GEOMETRY(Polygon, 4326) NOT NULL,
    grid_type VARCHAR(32) NOT NULL,  -- 'wind', 'precipitation', 'temperature', etc.
    cell_size_deg FLOAT,
    data JSONB,
    observation_time TIMESTAMPTZ NOT NULL,
    source VARCHAR(32) DEFAULT 'open-meteo',
    ingested_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_weather_grids_bbox
    ON weather_grids USING GiST(bbox);
CREATE INDEX IF NOT EXISTS idx_weather_grids_type_time
    ON weather_grids(grid_type, observation_time);

-- -------------------------------------------------------------
-- Points of Interest
-- -------------------------------------------------------------
CREATE TABLE IF NOT EXISTS pois (
    id BIGSERIAL PRIMARY KEY,
    name VARCHAR(256) NOT NULL,
    location GEOMETRY(Point, 4326) NOT NULL,
    category VARCHAR(64),
    subcategory VARCHAR(64),
    tags JSONB DEFAULT '{}',
    source VARCHAR(64),
    osm_id BIGINT,
    imported_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_pois_location
    ON pois USING GiST(location);
CREATE INDEX IF NOT EXISTS idx_pois_category
    ON pois(category);

-- -------------------------------------------------------------
-- Admin Boundaries
-- -------------------------------------------------------------
CREATE TABLE IF NOT EXISTS admin_boundaries (
    id BIGSERIAL PRIMARY KEY,
    name VARCHAR(256) NOT NULL,
    admin_level INTEGER,
    boundary GEOMETRY(MultiPolygon, 4326) NOT NULL,
    iso_code CHAR(2),
    source VARCHAR(64),
    imported_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_admin_boundaries_geom
    ON admin_boundaries USING GiST(boundary);

-- -------------------------------------------------------------
-- Infrastructure Facilities (ports, airports, power plants, etc.)
-- -------------------------------------------------------------
CREATE TABLE IF NOT EXISTS infrastructure (
    id BIGSERIAL PRIMARY KEY,
    name VARCHAR(256) NOT NULL,
    location GEOMETRY(Point, 4326) NOT NULL,
    facility_type VARCHAR(64) NOT NULL,
    subtype VARCHAR(64),
    tags JSONB DEFAULT '{}',
    source VARCHAR(64),
    osm_id BIGINT,
    imported_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_infrastructure_location
    ON infrastructure USING GiST(location);
CREATE INDEX IF NOT EXISTS idx_infrastructure_type
    ON infrastructure(facility_type);
