"""静止卫星云图(/weather/geosat)：从 GIBS GetCapabilities 解析各图层最新可用时刻(上游 mock)。"""

from __future__ import annotations

import pytest

from app.services import geosat as svc

CAPS = """<Capabilities><Contents>
<Layer><ows:Title>a</ows:Title><ows:Identifier>GOES-East_ABI_GeoColor</ows:Identifier>
<Dimension><ows:Identifier>Time</ows:Identifier><Default>2026-09-26T14:10:00Z</Default>
<Value>2026-08-10T15:40:00Z/2026-09-26T14:10:00Z/PT10M</Value></Dimension></Layer>
<Layer><ows:Identifier>Himawari_AHI_Air_Mass</ows:Identifier>
<Dimension><ows:Identifier>Time</ows:Identifier><Default>2026-09-26T14:20:00Z</Default>
<Value>2026-01-01T00:00:00Z/2026-09-26T14:20:00Z/PT10M</Value></Dimension></Layer>
<Layer><ows:Identifier>Something_Else</ows:Identifier>
<Dimension><ows:Identifier>Time</ows:Identifier><Default>2020-01-01T00:00:00Z</Default></Dimension></Layer>
</Contents></Capabilities>"""


def test_parse_latest_extracts_default_time_per_requested_layer():
    out = svc.parse_latest(CAPS, ["GOES-East_ABI_GeoColor", "Himawari_AHI_Air_Mass", "Missing_Layer"])
    assert out == {"GOES-East_ABI_GeoColor": "2026-09-26T14:10:00Z", "Himawari_AHI_Air_Mass": "2026-09-26T14:20:00Z"}


def test_parse_latest_ignores_unrequested_and_junk():
    assert svc.parse_latest("<x/>", ["GOES-East_ABI_GeoColor"]) == {}
    assert "Something_Else" not in svc.parse_latest(CAPS, ["GOES-East_ABI_GeoColor"])


def test_layer_ids_are_the_known_catalog():
    assert "GOES-East_ABI_GeoColor" in svc.LAYER_IDS
    assert len(svc.LAYER_IDS) == 11 and len(set(svc.LAYER_IDS)) == 11


@pytest.fixture(autouse=True)
def _reset():
    svc._reset_cache()
    yield
    svc._reset_cache()


@pytest.mark.asyncio
async def test_route_returns_latest_and_caches(monkeypatch):
    from app.api.v1 import geosat as api
    calls = {"n": 0}

    async def fake():
        calls["n"] += 1
        return CAPS
    monkeypatch.setattr(svc, "_fetch_capabilities", fake)
    out = await api.latest()
    assert out["latest"]["GOES-East_ABI_GeoColor"] == "2026-09-26T14:10:00Z"
    assert out["step_minutes"] == 10 and "NASA" in out["attribution"]
    await api.latest()
    assert calls["n"] == 1


@pytest.mark.asyncio
async def test_route_cold_failure_is_502_and_stale_is_served(monkeypatch):
    from app.api.v1 import geosat as api

    async def boom():
        raise RuntimeError("down")
    monkeypatch.setattr(svc, "_fetch_capabilities", boom)
    assert (await api.latest()).status_code == 502

    async def ok():
        return CAPS
    monkeypatch.setattr(svc, "_fetch_capabilities", ok)
    await api.latest()
    # _expire_cache 已删（审查 3.6 死代码）；把缓存时刻回拨到 TTL 外等效模拟过期
    for _k, _hit in svc._cache.items():
        _cache_key_ts = _hit[0] - (svc.TTL_S + 1)
        svc._cache[_k] = (_cache_key_ts, _hit[1])
    monkeypatch.setattr(svc, "_fetch_capabilities", boom)
    out = await api.latest()
    assert out["stale"] is True and out["latest"]["Himawari_AHI_Air_Mass"] == "2026-09-26T14:20:00Z"
