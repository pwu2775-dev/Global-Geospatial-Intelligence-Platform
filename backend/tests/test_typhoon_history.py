from pathlib import Path

from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient
import pytest

from app.api.v1.typhoon_history import router
from app.services import ibtracs, local_data


MINI = """SID,SEASON,BASIN,SUBBASIN,NAME,ISO_TIME,NATURE,LAT,LON,TRACK_TYPE,USA_WIND,USA_PRES,USA_SSHS,WMO_WIND,WMO_PRES,DIST2LAND
units,units,units,units,units,units,units,units,units,units,kt,mb,cat,kt,mb,km
2020WP01,2020,WP,MM,ALPHA,2020-01-01 00:00:00,TS,10,120,main,40,990,1,35,995,100
"""


@pytest.mark.asyncio
async def test_missing_database_returns_contract_409(monkeypatch, tmp_path: Path):
    monkeypatch.setattr(local_data, "LOCAL_DATA_DIR", tmp_path)
    app = FastAPI(); app.include_router(router)
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        response = await client.get("/typhoons/history/search")
    assert response.status_code == 409
    assert response.json()["code"] == "local_data_missing"


@pytest.mark.asyncio
async def test_search_and_detail_route(monkeypatch, tmp_path: Path):
    monkeypatch.setattr(local_data, "LOCAL_DATA_DIR", tmp_path)
    source = tmp_path / "mini.csv"; source.write_text(MINI, encoding="utf-8")
    ibtracs.build_database(source, tmp_path / "ibtracs.sqlite")
    app = FastAPI(); app.include_router(router)
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        assert (await client.get("/typhoons/history/search?q=alpha")).json()["total"] == 1
        assert (await client.get("/typhoons/history/2020WP01")).json()["track"]["type"] == "FeatureCollection"
