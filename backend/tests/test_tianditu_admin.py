"""天地图行政区划：WKT 解析、按选区定位地市、区县按相交过滤、以及落盘到区域数据集。"""

import json

import httpx
import pytest

from app.services import local_data, region_data, tianditu_admin as td

SQUARE = "POLYGON((113 22,114 22,114 23,113 23,113 22))"
MULTI = "MULTIPOLYGON(((113 22,114 22,114 23,113 22)),((115 22,116 22,116 23,115 22),(115.2 22.2,115.4 22.2,115.4 22.4,115.2 22.2)))"


def test_parse_wkt_polygon_and_multipolygon_with_hole():
    g = td.parse_wkt(SQUARE)
    assert g["type"] == "Polygon" and g["coordinates"][0][0] == [113.0, 22.0] and len(g["coordinates"][0]) == 5
    m = td.parse_wkt(MULTI)
    assert m["type"] == "MultiPolygon" and len(m["coordinates"]) == 2
    assert len(m["coordinates"][1]) == 2                     # 第二块带一个洞
    assert m["coordinates"][1][1][0] == [115.2, 22.2]


def test_parse_wkt_rejects_unsupported_or_garbage():
    with pytest.raises(ValueError, match="不支持"):
        td.parse_wkt("POINT(1 2)")
    with pytest.raises(ValueError, match="无法解析"):
        td.parse_wkt("POLYGON((a b,c d))")


def _district(gb, name, level, wkt, children=None, center=None):
    return {"gb": gb, "name": name, "level": level, "boundary": wkt, "center": center or {"lng": 0, "lat": 0},
            "children": children or []}


@pytest.mark.asyncio
async def test_collection_dedups_cities_and_fetches_only_nearby_counties_individually():
    # 真实接口：childLevel=1 返回的区县只有 gb/name/center，没有 boundary，必须逐个再查
    near = _district("156440305", "南山区", 2, None, center={"lng": 113.9, "lat": 22.5})
    far = _district("156440399", "远处区", 2, None, center={"lng": 120.5, "lat": 30.5})
    city = _district("156440300", "深圳市", 3, SQUARE, [near, far])
    near_full = _district("156440305", "南山区", 2, "POLYGON((113.8 22.4,114 22.4,114 22.6,113.8 22.6,113.8 22.4))")
    asked: list[tuple[str, int]] = []

    async def geocode(lon, lat):
        return {"city_code": "156440300", "county_code": "156440305", "province_code": "156440000"}

    async def query(keyword, child_level):
        asked.append((keyword, child_level))
        return {"district": [city if keyword == "156440300" else near_full]}

    col = await td.fetch_admin_collection((113.8, 22.4, 114.0, 22.6), geocode=geocode, query=query)
    assert asked == [("156440300", 1), ("156440305", 0)]     # 同属一市只查一次；远处的区不去取边界
    assert [f["properties"]["name"] for f in col["features"]] == ["深圳市", "南山区"]
    assert col["features"][1]["properties"]["parent_gb"] == "156440300"
    assert col["features"][0]["properties"]["source"] == "天地图"


@pytest.mark.asyncio
async def test_county_whose_boundary_does_not_touch_selection_is_dropped():
    near_center_only = _district("156440311", "光明区", 2, None, center={"lng": 113.95, "lat": 22.55})
    city = _district("156440300", "深圳市", 3, SQUARE, [near_center_only])
    elsewhere = _district("156440311", "光明区", 2, "POLYGON((120 30,121 30,121 31,120 31,120 30))")

    async def geocode(lon, lat):
        return {"city_code": "156440300", "county_code": None, "province_code": None}

    async def query(keyword, child_level):
        return {"district": [city if keyword == "156440300" else elsewhere]}

    col = await td.fetch_admin_collection((113.8, 22.4, 114.0, 22.6), geocode=geocode, query=query)
    assert [f["properties"]["name"] for f in col["features"]] == ["深圳市"]


@pytest.mark.asyncio
async def test_selection_straddling_two_cities_queries_both():
    codes = iter(["A", "A", "B", "A", "B"])

    async def geocode(lon, lat):
        return {"city_code": next(codes), "county_code": None, "province_code": None}

    async def query(keyword, child_level):
        return {"district": [_district(keyword, f"市{keyword}", 3, SQUARE)]}

    col = await td.fetch_admin_collection((113.0, 22.0, 114.0, 23.0), geocode=geocode, query=query)
    assert [f["properties"]["gb"] for f in col["features"]] == ["A", "B"]


