"""Regression coverage for fresh-schema PostgreSQL index DDL."""

import re
from collections import Counter
from io import StringIO
from pathlib import Path

from alembic.config import Config
from alembic.migration import MigrationContext
from alembic.operations import Operations
from alembic.script import ScriptDirectory
from sqlalchemy.dialects.postgresql import dialect


def test_upgrade_creates_each_spatial_index_once():
    config = Config()
    config.set_main_option("script_location", str(Path(__file__).resolve().parents[1] / "migrations"))
    revisions = ScriptDirectory.from_config(config)
    sql = StringIO()
    context = MigrationContext.configure(
        dialect=dialect(), opts={"as_sql": True, "output_buffer": sql}
    )

    with Operations.context(context):
        for revision in reversed(list(revisions.walk_revisions())):
            revision.module.upgrade()

    indexes = Counter(re.findall(r"^CREATE INDEX (\w+) ON .* USING gist", sql.getvalue(), re.M))
    assert indexes == {
        "idx_admin_boundaries_geom": 1,
        "idx_aircraft_pos_location": 1,
        "idx_aircraft_tracks_track": 1,
        "idx_infrastructure_location": 1,
        "idx_pois_location": 1,
        "idx_weather_grids_bbox": 1,
        "idx_weather_points_location": 1,
    }
