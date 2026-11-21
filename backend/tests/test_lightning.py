"""闪电：Blitzortung 帧解码、解析、窗口统计、增量查询。"""
from __future__ import annotations

import json
import time

from app.services import lightning as lt


def _lzw_encode(s: str) -> str:
    """Blitzortung 帧的编码端（测试用）：标准 LZW，码值 <256 为字面字符。"""
    table = {chr(i): i for i in range(256)}
    nxt, w, out = 256, "", []
    for c in s:
        wc = w + c
        if wc in table:
            w = wc
        else:
            out.append(w if len(w) == 1 else chr(table[w]))
            table[wc] = nxt
            nxt += 1
            w = c
    if w:
        out.append(w if len(w) == 1 else chr(table[w]))
    return "".join(out)


def test_decode_roundtrip():
    msg = json.dumps({"time": 1795247806314401500, "lat": 25.1, "lon": -83.0, "sig": [{"sta": 1}] * 3, "mds": 9421})
    assert lt.decode_frame(_lzw_encode(msg)) == msg


def test_parse_strike_fields_and_rejects_bad():
    msg = json.dumps({"time": 1795247806314401500, "lat": 25.131765, "lon": -83.085713, "mds": 9421, "sig": [{}, {}]})
    assert lt.parse_strike(msg) == (1795247806314, 25.1318, -83.0857, 2, 9421)
    assert lt.parse_strike(json.dumps({"time": 1, "lat": 95, "lon": 0})) is None
    assert lt.parse_strike("not json") is None
    assert lt.parse_strike(json.dumps({"lat": 1, "lon": 1})) is None


def test_region_of():
    assert lt.region_of(48, 10) == "欧洲"
    assert lt.region_of(35, -100) == "北美"
    assert lt.region_of(-33, 150) == "大洋洲"
    assert lt.region_of(0, -140) == "海洋/其他"


def test_compute_stats_series_rate_and_hot_cells():
    now = 10_000_000_000
    s = []
    # 近 1 分钟内 6 次落在同一 1° 格；30 分钟前 3 次在别处
    for i in range(6):
        s.append((now - 5_000 * i, 30.2, 110.4, 8, 3000))
    for i in range(3):
        s.append((now - 30 * 60_000 - i, 50.5, 8.5, 6, 5000))
    s.append((now - 400 * 60_000, 0.0, 0.0, 5, 1))   # 窗口外
    r = lt.compute_stats(s, now, 60)
    assert r["total"] == 9
    assert sum(r["series"]) == 9 and len(r["series"]) == 60
    assert r["last_1min"] == 6
    assert r["hot_cells"][0]["count"] == 6 and r["hot_cells"][0]["recent"] == 6
    assert r["active_cells"] == 1
    assert {x["name"] for x in r["regions"]} == {"亚洲", "欧洲"}
    assert r["median_stations"] == 8.0


def test_strikes_incremental_and_bbox():
    svc = lt.LightningService()
    now = int(time.time() * 1000)
    svc.ingest((now - 2000, 10.0, 20.0, 5, 1))
    svc.ingest((now - 1000, 10.0, 179.5, 5, 1))
    rows, total = svc.strikes(None, 10)
    assert total == 2
    rows, _ = svc.strikes(now - 2000, 10)       # since 为严格大于
    assert [r[0] for r in rows] == [now - 1000]
    rows, _ = svc.strikes(None, 10, (170, 0, -170, 20))   # 跨日界线 bbox
    assert [r[2] for r in rows] == [179.5]
    rows, total = svc.strikes(None, 10, limit=1)
    assert total == 2 and rows[0][0] == now - 1000        # 超限时保留最新


def test_airport_impacts_distance_level_and_dateline():
    now = 1_000_000
    aps = [{"ident": "A", "lat": 40.0, "lon": 116.0}, {"ident": "B", "lat": 40.0, "lon": 120.0},
           {"ident": "C", "lat": 0.0, "lon": 179.9}]
    strikes = [[now - 1000, 40.03, 116.0, 5], [now - 3000, 40.2, 116.1, 5],   # A：约 3 km 与 23 km
               [now - 500, 0.0, -179.95, 5]]                                   # C：跨日界线约 11 km
    r = lt.airport_impacts(aps, strikes, 30, now)
    by = {x["ident"]: x for x in r}
    assert set(by) == {"A", "C"}                         # B 周边无闪电
    assert by["A"]["count"] == 2 and by["A"]["level"] == "overhead" and by["A"]["last_age_s"] == 1
    assert by["C"]["count"] == 1 and by["C"]["level"] == "near"
    assert r[0]["ident"] == "A"                          # 按最近距离升序


def test_lightning_impact_endpoint(monkeypatch):
    import json as _j, time as _t
    from fastapi.testclient import TestClient
    from app.api.v1 import aviation, places
    from app.main import create_app

    feats = [{"type": "Feature", "geometry": {"type": "Point", "coordinates": [116.0, 40.0]},
              "properties": {"ident": "ZBAA", "iata": "PEK", "name": "Beijing", "city": "Beijing", "country": "CN", "sched": True, "type": "large_airport"}},
             {"type": "Feature", "geometry": {"type": "Point", "coordinates": [10.0, 10.0]},
              "properties": {"ident": "XXXX", "name": "tiny", "sched": False, "type": "small_airport"}}]
    places._ap_cache["full"] = _j.dumps({"features": feats}).encode()
    places._ap_cache["ts"] = _t.time() + 12345

    async def ok():
        return None
    monkeypatch.setattr(places, "_ensure_airports", ok)
    svc = lt.lightning_service
    monkeypatch.setattr(svc, "touch", lambda: None)
    svc._strikes.clear()
    svc.ingest((int(_t.time() * 1000) - 2000, 40.05, 116.0, 6, 100))
    r = TestClient(create_app()).get("/api/v1/aviation/lightning-impact?radius_km=30&minutes=15")
    assert r.status_code == 200, r.text
    j = r.json()
    assert [a["ident"] for a in j["airports"]] == ["ZBAA"] and j["airports"][0]["level"] == "overhead"
    assert j["checked"] == 1
    svc._strikes.clear()
