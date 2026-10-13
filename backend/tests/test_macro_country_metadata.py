import httpx
import pytest

from app.services import macro, macro_country_metadata as metadata


def test_geographic_source_supports_explicit_multiple_continents_and_mledoze_schema():
    assert metadata.parse_continents([
        {"cca3": "RUS", "continents": ["Europe", "Asia"]},
        {"cca3": "BRA", "region": "Americas", "subregion": "South America"},
        {"cca3": "USA", "region": "Americas", "subregion": "North America"},
        {"cca3": "CHN;", "continents": ["Asia"]},
    ]) == {"RUS": ["Asia", "Europe"], "BRA": ["South America"], "USA": ["North America"]}


def test_political_latest_year_invalid_ids_and_missing_stay_unknown():
    values, source = metadata.parse_political(
        "Entity,Code,Year,regime\nA,AAA,2023,0\nA,AAA,2025,2\nA,AAA,2024,1\nB,BBB,2025,\nC,CCC,2025,5\nInjection,CHN;,2025,0\nAggregate,OWID_WRL,2025,0\n",
        {"columns": {"regime": {"titleShort": "Political regime", "citationShort": "V-Dem (2026)", "lastUpdated": "2026-03-17"}}})
    assert list(values) == ["AAA"]
    assert values["AAA"]["id"] == 2 and values["AAA"]["year"] == 2025
    assert source["dataset_version"] == "2026-03-17"
    with pytest.raises(ValueError):
        metadata.parse_political("Entity,Code,Year,other\nA,AAA,2025,0\n", {"columns": {"regime": {"titleShort": "Political regime"}}})


async def test_optional_source_failure_preserves_genuine_wb_directory(monkeypatch):
    macro.clear_cache()
    async def countries():
        return [{"code": "WLD", "name": "全球"}, {"code": "TST", "name": "Fixture economy", "income_level": {"id": "LIC", "value": "Low income"}}]
    async def failure():
        raise httpx.ConnectError("unavailable")
    monkeypatch.setattr(macro, "_load_country_directory", countries)
    monkeypatch.setattr(metadata, "_load_continents", failure)
    monkeypatch.setattr(metadata, "_load_political", failure)
    response = await macro.expanded_catalog()
    assert response["country_catalog"]["status"] == "ok"
    assert [row["code"] for row in response["countries"]] == ["WLD", "TST"]
    assert response["countries"][1]["income_level"]["id"] == "LIC"
    assert response["countries"][1]["political_regime"] is None
    assert response["countries"][1]["metadata_sources"]["political_regime"]["status"] == "unavailable"
    macro.clear_cache()


async def test_independent_metadata_failure_keeps_other_source_and_failure_cache(monkeypatch):
    metadata.clear_cache()
    attempts = 0
    async def geography():
        return {"CHN": ["Asia"]}, {"source": "fixture", "url": "https://example.org"}
    async def failure():
        nonlocal attempts
        attempts += 1
        raise ValueError("bad CSV")
    monkeypatch.setattr(metadata, "_load_continents", geography)
    monkeypatch.setattr(metadata, "_load_political", failure)
    for _ in range(2):
        rows = await metadata.enrich_countries([{"code": "CHN"}, {"code": "WLD"}])
        assert rows[0]["continents"] == ["Asia"]
        assert rows[0]["political_regime"] is None
        assert rows[1]["continents"] == []
    assert attempts == 1
    metadata.clear_cache()
