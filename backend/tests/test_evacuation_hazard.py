"""灾害条件疏散 API：只替换外部数据源，验证危险场判定不依赖网络。"""

from __future__ import annotations

import json
from collections.abc import Callable
from typing import Any

import pytest
from fastapi import HTTPException
from starlette.requests import Request

from app.api.v1 import evacuation_simulation as evac
from app.services import hazard_field


@pytest.fixture(autouse=True)
def clear_cache():
    evac._cache.clear()
    yield
    evac._cache.clear()


def _request(payload: dict[str, Any]) -> Request:
    """用一次性请求体走与 HTTP 调用相同的 POST 校验路径。"""
    body = json.dumps(payload, ensure_ascii=False).encode()
    sent = False

    async def receive() -> dict[str, Any]:
        nonlocal sent
        if sent:
            return {"type": "http.request", "body": b"", "more_body": False}
        sent = True
        return {"type": "http.request", "body": body, "more_body": False}

    return Request({"type": "http", "method": "POST", "path": "/simulate"}, receive)


def _target(name: str, lat: float, lon: float) -> dict[str, Any]:
    return {"type": "node", "lat": lat, "lon": lon,
            "tags": {"emergency": "shelter", "name": name}}


def _polygon(min_lon: float, min_lat: float, max_lon: float, max_lat: float) -> dict[str, Any]:
    return {"type": "Polygon", "coordinates": [[
        [min_lon, min_lat], [max_lon, min_lat], [max_lon, max_lat],
        [min_lon, max_lat], [min_lon, min_lat],
    ]]}


def _hazard(kind: str = "nuclear", *, effect: str = "overpressure",
            geometry: dict[str, Any] | None = None, label: str = "5 psi 冲击波环",
            **properties: Any) -> dict[str, Any]:
    return {
        "kind": kind,
        "label": "测试灾害",
        "features": [{
            "type": "Feature",
            "geometry": geometry or _polygon(0.005, 0.005, 0.02, 0.02),
            "properties": {"effect": effect, "label": label, **properties},
        }],
    }


def _payload(*, hazard: dict[str, Any] | None = None) -> dict[str, Any]:
    payload: dict[str, Any] = {"lat": 0.0, "lon": 0.0, "radius_km": 3.0,
                                "search_radius_km": 15.0, "at": None}
    if hazard is not None:
        payload["hazard"] = hazard
    return payload


def _stub_env(monkeypatch: pytest.MonkeyPatch, *, targets: list[dict[str, Any]] | None = None,
              routes: Callable[[float, float], dict[str, Any] | None] | None = None,
              weather: dict[str, Any] | None = None) -> dict[str, int]:
    calls = {"weather": 0, "osm": 0, "targets": 0, "airports": 0, "route": 0}

    async def fake_weather(lat: float, lon: float, at: str | None) -> dict[str, Any]:
        calls["weather"] += 1
        return weather or {"temperature_c": 20.0, "humidity": 55.0, "precipitation": 0.0,
                           "cloud_cover": 30.0, "wind_speed_kmh": 10.0,
                           "wind_from_deg": 270.0, "observed_at": None, "mode": "current"}

    async def fake_osm(bbox: tuple[float, float, float, float]) -> list[dict[str, Any]]:
        calls["osm"] += 1
        return []

    async def fake_targets(bbox: tuple[float, float, float, float]) -> list[dict[str, Any]]:
        calls["targets"] += 1
        return targets or []

    async def fake_airports(lat: float, lon: float, limit: int | None = None,
                            max_km: float | None = None) -> list[dict[str, Any]]:
        calls["airports"] += 1
        return []

    async def fake_route(lon1: float, lat1: float, lon2: float, lat2: float,
                         profile: str) -> dict[str, Any] | None:
        calls["route"] += 1
        return routes(lat2, lon2) if routes else None

    monkeypatch.setattr(evac, "_fetch_weather", fake_weather)
    monkeypatch.setattr(evac, "_fetch_osm_context", fake_osm)
    monkeypatch.setattr(evac, "_fetch_evacuation_targets", fake_targets)
    monkeypatch.setattr(evac, "_nearest_airports", fake_airports)
    monkeypatch.setattr(evac, "_osrm_route", fake_route)
    return calls