@pytest.mark.asyncio
async def test_falls_back_to_county_when_no_city_code():
    asked = []

    async def geocode(lon, lat):
        return {"city_code": None, "county_code": "156419001", "province_code": "156410000"}

    async def query(keyword, child_level):
        asked.append((keyword, child_level))
        return {"district": [_district(keyword, "济源", 2, SQUARE)]}

    await td.fetch_admin_collection((113.0, 22.0, 114.0, 23.0), geocode=geocode, query=query)
    assert asked == [("156419001", 0)]


@pytest.mark.asyncio
async def test_outside_china_raises_readable_error_not_empty_file():
    async def geocode(lon, lat):
        return None

    async def query(keyword, child_level):
        raise AssertionError("不应查询")

    with pytest.raises(ValueError, match="中国境内"):
        await td.fetch_admin_collection((139.6, 35.6, 139.8, 35.8), geocode=geocode, query=query)


@pytest.mark.asyncio
async def test_upstream_returns_no_boundary_raises():
    async def geocode(lon, lat):
        return {"city_code": "X", "county_code": None, "province_code": None}

    async def query(keyword, child_level):
        return {"district": [_district("X", "无边界", 3, None)]}

    with pytest.raises(ValueError, match="未返回"):
        await td.fetch_admin_collection((113.0, 22.0, 114.0, 23.0), geocode=geocode, query=query)


@pytest.mark.asyncio
async def test_region_dataset_build_writes_geojson_and_meta(monkeypatch, tmp_path):
    monkeypatch.setattr(local_data, "LOCAL_DATA_DIR", tmp_path)

    async def fake(bbox, progress=None, geocode=None, query=None):
        return {"type": "FeatureCollection", "features": [
            {"type": "Feature", "properties": {"name": "深圳市"}, "geometry": td.parse_wkt(SQUARE)}]}

    monkeypatch.setattr(td, "fetch_admin_collection", fake)
    started = region_data.start_region_download("admin_tdt", (113.0, 22.0, 114.0, 23.0), place="深圳市")
    did = started["id"]
    await region_data._tasks[did]

    assert did.startswith("region-admin_tdt-") and region_data.is_region_id(did)
    assert json.loads((tmp_path / f"{did}.geojson").read_text("utf-8"))["features"][0]["properties"]["name"] == "深圳市"
    entry = next(d for d in region_data.list_region_datasets() if d["id"] == did)
    assert entry["data_type"] == "admin_tdt" and entry["records"] == 1
    assert entry["name"] == "深圳市 · 行政区划边界（天地图）" and "天地图" in entry["source_name"]
    assert entry["update_available"] is None


@pytest.mark.asyncio
async def test_build_failure_surfaces_readable_error(monkeypatch, tmp_path):
    monkeypatch.setattr(local_data, "LOCAL_DATA_DIR", tmp_path)

    async def boom(bbox, progress=None, geocode=None, query=None):
        raise ValueError("选区内没有天地图行政区划（天地图只覆盖中国境内，请选择中国境内的区域）")

    monkeypatch.setattr(td, "fetch_admin_collection", boom)
    did = region_data.start_region_download("admin_tdt", (139.6, 35.6, 139.8, 35.8))["id"]
    with pytest.raises(ValueError):
        await region_data._tasks[did]
    status = region_data.get_region_status(did)
    assert status["state"] == "error" and "中国境内" in status["error"]


@pytest.mark.asyncio
async def test_with_backoff_retries_429_then_returns_success():
    statuses = iter([429, 429, 200])
    slept: list[float] = []

    async def send():
        return httpx.Response(next(statuses))

    async def sleep(d):
        slept.append(d)

    resp = await td.with_backoff(send, sleep)
    assert resp.status_code == 200 and slept == [1.5, 3.0]


@pytest.mark.asyncio
async def test_with_backoff_gives_up_and_returns_last_429_without_retrying_other_errors():
    async def always_429():
        return httpx.Response(429)

    async def no_sleep(d):
        pass

    assert (await td.with_backoff(always_429, no_sleep)).status_code == 429
    calls = []

    async def forbidden():
        calls.append(1)
        return httpx.Response(403)

    assert (await td.with_backoff(forbidden, no_sleep)).status_code == 403 and len(calls) == 1
