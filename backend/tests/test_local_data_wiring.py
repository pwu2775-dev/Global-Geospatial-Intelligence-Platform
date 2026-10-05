"""「本地数据」消费方接线回归。

这一层是"下载基础数据能提升面板加载速度"的**真正机制**：光把条目登记进注册表
不会让任何面板变快，必须让消费方（图层/面板端点）在有本地副本时优先读盘。
同时守住反向行为——没下载过时必须照旧走上游，不能把面板变成"打开即等下载"。
"""

import json

import httpx
import pytest
from fastapi import HTTPException

from app.api.v1 import humanitarian as hum
from app.api.v1 import localdata as localdata_api
from app.api.v1 import osint as osint_api
from app.services import local_data
from starlette.requests import Request


def _req() -> Request:
    return Request({"type": "http", "method": "GET", "headers": [], "query_string": b""})


def _body(resp):
    """本地副本现在以原始字节返回（Response）；上游回退仍是 dict。统一成可比较的对象。"""
    return json.loads(resp.body) if hasattr(resp, "body") else resp


# ── osint：行政区划 / 时区 / 空域边界优先读本地副本 ───────────────────────────

@pytest.mark.asyncio
async def test_boundaries_prefers_local_copy(monkeypatch, tmp_path):
    monkeypatch.setattr(local_data, "LOCAL_DATA_DIR", tmp_path)
    payload = {"type": "FeatureCollection", "features": [{"id": "local"}]}
    (tmp_path / "ne_50m_admin_0_countries.geojson").write_text(json.dumps(payload), encoding="utf-8")

    def boom(**_kw):
        raise AssertionError("有本地副本时不应发起上游请求")

    monkeypatch.setattr(osint_api.httpx, "AsyncClient", boom)
    assert _body(await osint_api.boundaries(_req(), level=0)) == payload


@pytest.mark.asyncio
async def test_boundaries_falls_back_to_upstream_without_local_copy(monkeypatch, tmp_path):
    monkeypatch.setattr(local_data, "LOCAL_DATA_DIR", tmp_path)
    upstream = {"type": "FeatureCollection", "features": [{"id": "upstream"}]}
    transport = httpx.MockTransport(lambda r: httpx.Response(200, json=upstream))
    # 先取到真实类：osint_api.httpx 就是 httpx 模块本身，替换后在 lambda 里再写
    # httpx.AsyncClient(...) 会调用到自己，变成无限递归
    real_client = httpx.AsyncClient
    monkeypatch.setattr(osint_api.httpx, "AsyncClient", lambda **kw: real_client(transport=transport, **kw))
    osint_api._cache.clear()
    assert _body(await osint_api.boundaries(_req(), level=1)) == upstream


@pytest.mark.asyncio
async def test_boundaries_uses_local_copy_when_upstream_is_down(monkeypatch, tmp_path):
    """上游挂了但本地有副本 → 仍然可用。这正是"下载过就更稳更快"的价值。"""
    monkeypatch.setattr(local_data, "LOCAL_DATA_DIR", tmp_path)
    payload = {"type": "FeatureCollection", "features": [{"id": "local"}]}
    (tmp_path / "ne_50m_admin_1_states_provinces.geojson").write_text(json.dumps(payload), encoding="utf-8")

    def down(**_kw):
        raise httpx.ConnectError("上游不可达")

    monkeypatch.setattr(osint_api.httpx, "AsyncClient", down)
    assert _body(await osint_api.boundaries(_req(), level=1)) == payload


@pytest.mark.asyncio
async def test_airspace_prefers_local_copy(monkeypatch, tmp_path):
    monkeypatch.setattr(local_data, "LOCAL_DATA_DIR", tmp_path)
    payload = {"type": "FeatureCollection", "features": [{"id": "fir"}]}
    (tmp_path / "vatspy-boundaries.geojson").write_text(json.dumps(payload), encoding="utf-8")

    def boom(**_kw):
        raise AssertionError("有本地副本时不应发起上游请求")

    monkeypatch.setattr(osint_api.httpx, "AsyncClient", boom)
    assert _body(await osint_api.airspace_fir(_req())) == payload


# ── humanitarian：国名词典优先读本地副本 ─────────────────────────────────────

@pytest.mark.asyncio
async def test_country_index_prefers_local_copy(monkeypatch, tmp_path):
    monkeypatch.setattr(local_data, "LOCAL_DATA_DIR", tmp_path)
    (tmp_path / "countries.json").write_text(json.dumps([
        {"cca2": "CN", "name": {"common": "China", "official": "People's Republic of China"},
         "latlng": [35.0, 105.0], "altSpellings": ["CHN"]},
    ]), encoding="utf-8")

    def boom(**_kw):
        raise AssertionError("有本地副本时不应发起上游请求")

    monkeypatch.setattr(hum.httpx, "AsyncClient", boom)
    hum._cache.clear()
    idx = await hum._country_index()
    assert ("china", {"code": "CN", "name": "China", "lat": 35.0, "lon": 105.0}) in idx


# ── API 层：在线底图不得进入下载流程 ─────────────────────────────────────────

@pytest.mark.asyncio
async def test_api_download_of_online_basemap_is_400_not_a_doomed_fetch():
    with pytest.raises(HTTPException) as excinfo:
        await localdata_api.download("maptiler-satellite")
    assert excinfo.value.status_code == 400
    assert "在线底图" in excinfo.value.detail


@pytest.mark.asyncio
async def test_api_delete_and_check_of_online_basemap_are_400():
    for call in (localdata_api.delete("maptiler-terrain"), localdata_api.check("maptiler-terrain")):
        with pytest.raises(HTTPException) as excinfo:
            await call
        assert excinfo.value.status_code == 400


@pytest.mark.asyncio
async def test_api_unknown_dataset_is_404():
    with pytest.raises(HTTPException) as excinfo:
        await localdata_api.download("does-not-exist")
    assert excinfo.value.status_code == 404


@pytest.mark.asyncio
async def test_datasets_listing_exposes_capability_fields():
    data = await localdata_api.datasets()
    by_id = {d["id"]: d for d in data["datasets"]}
    assert by_id["maptiler-satellite"]["kind"] == "online"
    assert by_id["maptiler-satellite"]["key_source"] == "maptiler"
    assert by_id["ne-admin0"]["kind"] == "file"
    assert by_id["ne-admin0"]["group"] == "base"
    assert {d["group"] for d in data["datasets"]} >= {"typhoon", "climate", "base", "online"}
