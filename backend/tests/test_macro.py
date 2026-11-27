"""HTTP fixtures exercise WDI parsing and the public dashboard contract."""

import asyncio

import httpx
import pytest
import pytest_asyncio
from fastapi import FastAPI

from app.api.v1.macro import router
from app.services import macro


@pytest.mark.parametrize("indicator,rate", [("births", "birth_rate"), ("deaths", "death_rate")])
async def test_population_counts_use_same_year_and_keep_missing(monkeypatch, indicator, rate):
    macro.clear_cache()
    async def source(country, key):
        assert key in (rate, "population")
        return ({2024: 10.0, 2023: 0.0, 2022: None} if key == rate
                else {2025: 2000.0, 2023: 1000.0, 2022: 1000.0}), "ok"
    monkeypatch.setattr(macro, "_load_observations", source)
    values, status = await macro._observations("WLD", indicator)
    assert status == "ok"
    assert values == {2022: None, 2023: 0.0, 2024: None, 2025: None}
    result = await macro.series("WLD", indicator, 2022, 2025)
    assert result["values"] == [None, 0.0, None, None]
    assert "估算" in result["note"]
    macro.clear_cache()


async def test_population_count_failure_propagates(monkeypatch):
    macro.clear_cache()
    async def source(country, key):
        return ({2024: 1000.0}, "ok") if key == "population" else ({}, "failed")
    monkeypatch.setattr(macro, "_load_observations", source)
    assert await macro._observations("CHN", "births") == ({}, "failed")
    macro.clear_cache()


@pytest_asyncio.fixture
async def macro_client(monkeypatch):
    macro.clear_cache()
    app = FastAPI()
    app.include_router(router, prefix="/api/v1")

    async def request(self, url, **kwargs):
        code = url.split("/country/")[1].split("/")[0]
        indicator = url.rsplit("/", 1)[1]
        if indicator == "IS.AIR.PSGR":
            raise httpx.ReadTimeout("fixture timeout")
        values = [(2025, None), (2024, 0 if code == "CHN" else None), (2023, 123)]
        payload = [{"pages": 1}, [
            {"countryiso3code": code, "indicator": {"id": indicator},
             "date": str(year), "value": value} for year, value in values
        ]]
        return httpx.Response(200, json=payload, request=httpx.Request("GET", url))

    monkeypatch.setattr(httpx.AsyncClient, "get", request)
    async def unavailable_directory(page):
        raise httpx.ReadTimeout("fixture directory unavailable")
    monkeypatch.setattr(macro, "_fetch_country_page", unavailable_directory)
    # Use .request for the ASGI client to preserve the fixture upstream .get override.
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
        yield client
    macro.clear_cache()


@pytest.mark.parametrize("path", [
    "/snapshot?country=XYZ", "/snapshot?year=2027", "/snapshot?year=２０２４",
    "/compare?countries=CHN", "/compare?countries=CHN,CHN",
    "/compare?countries=CHN,XYZ", "/compare?countries=CHN,USA&year=2027",
    "/compare?countries=CHN,USA&indicator=nope",
    "/series?start=2024&end=2023", "/series?start=1959",
])
async def test_input_guards(macro_client, path):
    response = await macro_client.request("GET", "/api/v1/macro" + path)
    assert response.status_code == 422


async def test_snapshot_latest_zero_partial_failure_and_cache(macro_client, monkeypatch):
    response = await macro_client.request("GET", "/api/v1/macro/snapshot?country=CHN")
    assert response.status_code == 200
    data = response.json()
    assert data["country"] == "CHN"
    assert data["checked_at"]
    assert data["metrics"]["gdp"]["value"] == 0
    assert data["metrics"]["gdp"]["period"] == "2024"
    assert data["metrics"]["gdp"]["status"] == "ok"
    assert data["metrics"]["gdp"]["note_id"] == "snapshotOk"
    assert data["metrics"]["gdp"]["description_id"] == "gdp"
    assert data["metrics"]["air_passengers"]["value"] is None
    assert data["metrics"]["air_passengers"]["status"] == "failed"
    assert data["metrics"]["air_passengers"]["note_id"] == "snapshotFailed"

    async def unexpected(*args, **kwargs):
        raise AssertionError("cached source should not be requested again")

    monkeypatch.setattr(macro, "_fetch_json", unexpected)
    again = await macro_client.request("GET", "/api/v1/macro/snapshot?country=CHN")
    assert again.json()["metrics"] == data["metrics"]


