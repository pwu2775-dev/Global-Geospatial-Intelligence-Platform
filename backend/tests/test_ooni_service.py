from __future__ import annotations

from datetime import UTC, datetime

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.services.ooni import (
    build_aggregation_params,
    collapse_daily,
    merge_buckets,
    normalize_bucket,
    window_bounds,
)


def test_normalize_bucket_excludes_failures_from_anomaly_rate():
    out = normalize_bucket({
        "ok_count": 70,
        "anomaly_count": 20,
        "confirmed_count": 10,
        "failure_count": 50,
        "measurement_count": 150,
    })

    assert out["valid_count"] == 100
    assert out["anomaly_rate"] == pytest.approx(0.3)
    assert out["confirmed_rate"] == pytest.approx(0.1)
    assert out["failure_rate"] == pytest.approx(1 / 3)
    assert out["sample_sufficient"] is True


def test_normalize_bucket_handles_no_valid_measurements():
    out = normalize_bucket({"failure_count": 4, "measurement_count": 4})

    assert out["valid_count"] == 0
    assert out["anomaly_rate"] is None
    assert out["confirmed_rate"] is None
    assert out["failure_rate"] == 1.0
    assert out["sample_sufficient"] is False


def test_low_sample_threshold_is_one_hundred_valid_measurements():
    low = normalize_bucket({"ok_count": 99, "measurement_count": 99})
    enough = normalize_bucket({"ok_count": 100, "measurement_count": 100})

    assert low["sample_sufficient"] is False
    assert enough["sample_sufficient"] is True


def test_merge_buckets_sums_status_counts_and_keeps_dimensions():
    out = merge_buckets([
        {"probe_cc": "IR", "ok_count": 7, "anomaly_count": 2,
         "confirmed_count": 1, "failure_count": 3, "measurement_count": 13},
        {"probe_cc": "IR", "ok_count": 4, "anomaly_count": 1,
         "confirmed_count": 0, "failure_count": 2, "measurement_count": 7},
    ], ("probe_cc",))

    assert out == [{
        "probe_cc": "IR", "ok_count": 11, "anomaly_count": 3,
        "confirmed_count": 1, "failure_count": 5, "measurement_count": 20,
        "valid_count": 15, "anomaly_rate": pytest.approx(4 / 15),
        "confirmed_rate": pytest.approx(1 / 15), "failure_rate": 0.25,
        "sample_sufficient": False,
    }]


def test_collapse_daily_merges_hourly_buckets_by_utc_date():
    rows = [
        {"measurement_start_day": "2026-08-27T00:00:00", "ok_count": 10,
         "anomaly_count": 2, "measurement_count": 12},
        {"measurement_start_day": "2026-08-27T13:00:00", "ok_count": 5,
         "confirmed_count": 1, "measurement_count": 6},
        {"measurement_start_day": "2026-08-28T00:00:00", "ok_count": 3,
         "measurement_count": 3},
    ]

    out = collapse_daily(rows)

    assert [row["measurement_start_day"] for row in out] == ["2026-08-27", "2026-08-28"]
    assert out[0]["valid_count"] == 18


def test_window_bounds_are_utc_and_cover_requested_window():
    now = datetime(2026, 8, 28, 12, 30, tzinfo=UTC)

    since, until = window_bounds("7d", now)

    assert since == "2026-08-21"
    assert until == "2026-08-28"


def test_build_query_uses_only_supported_categories():
    params = build_aggregation_params(
        "7d", "web", axis_x="probe_cc",
        now=datetime(2026, 8, 28, 12, 30, tzinfo=UTC),
    )

    assert params[0]["test_name"] == "web_connectivity"
    assert params[0]["axis_x"] == "probe_cc"
    assert params[0]["since"] == "2026-08-21"

    with pytest.raises(ValueError, match="unsupported category"):
        build_aggregation_params("7d", "arbitrary", axis_x="probe_cc")


def test_build_query_rejects_unknown_window_and_axis():
    with pytest.raises(ValueError, match="unsupported window"):
        build_aggregation_params("90d", "web", axis_x="probe_cc")
    with pytest.raises(ValueError, match="unsupported aggregation axis"):
        build_aggregation_params("7d", "web", axis_x="arbitrary")


def test_ooni_routes_validate_public_parameters(monkeypatch):
    async def countries(window: str, category: str):
        return {"window": window, "category": category}

    async def detail(cc: str, window: str, category: str):
        return {"cc": cc, "window": window, "category": category}

    monkeypatch.setattr("app.api.v1.osint.ooni_service.fetch_countries", countries)
    monkeypatch.setattr("app.api.v1.osint.ooni_service.fetch_country_detail", detail)
    client = TestClient(app)

    response = client.get("/api/v1/osint/ooni/countries?window=7d&category=web")
    assert response.status_code == 200
    assert response.json() == {"window": "7d", "category": "web"}

    response = client.get("/api/v1/osint/ooni/country/ir?window=24h&category=im")
    assert response.status_code == 200
    assert response.json()["cc"] == "IR"

    assert client.get("/api/v1/osint/ooni/countries?window=90d").status_code == 422
    assert client.get("/api/v1/osint/ooni/countries?category=other").status_code == 422
    assert client.get("/api/v1/osint/ooni/country/IRAN").status_code == 422
