"""区域数据集：选区派生 id、取数落盘、清单与管理、以及"不假装能检查更新"的口径。"""

import json

import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient

from app.api.v1 import localdata as localdata_api
from app.services import local_data, region_data


# ── 选区 → id ────────────────────────────────────────────────────────────────

def test_region_id_is_stable_and_selection_specific():
    bbox = (113.0, 23.0, 113.05, 23.05)
    assert region_data.region_id("roads", bbox) == region_data.region_id("roads", bbox)
    assert region_data.region_id("roads", bbox) != region_data.region_id("admin", bbox)
    assert region_data.region_id("roads", bbox) != region_data.region_id("roads", (114.0, 24.0, 114.05, 24.05))
    # 多边形不同 → 高程结果不同，必须是不同条目
    assert region_data.region_id("elevation", bbox) != region_data.region_id(
        "elevation", bbox, [[113.0, 23.0], [113.05, 23.0], [113.05, 23.05]])


def test_region_id_rejects_invalid_or_oversized_selection():
    with pytest.raises(ValueError, match="四个数"):
        region_data.region_id("roads", (1.0, 2.0, 3.0))
    with pytest.raises(ValueError, match="bbox 无效"):
        region_data.region_id("roads", (113.05, 23.0, 113.0, 23.05))   # w >= e
    with pytest.raises(ValueError, match="跨度"):
        region_data.region_id("roads", (0.0, 0.0, 5.0, 5.0))
    with pytest.raises(ValueError, match="未知的区域数据类别"):
        region_data.region_id("nope", (0.0, 0.0, 1.0, 1.0))


def test_region_id_round_trip_and_is_region_id():
    did = region_data.region_id("elevation", (1.0, 2.0, 1.5, 2.5))
    assert region_data.is_region_id(did)
    assert region_data.region_data_type(did) == "elevation"
    assert not region_data.is_region_id("ne-admin0")
    assert not region_data.is_region_id("region-bogus-abcdef1234")
    with pytest.raises(KeyError):
        region_data.region_data_type("ibtracs")


# ── id 白名单与路径穿越（审查报告 1.1：id 直接拼进本地文件路径）───────────────

_TRAVERSAL_IDS = [
    "region-roads-\\..\\..\\evil",            # 反斜杠穿越（%5C 解码后的真实形态，Windows 生效）
    "region-roads-\\..\\..\\..\\..\\evil",    # 多级 ..
    "region-roads-../../../evil",             # 正斜杠多级 ..
    "region-roads-..\\evil.geojson",          # 相对路径上跳
    "region-roads-ABCDEF1234",                # 大写十六进制（region_id 只生成小写）
    "region-roads-abcdef123",                 # 9 位，长度不对
    "region-roads-abcdef12345",               # 11 位，长度不对
    "region-roads-" + "a" * 200,              # 超长 id
    "region-roads-abcdefghi,j",               # 非十六进制字符
]


@pytest.mark.parametrize("bad_id", _TRAVERSAL_IDS)
def test_region_data_type_rejects_traversal_and_noncanonical_ids(bad_id):
    with pytest.raises(KeyError):
        region_data.region_data_type(bad_id)
    assert not region_data.is_region_id(bad_id)


def test_ensure_within_data_dir_blocks_escape_but_allows_normal(monkeypatch, tmp_path):
    """白名单之外的第二道防线：resolve 后越出数据目录的路径必须被拦下。"""
    monkeypatch.setattr(local_data, "LOCAL_DATA_DIR", tmp_path)
    with pytest.raises(KeyError):
        local_data.ensure_within_data_dir(tmp_path / ".." / "evil.geojson")
    with pytest.raises(KeyError):
        local_data.ensure_within_data_dir(tmp_path / "sub" / ".." / ".." / "evil.asc")
    kept = local_data.ensure_within_data_dir(tmp_path / "ok.meta.json")
    assert kept == (tmp_path / "ok.meta.json").resolve()


def test_region_path_and_meta_path_reject_traversal_ids(monkeypatch, tmp_path):
    monkeypatch.setattr(local_data, "LOCAL_DATA_DIR", tmp_path)
    with pytest.raises(KeyError):
        region_data.region_path("region-roads-\\..\\..\\evil")
    with pytest.raises(KeyError):
        local_data.meta_path("region-roads-\\..\\..\\evil")


