"""公开直播摄像头(YouTube 视频流)——数据集完整性 + /osint/cctv 合并路由。"""

from __future__ import annotations

import re

import httpx
import pytest

from app.api.v1 import osint
from app.api.v1 import osint_data as D
from app.api.v1.osint import cctv, cctv_live

_YT_ID_RE = re.compile(r"^[A-Za-z0-9_-]{11}$")


@pytest.fixture(autouse=True)
def clear_cctv_cache():
    osint._cache.pop("cctv", None)
    yield
    osint._cache.pop("cctv", None)


def test_live_cameras_dataset_integrity():
    assert len(D.LIVE_CAMERAS) >= 8
    seen_ids = set()
    for name, props, coords in D.LIVE_CAMERAS:
        assert name
        lon, lat = coords
        assert -180 <= lon <= 180
        assert -90 <= lat <= 90
        assert props.get("platform") == "youtube"
        vid = props.get("video_id")
        assert vid and _YT_ID_RE.match(vid), f"{name!r} 的 video_id 不是合法的 YouTube 视频 ID: {vid!r}"
        assert vid not in seen_ids, f"video_id 重复: {vid!r}"
        seen_ids.add(vid)
        assert props.get("city")
        assert props.get("country")
        assert props.get("source")


class _FakeResp:
    """模拟全部 8 个交通局上游均返回"空数据"(而非报错)，用于隔离验证合并逻辑。"""

    def json(self):
        return {}

    @property
    def text(self):
        return ""


async def test_cctv_route_merges_curated_live_cameras(monkeypatch):
    async def fake_get(self, url, *args, **kwargs):
        return _FakeResp()

    monkeypatch.setattr(httpx.AsyncClient, "get", fake_get)

    result = await cctv()

    live = [f for f in result["features"] if f["properties"].get("kind") == "live"]
    assert len(live) == len(D.LIVE_CAMERAS)
    assert all(f["properties"].get("platform") == "youtube" for f in live)
    assert all(f["properties"].get("video_id") for f in live)
    # 交通局上游全部返回空，快照类要素应为 0，总数应恰好等于直播摄像头数
    assert result["meta"]["count"] == len(D.LIVE_CAMERAS)


async def test_cctv_live_route_never_touches_network(monkeypatch):
    """面板"直播"分类走这条快速通道：绝不能发起任何网络请求，否则又会被交通局
    上游拖慢/卡住(这正是本次要修的问题——之前直播和快照挤在同一个端点里)。"""
    async def fail_get(self, url, *args, **kwargs):
        raise AssertionError(f"cctv_live() 不应发起网络请求，却请求了 {url}")

    monkeypatch.setattr(httpx.AsyncClient, "get", fail_get)

    result = await cctv_live()

    assert len(result["features"]) == len(D.LIVE_CAMERAS)
    assert all(f["properties"]["kind"] == "live" for f in result["features"])
    assert result["meta"]["count"] == len(D.LIVE_CAMERAS)


async def test_cctv_route_tags_snapshot_kind(monkeypatch):
    """交通局快照要素应带 kind="snapshot"，与直播要素(kind="live")可区分。"""
    class _TflResp:
        def json(self):
            return [{
                "commonName": "Test Cam", "lat": 51.5, "lon": -0.1,
                "additionalProperties": [{"key": "imageUrl", "value": "https://example.com/a.jpg"}],
            }]

        @property
        def text(self):
            return ""

    async def fake_get(self, url, *args, **kwargs):
        if "tfl.gov.uk" in url:
            return _TflResp()
        return _FakeResp()

    monkeypatch.setattr(httpx.AsyncClient, "get", fake_get)

    result = await cctv()

    snapshot = [f for f in result["features"] if f["properties"].get("kind") == "snapshot"]
    assert len(snapshot) == 1
    assert snapshot[0]["properties"]["feed_url"] == "https://example.com/a.jpg"