async def test_compare_exact_period_never_falls_back(macro_client):
    response = await macro_client.request("GET", "/api/v1/macro/compare?countries=CHN,USA&year=2024")
    data = response.json()
    assert data["period"] == "2024"
    assert [row["period"] for row in data["rows"]] == ["2024", "2024"]
    assert [row["value"] for row in data["rows"]] == [0, None]
    assert [row["status"] for row in data["rows"]] == ["ok", "missing"]
    assert data["note_id"] == "compareExact" and data["description_id"] == "gdp"


async def test_series_keeps_sorted_annual_gaps(macro_client):
    response = await macro_client.request("GET", "/api/v1/macro/series?country=CHN&start=2022&end=2025")
    data = response.json()
    assert data["time"] == ["2022", "2023", "2024", "2025"]
    assert data["values"] == [None, 123, 0, None]
    assert data["note_id"] == "snapshotOk" and data["description_id"] == "gdp"


async def test_latest_per_country_and_exact_snapshot(macro_client):
    latest = await macro_client.request("GET", "/api/v1/macro/snapshot?country=USA")
    assert latest.json()["metrics"]["gdp"]["period"] == "2023"
    exact = await macro_client.request("GET", "/api/v1/macro/snapshot?country=USA&year=2024")
    assert exact.json()["metrics"]["gdp"]["status"] == "missing"
    assert exact.json()["metrics"]["gdp"]["value"] is None


async def test_failed_source_expires_and_recovers(macro_client, monkeypatch):
    await macro_client.request("GET", "/api/v1/macro/snapshot?country=CHN")
    key = ("CHN", "air_passengers")
    _, values, status = macro._cache[key]
    macro._cache[key] = (macro.time.monotonic() - 1, values, status)

    async def recovered(country, indicator):
        return [{"pages": 1}, [{"countryiso3code": country,
                 "indicator": {"id": macro.INDICATORS[indicator]["wdi"]},
                 "date": "2024", "value": 42}]]

    monkeypatch.setattr(macro, "_fetch_json", recovered)
    response = await macro_client.request("GET", "/api/v1/macro/snapshot?country=CHN")
    assert response.json()["metrics"]["air_passengers"]["value"] == 42
    assert response.json()["metrics"]["gdp"]["value"] == 0


async def test_unexpected_entity_fails_closed(macro_client, monkeypatch):
    async def wrong_entity(country, indicator):
        return [{"pages": 1}, [{"countryiso3code": "USA",
                 "indicator": {"id": macro.INDICATORS[indicator]["wdi"]},
                 "date": "2024", "value": 42}]]

    monkeypatch.setattr(macro, "_fetch_json", wrong_entity)
    result = await macro_client.request("GET", "/api/v1/macro/snapshot?country=CHN")
    assert all(metric["status"] == "failed" for metric in result.json()["metrics"].values())


