"""航天面板「天文」子专题：台址光污染批量统计端点测试。

上游 GIBS 一律用假采样替换，测试只覆盖聚合口径：排序、分级统计、
台址类型筛选、单点失败隔离与 6 小时批量缓存。
"""

import pytest
from fastapi.testclient import TestClient

from app.api.v1 import space_astro
from app.main import app

URL = "/api/v1/space/astro/light-pollution/sites"


@pytest.fixture(autouse=True)
def _clear_cache():
    space_astro._CACHE.clear()
    yield
    space_astro._CACHE.clear()


@pytest.fixture
def client():
    return TestClient(app)


def _install(monkeypatch, fn):
    monkeypatch.setattr(space_astro, "light_pollution", fn)


def _ok(lum: int) -> dict:
    label = "原始暗夜" if lum < 10 else "乡村暗区" if lum < 40 else "县域辉光" if lum < 120 else "城市近郊辉光" if lum < 200 else "城市核心亮区"
    return {"available": True, "luminance": lum, "class": label,
            "bortle": "≈B1–2", "note": "ok"}


async def _by_latitude(lat, lon):
    return _ok(int(abs(lat) * 3) % 256)


def test_all_ground_sites_are_sorted_dark_first_with_summary(client, monkeypatch):
    _install(monkeypatch, _by_latitude)
    r = client.get(URL)
    assert r.status_code == 200
    d = r.json()
    assert d["summary"]["total"] == 33
    assert d["summary"]["available"] == 33
    assert d["summary"]["unavailable"] == 0
    assert d["summary"]["mean_luminance"] is not None
    lums = [s["luminance"] for s in d["sites"]]
    assert lums == sorted(lums)
    assert d["source"].startswith("NASA GIBS")
    assert "不是" in d["note"] and "实测" in d["note"]
    assert d["cached"] is False
    # 台址元数据来自半静态预设表，不额外造数据
    assert {"id", "name", "kind", "country", "lat", "lon", "bortle"} <= set(d["sites"][0])


def test_kind_filter_splits_optical_and_radio(client, monkeypatch):
    _install(monkeypatch, _by_latitude)
    optical = client.get(URL, params={"kind": "optical"}).json()
    radio = client.get(URL, params={"kind": "radio"}).json()
    assert optical["summary"]["total"] == 15
    assert radio["summary"]["total"] == 18
    assert all(s["kind"] == "光学天文台" for s in optical["sites"])
    assert all(s["kind"] == "射电/深空网" for s in radio["sites"])
    assert optical["sites"][0]["alt"] is not None       # 光学台址带海拔
    assert client.get(URL, params={"kind": "bogus"}).status_code == 422


def test_unavailable_site_is_marked_not_filled_with_zero(client, monkeypatch):
    async def partial(lat, lon):
        if abs(lat - 19.82) < 0.001:  # Mauna Kea 天文台群
            return {"available": False, "note": "夜光数据暂不可用"}
        return _ok(30)

    _install(monkeypatch, partial)
    d = client.get(URL).json()
    bad = [s for s in d["sites"] if not s["available"]]
    assert len(bad) == 1
    assert bad[0]["luminance"] is None and bad[0]["class"] is None
    assert d["summary"]["available"] == 32
    assert d["summary"]["unavailable"] == 1
    assert d["summary"]["mean_luminance"] == 30.0
    assert d["sites"][-1] is bad[0]                     # 不可用项沉底


def test_throwing_upstream_does_not_break_the_whole_table(client, monkeypatch):
    async def boom(lat, lon):
        if abs(lat - 19.82) < 0.001:
            raise RuntimeError("tile fetch failed")
        return _ok(42)

    _install(monkeypatch, boom)
    d = client.get(URL).json()
    assert d["summary"]["total"] == 33
    assert d["summary"]["unavailable"] == 1
    assert "采样失败" in next(s for s in d["sites"] if not s["available"])["note"]


def test_class_distribution_and_darkest_brightest(client, monkeypatch):
    async def mixed(lat, lon):
        return _ok(5 if lat > 40 else 230)

    _install(monkeypatch, mixed)
    d = client.get(URL).json()
    s = d["summary"]
    assert s["by_class"]["原始暗夜"] + s["by_class"]["城市核心亮区"] == 33
    assert s["pristine_count"] == s["by_class"]["原始暗夜"]
    assert s["darkest"]["luminance"] == 5
    assert s["brightest"]["luminance"] == 230


