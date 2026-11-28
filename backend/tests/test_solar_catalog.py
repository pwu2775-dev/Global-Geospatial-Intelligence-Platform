"""P3：目录、详情、轨迹缓存与本地数据面板登记。"""
from datetime import datetime, timedelta, timezone
import json

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api.v1 import solar_system
from app.services import local_data, solar_catalog as sc


@pytest.fixture
def isolated(monkeypatch, tmp_path):
    monkeypatch.setattr(sc, "DATA_DIR", tmp_path)
    monkeypatch.setattr(sc, "CATALOG_FILE", tmp_path / "solar_catalog.json")
    monkeypatch.setattr(sc, "TRAJECTORY_FILE", tmp_path / "solar_trajectories.json")
    monkeypatch.setattr(local_data, "LOCAL_DATA_DIR", tmp_path)
    return tmp_path


def test_catalog_categories_and_offline_fallback(isolated):
    data = sc.read_catalog()          # 文件不存在 → 内置快照
    keys = [c["key"] for c in data["categories"]]
    assert keys == ["planets", "small", "comets", "spacecraft"]
    assert all(c["count"] == len(c["items"]) for c in data["categories"])
    assert sc.write_catalog()["categories"][0]["count"] > 0
    assert (isolated / "solar_catalog.json").exists()
    assert sc.read_catalog()["categories"][0]["count"] == len(sc.PLANETS) + len(sc.MOONS)


def test_body_detail_and_unknown(isolated):
    earth = sc.body_detail("399")
    assert earth["name"] == "地球" and earth["radius_km"] == 6371.0
    assert earth["available"] and "DE440" in earth["position_source"]
    voyager = sc.body_detail("-31")
    assert voyager["horizons_id"] == -31 and "Horizons" in voyager["position_source"]
    catalog_only = sc.body_detail("cassini")
    assert catalog_only["available"] is False
    with pytest.raises(Exception) as exc:
        sc.body_detail("not-a-body")
    assert getattr(exc.value, "status_code", None) == 404


def test_interpolate_track_never_extrapolates(isolated):
    start = datetime(2026, 1, 1, tzinfo=timezone.utc)
    points = [[0, 0, 0], [1, 0, 0], [2, 0, 0]]
    assert sc.interpolate_track(points, start, 1, start) == [0, 0, 0]
    assert sc.interpolate_track(points, start, 1, start + timedelta(days=0.5)) == [0.5, 0, 0]
    assert sc.interpolate_track(points, start, 1, start + timedelta(days=5)) is None
    assert sc.interpolate_track(points, start, 1, start - timedelta(days=1)) is None
    assert sc.interpolate_track([[0, 0, 0]], start, 1, start) is None


def test_trajectory_cache_roundtrip(isolated):
    payload = {"id": -31, "start": "2026-01-01T00:00:00+00:00", "step_days": 1,
               "points_au": [[0, 0, 0], [1, 0, 0]]}
    sc.cache_trajectory("probe", payload)
    assert sc.cached_trajectory("probe")["id"] == -31
    assert sc.cached_trajectory("missing") is None
    assert sc.trajectory_key(-31, datetime(2026, 1, 20, tzinfo=timezone.utc), 30, 1) == \
           sc.trajectory_key(-31, datetime(2026, 1, 2, tzinfo=timezone.utc), 30, 1)


def test_assets_manifest_marks_missing(isolated):
    m = sc.asset_manifest()
    assert m["items"] and all(item["present"] is False for item in m["items"])
    (isolated / "solar" / "textures").mkdir(parents=True)
    (isolated / "solar" / "textures" / "earth_day.jpg").write_bytes(b"x")
    earth = next(i for i in sc.asset_manifest()["items"] if i["file"].endswith("earth_day.jpg"))
    assert earth["present"] is True


def test_api_assets_file_whitelist(isolated):
    """白名单外、路径穿越、未放置的文件一律拒绝；已放置的按类型提供。"""
    app = FastAPI()
    app.include_router(solar_system.router)
    client = TestClient(app)
    assert client.get("/solar-system/assets-file", params={"name": "../secret.txt"}).status_code == 422
    assert client.get("/solar-system/assets-file", params={"name": "not-registered.jpg"}).status_code == 404
    assert client.get("/solar-system/assets-file", params={"name": "earth_day.jpg"}).status_code == 404
    target = isolated / "solar" / "textures" / "earth_day.jpg"
    target.parent.mkdir(parents=True)
    target.write_bytes(b"\xff\xd8jpeg")
    ok = client.get("/solar-system/assets-file", params={"name": "earth_day.jpg"})
    assert ok.status_code == 200 and ok.content.startswith(b"\xff\xd8")
    assert "image/jpeg" in ok.headers["content-type"]