def _route(duration_s: float, coordinates: list[list[float]]) -> dict[str, Any]:
    return {"geometry": {"type": "LineString", "coordinates": coordinates},
            "distance_m": 1000.0, "duration_s": duration_s}


async def test_post_without_hazard_matches_existing_get(monkeypatch):
    _stub_env(monkeypatch, targets=[_target("掩体", 0.01, 0.01)])
    legacy = await evac.simulate(lat=0.0, lon=0.0)
    posted = await evac.simulate_with_hazard(_request(_payload()))
    assert posted == legacy
    assert "hazard" not in posted["summary"]


async def test_destination_inside_zone_is_unsafe_and_keeps_zone_label(monkeypatch):
    _stub_env(monkeypatch, targets=[_target("危险掩体", 0.01, 0.01)])
    result = await evac.simulate_with_hazard(_request(_payload(hazard=_hazard(psi=10))))
    candidate = result["summary"]["by_category"]["shelter"][0]
    assert candidate["safety"] == "unsafe"
    assert "5 psi 冲击波环" in candidate["safety_reason"]
    assert candidate["hazard_at_destination"] == "severe"
    assert result["features"][2]["properties"]["safety"] == "unsafe"


async def test_route_crossings_are_known_only_with_real_route_geometry(monkeypatch):
    def routes(lat: float, lon: float) -> dict[str, Any] | None:
        if lon == 0.02:
            return _route(60, [[0.0, 0.0], [0.02, 0.0]])
        return None

    _stub_env(monkeypatch, targets=[_target("有路由", 0.0, 0.02), _target("无路由", 0.02, 0.03)],
              routes=routes)
    hazard = _hazard(geometry=_polygon(0.009, -0.001, 0.011, 0.001), psi=1)
    result = await evac.simulate_with_hazard(_request(_payload(hazard=hazard)))
    candidates = {item["name"]: item for item in result["summary"]["by_category"]["shelter"]}
    assert candidates["有路由"]["route_crosses"] == [{"label": "5 psi 冲击波环", "severity": "light"}]
    assert candidates["无路由"]["routed"] is False
    assert candidates["无路由"]["route_crosses"] is None


async def test_time_window_marks_late_candidate_with_negative_margin(monkeypatch):
    _stub_env(monkeypatch, targets=[_target("远处掩体", 0.0, 0.02)],
              routes=lambda lat, lon: _route(10, [[0.0, 0.0], [lon, lat]]))
    hazard = _hazard("tsunami", effect="tsunami-arrival", geometry=_polygon(-0.01, -0.01, 0.01, 0.01),
                     label="3.6 秒抵达圈", hours=0.001)
    result = await evac.simulate_with_hazard(_request(_payload(hazard=hazard)))
    candidate = result["summary"]["by_category"]["shelter"][0]
    assert candidate["in_time"] is False
    assert candidate["time_margin_s"] < 0


async def test_no_time_window_remains_unknown_not_in_time(monkeypatch):
    _stub_env(monkeypatch, targets=[_target("高处掩体", 0.0, 0.02)])
    hazard = _hazard("flood", effect="flood", geometry=_polygon(-0.01, -0.01, 0.01, 0.01), label="洪水淹没区")
    result = await evac.simulate_with_hazard(_request(_payload(hazard=hazard)))
    candidate = result["summary"]["by_category"]["shelter"][0]
    assert candidate["in_time"] is None
    assert candidate["time_margin_s"] is None


