"""Missing values, strict common years and estimate-scale uncertainty contracts."""
import math

import httpx
import pytest
from fastapi import FastAPI

from app.api.v1.livelihood import router
from app.services import livelihood, macro


def payload(code="GOV_WGI_VA.EST", country="CHN", value=0.0):
    return [{"page": 1, "pages": 1, "total": 1, "sourceid": "3"},
            [{"countryiso3code": country, "indicator": {"id": code}, "date": "2024", "value": value}]]


@pytest.mark.parametrize("mutation", ["country", "indicator", "pagination", "source", "total", "nan", "bool", "year"])
def test_parser_rejects_mixed_or_incomplete_response(mutation):
    data = payload()
    if mutation == "country":
        data[1][0]["countryiso3code"] = "USA"
    elif mutation == "indicator":
        data[1][0]["indicator"]["id"] = "GOV_WGI_VA.SC"
    elif mutation == "pagination":
        data[0]["pages"] = 2
    elif mutation == "source":
        data[0]["sourceid"] = "57"
    elif mutation == "total":
        data[0]["total"] = 2
    elif mutation == "nan":
        data[1][0]["value"] = math.nan
    elif mutation == "bool":
        data[1][0]["value"] = True
    else:
        data[1][0]["date"] = "2024Q1"
    with pytest.raises(ValueError):
        livelihood._parse(data, "CHN", "GOV_WGI_VA.EST", 3)


def test_zero_and_null_and_no_hard_estimate_clamp():
    assert livelihood._parse(payload(value=0), "CHN", "GOV_WGI_VA.EST", 3) == {2024: 0}
    assert livelihood._parse(payload(value=None), "CHN", "GOV_WGI_VA.EST", 3) == {2024: None}
    assert livelihood._parse(payload(value=2.7), "CHN", "GOV_WGI_VA.EST", 3) == {2024: 2.7}


def test_official_empty_world_aggregate_is_missing():
    empty = [{"page": 0, "pages": 0, "total": 0, "sourceid": None}, None]
    assert livelihood._parse(empty, "WLD", "GOV_WGI_VA.EST", 3) == {}
    metric = livelihood._metric("voice_accountability", ({}, "ok", {}, "ok"), "latest")
    assert metric["status"] == "missing" and metric["value"] is None


def test_duplicate_year_and_invalid_standard_error_rejected():
    data = payload()
    data[1].append(dict(data[1][0]))
    data[0]["total"] = 2
    with pytest.raises(ValueError):
        livelihood._parse(data, "CHN", "GOV_WGI_VA.EST", 3)
    with pytest.raises(ValueError):
        livelihood._parse(payload(code="GOV_WGI_VA.SE", value=-.1), "CHN", "GOV_WGI_VA.SE", 3)
    data = payload()
    data[0]["total"] = True
    with pytest.raises(ValueError):
        livelihood._parse(data, "CHN", "GOV_WGI_VA.EST", 3)


def test_ci_matches_year_and_preserves_zero_se():
    data = ({2024: 0.0, 2023: 1.0}, "ok", {2023: 0.2}, "ok")
    latest = livelihood._metric("voice_accountability", data, "latest")
    assert latest["value"] == 0 and latest["period"] == "2024"
    assert latest["lower"] is None and latest["uncertainty_status"] == "missing"
    older = livelihood._metric("voice_accountability", data, "2023")
    assert older["lower"] == pytest.approx(1 - 1.645 * 0.2)
    assert older["upper"] == pytest.approx(1 + 1.645 * 0.2)
    zero = livelihood._metric("voice_accountability", ({2024: 0}, "ok", {2024: 0}, "ok"), "2024")
    assert zero["lower"] == zero["upper"] == 0


async def test_failure_cache_and_independent_se_failure(monkeypatch):
    livelihood.clear_cache()
    calls = []
    async def fetch(country, code, source_id):
        calls.append(code)
        if code.endswith(".SE"):
            raise httpx.ReadTimeout("fixture")
        return payload(code=code)
    monkeypatch.setattr(livelihood, "_fetch_json", fetch)
    for _ in range(2):
        metric = livelihood._metric("voice_accountability", await livelihood._observations("CHN", "voice_accountability"), "latest")
        assert metric["status"] == "ok" and metric["value"] == 0
        assert metric["uncertainty_status"] == "failed" and metric["lower"] is None
    assert len(calls) == 2
    livelihood.clear_cache()


async def test_compare_common_year_and_no_cross_year(monkeypatch):
    async def observations(country, indicator):
        return ({2024: 0, 2023: 1} if country == "CHN" else {2025: 2, 2023: 3}), "ok", {2023: .1}, "ok"
    monkeypatch.setattr(livelihood, "_observations", observations)
    result = await livelihood.compare(["CHN", "USA"], "voice_accountability", "latest")
    assert result["period"] == "2023"
    assert [row["value"] for row in result["rows"]] == [1, 3]
    exact = await livelihood.compare(["CHN", "USA"], "voice_accountability", "2024")
    assert [row["value"] for row in exact["rows"]] == [0, None]
    async def disjoint(country, indicator):
        return ({2024: 1} if country == "CHN" else {2023: 2}), "ok", {}, "ok"
    monkeypatch.setattr(livelihood, "_observations", disjoint)
    result = await livelihood.compare(["CHN", "USA"], "voice_accountability", "latest")
    assert result["period"] is None
    assert all(row["value"] is None and row["lower"] is None for row in result["rows"])


async def test_wdi_reuses_provider_and_family_lazy(monkeypatch):
    livelihood.clear_cache()
    calls = []
    async def original(country, indicator):
        calls.append(indicator)
        data = payload(code=macro.INDICATORS[indicator]["wdi"], country=country, value=0)
        data[0]["sourceid"] = "2"
        return data
    monkeypatch.setattr(macro, "_fetch_json", original)
    result = await livelihood.series("WLD", "gini", 2023, 2024)
    assert result["values"] == [None, 0] and result["unit"] == "指数(0–100)"
    assert calls == ["gini"]
    async def source(country, indicator):
        assert livelihood.INDICATORS[indicator]["family"] == "wgi"
        return {}, "ok", {}, "ok"
    monkeypatch.setattr(livelihood, "_observations", source)
    snapshot = await livelihood.snapshot("WLD", "latest", "wgi")
    assert len(snapshot["metrics"]) == 4
    assert all(metric["status"] == "missing" for metric in snapshot["metrics"].values())
    livelihood.clear_cache()


@pytest.mark.parametrize("path", ["/snapshot?family=nope", "/snapshot?year=２０２４", "/snapshot?country=chN",
    "/series?indicator=VA.EST", "/series?start=2024&end=2023", "/compare?countries=CHN,CHN",
    "/compare?countries=CHN", "/compare?countries=CHN,USA&year=2024Q1"])
async def test_api_rejects_invalid_inputs(path):
    app = FastAPI()
    app.include_router(router)
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://fixture") as client:
        response = await client.get("/livelihood" + path)
    assert response.status_code == 422


def test_metadata_current_official_wgi_codes_and_ppp():
    assert "2021 PPP" in livelihood.INDICATORS["poverty_3usd"]["label"]
    assert "$3.00" in livelihood.INDICATORS["poverty_3usd"]["label"]
    for meta in livelihood.INDICATORS.values():
        if meta["family"] == "wgi":
            assert meta["source_id"] == 3
            assert meta["source_code"].startswith("GOV_WGI_") and meta["source_code"].endswith(".EST")
            assert meta["se_code"].endswith(".SE")
            assert "not hard bounds" in meta["scale"]
