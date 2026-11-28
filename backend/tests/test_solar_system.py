from datetime import datetime, timedelta, timezone
import httpx
import pytest
from fastapi import HTTPException
from app.api.v1.solar_system import AU_KM, _craft, positions

@pytest.mark.asyncio
async def test_horizons_vector_and_unavailable():
    payload = {"signature": {"version": "1.2"}, "result": "$$SOE\n X = 1.495978707E+08 Y = 0.0 Z = -1.495978707E+08\n$$EOE"}
    async with httpx.AsyncClient(transport=httpx.MockTransport(lambda request: httpx.Response(200, json=payload))) as client:
        result = await _craft(client, -31, "Voyager", datetime(2026, 1, 1, tzinfo=timezone.utc))
    assert result["status"] == "ok"
    assert result["position_au"] == [1.0, 0.0, -1.0]
    assert AU_KM == 149597870.7
    async with httpx.AsyncClient(transport=httpx.MockTransport(lambda request: httpx.Response(503))) as client:
        result = await _craft(client, -31, "Voyager", datetime(2026, 1, 1, tzinfo=timezone.utc))
    assert result["status"] == "unavailable" and result["position_au"] is None


def test_rejects_ambiguous_and_out_of_range_time():
    with pytest.raises(HTTPException):
        positions(datetime(2026, 1, 1))
    with pytest.raises(HTTPException):
        positions(datetime(1800, 1, 1, tzinfo=timezone.utc))

@pytest.mark.asyncio
async def test_small_body_rejects_horizons_command_injection():
    from app.api.v1.solar_system import small_body
    with pytest.raises(HTTPException) as exc:
        await small_body(datetime(2026, 1, 1, tzinfo=timezone.utc), "1;COMMAND=499")
    assert exc.value.status_code == 422


@pytest.mark.asyncio
async def test_horizons_rejects_changed_response_version():
    payload = {"signature": {"version": "9.9"}, "result": "$$SOE\n X = 1 Y = 2 Z = 3\n$$EOE"}
    async with httpx.AsyncClient(transport=httpx.MockTransport(lambda request: httpx.Response(200, json=payload))) as client:
        result = await _craft(client, -31, "Voyager", datetime(2026, 1, 1, tzinfo=timezone.utc))
    assert result["status"] == "unavailable"


def test_real_ephemeris_orbits_are_json_serializable():
    import json
    from app.api.v1.solar_system import orbits
    from app.services.ephemeris import ephemeris_available
    if not ephemeris_available():
        pytest.skip("本地 DE440 尚未安装")
    at = datetime(2026, 1, 1, tzinfo=timezone.utc)
    data = orbits(at)
    json.dumps(data, allow_nan=False)
    assert len(data["orbits"]) == 8
    assert len(data["orbits"][0]["points_au"]) == 512
    assert data["orbits"][0]["points_au"][-1] == pytest.approx(positions(at)["bodies"][0]["position_au"], abs=1e-9)


# ── JPL 接近事件：空结果是正常业务状态，不是上游故障 ─────────────────────────


@pytest.mark.asyncio
async def test_close_approaches_empty_result_returns_200(monkeypatch):
    """真实事故：JPL 零结果时只回 {signature,total:0,count:0}，没有 fields/data。
    旧实现把缺 fields 当成 503，导致「彗星」按钮（60 天内常无彗星）永远报错。"""
    from app.api.v1 import solar_system as ss

    payload = {"signature": {"source": "NASA/JPL SBDB Close Approach Data API", "version": "1.5"}, "total": 0, "count": 0}
    client = httpx.AsyncClient
    monkeypatch.setattr(ss.httpx, "AsyncClient",
                        lambda **kw: client(transport=httpx.MockTransport(lambda r: httpx.Response(200, json=payload)), **kw))
    ss._HORIZONS_CACHE.clear()
    result = await ss.close_approaches("comet")
    assert result["items"] == [] and result["total"] == 0


@pytest.mark.asyncio
async def test_close_approaches_still_rejects_malformed_populated_response(monkeypatch):
    from app.api.v1 import solar_system as ss

    payload = {"signature": {"version": "1.5"}, "fields": ["des", "cd"], "data": [["2026 AA", "2026-Nov-10"]]}
    client = httpx.AsyncClient
    monkeypatch.setattr(ss.httpx, "AsyncClient",
                        lambda **kw: client(transport=httpx.MockTransport(lambda r: httpx.Response(200, json=payload)), **kw))
    ss._HORIZONS_CACHE.clear()
    with pytest.raises(HTTPException) as exc:
        await ss.close_approaches("all")
    assert exc.value.status_code == 503


def test_horizons_locks_are_isolated_per_event_loop():
    """模块级单 asyncio.Lock 争用后会绑定到旧循环；第二个循环再 acquire 会抛
    RuntimeError。按循环分锁后不复现。"""
    import asyncio
    from app.api.v1 import solar_system as ss

    async def contend():
        async with ss._lock_for("probe"):
            await asyncio.sleep(0.001)

    async def run():
        await asyncio.gather(contend(), contend())

    asyncio.run(run())
    asyncio.run(run())  # 不抛 "is bound to a different event loop"


