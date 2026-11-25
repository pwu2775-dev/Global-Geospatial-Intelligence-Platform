"""Initial migration - creates GGIP schema and core tables.

Revision ID: 001_initial
Revises: None
Create Date: 2026-06-06
"""

from __future__ import annotations

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from geoalchemy2 import Geometry

# revision identifiers
revision: str = "001_initial"
down_revision: Union[str, None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Create schema
    op.execute("CREATE SCHEMA IF NOT EXISTS ggip")

    # Extensions
    op.execute("CREATE EXTENSION IF NOT EXISTS postgis")
    op.execute("CREATE EXTENSION IF NOT EXISTS hstore")

    # Spatial indexes are created explicitly in this revision and 002.
    # --- aircraft_positions ---
    op.create_table(
        "aircraft_positions",
        sa.Column("id", sa.BigInteger(), autoincrement=True, nullable=False),
        sa.Column("icao24", sa.String(6), nullable=False),
        sa.Column("callsign", sa.String(16), nullable=True),
        sa.Column("origin_country", sa.String(64), nullable=True),
        sa.Column("location", Geometry("POINT", srid=4326, spatial_index=False), nullable=False),
        sa.Column("altitude", sa.Float(), nullable=True),
        sa.Column("velocity", sa.Float(), nullable=True),
        sa.Column("heading", sa.Float(), nullable=True),
        sa.Column("vertical_rate", sa.Float(), nullable=True),
        sa.Column("on_ground", sa.Boolean(), server_default="false"),
        sa.Column("squawk", sa.String(4), nullable=True),
        sa.Column("spi", sa.Boolean(), server_default="false"),
        sa.Column("time_position", sa.BigInteger(), nullable=True),
        sa.Column("last_contact", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.Column("source", sa.String(32), server_default="opensky"),
        sa.Column("ingested_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.PrimaryKeyConstraint("id"),
        schema="ggip",
    )
    op.create_index("idx_aircraft_pos_location", "aircraft_positions", ["location"], unique=False, schema="ggip", postgresql_using="gist")
    op.create_index("idx_aircraft_pos_icao24", "aircraft_positions", ["icao24"], schema="ggip")
    op.create_index("idx_aircraft_pos_ingested", "aircraft_positions", ["ingested_at"], schema="ggip", postgresql_using="brin")

    # --- aircraft_tracks ---
    op.create_table(
        "aircraft_tracks",
        sa.Column("id", sa.BigInteger(), autoincrement=True, nullable=False),
        sa.Column("icao24", sa.String(6), nullable=False),
        sa.Column("callsign", sa.String(16), nullable=True),
        sa.Column("track", Geometry("LINESTRING", srid=4326, spatial_index=False), nullable=True),
        sa.Column("start_time", sa.DateTime(timezone=True), nullable=False),
        sa.Column("end_time", sa.DateTime(timezone=True), nullable=False),
        sa.Column("num_points", sa.Integer(), server_default="0"),
        sa.Column("source", sa.String(32), server_default="opensky"),
        sa.Column("ingested_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.PrimaryKeyConstraint("id"),
        schema="ggip",
    )
    op.create_index("idx_aircraft_tracks_track", "aircraft_tracks", ["track"], unique=False, schema="ggip", postgresql_using="gist")
    op.create_index("idx_aircraft_tracks_icao24", "aircraft_tracks", ["icao24"], schema="ggip")

    # --- weather_points ---
    op.create_table(
        "weather_points",
        sa.Column("id", sa.BigInteger(), autoincrement=True, nullable=False),
        sa.Column("location", Geometry("POINT", srid=4326, spatial_index=False), nullable=False),
        sa.Column("city_name", sa.String(128), nullable=True),
        sa.Column("country_code", sa.String(2), nullable=True),
        sa.Column("temperature_2m", sa.Float(), nullable=True),
        sa.Column("apparent_temperature", sa.Float(), nullable=True),
        sa.Column("relative_humidity_2m", sa.Float(), nullable=True),
        sa.Column("precipitation", sa.Float(), nullable=True),
        sa.Column("rain", sa.Float(), nullable=True),
        sa.Column("snowfall", sa.Float(), nullable=True),
        sa.Column("pressure_msl", sa.Float(), nullable=True),
        sa.Column("cloud_cover", sa.Float(), nullable=True),
        sa.Column("wind_speed_10m", sa.Float(), nullable=True),
        sa.Column("wind_direction_10m", sa.Float(), nullable=True),
        sa.Column("wind_gusts_10m", sa.Float(), nullable=True),
        sa.Column("weather_code", sa.Integer(), nullable=True),
        sa.Column("is_forecast", sa.Boolean(), server_default="false"),
        sa.Column("forecast_hours", sa.Integer(), nullable=True),
        sa.Column("observation_time", sa.DateTime(timezone=True), nullable=False),
        sa.Column("source", sa.String(32), server_default="open-meteo"),
        sa.Column("ingested_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.PrimaryKeyConstraint("id"),
        schema="ggip",
    )
    op.create_index("idx_weather_points_location", "weather_points", ["location"], unique=False, schema="ggip", postgresql_using="gist")
    op.create_index("idx_weather_points_time", "weather_points", ["observation_time"], schema="ggip")

    # --- weather_grids ---
    op.create_table(
        "weather_grids",
        sa.Column("id", sa.BigInteger(), autoincrement=True, nullable=False),
        sa.Column("bbox", Geometry("POLYGON", srid=4326, spatial_index=False), nullable=False),
        sa.Column("grid_type", sa.String(32), nullable=False),
        sa.Column("cell_size_deg", sa.Float(), nullable=True),
        sa.Column("data", sa.dialects.postgresql.JSONB(), nullable=True),
        sa.Column("observation_time", sa.DateTime(timezone=True), nullable=False),
        sa.Column("source", sa.String(32), server_default="open-meteo"),
        sa.Column("ingested_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.PrimaryKeyConstraint("id"),
        schema="ggip",
    )

    # --- pois ---
    op.create_table(
        "pois",
        sa.Column("id", sa.BigInteger(), autoincrement=True, nullable=False),
        sa.Column("name", sa.String(256), nullable=False),
        sa.Column("location", Geometry("POINT", srid=4326, spatial_index=False), nullable=False),
        sa.Column("category", sa.String(64), nullable=True),
        sa.Column("subcategory", sa.String(64), nullable=True),
        sa.Column("tags", sa.dialects.postgresql.JSONB(), server_default="{}"),
        sa.Column("source", sa.String(64), nullable=True),
        sa.Column("osm_id", sa.BigInteger(), nullable=True),
        sa.Column("imported_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.PrimaryKeyConstraint("id"),
        schema="ggip",
    )

    # --- admin_boundaries ---
    op.create_table(
        "admin_boundaries",
        sa.Column("id", sa.BigInteger(), autoincrement=True, nullable=False),
        sa.Column("name", sa.String(256), nullable=False),
        sa.Column("admin_level", sa.Integer(), nullable=True),
        sa.Column("boundary", Geometry("MULTIPOLYGON", srid=4326, spatial_index=False), nullable=False),
        sa.Column("iso_code", sa.String(2), nullable=True),
        sa.Column("source", sa.String(64), nullable=True),
        sa.Column("imported_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.PrimaryKeyConstraint("id"),
        schema="ggip",
    )

    # --- infrastructure ---
    op.create_table(
        "infrastructure",
        sa.Column("id", sa.BigInteger(), autoincrement=True, nullable=False),
        sa.Column("name", sa.String(256), nullable=False),
        sa.Column("location", Geometry("POINT", srid=4326, spatial_index=False), nullable=False),
        sa.Column("facility_type", sa.String(64), nullable=False),
        sa.Column("subtype", sa.String(64), nullable=True),
        sa.Column("tags", sa.dialects.postgresql.JSONB(), server_default="{}"),
        sa.Column("source", sa.String(64), nullable=True),
        sa.Column("osm_id", sa.BigInteger(), nullable=True),
        sa.Column("imported_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.PrimaryKeyConstraint("id"),
        schema="ggip",
    )


def downgrade() -> None:
    op.drop_table("infrastructure", schema="ggip")
    op.drop_table("admin_boundaries", schema="ggip")
    op.drop_table("pois", schema="ggip")
    op.drop_table("weather_grids", schema="ggip")
    op.drop_table("weather_points", schema="ggip")
    op.drop_table("aircraft_tracks", schema="ggip")
    op.drop_table("aircraft_positions", schema="ggip")
    op.execute("DROP SCHEMA IF EXISTS ggip CASCADE")
