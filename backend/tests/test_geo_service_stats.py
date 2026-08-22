"""Unit tests for aircraft statistics query semantics."""

from __future__ import annotations

from dataclasses import dataclass

import pytest

from app.services.geo_service import GeoService


@dataclass
class ScalarResult:
    value: int

    def scalar(self):
        return self.value


@dataclass
class RowsResult:
    rows: list[tuple]

    def all(self):
        return self.rows


@dataclass
class OneResult:
    row: tuple

    def one(self):
        return self.row


class RecordingSession:
    def __init__(self):
        self.statements = []
        self.results = [
            ScalarResult(2),
            RowsResult([("US", 1), ("DE", 1)]),
            OneResult((3500.0, 7000.0)),
        ]

    async def execute(self, statement):
        self.statements.append(statement)
        return self.results.pop(0)


@pytest.mark.asyncio
async def test_aircraft_stats_use_only_latest_snapshot_per_icao():
    session = RecordingSession()

    result = await GeoService(session).get_aircraft_stats()

    assert result["total_online"] == 2
    assert result["by_country"] == {"US": 1, "DE": 1}
    assert result["avg_altitude"] == 3500.0
    assert result["max_altitude"] == 7000.0

    sql = "\n".join(str(statement.compile()) for statement in session.statements).lower()
    assert "row_number() over" in sql
    assert "partition by ggip.aircraft_positions.icao24" in sql
    assert sql.count("aircraft_latest.rn =") == 3
