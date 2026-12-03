"""Organization coverage and source validation fixtures; no sampled fallback."""
import asyncio

import httpx
import pytest
from fastapi import FastAPI

from app.api.v1.macro_organizations import router
from app.services import macro_organizations as org


@pytest.fixture(autouse=True)
def isolated_cache():
    org.clear_cache()
    yield
    org.clear_cache()


def observations(organization, year=2023, skip=()):
    return {(m["code"], key, year): value
            for m in org.ORGANIZATIONS[organization]["members"] if m["code"] not in skip
            for key, value in (("gdp", 100.0), ("population", 10.0))}


def test_official_membership_snapshot():
    data = org.catalog()["organizations"]
    assert [row["memberCount"] for row in data] == [32, 27, 21, 11, 11, 10, 7, 6]
    for row in data:
        assert len({m["code"] for m in row["members"]}) == row["memberCount"]
        assert row["membershipAsOf"] == "2026-10-13"
    assert org.ORGANIZATIONS["apec"]["members"][17]["officialName"] == "Chinese Taipei"


@pytest.mark.parametrize("organization,codes", [
    ("brics", "BRA CHN EGY ETH IND IDN IRN RUS SAU ZAF ARE"),
    ("asean", "BRN KHM IDN LAO MYS MMR PHL SGP THA TLS VNM"),
    ("sco", "BLR CHN IND IRN KAZ KGZ PAK RUS TJK UZB"),
    ("g7", "CAN FRA DEU ITA JPN GBR USA"),
    ("gcc", "BHR KWT OMN QAT SAU ARE"),
])
async def test_expanded_membership_and_same_year_aggregates(monkeypatch, organization, codes):
    meta = org.ORGANIZATIONS[organization]
    expected = set(codes.split())
    assert {member["code"] for member in meta["members"]} == expected
    assert meta["memberCount"] == len(expected)
    assert meta["membershipSourceUrl"].startswith("https://")
    assert meta["membershipNote"]
    data = observations(organization, 2023) | observations(organization, 2024, skip=(codes.split()[0],))
    async def source(key):
        assert key == organization
        return data, "ok"
    monkeypatch.setattr(org, "_observations", source)
    result = await org.snapshot(organization, "latest")
    assert result["period"] == "2023"
    assert result["status"] == "ok"
    assert result["metrics"]["gdp"]["value"] == len(expected) * 100
    assert result["metrics"]["population"]["value"] == len(expected) * 10
    assert result["metrics"]["gdp_per_capita"]["value"] == 10
    assert all(member["gdp"]["period"] == "2023" for member in result["members"])
    partial = await org.snapshot(organization, "2024")
    assert partial["coveredCount"] == len(expected) - 1
    assert partial["status"] == "partial"
    assert partial["metrics"]["gdp"]["value"] is None
    assert partial["metrics"]["gdp"]["coveredValue"] == (len(expected) - 1) * 100
    assert partial["missingMembers"][0]["code"] == codes.split()[0]


def test_g7_eu_participant_is_excluded_from_member_aggregation():
    meta = org.ORGANIZATIONS["g7"]
    assert meta["participants"][0]["id"] == "eu"
    assert meta["participants"][0]["name"] == "欧盟"
    assert meta["memberCount"] == 7
    assert "EU" not in {member["code"] for member in meta["members"]}
    assert "EUU" not in {member["code"] for member in meta["members"]}
    assert "欧盟" in meta["membershipNote"]
    assert meta["membershipNote_id"] == "org.membership.g7"


@pytest.mark.parametrize("organization", ["brics", "asean", "sco", "g7", "gcc"])
async def test_expanded_groups_cache_independently_and_refresh_expired_keys(monkeypatch, organization):
    calls = []
    async def source(key):
        calls.append(key)
        return observations(key)
    monkeypatch.setattr(org, "_fetch_observations", source)
    await org.snapshot(organization, "latest")
    await org.snapshot(organization, "2023")
    await org.snapshot("eu", "latest")
    assert calls == [organization, "eu"]
    _, values, status = org._cache[organization]
    org._cache[organization] = (0.0, values, status)
    await org.snapshot(organization, "latest")
    assert calls == [organization, "eu", organization]


async def test_latest_prefers_complete_common_year_over_newer_partial(monkeypatch):
    data = observations("nato") | observations("nato", 2024, skip=("USA",))
    # A newer GDP alone cannot move the population period forward.
    data[("USA", "gdp", 2025)] = 9999
    async def source(organization):
        return data, "ok"
    monkeypatch.setattr(org, "_observations", source)
    result = await org.snapshot("nato", "latest")
    assert result["period"] == "2023"
    assert result["selectionBasis"] == "latest_full_common_year"
    assert result["metrics"]["gdp"]["value"] == 3200
    assert result["metrics"]["gdp_per_capita"]["value"] == 10
    assert all(row["gdp"]["period"] == "2023" for row in result["members"])


async def test_apec_retains_missing_taipei_and_never_labels_subtotal_as_total(monkeypatch):
    data = observations("apec", 2023, skip=("TWN",)) | observations("apec", 2024, skip=("TWN",))
    async def source(organization):
        return data, "ok"
    monkeypatch.setattr(org, "_observations", source)
    result = await org.snapshot("apec", "latest")
    assert (result["period"], result["coveredCount"], result["memberCount"]) == ("2024", 20, 21)
    assert result["status"] == "partial"
    assert result["missingMembers"][0]["code"] == "TWN"
    assert len(result["members"]) == 21
    assert result["metrics"]["gdp"]["value"] is None
    assert result["metrics"]["gdp"]["coveredValue"] == 2000
    assert result["metrics"]["gdp_per_capita"]["coveredValue"] == 10