async def test_fallout_arrival_uses_weather_wind_and_is_marked_as_estimated(monkeypatch):
    weather = {"temperature_c": 20.0, "humidity": 55.0, "precipitation": 0.0,
               "cloud_cover": 30.0, "wind_speed_kmh": 20.0, "wind_from_deg": 270.0,
               "observed_at": None, "mode": "current"}
    _stub_env(monkeypatch, targets=[_target("掩体", 0.0, 0.02)], weather=weather)
    hazard = _hazard(effect="fallout", geometry=_polygon(-0.01, -0.01, 0.01, 0.01),
                     label="沉降羽流", dose_rate=100, length_km=10)
    result = await evac.simulate_with_hazard(_request(_payload(hazard=hazard)))
    summary = result["summary"]["hazard"]
    assert summary["deadline_s"] == 1800.0
    assert summary["fallout_arrival_estimated"] is True


async def test_safe_slow_candidate_ranks_before_unsafe_fast_without_dropping_unsafe(monkeypatch):
    def routes(lat: float, lon: float) -> dict[str, Any]:
        return _route(10 if lon == 0.01 else 100, [[0.0, 0.0], [lon, lat]])

    _stub_env(monkeypatch, targets=[_target("不安全但快", 0.01, 0.01), _target("安全但慢", 0.03, 0.03)],
              routes=routes)
    result = await evac.simulate_with_hazard(_request(_payload(hazard=_hazard(psi=10))))
    candidates = result["summary"]["by_category"]["shelter"]
    assert candidates[0]["name"] == "安全但慢"
    assert result["summary"]["best_overall"]["name"] == "安全但慢"
    assert {candidate["name"] for candidate in candidates} == {"不安全但快", "安全但慢"}


async def test_invalid_hazard_kind_and_oversized_features_return_400(monkeypatch):
    _stub_env(monkeypatch)
    invalid = _hazard("volcano", psi=5)
    with pytest.raises(HTTPException) as invalid_error:
        await evac.simulate_with_hazard(_request(_payload(hazard=invalid)))
    assert invalid_error.value.status_code == 400
    assert "nuclear" in str(invalid_error.value.detail)

    oversized = _hazard(psi=5)
    oversized["features"][0]["properties"]["padding"] = "x" * (evac.MAX_HAZARD_FEATURES_BYTES + 1)
    with pytest.raises(HTTPException) as oversized_error:
        await evac.simulate_with_hazard(_request(_payload(hazard=oversized)))
    assert oversized_error.value.status_code == 400
    assert "1 MB" in str(oversized_error.value.detail)


async def test_unrecognized_effect_marks_hazard_source_unavailable_but_returns_evacuation(monkeypatch):
    _stub_env(monkeypatch, targets=[_target("掩体", 0.01, 0.01)])
    hazard = _hazard(effect="population", psi=5)
    result = await evac.simulate_with_hazard(_request(_payload(hazard=hazard)))
    assert result["meta"]["sources"]["hazard"] == "unavailable"
    assert result["summary"]["by_category"]["shelter"]


async def test_cache_key_distinguishes_hazard_from_plain_request(monkeypatch):
    calls = _stub_env(monkeypatch, targets=[_target("掩体", 0.01, 0.01)])
    await evac.simulate_with_hazard(_request(_payload()))
    await evac.simulate_with_hazard(_request(_payload(hazard=_hazard(psi=5))))
    assert calls["weather"] == 2


# ══ 以下三项均由「真实核打击 / 野火推演结果驱动一次疏散」的端到端实测发现，
#    mock 样例（单个危险区、非零抵达时间）覆盖不到，必须钉住。══════════════

async def test_instantaneous_hazard_yields_unknown_time_window_not_late(monkeypatch):
    """危险已作用于起点（瞬时效应，arrival_s=0）时，时间窗判定**不适用**。

    真实核推演实测：冲击波/热辐射/早期辐射的 arrival_s 全是 0，起点就在爆心，
    于是 deadline_s 算出 0，所有候选被判成 in_time=False。那读起来是"你来不及了"，
    暗示"再快点就能赶上"——而真相是危险已经发生，快慢都无济于事。必须是 null。
    """
    _stub_env(monkeypatch, targets=[_target("掩体", 0.01, 0.01)])
    # 危险区必须包住疏散起点 (0,0)——真实场景里起点就在爆心。
    hazard = _hazard(effect="overpressure", psi=5,
                     geometry=_polygon(-0.05, -0.05, 0.05, 0.05))

    result = await evac.simulate_with_hazard(_request(_payload(hazard=hazard)))

    summary = result["summary"]["hazard"]
    assert summary["hazard_already_present"] is True
    assert summary["deadline_s"] == 0
    candidate = result["summary"]["by_category"]["shelter"][0]
    assert candidate["in_time"] is None, "危险已发生时不能报成「来不及」"
    assert candidate["time_margin_s"] is None
    assert "瞬时" in (summary["deadline_note"] or "")


