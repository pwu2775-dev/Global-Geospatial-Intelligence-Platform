"""OSM 聚落人口参考端点测试（合成数据，不联网）。

钉住：bbox 校验、聚合 total/any_estimated、按人口降序、单点估算标记、
上游失败如实降级（不把「失败」当作「0 人」）。
"""

from __future__ import annotations

from fastapi.testclient import TestClient

from app.main import create_app


def _client(monkeypatch, elements=None, raise_exc: type[Exception] | None = None):
    import app.api.v1.osint as osint

    async def fake_fetch(query: str):
        if raise_exc is not None:
            raise raise_exc("Overpass 不可达")
        return {"elements": elements or []}

    monkeypatch.setattr(osint, "_fetch_overpass_raw", fake_fetch)
    osint._pop_nearby_cache.clear()
    return TestClient(create_app())


def test_aggregates_places_with_estimated_flag(monkeypatch):
    from app.api.v1.simulation import DEFAULT_POPULATION  # noqa: F401

    elements = [
        {"id": 1, "type": "node", "lat": 39.90, "lon": 116.40,
         "tags": {"place": "city", "name": "甲市", "population": "1,000,000"}},
        {"id": 2, "type": "node", "lat": 39.91, "lon": 116.41,
         "tags": {"place": "town", "name": "乙镇"}},  # 缺 population → 估算
        {"id": 3, "type": "node", "lat": 39.92, "lon": 116.42,
         "tags": {"place": "farm"}},  # 非聚落，忽略
    ]
    client = _client(monkeypatch, elements=elements)
    r = client.get("/api/v1/osint/population-nearby", params={"bbox": "116.30,39.80,116.50,40.00"})
    assert r.status_code == 200
    j = r.json()
    assert j["count"] == 2
    assert j["total"] == 1_000_000 + 15_000  # city 100万 + town 缺省 1.5万
    assert j["any_estimated"] is True
    # 按人口降序
    assert j["places"][0]["name"] == "甲市"
    assert j["places"][1]["population_estimated"] is True


def test_all_explicit_population_has_estimated_false(monkeypatch):
    elements = [
        {"id": 1, "type": "node", "lat": 0.5, "lon": 0.5,
         "tags": {"place": "village", "name": "村", "population": "300"}},
    ]
    client = _client(monkeypatch, elements=elements)
    r = client.get("/api/v1/osint/population-nearby", params={"bbox": "0,0,1,1"})
    j = r.json()
    assert j["total"] == 300
    assert j["any_estimated"] is False


def test_bbox_validation(monkeypatch):
    client = _client(monkeypatch, elements=[])
    # 越界
    assert client.get("/api/v1/osint/population-nearby", params={"bbox": "0,0,200,10"}).status_code == 400
    # 顺序错误（东 < 西）
    assert client.get("/api/v1/osint/population-nearby", params={"bbox": "10,0,0,10"}).status_code == 400
    # 跨度过大
    assert client.get("/api/v1/osint/population-nearby", params={"bbox": "0,0,5,5"}).status_code == 400
    # 非法格式
    assert client.get("/api/v1/osint/population-nearby", params={"bbox": "abc"}).status_code == 400


def test_upstream_failure_degrades_not_zero(monkeypatch):
    import httpx

    client = _client(monkeypatch, raise_exc=httpx.HTTPError)
    r = client.get("/api/v1/osint/population-nearby", params={"bbox": "0,0,1,1"})
    # 上游失败 → 502（项目约定），响应体含 error / total=null，绝不写成 0 人
    assert r.status_code == 502
    j = r.json()
    assert j["total"] is None
    assert j["count"] == 0
    assert j.get("error")