@pytest.mark.asyncio
async def test_spacecraft_queries_three_craft_and_keeps_order(monkeypatch):
    from app.api.v1 import solar_system as ss

    seen: list[str] = []
    payload = {"signature": {"version": "1.2"}, "result": "$$SOE\n X = 1.0E+08 Y = 0.0 Z = 0.0\n$$EOE"}

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(str(request.url))
        return httpx.Response(200, json=payload)

    client = httpx.AsyncClient
    monkeypatch.setattr(ss.httpx, "AsyncClient",
                        lambda **kw: client(transport=httpx.MockTransport(handler), **kw))
    ss._HORIZONS_CACHE.clear()
    result = await ss.spacecraft(datetime(2026, 1, 1, tzinfo=timezone.utc))
    assert [item["id"] for item in result["spacecraft"]] == [-31, -32, -98]
    assert len(seen) == 3
    assert all(item["status"] == "ok" for item in result["spacecraft"])


def test_missing_skyfield_degrades_to_503_not_import_error(monkeypatch):
    """skyfield 只能在请求时导入：顶层 import 会让整个 /space 路由在缺包机器上启动失败。"""
    import builtins
    from app.api.v1 import solar_system as ss

    original = builtins.__import__

    def blocked(name, *args, **kwargs):
        if name == "skyfield.api":
            raise ImportError("skyfield not installed")
        return original(name, *args, **kwargs)

    monkeypatch.setattr(builtins, "__import__", blocked)
    with pytest.raises(HTTPException) as exc:
        ss._timescale()
    assert exc.value.status_code == 503


def test_parse_inertial_vectors_with_velocity():
    from app.api.v1.solar_system import _parse_inertial
    text = ("header\n$$SOE\n2461356.500000000, A.D. 2026-Nov-12 00:00:00.0000, 1.0E+03, -2.0E+03, 3.0E+03, 0.5E+00, -0.25E+00, 1.0E-01,\n"
            "2461356.501388889, A.D. 2026-Nov-12 00:02:00.0000, 1.1E+03, -2.1E+03, 3.1E+03, 0.5E+00, -0.25E+00, 1.0E-01,\n$$EOE")
    rows = _parse_inertial(text)
    assert len(rows) == 2
    assert rows[0][0] == round((2461356.5 - 2440587.5) * 86400)
    assert rows[0][1:] == [1000.0, -2000.0, 3000.0, 0.5, -0.25, 0.1]
    assert _parse_inertial("no ephemeris") == []


def test_earth_sat_catalog_has_no_navigation_constellations():
    from app.api.v1.solar_system import EARTH_SATS
    norads = [row[0] for row in EARTH_SATS]
    assert len(norads) == len(set(norads))
    names = " ".join(f"{row[1]} {row[2]}" for row in EARTH_SATS).upper()
    for banned in ("GPS", "BEIDOU", "GLONASS", "GALILEO", "STARLINK", "北斗"):
        assert banned not in names
    # 中国与俄罗斯平台在列，且没有开放授权模型的显式标为 None
    assert {row[4] for row in EARTH_SATS} >= {"中国", "俄罗斯"}
    assert all(row[6] is None for row in EARTH_SATS if row[4] in ("中国", "俄罗斯"))


def test_coverage_limit_clamps_window_end():
    from app.api.v1.solar_system import _coverage_limit
    assert _coverage_limit('No ephemeris for target "SOHO (spacecraft)" after A.D. 2026-DEC-14 23:50:00.0000 UT', "after") == datetime(2026, 12, 14, tzinfo=timezone.utc)


def test_coverage_edge_keeps_time_of_day():
    from app.api.v1.solar_system import _coverage_edge
    text = 'No ephemeris for target "James Webb Space Telescope (spacecraft)" prior to A.D. 2021-DEC-25 13:01:09.1837 TDB'
    assert _coverage_edge(text, "prior to") == datetime(2021, 12, 25, 13, 1, tzinfo=timezone.utc)
    assert _coverage_edge("无关文本", "prior to") is None


def test_horizons_window_clamps_start_to_coverage_and_returns_actual_start():
    import asyncio
    from app.api.v1.solar_system import _horizons_window

    refusal = {"signature": {"version": "1.2"}, "result": 'No ephemeris for target "JWST (spacecraft)" prior to A.D. 2021-DEC-25 13:01:09.1837 TDB'}
    ok = {"signature": {"version": "1.2"}, "result": "$$SOE\nX = 1.5E+08 Y = 0.0E+00 Z = 0.0E+00\nX = 1.6E+08 Y = 1.0E+06 Z = 0.0E+00\n$$EOE"}
    calls: list[dict] = []

    class FakeResponse:
        def __init__(self, payload): self._p = payload
        def raise_for_status(self): pass
        def json(self): return self._p

    class FakeClient:
        async def get(self, _url, params):
            calls.append(params)
            return FakeResponse(refusal if len(calls) == 1 else ok)

    start = datetime(2021, 12, 15, tzinfo=timezone.utc)
    points, actual_start = asyncio.run(_horizons_window(FakeClient(), -170, start, start + timedelta(days=75)))
    assert len(points) == 2
    assert actual_start == datetime(2021, 12, 25, 13, 3, tzinfo=timezone.utc)  # 覆盖起点 13:01 + 2 分钟余量
    assert calls[1]["START_TIME"] == "'2021-12-25 13:03'"
    assert calls[0]["START_TIME"] == "'2021-12-15 00:00'"


def test_earth_tle_lock_not_module_level():
    """模块级 asyncio.Lock 绑定首个使用它的循环（审查 2.37）——已改为 _lock_for 按循环取锁。"""
    import app.api.v1.solar_system as ss

    assert not hasattr(ss, "_earth_tle_lock")
    # _earth_tles 现在经 _lock_for("earth-tle") 取锁（按事件循环隔离）
    assert callable(ss._lock_for)
