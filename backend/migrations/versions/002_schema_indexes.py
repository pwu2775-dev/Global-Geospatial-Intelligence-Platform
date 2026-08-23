"""Align Alembic indexes with the legacy Docker init schema.

Revision ID: 002_schema_indexes
Revises: 001_initial
Create Date: 2026-08-23
"""

from __future__ import annotations

from typing import Sequence, Union

from alembic import op

revision: str = "002_schema_indexes"
down_revision: Union[str, None] = "001_initial"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

_INDEXES = [
    ("idx_aircraft_pos_last_contact", "aircraft_positions", ["last_contact"], None),
    ("idx_aircraft_tracks_time", "aircraft_tracks", ["start_time", "end_time"], None),
    ("idx_weather_points_city", "weather_points", ["city_name"], None),
    ("idx_weather_grids_bbox", "weather_grids", ["bbox"], "gist"),
    ("idx_weather_grids_type_time", "weather_grids", ["grid_type", "observation_time"], None),
    ("idx_pois_location", "pois", ["location"], "gist"),
    ("idx_pois_category", "pois", ["category"], None),
    ("idx_admin_boundaries_geom", "admin_boundaries", ["boundary"], "gist"),
    ("idx_infrastructure_location", "infrastructure", ["location"], "gist"),
    ("idx_infrastructure_type", "infrastructure", ["facility_type"], None),
]


def upgrade() -> None:
    for name, table, columns, method in _INDEXES:
        op.create_index(
            name,
            table,
            columns,
            unique=False,
            schema="ggip",
            postgresql_using=method,
        )


def downgrade() -> None:
    for name, table, _columns, _method in reversed(_INDEXES):
        op.drop_index(name, table_name=table, schema="ggip")
