"""Annual production observations preserve periods, gaps, zeros and source failures."""
import pytest
import httpx
from fastapi import FastAPI
from app.api.v1.production import router
from app.services import production


def test_metric_zero_and_consecutive_change():
    metric = production._metric("cereal_production", ({2024: 0, 2023: 10}, "ok"), "latest", "CHN")
    assert metric["value"] == 0 and metric["period"] == "2024"
    assert metric["annual_change"] == -10 and metric["annual_change_pct"] == -100
    assert metric["change_status"] == "ok"


def test_gap_and_zero_denominator_do_not_invent_growth():
    gap = production._metric("cereal_production", ({2024: 5, 2022: 2}, "ok"), "latest", "CHN")
    assert gap["annual_change"] is None and gap["change_status"] == "gap"
    zero = production._metric("cereal_production", ({2024: 5, 2023: 0}, "ok"), "latest", "CHN")
    assert zero["annual_change"] == 5 and zero["annual_change_pct"] is None


async def test_compare_uses_common_year_and_preserves_zero(monkeypatch):
    async def source(country, indicator):
        return ({2024: 0, 2023: 3} if country == "CHN" else {2025: 8, 2024: 4}), "ok"
    monkeypatch.setattr(production, "_observations", source)
    result = await production.compare(["CHN", "USA"], "cereal_production", "latest")
    assert result["period"] == "2024"
    assert [row["value"] for row in result["rows"]] == [0, 4]


@pytest.mark.parametrize("status", ["ok", "failed"])
async def test_no_common_year_has_no_cross_year_values(monkeypatch, status):
    async def source(country, indicator):
        return ({2024: 1} if country == "CHN" else {2023: 2}), status
    monkeypatch.setattr(production, "_observations", source)
    result = await production.compare(["CHN", "USA"], "cereal_production", "latest")
    assert result["period"] is None
    assert all(row["value"] is None for row in result["rows"])


async def test_snapshot_family_only_and_series_null(monkeypatch):
    calls = []
    async def source(country, indicator):
        calls.append(indicator)
        return {2024: 0, 2023: None}, "ok"
    monkeypatch.setattr(production, "_observations", source)
    result = await production.snapshot("CHN", "latest", "agriculture")
    assert len(calls) == 6
    assert all(metric["family"] == "agriculture" for metric in result["metrics"].values())
    series = await production.series("CHN", "cereal_production", 2023, 2024)
    assert series["values"] == [None, 0]


async def test_reuses_strict_cached_wdi_source(monkeypatch):
    async def source(country, code, source_id):
        assert (country, code, source_id) == ("CHN", "AG.PRD.CREL.MT", 2)
        return {2024: 0}, "ok"
    monkeypatch.setattr(production.livelihood, "_source", source)
    assert await production._observations("CHN", "cereal_production") == ({2024: 0}, "ok")


@pytest.mark.parametrize("path", ["/snapshot?family=all", "/snapshot?year=２０２４",
    "/snapshot?country=chN", "/series?indicator=invalid", "/series?start=2024&end=2023",
    "/compare?countries=CHN,CHN", "/compare?countries=CHN", "/compare?countries=CHN,USA&year=2024Q1"])
async def test_api_rejects_invalid_inputs(path):
    app = FastAPI()
    app.include_router(router)
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://fixture") as client:
        response = await client.get("/production" + path)
    assert response.status_code == 422


def test_source_failure_does_not_reuse_values_or_previous_period():
    metric = production._metric("cereal_production", ({2024: 12, 2023: 8}, "failed"), "latest", "CHN")
    assert metric["value"] is None and metric["status"] == "failed"
    assert metric["previous_value"] is None and metric["annual_change"] is None