async def test_catalog_public_metadata(macro_client):
    response = await macro_client.request("GET", "/api/v1/macro/catalog")
    assert len(response.json()["countries"]) == 13
    # 2026-10-26 医疗 10 项 + 科技 8 项 + 教育 8 项扩表后 22 → 48；2026-11 陆路运输加 4 项公路 → 52
    assert len(response.json()["indicators"]) == 52
    indicators = {row["id"]: row for row in response.json()["indicators"]}
    assert indicators["birth_rate"]["unit"] == "‰"
    assert "估算" in indicators["births"]["label"]
    assert indicators["gdp_per_capita"]["unit"] == "USD/人"
    assert set(("poverty_3usd", "gini", "life_expectancy", "water_basic",
                "sanitation_basic", "primary_completion")) <= indicators.keys()
    assert indicators["physicians"]["domain"] == "health"
    assert indicators["gdp"]["description_id"] == "gdp"
    assert indicators["internet_users"]["domain"] == "tech"
    assert indicators["enroll_secondary"]["domain"] == "education"
    assert indicators["primary_completion"]["domain"] == "education"
    assert "2021 PPP、每天 3.00 美元" in indicators["poverty_3usd"]["description"]
    assert "异年" in indicators["gini"]["description"]
    assert response.json()["countries"][0]["flag"] is None


async def test_livelihood_indicators_parse_missing_and_survey_caveat(monkeypatch):
    macro.clear_cache()

    async def source(country, indicator):
        rows = []
        if indicator == "poverty_3usd":
            wdi = macro.INDICATORS[indicator]["wdi"]
            rows = [
                {"countryiso3code": country, "indicator": {"id": wdi}, "date": "2020", "value": 8.9},
                {"countryiso3code": country, "indicator": {"id": wdi}, "date": "2018", "value": None},
            ]
        return [{"pages": 1}, rows]

    monkeypatch.setattr(macro, "_fetch_json", source)
    data = await macro.snapshot("CHN", "latest")
    poverty = data["metrics"]["poverty_3usd"]
    assert poverty["status"] == "ok"
    assert poverty["value"] == 8.9 and poverty["period"] == "2020"
    assert "2021 PPP、每天 3.00 美元" in poverty["note"]

    exact = await macro.snapshot("CHN", "2018")
    assert exact["metrics"]["poverty_3usd"]["value"] is None
    assert exact["metrics"]["poverty_3usd"]["status"] == "missing"

    assert data["metrics"]["life_expectancy"]["value"] is None
    assert data["metrics"]["life_expectancy"]["status"] == "missing"
    assert "异年" in data["metrics"]["gini"]["note"]
    macro.clear_cache()


async def test_global_rail_does_not_present_median_as_total(monkeypatch):
    async def unexpected(*args):
        raise AssertionError("WDI rail World aggregate is not a global total")
    monkeypatch.setattr(macro, "_load_observations", unexpected)
    for indicator in ("rail_freight", "rail_passengers", "rail_length"):
        assert await macro._observations("WLD", indicator) == ({}, "ok")


async def test_overall_deadline_returns_partial_snapshot(macro_client, monkeypatch):
    original = macro._fetch_json

    async def slow(country, indicator):
        if indicator == "gdp":
            await asyncio.sleep(1)
        return await original(country, indicator)

    monkeypatch.setattr(macro, "_DEADLINE", 0.05)
    monkeypatch.setattr(macro, "_fetch_json", slow)
    response = await macro_client.request("GET", "/api/v1/macro/snapshot?country=CHN")
    assert response.status_code == 200
    assert response.json()["metrics"]["gdp"]["status"] == "failed"
    assert response.json()["metrics"]["population"]["status"] == "ok"


async def test_concurrent_snapshot_series_share_one_source_request(macro_client, monkeypatch):
    counts = {}
    original = macro._fetch_json

    async def counted(country, indicator):
        counts[indicator] = counts.get(indicator, 0) + 1
        await asyncio.sleep(0.01)
        return await original(country, indicator)

    monkeypatch.setattr(macro, "_fetch_json", counted)
    snapshot, series = await asyncio.gather(
        macro_client.request("GET", "/api/v1/macro/snapshot?country=CHN"),
        macro_client.request("GET", "/api/v1/macro/series?country=CHN&start=2023&end=2024"),
    )
    assert snapshot.status_code == series.status_code == 200
    assert counts["gdp"] == 1
    assert series.json()["values"] == [123, 0]
    assert "注册于该经济体" in snapshot.json()["metrics"]["air_passengers"]["note"]