@pytest.mark.asyncio
async def test_api_delete_traversal_id_returns_4xx_and_deletes_nothing(monkeypatch, tmp_path):
    """还原审查实测的攻击形态：uvicorn 会把 %5C 解码成 \\，DELETE 不得删到目录外的文件。"""
    monkeypatch.setattr(local_data, "LOCAL_DATA_DIR", tmp_path)
    victim = tmp_path.parent / "evil.geojson"
    victim.write_text("sentinel", encoding="utf-8")
    try:
        app = FastAPI()
        app.include_router(localdata_api.router)
        c = TestClient(app)
        r = c.delete("/localdata/datasets/region-roads-%5C..%5C..%5Cevil")
        assert 400 <= r.status_code < 500
        assert victim.exists()                      # 目录外的哨兵文件原封不动
        assert not (tmp_path / "evil.geojson").exists()
        assert list(tmp_path.glob("*.meta.json")) == []   # 也没有写出任何 meta
        # progress / check 同样只给 4xx，不泄露目录外文件的存在性差异
        assert 400 <= c.get("/localdata/datasets/region-roads-%5C..%5C..%5Cevil/progress").status_code < 500
        assert 400 <= c.post("/localdata/datasets/region-roads-%5C..%5C..%5Cevil/check").status_code < 500
    finally:
        victim.unlink(missing_ok=True)


def test_overpass_query_matches_frontend_shape():
    """与 geoExportFormats 的查询形状一致，且必须能过后端自己的校验。"""
    from app.api.v1 import osint as osint_api

    bbox = (113.0, 23.0, 113.05, 23.05)
    roads = region_data._overpass_query("roads", bbox)
    admin = region_data._overpass_query("admin", bbox)
    assert roads == '[out:json][timeout:25];(way["highway"](23.000,113.000,23.050,113.050););out geom;'
    assert 'relation["boundary"="administrative"]["admin_level"]' in admin
    assert osint_api._validate_overpass_query(roads) is None
    assert osint_api._validate_overpass_query(admin) is None


# ── ASCII Grid 与裁切（与前端 / mcp_server 同语义）───────────────────────────

def test_build_ascii_grid_header_body_and_row_order():
    grid = {"rows": [[1.0, None], [2.5, 3.04]], "bbox": [0.0, 0.0, 1.0, 1.0], "cols": 2, "rows_n": 2}
    text = region_data.build_ascii_grid(grid)
    lines = text.splitlines()
    assert lines[0] == "ncols         2"
    assert lines[1] == "nrows         2"
    assert "cellsize      1" in lines
    assert "NODATA_value  -9999" in lines
    # 后端 rows[0] 是最南一行，文件规范要求最北一行在前 → 必须反转
    assert lines[6] == "2.5 3"
    assert lines[7] == "1 -9999"
    assert text.endswith("\n")


def test_round_one_decimal_uses_javascript_half_up():
    """Python 的 round(0.25, 1) == 0.2，JS 的 Math.round 给 0.3——文件内容不能漂。"""
    assert round(0.25, 1) == 0.2
    assert region_data._round_one_decimal(0.25) == 0.3
    assert region_data._round_one_decimal(3.04) == 3.0


def test_point_in_polygon_and_clipping_by_cell_centers():
    ring = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]]
    assert region_data.point_in_polygon(0.0, 0.0, ring) is True
    assert region_data.point_in_polygon(2.0, 2.0, ring) is False

    grid = {"rows": [[10, 20], [30, 40]], "bbox": [0.0, 0.0, 2.0, 2.0], "cols": 2, "rows_n": 2}
    clipped = region_data.clip_grid_to_polygon_by_centers(grid, ring)
    assert clipped["rows"] == [[10, None], [None, None]]


def test_compute_grid_dimensions_keeps_aspect():
    assert region_data.compute_grid_dimensions((0.0, 0.0, 2.0, 1.0), 40) == {"cols": 40, "rows": 20}
    assert region_data.compute_grid_dimensions((0.0, 0.0, 1.0, 2.0), 40) == {"cols": 20, "rows": 40}
    # 极扁的选区也不会塌成 0 行
    assert region_data.compute_grid_dimensions((0.0, 0.0, 3.0, 0.001), 40)["rows"] >= 4


# ── 取数落盘 ─────────────────────────────────────────────────────────────────

_ADMIN_RAW = {
    "osm3s": {"timestamp_osm_base": "2026-10-01T00:00:00Z"},
    "elements": [{
        "type": "way", "tags": {"boundary": "administrative", "admin_level": "6"},
        "geometry": [{"lon": 113.0, "lat": 23.0}, {"lon": 113.01, "lat": 23.0},
                     {"lon": 113.01, "lat": 23.01}, {"lon": 113.0, "lat": 23.0}],
    }],
}


