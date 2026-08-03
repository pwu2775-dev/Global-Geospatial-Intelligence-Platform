-- =============================================================
-- GGIP Database Extensions
-- =============================================================

-- Spatial extensions
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS postgis_topology;
CREATE EXTENSION IF NOT EXISTS hstore;

-- Verify extensions
SELECT postgis_full_version();