async def test_route_crossings_are_deduplicated_per_severity_but_total_is_disclosed(monkeypatch):
    """同心环灾害下，路线穿越必须按严重等级压缩，同时如实给出总条数。

    真实核推演产出 11 个以爆心为中心的同心环，而疏散起点就在爆心——于是每条路线
    都"穿越"了全部 11 个环。字面没错，但把最要紧的信息（最严重的是什么）埋进了
    一长串噪声，前端还要为每个候选渲染 11 行。压缩不等于隐瞒：总数另行给出。
    """
    rings = [
        {"type": "Feature", "geometry": _polygon(-0.05, -0.05, 0.05, 0.05),
         "properties": {"effect": "overpressure", "psi": 20, "label": "20 psi"}},
        {"type": "Feature", "geometry": _polygon(-0.06, -0.06, 0.06, 0.06),
         "properties": {"effect": "overpressure", "psi": 10, "label": "10 psi"}},
        {"type": "Feature", "geometry": _polygon(-0.07, -0.07, 0.07, 0.07),
         "properties": {"effect": "overpressure", "psi": 5, "label": "5 psi"}},
        {"type": "Feature", "geometry": _polygon(-0.08, -0.08, 0.08, 0.08),
         "properties": {"effect": "overpressure", "psi": 3, "label": "3 psi"}},
        {"type": "Feature", "geometry": _polygon(-0.09, -0.09, 0.09, 0.09),
         "properties": {"effect": "overpressure", "psi": 1, "label": "1 psi"}},
    ]
    _stub_env(monkeypatch, targets=[_target("掩体", 0.01, 0.01)],
              routes=lambda lat, lon: _route(300.0, [[0.0, 0.0], [0.01, 0.01]]))

    result = await evac.simulate_with_hazard(_request(_payload(
        hazard={"kind": "nuclear", "label": "同心环", "features": rings})))

    candidate = result["summary"]["by_category"]["shelter"][0]
    severities = [item["severity"] for item in candidate["route_crosses"]]
    assert severities == sorted(set(severities), key=lambda s: -hazard_field.SEVERITY_RANK[s])
    assert len(severities) == len(set(severities)), "每个严重等级只应保留一条"
    assert candidate["route_crosses_count"] == 5, "压缩显示，但总条数要如实给出"
    assert candidate["route_worst_severity"] == "lethal"


async def test_stepped_hazard_deadline_is_disclosed_as_an_upper_bound(monkeypatch):
    """时间步类推演给出的窗口是上界，必须讲明白。

    野火 1/3/6/12 小时火场多边形的语义是「不晚于该时刻被波及」，由它反推的窗口
    因此是上界，真实危险可能更早抵达。截止时间往乐观方向偏是危险方向，不能让
    用户把「富余 3328 秒」当成真的还有这么多时间。
    """
    _stub_env(monkeypatch, targets=[_target("掩体", 0.5, 0.5)])
    # 起点落在 1 小时火场内，才会产生一个时间窗。
    hazard = {"kind": "wildfire", "label": "野火", "features": [{
        "type": "Feature", "geometry": _polygon(-0.05, -0.05, 0.05, 0.05),
        "properties": {"effect": "wildfire", "hours": 1.0},
    }]}

    result = await evac.simulate_with_hazard(_request(_payload(hazard=hazard)))

    summary = result["summary"]["hazard"]
    assert summary["hazard_already_present"] is False
    assert summary["deadline_s"] == 3600.0
    assert "上界" in (summary["deadline_note"] or "")
