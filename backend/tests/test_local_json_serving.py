"""本地 JSON 数据集的原始字节服务：零解析/零编码、ETag/304、损坏回退、变更失效。"""

import json
import os

import httpx
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api.v1 import osint
from app.services import local_data


@pytest.fixture
def env(monkeypatch, tmp_path):
    monkeypatch.setattr(local_data, "LOCAL_DATA_DIR", tmp_path)
    local_data._raw_cache.clear()
    osint._tz_local_cache.clear()
    app = FastAPI()
    app.include_router(osint.router)
    return TestClient(app), tmp_path


FC = {"type": "FeatureCollection", "features": [{"type": "Feature", "properties": {"NAME": "测试国"}, "geometry": None}]}


def _write(tmp, name, obj):
    p = tmp / name
    p.write_text(json.dumps(obj, ensure_ascii=False), encoding="utf-8")
    return p


def test_boundaries_serves_file_bytes_verbatim_with_etag(env):
    c, tmp = env
    p = _write(tmp, "ne_50m_admin_0_countries.geojson", FC)
    r = c.get("/osint/boundaries?level=0")
    assert r.status_code == 200 and r.content == p.read_bytes()
    assert r.headers["content-type"].startswith("application/json") and "max-age" in r.headers["cache-control"]
    assert r.headers["etag"].startswith('"')


def test_if_none_match_returns_304(env):
    c, tmp = env
    _write(tmp, "ne_50m_admin_0_countries.geojson", FC)
    etag = c.get("/osint/boundaries?level=0").headers["etag"]
    r = c.get("/osint/boundaries?level=0", headers={"If-None-Match": etag})
    assert r.status_code == 304 and r.content == b""
    assert c.get("/osint/boundaries?level=0", headers={"If-None-Match": f'W/{etag}, "other"'}).status_code == 304
    assert c.get("/osint/boundaries?level=0", headers={"If-None-Match": '"stale"'}).status_code == 200


def test_file_change_invalidates_cache_and_etag(env):
    c, tmp = env
    p = _write(tmp, "ne_50m_admin_0_countries.geojson", FC)
    first = c.get("/osint/boundaries?level=0")
    new = {**FC, "features": FC["features"] * 2}
    _write(tmp, "ne_50m_admin_0_countries.geojson", new)
    os.utime(p, ns=(1, p.stat().st_mtime_ns + 5_000_000_000))
    second = c.get("/osint/boundaries?level=0")
    assert second.headers["etag"] != first.headers["etag"]
    assert len(second.json()["features"]) == 2


def test_corrupt_local_file_falls_back_to_upstream(env, monkeypatch):
    c, tmp = env
    (tmp / "ne_50m_admin_0_countries.geojson").write_text("<html>rate limited</html>", encoding="utf-8")
    seen = {}

    async def fake_multi(key, urls, ttl):
        seen["key"] = key
        return {"type": "FeatureCollection", "features": [], "from": "upstream"}

    monkeypatch.setattr(osint, "_cached_get_multi", fake_multi)
    r = c.get("/osint/boundaries?level=0")
    assert r.json()["from"] == "upstream" and seen["key"] == "boundaries:0"


def test_airspace_serves_local_bytes(env):
    c, tmp = env
    p = _write(tmp, "vatspy-boundaries.geojson", FC)
    r = c.get("/osint/airspace")
    assert r.status_code == 200 and r.content == p.read_bytes()


def test_timezones_adds_offsets_and_caches_by_hour(env, monkeypatch):
    c, tmp = env
    _write(tmp, "timezone-boundaries.geojson", {"type": "FeatureCollection", "features": [
        {"type": "Feature", "properties": {"tzid": "Asia/Shanghai"}, "geometry": None}]})
    r = c.get("/osint/timezones")
    j = r.json()
    assert j["features"][0]["properties"]["utc_offset_seconds"] == 8 * 3600 and j["meta"]["count"] == 1
    calls = []
    real = osint._build_tz_bytes
    monkeypatch.setattr(osint, "_build_tz_bytes", lambda b: (calls.append(1), real(b))[1])
    c.get("/osint/timezones"); c.get("/osint/timezones")
    assert calls == []                                   # 同一小时内命中缓存，不再重算
    assert c.get("/osint/timezones", headers={"If-None-Match": r.headers["etag"]}).status_code == 304


def test_delete_dataset_drops_cached_bytes(env):
    _, tmp = env
    _write(tmp, "ne_50m_admin_0_countries.geojson", FC)
    import asyncio
    assert asyncio.run(local_data.read_local_json_bytes("ne-admin0")) is not None
    assert "ne-admin0" in local_data._raw_cache
    local_data.delete_dataset("ne-admin0")
    assert "ne-admin0" not in local_data._raw_cache
    assert asyncio.run(local_data.read_local_json_bytes("ne-admin0")) is None


def test_not_downloaded_returns_none(env):
    import asyncio
    assert asyncio.run(local_data.read_local_json_bytes("ne-admin1")) is None