@pytest.mark.asyncio
async def test_region_admin_build_writes_geojson_and_meta(monkeypatch, tmp_path):
    monkeypatch.setattr(local_data, "LOCAL_DATA_DIR", tmp_path)
    from app.api.v1 import osint as osint_api

    seen: dict[str, str] = {}

    async def fake_fetch(query: str, **kw) -> dict:
        seen["query"] = query
        return _ADMIN_RAW

    monkeypatch.setattr(osint_api, "_fetch_overpass_json", fake_fetch)

    started = region_data.start_region_download("admin", (113.0, 23.0, 113.05, 23.05), place="测试区")
    did = started["id"]
    await region_data._tasks[did]

    assert did.startswith("region-admin-")
    assert 'relation["boundary"' in seen["query"]

    path = tmp_path / f"{did}.geojson"
    assert path.exists()
    collection = json.loads(path.read_text(encoding="utf-8"))
    assert collection["features"][0]["geometry"]["type"] == "Polygon"   # 首尾闭合的 way 判为 Polygon

    meta = local_data.read_meta(did)
    assert meta["place"] == "测试区" and meta["records"] == 1
    assert meta["osm_base"] == "2026-10-01T00:00:00Z"
    assert meta["update_available"] is None and "派生数据" in meta["update_reason"]

    entry = next(d for d in region_data.list_region_datasets() if d["id"] == did)
    assert entry["group"] == "region" and entry["kind"] == "file" and entry["derived"] is True
    assert entry["exists"] is True and entry["records"] == 1
    assert entry["bbox"] == [113.0, 23.0, 113.05, 23.05]
    assert entry["name"] == "测试区 · 行政区划边界"


@pytest.mark.asyncio
async def test_region_elevation_build_writes_ascii_grid(monkeypatch, tmp_path):
    monkeypatch.setattr(local_data, "LOCAL_DATA_DIR", tmp_path)
    from app.api.v1 import osint as osint_api

    async def fake_batch(lats: list[float], lons: list[float]) -> list[float]:
        return [100.0 + i for i in range(len(lats))]

    monkeypatch.setattr(osint_api, "_fetch_elevation_batch", fake_batch)

    started = region_data.start_region_download("elevation", (113.0, 23.0, 113.02, 23.01))
    did = started["id"]
    await region_data._tasks[did]

    text = (tmp_path / f"{did}.asc").read_text(encoding="utf-8")
    assert text.startswith("ncols ")
    assert "NODATA_value  -9999" in text
    meta = local_data.read_meta(did)
    assert meta["records"] == meta["cols"] * meta["rows_n"]
    assert meta["data_type"] == "elevation"


@pytest.mark.asyncio
async def test_region_elevation_polygon_clip_writes_nodata_outside(monkeypatch, tmp_path):
    monkeypatch.setattr(local_data, "LOCAL_DATA_DIR", tmp_path)
    from app.api.v1 import osint as osint_api

    async def fake_batch(lats: list[float], lons: list[float]) -> list[float]:
        return [7.0] * len(lats)

    monkeypatch.setattr(osint_api, "_fetch_elevation_batch", fake_batch)
    # 一个远离选区的多边形 → 所有格心都在形状外 → 整幅都是 NODATA
    away = [[0.0, 0.0], [0.1, 0.0], [0.1, 0.1]]
    started = region_data.start_region_download("elevation", (113.0, 23.0, 113.02, 23.01), polygon=away)
    await region_data._tasks[started["id"]]

    body = (tmp_path / f"{started['id']}.asc").read_text(encoding="utf-8").splitlines()[6:]
    assert body and all(set(line.split()) == {"-9999"} for line in body)


@pytest.mark.asyncio
async def test_region_build_failure_sets_readable_progress_error(monkeypatch, tmp_path):
    monkeypatch.setattr(local_data, "LOCAL_DATA_DIR", tmp_path)
    from app.api.v1 import osint as osint_api

    async def boom(query: str, **kw) -> dict:
        raise RuntimeError("Overpass 失败：连接断开")

    monkeypatch.setattr(osint_api, "_fetch_overpass_json", boom)
    started = region_data.start_region_download("roads", (113.0, 23.0, 113.05, 23.05))
    with pytest.raises(RuntimeError):
        await region_data._tasks[started["id"]]
    st = region_data.get_region_status(started["id"])
    assert st["state"] == "error" and "Overpass 失败" in st["error"]


# ── 管理：重新生成 / 检查更新 / 删除 ─────────────────────────────────────────

@pytest.mark.asyncio
async def test_check_region_update_never_claims_up_to_date(monkeypatch, tmp_path):
    monkeypatch.setattr(local_data, "LOCAL_DATA_DIR", tmp_path)
    did = region_data.region_id("roads", (113.0, 23.0, 113.05, 23.05))
    local_data.write_meta(did, {"id": did, "group": "region", "data_type": "roads",
                                "bbox": [113.0, 23.0, 113.05, 23.05]})
    result = await region_data.check_region_update(did)
    # None = 无法判断；绝不能是 False（那会被 UI 读成"已是最新"）
    assert result["update_available"] is None
    assert "派生数据" in result["reason"]
    assert local_data.read_meta(did)["last_checked_at"]