async def test_true_zero_and_unpaired_members(monkeypatch):
    data = observations("eu", 2024)
    data[("AUT", "gdp", 2024)] = 0.0
    data[("BEL", "population", 2024)] = None
    async def source(organization):
        return data, "ok"
    monkeypatch.setattr(org, "_observations", source)
    result = await org.snapshot("eu", "2024")
    assert result["coveredCount"] == 26
    assert result["members"][0]["gdp"]["value"] == 0
    assert result["members"][0]["gdp"]["status"] == "ok"
    assert result["metrics"]["gdp"]["coveredValue"] == 2500
    assert result["metrics"]["population"]["coveredValue"] == 260
    assert result["metrics"]["gdp_per_capita"]["coveredValue"] == 2500 / 260


async def test_failure_cached_without_fallback(monkeypatch):
    calls = 0
    async def source(organization):
        nonlocal calls
        calls += 1
        raise httpx.ReadTimeout("unavailable")
    monkeypatch.setattr(org, "_fetch_observations", source)
    result = await org.snapshot("eu", "latest")
    await org.snapshot("eu", "2024")
    assert calls == 2
    assert result["status"] == "failed" and result["period"] is None
    assert result["coveredCount"] == 0
    assert result["metrics"]["gdp"]["coveredValue"] is None


async def test_deadline_failure_is_cached(monkeypatch):
    calls = 0
    async def source(organization):
        nonlocal calls
        calls += 1
        await asyncio.sleep(1)
        return observations(organization)
    monkeypatch.setattr(org, "_DEADLINE", 0.02)
    monkeypatch.setattr(org, "_fetch_observations", source)
    assert (await org.snapshot("eu", "latest"))["status"] == "failed"
    assert (await org.snapshot("eu", "latest"))["status"] == "failed"
    assert calls == 1


async def test_success_cache_shares_one_fetch_for_concurrent_callers(monkeypatch):
    calls = 0
    async def source(organization):
        nonlocal calls
        calls += 1
        await asyncio.sleep(0.01)
        return observations(organization)
    monkeypatch.setattr(org, "_fetch_observations", source)
    results = await asyncio.gather(org.snapshot("eu", "latest"), org.snapshot("eu", "2023"))
    assert calls == 1
    assert all(result["status"] == "ok" for result in results)


async def test_complete_zero_population_does_not_divide_or_hide_zero(monkeypatch):
    data = {key: 0.0 for key in observations("eu")}
    async def source(organization):
        return data, "ok"
    monkeypatch.setattr(org, "_observations", source)
    result = await org.snapshot("eu", "latest")
    assert result["status"] == "ok"
    assert result["metrics"]["gdp"]["value"] == 0
    assert result["metrics"]["population"]["value"] == 0
    assert result["metrics"]["gdp_per_capita"]["value"] is None


@pytest.mark.parametrize("bad", ["entity", "indicator", "duplicate", "infinite", "pagination", "incomplete"])
async def test_rejects_corrupt_batch(monkeypatch, bad):
    row = {"countryiso3code": "AUT", "indicator": {"id": "NY.GDP.MKTP.CD"}, "date": "2024", "value": 1}
    rows = [row]
    meta = {"page": 1, "pages": 1, "total": 1}
    if bad == "entity": row["countryiso3code"] = "USA"
    if bad == "indicator": row["indicator"]["id"] = "FAKE"
    if bad == "duplicate": rows.append(dict(row)); meta["total"] = 2
    if bad == "infinite": row["value"] = float("inf")
    if bad == "pagination": meta["page"] = 2
    if bad == "incomplete": meta["total"] = 2
    class Response:
        def raise_for_status(self): pass
        def json(self): return [meta, rows]
    async def request(self, url, **kwargs):
        assert kwargs["params"]["source"] == 2
        assert kwargs["params"]["per_page"] == 2000
        return Response()
    monkeypatch.setattr(httpx.AsyncClient, "get", request)
    assert await org._observations("eu") == ({}, "failed")


async def test_batch_pagination_and_no_taipei_request(monkeypatch):
    calls = []
    async def request(self, url, **kwargs):
        assert "TWN" not in url
        assert "NY.GDP.MKTP.CD;SP.POP.TOTL" in url
        page = kwargs["params"]["page"]
        calls.append(page)
        row = {"countryiso3code": "USA", "indicator": {"id": "NY.GDP.MKTP.CD" if page == 1 else "SP.POP.TOTL"},
               "date": "2024", "value": 0}
        return httpx.Response(200, json=[{"page": page, "pages": 2, "total": 2}, [row]],
                              request=httpx.Request("GET", url))
    monkeypatch.setattr(httpx.AsyncClient, "get", request)
    result, status = await org._observations("apec")
    assert calls == [1, 2] and status == "ok"
    assert result[("USA", "gdp", 2024)] == 0


async def test_route_validation():
    app = FastAPI()
    app.include_router(router, prefix="/api/v1")
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
        for suffix in ("eu?year=2014", "eu?year=٢٠٢٤", "unknown", "eu?year=latestx"):
            assert (await client.get("/api/v1/macro/organizations/" + suffix)).status_code == 422
        assert len((await client.get("/api/v1/macro/organizations")).json()["organizations"]) == 8