@pytest.mark.parametrize("values", [[1, 2], [float("inf")], [float("nan")]])
async def test_invalid_or_duplicate_observations_fail_closed(macro_client, monkeypatch, values):
    async def invalid(country, indicator):
        return [{"pages": 1}, [{"countryiso3code": country,
                 "indicator": {"id": macro.INDICATORS[indicator]["wdi"]},
                 "date": "2024", "value": value} for value in values]]

    monkeypatch.setattr(macro, "_fetch_json", invalid)
    result = await macro_client.request("GET", "/api/v1/macro/snapshot?country=CHN")
    assert all(metric["status"] == "failed" and metric["value"] is None
               for metric in result.json()["metrics"].values())


async def test_cancelled_owner_releases_singleflight_lock(macro_client, monkeypatch):
    started = asyncio.Event()
    original = macro._fetch_json

    async def slow(country, indicator):
        started.set()
        await asyncio.sleep(10)

    monkeypatch.setattr(macro, "_fetch_json", slow)
    owner = asyncio.create_task(macro._observations("CHN", "gdp"))
    await started.wait()
    owner.cancel()
    with pytest.raises(asyncio.CancelledError):
        await owner
    monkeypatch.setattr(macro, "_fetch_json", original)
    values, status = await macro._observations("CHN", "gdp")
    assert status == "ok" and values[2024] == 0


async def test_compare_latest_resolves_common_non_null_year(macro_client):
    result = await macro_client.request("GET", "/api/v1/macro/compare?countries=CHN,USA&year=latest")
    data = result.json()
    assert result.status_code == 200
    assert data["requested_period"] == "latest"
    assert data["period"] == "2023"
    assert [row["value"] for row in data["rows"]] == [123, 123]
    assert all(row["period"] == "2023" for row in data["rows"])
    assert data["note_id"] == "compareCommon" and data["description_id"] == "gdp"


@pytest.mark.parametrize("scenario", ["no_common", "failed", "empty"])
async def test_compare_latest_cannot_establish_common_period(macro_client, monkeypatch, scenario):
    async def observations(country, indicator):
        if country == "CHN":
            return {2024: 0}, "ok"
        if scenario == "failed":
            return {}, "failed"
        if scenario == "empty":
            return {2024: None}, "ok"
        return {2023: 123}, "ok"

    monkeypatch.setattr(macro, "_observations", observations)
    result = await macro_client.request("GET", "/api/v1/macro/compare?countries=CHN,USA&year=latest")
    data = result.json()
    assert data["period"] is None
    assert data["note"]
    assert data["note_id"] == ("compareFailed" if scenario == "failed" else "compareNoCommon")
    assert all(row["value"] is None and row["period"] is None for row in data["rows"])
    assert data["rows"][0]["status"] == "missing"
    assert data["rows"][1]["status"] == ("failed" if scenario == "failed" else "missing")


def country_record(code, iso2, name, region='ECS', lon='2.35', lat='48.85'):
    return {'id': code, 'iso2Code': iso2, 'name': name,
            'region': {'id': region, 'value': 'Region'},
            'incomeLevel': {'id': 'HIC', 'value': 'High income'},
            'capitalCity': 'Capital', 'longitude': lon, 'latitude': lat}


async def test_composite_economy_without_real_flag_has_no_invented_asset(monkeypatch):
    macro.clear_cache()
    async def source(page):
        return [{'page': 1, 'pages': 1, 'total': 1}, [country_record('CHI', 'JG', 'Channel Islands')]]
    monkeypatch.setattr(macro, '_fetch_country_page', source)
    result = await macro.expanded_catalog()
    assert result['countries'][1]['flag'] is None
    macro.clear_cache()