@pytest.mark.asyncio
async def test_regenerate_uses_recorded_selection(monkeypatch, tmp_path):
    monkeypatch.setattr(local_data, "LOCAL_DATA_DIR", tmp_path)
    from app.api.v1 import osint as osint_api

    calls: list[str] = []

    async def fake_fetch(query: str, **kw) -> dict:
        calls.append(query)
        return {"elements": []}

    monkeypatch.setattr(osint_api, "_fetch_overpass_json", fake_fetch)
    started = region_data.start_region_download("roads", (113.0, 23.0, 113.05, 23.05), place="测试区")
    did = started["id"]
    await region_data._tasks[did]

    region_data.start_regenerate(did)
    await region_data._tasks[did]
    assert len(calls) == 2 and calls[0] == calls[1]
    assert local_data.read_meta(did)["place"] == "测试区"   # 重新生成不会丢掉选区元数据


def test_delete_region_removes_file_and_meta(monkeypatch, tmp_path):
    monkeypatch.setattr(local_data, "LOCAL_DATA_DIR", tmp_path)
    did = region_data.region_id("roads", (113.0, 23.0, 113.05, 23.05))
    local_data.write_meta(did, {"id": did, "group": "region", "data_type": "roads",
                                "bbox": [113.0, 23.0, 113.05, 23.05]})
    region_data.region_path(did).write_text("{}", encoding="utf-8")

    assert region_data.delete_region(did)["exists"] is False
    assert not region_data.region_path(did).exists()
    assert local_data.read_meta(did) is None
    assert region_data.list_region_datasets() == []


# ── API 层 ───────────────────────────────────────────────────────────────────

@pytest.mark.asyncio
async def test_api_create_region_rejects_oversized_or_unknown_selection():
    with pytest.raises(HTTPException) as too_big:
        await localdata_api.create_region(localdata_api.RegionRequest(data_type="roads", bbox=[0, 0, 5, 5]))
    assert too_big.value.status_code == 400 and "跨度" in too_big.value.detail

    with pytest.raises(HTTPException) as unknown:
        await localdata_api.create_region(localdata_api.RegionRequest(data_type="nope", bbox=[0, 0, 1, 1]))
    assert unknown.value.status_code == 400


@pytest.mark.asyncio
async def test_api_dispatches_region_ids_without_touching_static_registry(monkeypatch, tmp_path):
    monkeypatch.setattr(local_data, "LOCAL_DATA_DIR", tmp_path)
    did = region_data.region_id("roads", (113.0, 23.0, 113.05, 23.05))
    local_data.write_meta(did, {"id": did, "group": "region", "data_type": "roads",
                                "bbox": [113.0, 23.0, 113.05, 23.05]})

    listed = {d["id"] for d in (await localdata_api.datasets())["datasets"]}
    assert did in listed and "ibtracs" in listed and "ne-admin0" in listed

    # 区域 id 不经过 local_data.spec()，所以不会被当成"未知数据集"报 404
    assert (await localdata_api.progress(did))["state"] == "absent"
    checked = await localdata_api.check(did)
    assert checked["update_available"] is None
    assert (await localdata_api.delete(did))["exists"] is False
    assert region_data.list_region_datasets() == []


@pytest.mark.asyncio
async def test_roads_region_is_tiled_with_detail_level_and_not_truncated_at_8000(monkeypatch, tmp_path):
    """大选区：按分级分块取、写 meta 说明降级；要素数不再被 _overpass_to_geojson 的 8000 静默截断。"""
    monkeypatch.setattr(local_data, "LOCAL_DATA_DIR", tmp_path)
    from app.api.v1 import osint as osint_api

    queries: list[str] = []

    async def fake_fetch(query: str, **kw) -> dict:
        queries.append(query)
        base = len(queries) * 10_000
        return {"osm3s": {"timestamp_osm_base": "T"}, "elements": [
            {"type": "way", "id": base + k, "tags": {"highway": "primary"},
             "geometry": [{"lon": 113.0, "lat": 23.0}, {"lon": 113.001, "lat": 23.0}]} for k in range(5000)]}

    monkeypatch.setattr(osint_api, "_fetch_overpass_json", fake_fetch)
    started = region_data.start_region_download("roads", (112.5, 22.5, 114.0, 24.0))   # 跨度 1.5° → 主干道级
    await region_data._tasks[started["id"]]

    assert len(queries) == 9 and all('"highway"~"^(motorway|trunk|primary|secondary|tertiary)' in q for q in queries)
    meta = local_data.read_meta(started["id"])
    assert meta["road_detail"] == "major" and meta["records"] == 45_000 and meta["tiles_failed"] == 0
    assert "主干道路" in meta["warning"]
    listed = [d for d in region_data.list_region_datasets() if d["id"] == started["id"]][0]
    assert listed["warning"] == meta["warning"] and listed["records"] == 45_000