def test_second_call_is_served_from_batch_cache(client, monkeypatch):
    calls: list[tuple[float, float]] = []

    async def counting(lat, lon):
        calls.append((lat, lon))
        return _ok(20)

    _install(monkeypatch, counting)
    first = client.get(URL).json()
    second = client.get(URL).json()
    assert first["cached"] is False
    assert second["cached"] is True
    assert len(calls) == 33          # 不是 66：第二次没有重新打上游
    assert second["generated_at"] == first["generated_at"]


# ── 行星视位置端点（本地 DE440 星历 + skyfield）────────────────────────────────

import os

from app.services import ephemeris as eph_svc

PLANETS_URL = "/api/v1/space/astro/planets"


def test_planets_503_when_ephemeris_missing(client, monkeypatch):
    """星历文件缺失时优雅 503，且提示引导到本地数据页下载。"""
    monkeypatch.setattr(eph_svc, "ephemeris_file", lambda: None)
    monkeypatch.setattr(eph_svc, "_kernel", None)
    r = client.get(PLANETS_URL, params={"lat": 22.17, "lon": 113.61})
    assert r.status_code == 503
    assert "本地数据" in r.json()["detail"]


def test_ephemeris_path_prefers_managed_copy(monkeypatch, tmp_path):
    """本地数据面板下载的副本优先于出厂副本；删除面板副本后回落出厂副本。"""
    monkeypatch.setattr("app.services.local_data.local_file_or_none", lambda _id: tmp_path / "managed.bsp")
    assert eph_svc.ephemeris_file() == tmp_path / "managed.bsp"
    monkeypatch.setattr("app.services.local_data.local_file_or_none", lambda _id: None)
    # 出厂副本存在与否取决于本机，两种结果都合法
    p = eph_svc.ephemeris_file()
    assert p is None or p == eph_svc.FALLBACK_EPHEMERIS_PATH


def test_apparent_magnitude_formulas():
    """Müller 近似视星等：系数表外返回 None，表内单调合理。"""
    assert eph_svc.apparent_magnitude(10, 1.0, 1.0, 0.0) is None      # 太阳/月亮不给星等
    assert eph_svc.apparent_magnitude(301, 1.0, 0.0026, 90.0) is None
    jup_near = eph_svc.apparent_magnitude(599, 5.0, 4.2, 10.0)
    jup_far = eph_svc.apparent_magnitude(599, 5.5, 6.0, 10.0)
    assert jup_near is not None and jup_far is not None
    assert jup_near < jup_far                                          # 距离越远越暗
    assert eph_svc.apparent_magnitude(299, 0.7, 0.3, 0.0) < -4.0       # 金星大距极亮


@pytest.mark.skipif(not eph_svc.ephemeris_available(), reason="本机未放置 de440.bsp 星历")
def test_planets_real_ephemeris_smoke(client, monkeypatch):
    """真实星历冒烟：10 个天体、字段齐全、数值在物理范围内、月亮相位正确。"""
    monkeypatch.setattr(eph_svc, "_kernel", None)   # 强制重新加载，走真实文件
    r = client.get(PLANETS_URL, params={"lat": 22.17, "lon": 113.61})
    assert r.status_code == 200
    d = r.json()
    assert len(d["bodies"]) == 10
    names = {b["name"] for b in d["bodies"]}
    assert {"水星", "金星", "火星", "木星", "土星", "天王星", "海王星", "冥王星", "月亮", "太阳"} == names
    for b in d["bodies"]:
        assert -90 <= b["dec_deg"] <= 90
        assert -90 <= b["alt_deg"] <= 90
        assert 0 <= b["az_deg"] <= 360
        assert b["dist_au"] > 0
        assert b["subpoint"] and -90 <= b["subpoint"]["lat"] <= 90
        if b["illum_pct"] is not None:
            assert 0 <= b["illum_pct"] <= 100
    # 体心段：本星历含水星/金星/月亮/太阳；火星~冥王星为质心口径并如实标注
    by_name = {b["name"]: b for b in d["bodies"]}
    assert by_name["月亮"]["center"] == "body"
    assert by_name["火星"]["center"] == "barycenter"
    assert "质心" in d["ephemeris"]["note"]
    # 太阳不谈相位/照亮比
    assert by_name["太阳"]["illum_pct"] is None and by_name["太阳"]["phase_angle_deg"] is None
    # 星等：金星显著亮于土星（数量级常识）
    assert by_name["金星"]["mag"] < by_name["土星"]["mag"]