async def test_official_catalog_filters_aggregates_and_caches(monkeypatch):
    macro.clear_cache()
    calls = []
    async def source(page):
        calls.append(page)
        return [{'page': page, 'pages': 2, 'total': 4}, [
            country_record('CAN', 'CA', 'Canada'),
            country_record('EUU', 'EU', 'European Union', 'NA'),
        ]] if page == 1 else [{'page': page, 'pages': 2, 'total': 4}, [
            country_record('CHN', 'CN', 'China'),
            country_record('WLD', '1W', 'World', 'NA', '', ''),
        ]]
    monkeypatch.setattr(macro, '_fetch_country_page', source, raising=False)
    data = await macro.expanded_catalog()
    assert [row['code'] for row in data['countries']] == ['WLD', 'CAN', 'CHN']
    assert data['countries'][2]['name'] == '中国'
    assert data['countries'][1]['flag'] == 'ca'
    assert data['country_catalog']['status'] == 'ok'
    assert await macro.supports_country('CAN')
    assert not await macro.supports_country('EUU')
    assert await macro.expanded_catalog() == data
    assert calls == [1, 2]
    macro.clear_cache()


async def test_country_catalog_failure_is_explicit_and_cached(monkeypatch):
    macro.clear_cache()
    calls = []
    async def failed(page):
        calls.append(page)
        raise httpx.ReadTimeout('fixture')
    monkeypatch.setattr(macro, '_fetch_country_page', failed, raising=False)
    result = await macro.expanded_catalog()
    assert len(result['countries']) == 13
    assert result['country_catalog']['status'] == 'fallback'
    assert result['country_catalog']['note']
    assert not await macro.supports_country('CAN')
    assert calls == [1]
    macro.clear_cache()


async def test_country_catalog_coordinates_and_unknown_input(monkeypatch):
    macro.clear_cache()
    async def source(page):
        return [{'page': 1, 'pages': 1, 'total': 1}, [
            country_record('CAN', 'CA', 'Canada', lon='nan', lat='100')]]
    monkeypatch.setattr(macro, '_fetch_country_page', source, raising=False)
    data = await macro.expanded_catalog()
    assert data['countries'][1]['lon'] is None
    assert data['countries'][1]['lat'] is None
    assert not await macro.supports_country('https://evil.example')
    assert not await macro.supports_country('XYZ')
    macro.clear_cache()


async def test_official_economy_route_accepted(macro_client, monkeypatch):
    async def source(page):
        return [{'page': 1, 'pages': 1, 'total': 1}, [country_record('CAN', 'CA', 'Canada')]]
    monkeypatch.setattr(macro, '_fetch_country_page', source, raising=False)
    response = await macro_client.request('GET', '/api/v1/macro/snapshot?country=CAN')
    assert response.status_code == 200
    assert response.json()['label'] == 'Canada'


@pytest.mark.parametrize('payload', [
    [{'page': 1, 'pages': 5, 'total': 1}, [country_record('CAN', 'CA', 'Canada')]],
    [{'page': 1, 'pages': 1, 'total': 2}, [country_record('CAN', 'CA', 'Canada')]],
    [{'page': 1, 'pages': 1, 'total': 2}, [country_record('CAN', 'CA', 'Canada')] * 2],
])
async def test_invalid_country_directory_fails_closed(monkeypatch, payload):
    macro.clear_cache()
    async def source(page):
        return payload
    monkeypatch.setattr(macro, '_fetch_country_page', source)
    result = await macro.expanded_catalog()
    assert result['country_catalog']['status'] == 'fallback'
    assert not await macro.supports_country('CAN')
    macro.clear_cache()


async def test_fallback_countries_validation_needs_no_directory(monkeypatch):
    macro.clear_cache()
    async def unexpected(page):
        raise AssertionError('existing economy validation must stay fast')
    monkeypatch.setattr(macro, '_fetch_country_page', unexpected)
    assert await macro.supports_country('CHN')
    assert await macro.supports_country('WLD')
    assert not await macro.supports_country('https://example.org/')
    macro.clear_cache()