def test_api_catalog_bodies_assets(isolated):
    app = FastAPI()
    app.include_router(solar_system.router)
    client = TestClient(app)
    assert client.get("/solar-system/catalog").status_code == 200
    assert client.get("/solar-system/catalog").json()["categories"][0]["count"] > 0
    assert client.get("/solar-system/bodies/399").json()["name"] == "地球"
    assert client.get("/solar-system/bodies/unknown").status_code == 404
    assert client.get("/solar-system/assets").json()["items"]


def test_api_spacecraft_positions_uses_cache_without_network(isolated, monkeypatch):
    at = datetime(2026, 6, 15, 12, 0, tzinfo=timezone.utc)
    window_start = datetime(2026, 6, 1, tzinfo=timezone.utc) - timedelta(days=15)
    points = [[float(i), 0.0, 0.0] for i in range(61)]
    for cid, _ in solar_system.CRAFT:
        sc.cache_trajectory(sc.trajectory_key(cid, at, 30, 1),
                            {"id": cid, "start": window_start.isoformat(), "step_days": 1, "points_au": points})

    def boom(**_kw):
        raise AssertionError("已有缓存时不应再发起网络请求")

    monkeypatch.setattr(solar_system.httpx, "AsyncClient", boom)
    app = FastAPI()
    app.include_router(solar_system.router)
    result = TestClient(app).get("/solar-system/spacecraft-positions", params={"at": at.isoformat()}).json()
    assert len(result["spacecraft"]) == len(solar_system.CRAFT)
    assert all(item["available"] and len(item["position_au"]) == 3 for item in result["spacecraft"])


@pytest.mark.asyncio
async def test_generated_dataset_download_and_check(isolated, monkeypatch):
    async def no_sleep(*_a, **_k):
        return None
    monkeypatch.setattr(local_data.asyncio, "sleep", no_sleep)
    path = await local_data._download("solar-catalog")
    assert path.exists() and json.loads(path.read_text(encoding="utf-8"))["categories"]
    status = await local_data.check_update("solar-catalog")
    assert status["update_available"] is None and "本地生成" in status["reason"]
    local_data.delete_dataset("solar-catalog")
    assert not path.exists()


# ── 2.34：轨迹缓存进程内持有 + 写盘合并 ──────────────────────────────────────


def test_cache_trajectory_coalesces_disk_writes(isolated, monkeypatch):
    """快速连续写入同一批次：只有第一次真正落盘，其余进合并窗口；
    flush_trajectory 补落盘后磁盘内容完整。"""
    # 先清掉其他用例留下的合并窗口状态（_traj_last_write 可能刚写过盘）
    sc._traj_fp, sc._traj_mem, sc._traj_last_write, sc._traj_dirty = None, {}, 0.0, False
    writes = []
    real_flush = sc._flush_traj_locked

    def counting_flush():
        real_flush()
        writes.append(1)
    monkeypatch.setattr(sc, "_flush_traj_locked", counting_flush)

    for i in range(5):
        sc.cache_trajectory(f"key-{i}", {"i": i})
    assert len(writes) == 1                      # 1 秒窗口内只写一次盘
    assert len(sc._traj_mem) == 5                # 内存态齐全

    sc.flush_trajectory()
    assert len(writes) == 2                      # 脏标记 → 补落盘
    on_disk = json.loads(sc.TRAJECTORY_FILE.read_text(encoding="utf-8"))
    assert set(on_disk) == {f"key-{i}" for i in range(5)}


def test_cache_trajectory_in_memory_entries_readable_before_flush(isolated):
    """置脏（未落盘）的条目从内存态可读——memo 在文件不存在时也不清内存。"""
    sc.cache_trajectory("k1", {"a": 1})
    sc.cache_trajectory("k2", {"b": 2})
    assert sc.cached_trajectory("k1") == {"a": 1}
    assert sc.cached_trajectory("k2") == {"b": 2}
