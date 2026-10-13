"""UNDP parsing, same-year comparisons, provenance and API error contracts."""
from __future__ import annotations

import asyncio

import httpx
import pytest
from fastapi import FastAPI

from app.api.v1.hdi import router
from app.services import hdi

SAMPLE_CSV = (
    "iso3,country,hdicode,region,hdi_rank_2023,hdi_1990,hdi_2022,hdi_2023,ihdi_2010,ihdi_2023,gnipc_2023,le_2023,eys_2023,mys_2023\n"
    "CHN,China,High,EAP,78,0.482,0.788,0.797,0.631,,19500,78.0,15.0,8.0\n"
    "NOR,Norway,Very high,ECA,2,0.849,0.966,0.97,0.872,0.914,90000,83.2,18.4,13.3\n"
    "AAA,A,,,100,,,0.0,,0.0,0,0,0,0\n"
    "ZZK.WORLD,World,,,,0.5,0.75,0.756,,0.59,20000,73,13,8\n"
    "ZZE.AS,Arab States,,,,0.4,0.7,0.719,,0.544,10000,72,12,7\n"
)


@pytest.fixture(autouse=True)
def clear_cache():
    hdi.reset_cache()
    yield
    hdi.reset_cache()


@pytest.fixture
def rows(monkeypatch):
    records = hdi.parse_csv(SAMPLE_CSV)

    async def load():
        return records

    monkeypatch.setattr(hdi, "_load", load)
    return records


def test_dynamic_columns_rank_aggregates_and_zero():
    rows = hdi.parse_csv(SAMPLE_CSV)
    assert rows["CHN"]["rank"] == 78
    assert rows["CHN"]["rankYear"] == 2023
    assert rows["CHN"]["series"]["hdi"][2023] == .797
    assert rows["CHN"]["series"]["hdi"][1991] is None
    assert rows["CHN"]["series"]["ihdi"][2023] is None
    assert rows["AAA"]["series"]["hdi"][2023] == 0
    assert rows["AAA"]["series"]["gnipc"][2023] == 0
    assert rows["WLD"]["aggregate"]
    assert rows.metadata["countryCount"] == 3


@pytest.mark.parametrize("text", ["", "<html>error</html>", "iso3,country\nCHN,China\n",
    "iso3,country,hdi_2023\n", "iso3,country,hdi_2023\nCHN,China,0.8\nCHN,China,0.9\n",
    "iso3,country,hdi_2023\nCHN,China,inf\n", "iso3,country,hdi_2023\nCHN,China,nan\n",
    "iso3,country,hdi_2023\nCHN,China,1.1\n", "iso3,country,hdi_2023\nCHN,China,-0.1\n",
    "iso3,country,hdi_2023\nCHN,China,bad\n", "iso3,country,hdi_2023\nCHN,China\n",
    "iso3,country,hdi_2023,hdi_2023\nCHN,China,0.8,0.9\n"])
def test_corrupt_csv_is_error_not_empty_data(text):
    with pytest.raises(hdi.DatasetError):
        hdi.parse_csv(text)


def test_cp1252_country_names():
    text = "iso3,country,hdi_2023\nCIV,Côte d'Ivoire,0.5\n"
    assert hdi.parse_csv(hdi.decode_csv(text.encode("cp1252")))["CIV"]["country"] == "Côte d'Ivoire"


async def test_countries_exclude_aggregate_and_sort_latest_rank(rows):
    result = await hdi.countries()
    assert [r["iso3"] for r in result["countries"]] == ["NOR", "CHN", "AAA"]
    assert result["count"] == 3
    assert result["dataset_version"] == "2025 HDR"
    assert all("series" not in r for r in result["countries"])


async def test_catalog_actual_column_and_value_coverage(rows):
    result = await hdi.catalog()
    ihdi = next(i for i in result["indicators"] if i["id"] == "ihdi")
    assert ihdi["years"] == [2010, 2023]
    assert ihdi["coverage"]["2023"] == 2
    assert ihdi["latestYear"] == 2023
    assert result["dataset"]["hasWorld"]


async def test_series_default_end_dynamic_and_legacy_exact_range(rows):
    result = await hdi.series("CHN")
    assert result["time"][-1] == "2023"
    assert result["values"][-1] == .797
    legacy = await hdi.series("CHN", start=1990, end=2022)
    assert legacy["values"][-1] == .788
    assert legacy["values"][1] is None