async def test_failed_country_catalog_expires_and_recovers(monkeypatch):
    macro.clear_cache()
    async def failed(page):
        raise httpx.ReadTimeout('fixture')
    monkeypatch.setattr(macro, '_fetch_country_page', failed)
    await macro.expanded_catalog()
    _, data = macro._country_cache
    macro._country_cache = (macro.time.monotonic() - 1, data)
    async def source(page):
        return [{'page': 1, 'pages': 1, 'total': 1}, [country_record('CAN', 'CA', 'Canada')]]
    monkeypatch.setattr(macro, '_fetch_country_page', source)
    assert await macro.supports_country('CAN')
    assert (await macro.expanded_catalog())['country_catalog']['status'] == 'ok'
    macro.clear_cache()


# ── 医疗 / 科技域扩表（2026-10-26 规划，见 docs/health-tech-expansion-plan-2026-10-26.md）──

def test_health_tech_indicators_have_domain_and_wdi():
    """扩表 18 项：wdi 代码格式合法、domain 归属正确、口径描述非空。"""
    import re
    codes = {
        "physicians", "nurses_midwives", "hospital_beds", "health_exp_pct", "health_exp_pc",
        "oop_exp_pct", "uhc_index", "immun_dpt", "immun_measles", "child_mortality",
        "internet_users", "mobile_subs", "broadband", "rnd_pct", "patents",
        "hightech_export", "ict_imports", "ict_exports",
    }
    for key in codes:
        meta = macro.INDICATORS[key]
        assert meta.get("domain") in ("health", "tech"), key
        assert re.fullmatch(r"[A-Z0-9.]{5,30}", meta["wdi"]), key
        assert meta.get("description"), key
    assert {k for k, v in macro.INDICATORS.items() if v.get("domain") == "health"} == codes - {
        "internet_users", "mobile_subs", "broadband", "rnd_pct", "patents",
        "hightech_export", "ict_imports", "ict_exports",
    }


def test_catalog_exposes_domain_but_hides_wdi():
    """目录对外暴露 domain 供前端分组，但内部 wdi 代码不下发（既有约定）。"""
    cat = macro.catalog()
    items = {i["id"]: i for i in cat["indicators"]}
    assert items["physicians"]["domain"] == "health"
    assert items["internet_users"]["domain"] == "tech"
    assert "wdi" not in items["physicians"]


def test_thematic_metadata_domain_guard():
    """thematic：health/tech 只放行带对应 domain 标记的 WDI 指标。"""
    from app.services import thematic
    assert thematic.metadata("health", "physicians")["wdi"] == "SH.MED.PHYS.ZS"
    assert thematic.metadata("tech", "internet_users")["wdi"] == "IT.NET.USER.ZS"
    for domain, indicator in (("health", "gdp"), ("tech", "physicians"),
                              ("health", "agriculture_value"), ("economy", "physicians")):
        with pytest.raises(ValueError):
            thematic.metadata(domain, indicator)
    # economy 沿用旧路径（wdi 存在即可）
    assert thematic.metadata("economy", "gdp")["wdi"] == "NY.GDP.MKTP.CD"


async def test_macro_series_accepts_health_tech_indicators(monkeypatch):
    """series 端点随扩表接受新指标（直接打桩 _fetch_json，不联网）。"""
    import httpx as _httpx
    from fastapi import FastAPI as _FastAPI
    from app.api.v1.macro import router as _router
    payload = [{"page": 1, "pages": 1},
               [{"countryiso3code": "CHN", "date": "2022", "value": 2.4,
                 "indicator": {"id": "SH.MED.PHYS.ZS"}}]]
    async def fake_fetch(country, indicator):
        return payload
    monkeypatch.setattr(macro, "_fetch_json", fake_fetch)
    macro.clear_cache()
    app = _FastAPI()
    app.include_router(_router, prefix="/api/v1")
    async with _httpx.AsyncClient(transport=_httpx.ASGITransport(app=app),
                                  base_url="http://test") as client:
        r = await client.get("/api/v1/macro/series",
                             params={"country": "CHN", "indicator": "physicians",
                                     "start": 2000, "end": 2023})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["indicator"] == "physicians"
    assert 2.4 in [v for v in body["values"] if v is not None]
    macro.clear_cache()