async def test_snapshot_indicator_specific_latest_zero_and_missing(rows):
    assert (await hdi.snapshot("CHN", indicator="ihdi"))["period"] == "2010"
    result = await hdi.snapshot("CHN", 2023, "ihdi")
    assert result["value"] is None and result["status"] == "missing"
    assert (await hdi.snapshot("AAA"))["value"] == 0
    assert (await hdi.snapshot("CHN", indicator="gnipc"))["unit"] == "2021 PPP 美元"


async def test_world_is_official_csv_not_country_average(rows):
    result = await hdi.snapshot("WLD")
    assert result["value"] == .756
    assert result["country"] == "World"


async def test_compare_latest_common_year_and_strict_missing(rows):
    result = await hdi.compare("CHN,NOR", indicator="ihdi")
    assert result["period"] == "2010"
    assert [i["value"] for i in result["items"]] == [.631, .872]
    exact = await hdi.compare("CHN,NOR", indicator="ihdi", year="2023")
    assert exact["period"] == "2023"
    assert exact["status"] == "missing"
    assert exact["items"][0]["value"] is None
    zero = await hdi.compare("AAA,NOR", year=2023)
    assert zero["status"] == "ok" and zero["items"][0]["value"] == 0
    missing = await hdi.compare("CHN,AAA", indicator="ihdi")
    assert missing["period"] is None and missing["status"] == "missing"


@pytest.mark.parametrize("codes", ["CHN", "CHN,CHN", "CHN,NOR,AAA,BBB,CCC,DDD", "CHN,WLD"])
async def test_compare_guardrails(rows, codes):
    with pytest.raises(ValueError):
        await hdi.compare(codes)


@pytest.mark.parametrize("year", ["abc", "2023.0", 2030, 1989, True])
async def test_year_guardrails(rows, year):
    with pytest.raises(ValueError):
        await hdi.snapshot("CHN", year)


async def test_query_validation(rows):
    with pytest.raises(ValueError):
        await hdi.series("CHN", start=2023, end=2022)
    with pytest.raises(ValueError):
        await hdi.series("CHN", indicator="bogus")
    with pytest.raises(ValueError):
        await hdi.snapshot("CN")
    with pytest.raises(KeyError):
        await hdi.snapshot("USA")


async def test_old_dataset_provenance_is_honest(monkeypatch):
    records = hdi.parse_csv("iso3,country,hdi_rank_2022,hdi_2022,gnipc_2022\nCHN,China,75,.788,18025\n")

    async def load():
        return records

    monkeypatch.setattr(hdi, "_load", load)
    result = await hdi.snapshot("CHN", indicator="gnipc")
    assert result["dataset_version"] == "2023-24 HDR"
    assert result["source_url"] == hdi.OLD_SOURCE_URL
    assert result["unit"] == "2017 PPP 美元"
    assert (await hdi.countries())["countries"][0]["hdi_rank_2022"] == 75


async def test_load_cancellation_does_not_cancel_shared_read(tmp_path, monkeypatch):
    path = tmp_path / "hdi.csv"
    path.write_text(SAMPLE_CSV, encoding="utf-8")
    gate = asyncio.Event()
    calls = 0
    original = hdi.parse_csv

    async def thread(func):
        nonlocal calls
        calls += 1
        await gate.wait()
        return func()

    monkeypatch.setattr(hdi.local_data, "local_file_or_none", lambda _: path)
    monkeypatch.setattr(hdi.local_data, "read_meta", lambda _: None)
    monkeypatch.setattr(hdi.asyncio, "to_thread", thread)
    monkeypatch.setattr(hdi, "parse_csv", original)
    first = asyncio.create_task(hdi._load())
    second = asyncio.create_task(hdi._load())
    await asyncio.sleep(0)
    await asyncio.sleep(0)
    first.cancel()
    with pytest.raises(asyncio.CancelledError):
        await first
    gate.set()
    assert "CHN" in await second
    assert calls == 1


async def test_api_contracts_and_unavailable_vs_bad_query(rows, monkeypatch):
    app = FastAPI()
    app.include_router(router)
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
        assert (await client.get("/hdi/catalog")).status_code == 200
        assert (await client.get("/hdi/compare", params={"countries": "CHN,NOR"})).json()["period"] == "2023"
        assert (await client.get("/hdi/series", params={"iso3": "CHN"})).json()["time"][-1] == "2023"
        assert (await client.get("/hdi/snapshot", params={"iso3": "CHN", "year": "2030"})).status_code == 422
        assert (await client.get("/hdi/snapshot", params={"iso3": "USA"})).status_code == 404

        async def broken():
            raise hdi.DatasetError("HTML instead of CSV")

        monkeypatch.setattr(hdi, "_load", broken)
        response = await client.get("/hdi/catalog")
        assert response.status_code == 502
        assert response.json().get("error")
