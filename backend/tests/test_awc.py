"""AWC 航空气象服务单测：解析硬规则、缓存与降级。"""

from __future__ import annotations

import json
import time

import pytest

from app.services import awc

# 真实表头（44 列），故意保留 sky_cover / cloud_base_ft_agl 各重复 4 次的原始结构
HEADER = (
    "raw_text,station_id,observation_time,latitude,longitude,temp_c,dewpoint_c,"
    "wind_dir_degrees,wind_speed_kt,wind_gust_kt,visibility_statute_mi,altim_in_hg,"
    "sea_level_pressure_mb,corrected,auto,auto_station,maintenance_indicator_on,"
    "no_signal,lightning_sensor_off,freezing_rain_sensor_off,present_weather_sensor_off,"
    "wx_string,sky_cover,cloud_base_ft_agl,sky_cover,cloud_base_ft_agl,sky_cover,"
    "cloud_base_ft_agl,sky_cover,cloud_base_ft_agl,flight_category,"
    "three_hr_pressure_tendency_mb,maxT_c,minT_c,maxT24hr_c,minT24hr_c,precip_in,"
    "pcp3hr_in,pcp6hr_in,pcp24hr_in,snow_in,vert_vis_ft,metar_type,elevation_m"
)


def _row(raw, sid, obs, lat, lon, temp, dewp, wdir, wspd, gust, vis, altim, cat,
         metar_type, elev, clouds=(("FEW", "4000"),)):
    cells = [f'"{raw}"', sid, obs, lat, lon, temp, dewp, wdir, wspd, gust, vis, altim,
             "", "", "TRUE", "TRUE", "", "", "", "", "", ""]
    for cover, base in list(clouds) + [("", "")] * (4 - len(clouds)):
        cells += [cover, base]
    cells += [cat]
    assert len(cells) == 31, len(cells)
    cells += [""] * (44 - len(cells) - 2)
    cells += [metar_type, elev]
    assert len(cells) == 44, len(cells)
    return ",".join(cells)


def _csv(*rows: str) -> str:
    return HEADER + "\n" + "\n".join(rows) + "\n"


GOOD_CSV = _csv(_row("METAR VHHH 091600Z 10009KT 9999 FEW040 27/19 Q1016", "VHHH",
                     "2026-10-09T16:00:00.000Z", "22.309", "113.922", "27", "19",
                     "100", "9", "", "6+", "29.99", "VFR", "METAR", "9"))


# ── parse_metar_csv ──────────────────────────────────────────────────────────

def test_parses_header_with_duplicate_columns():
    idx = awc.parse_metar_csv(GOOD_CSV)
    s = idx["VHHH"]
    assert s["lat"] == pytest.approx(22.309)
    assert s["lon"] == pytest.approx(113.922)
    assert s["flight_category"] == "VFR"
    assert s["clouds"] == [{"cover": "FEW", "base_ft": 4000}]
    assert s["qnh_hpa"] == pytest.approx(1015.6, abs=0.2)
    assert s["wind_kt"] == 9 and s["wind_dir"] == 100
    assert s["visibility"] == "6+"


def test_literal_null_category_is_missing():
    text = _csv(_row("METAR XXXX 091600Z", "XXXX", "2026-10-09T16:00:00.000Z", "1.0", "2.0",
                     "10", "5", "", "", "", "", "", "null", "METAR", "0"))
    assert awc.parse_metar_csv(text)["XXXX"]["flight_category"] is None


def test_empty_category_is_missing():
    text = _csv(_row("METAR XXXX 091600Z", "XXXX", "2026-10-09T16:00:00.000Z", "1.0", "2.0",
                     "10", "5", "", "", "", "", "", "", "METAR", "0"))
    assert awc.parse_metar_csv(text)["XXXX"]["flight_category"] is None


def test_empty_numeric_stays_none_not_zero():
    text = _csv(_row("METAR YYYY 091600Z", "YYYY", "2026-10-09T16:00:00.000Z", "1.0", "2.0",
                     "", "", "", "", "", "", "", "VFR", "METAR", "0"))
    s = awc.parse_metar_csv(text)["YYYY"]
    assert s["temp_c"] is None and s["dewp_c"] is None
    assert s["wind_kt"] is None and s["wind_dir"] is None and s["visibility"] is None


def test_zero_values_are_preserved():
    text = _csv(_row("METAR ZZZZ 091600Z 00000KT", "ZZZZ", "2026-10-09T16:00:00.000Z",
                     "1.0", "2.0", "0", "0", "0", "0", "", "0", "", "VFR", "METAR", "0"))
    s = awc.parse_metar_csv(text)["ZZZZ"]
    assert s["temp_c"] == 0.0 and s["dewp_c"] == 0.0
    assert s["wind_kt"] == 0 and s["wind_dir"] == 0
    assert s["visibility"] == "0"


def test_station_without_coordinates_is_dropped():
    text = _csv(_row("METAR ZZZZ 091600Z", "ZZZZ", "2026-10-09T16:00:00.000Z", "", "",
                     "10", "5", "", "", "", "", "", "VFR", "METAR", "0"))
    assert "ZZZZ" not in awc.parse_metar_csv(text)


def test_multiple_cloud_layers_are_collected():
    text = _csv(_row("METAR VHHH 091600Z", "VHHH", "2026-10-09T16:00:00.000Z", "22.3", "113.9",
                     "27", "19", "100", "9", "", "6+", "", "VFR", "METAR", "9",
                     clouds=(("FEW", "2000"), ("SCT", "6000"), ("BKN", "12000"))))
    s = awc.parse_metar_csv(text)["VHHH"]
    assert s["clouds"] == [
        {"cover": "FEW", "base_ft": 2000},
        {"cover": "SCT", "base_ft": 6000},
        {"cover": "BKN", "base_ft": 12000},
    ]


# ── 快照缓存与降级 ───────────────────────────────────────────────────────────

@pytest.mark.asyncio
async def test_snapshot_failure_falls_back_to_stale(monkeypatch):
    awc.reset_cache()

    async def ok(url):
        return GOOD_CSV

    monkeypatch.setattr(awc, "_fetch_text", ok)
    stations, meta = await awc.metar_stations()
    assert meta["stale"] is False
    assert meta["count"] == 1
    assert "VHHH" in stations

    async def boom(url):
        raise RuntimeError("upstream down")

    monkeypatch.setattr(awc, "_fetch_text", boom)
    awc._metar_cache["ts"] = 0.0                      # 强制过期
    stations2, meta2 = await awc.metar_stations()
    assert meta2["stale"] is True
    assert "VHHH" in stations2


@pytest.mark.asyncio
async def test_snapshot_failure_without_cache_raises(monkeypatch):
    awc.reset_cache()

    async def boom(url):
        raise RuntimeError("upstream down")

    monkeypatch.setattr(awc, "_fetch_text", boom)
    with pytest.raises(RuntimeError):
        await awc.metar_stations()


@pytest.mark.asyncio
async def test_metar_for_reads_snapshot_without_upstream(monkeypatch):
    awc.reset_cache()

    async def ok(url):
        return GOOD_CSV

    monkeypatch.setattr(awc, "_fetch_text", ok)
    await awc.metar_stations()

    async def boom(url):
        raise AssertionError("metar_for must not hit upstream")

    monkeypatch.setattr(awc, "_fetch_text", boom)
    got = await awc.metar_for(["VHHH", "NOPE"])
    assert set(got) == {"VHHH"}


# ── SIGMET ──────────────────────────────────────────────────────────────────

CLOSED = [(105.55, -6.08), (105.53, -6.47), (105.03, -6.67), (104.80, -5.90), (105.55, -6.08)]
# 上游实测大量出现：合法 AREA 多边形但没重复首点（156 条里 30 条如此）。
# GeoJSON 环必须闭合，正确做法是自动补闭合点，而不是丢弃——丢掉就是少报在效危险区。
UNCLOSED = [(105.55, -6.08), (105.53, -6.47), (105.03, -6.67)]
# 闭合后只有 3 个位置，构不成 Polygon。
DEGENERATE = [(105.55, -6.08), (105.53, -6.47)]


def _sigmet(valid_to: int, ring) -> dict:
    return {
        "icaoId": "WIII", "firId": "WIIF", "firName": "WIIF JAKARTA", "seriesId": "05",
        "validTimeFrom": valid_to - 7200, "validTimeTo": valid_to,
        "hazard": "VA", "qualifier": "ERUPTION MT KRAKATAU",
        "base": 0, "top": 6000,
        "coords": [{"lon": lon, "lat": lat} for lon, lat in ring],
        "rawSigmet": "WVID20 WIII 091014",
    }


@pytest.mark.asyncio
async def test_sigmets_autoclose_rings_and_drop_unplottable(monkeypatch):
    awc.reset_cache()
    now = int(time.time())
    payload = json.dumps([
        _sigmet(now + 3600, CLOSED),         # 已闭合，原样保留
        _sigmet(now - 3600, CLOSED),         # 已过期，过滤
        _sigmet(now + 3600, UNCLOSED),       # 未闭合，自动闭合后保留
        _sigmet(now + 3600, DEGENERATE),     # 闭合后仍不足 4 个位置，无法落图
    ])

    async def fake(url):
        return payload

    monkeypatch.setattr(awc, "_fetch_text", fake)
    items, meta = await awc.sigmets()
    assert meta["expired"] == 1
    assert meta["auto_closed"] == 1
    assert meta["dropped"] == 1
    assert len(items) == 2
    assert all(it["ring"][0] == it["ring"][-1] for it in items)

    closed = next(it for it in items if len(it["ring"]) == 5)
    assert closed["hazard"] == "VA"
    assert closed["hazard_zh"] == "火山灰"
    assert closed["fir"] == "WIIF"

    autoclosed = next(it for it in items if len(it["ring"]) == 4)
    assert autoclosed["ring"][-1] == autoclosed["ring"][0]
    assert len(autoclosed["ring"][0]) == 2
    assert autoclosed["ring"][0][0] == pytest.approx(105.55)
    assert autoclosed["ring"][-1][1] == pytest.approx(-6.08)


@pytest.mark.asyncio
async def test_sigmet_ring_is_unwrapped_across_antimeridian(monkeypatch):
    """上游经度表示不统一（0..360 与 -180..180 混用），跨 180° 的环不能被画成横贯全球的长条。"""
    awc.reset_cache()
    now = int(time.time())
    # 0..360 表示：西经 177°56' 被报成 182.067，本身已连续
    east = [(167.6, 63.683), (174.733, 61.817), (182.067, 61.333),
            (169.05, 54.167), (158.867, 50.15), (167.6, 63.683)]
    # 同一块区域的 -180..180 表示：跨度会变成 350+，必须被展开回连续
    west = [(167.6, 63.683), (174.733, 61.817), (-177.933, 61.333),
            (169.05, 54.167), (158.867, 50.15), (167.6, 63.683)]

    async def fake_east(url):
        return json.dumps([_sigmet(now + 3600, east)])

    monkeypatch.setattr(awc, "_fetch_text", fake_east)
    items, _ = await awc.sigmets()
    lons = [p[0] for p in items[0]["ring"]]
    assert max(lons) - min(lons) < 40, lons

    awc.reset_cache()

    async def fake_west(url):
        return json.dumps([_sigmet(now + 3600, west)])

    monkeypatch.setattr(awc, "_fetch_text", fake_west)
    items2, _ = await awc.sigmets()
    lons2 = [p[0] for p in items2[0]["ring"]]
    assert max(lons2) - min(lons2) < 40, lons2
    assert max(lons2) > 180              # 负经度被整体 +360 展开


@pytest.mark.asyncio
async def test_sigmet_drops_impossible_latitude(monkeypatch):
    awc.reset_cache()
    now = int(time.time())
    ring = [(1.0, 10.0), (2.0, 10.0), (3.0, 95.0), (4.0, 10.0), (1.0, 10.0)]

    async def fake(url):
        return json.dumps([_sigmet(now + 3600, ring)])

    monkeypatch.setattr(awc, "_fetch_text", fake)
    items, _ = await awc.sigmets()
    assert len(items) == 1
    assert all(abs(p[1]) <= 90 for p in items[0]["ring"])


# ── 站点参考表（本地优先）────────────────────────────────────────────────────

STATIONS_XML = (
    '<?xml version="1.0" encoding="UTF-8"?>'
    '<response><data num_results="2">'
    "<Station><station_id>VHHH</station_id><wmo_id/><faa_id/>"
    "<latitude>22.3090</latitude><longitude>113.9220</longitude><elevation_m>9</elevation_m>"
    "<site>Hong Kong Intl</site><state>HK</state><country>HK</country><site_type/></Station>"
    "<Station><station_id>41001</station_id><wmo_id/><faa_id/>"
    "<latitude>34.5610</latitude><longitude>-72.6310</longitude>"
    "<site>Cape Hatteras 150E</site><site_type/></Station>"
    "</data></response>"
)


def test_parses_station_reference_xml():
    st = awc.parse_stations_xml(STATIONS_XML)
    assert set(st) == {"VHHH", "41001"}
    v = st["VHHH"]
    assert v["name"] == "Hong Kong Intl"
    assert v["country"] == "HK" and v["state"] == "HK"
    assert v["lat"] == pytest.approx(22.309) and v["lon"] == pytest.approx(113.922)
    assert v["elev_m"] == 9.0


def test_station_reference_does_not_fabricate_missing_fields():
    # 海浮标没有国家/州/海拔——必须是 None，不能编造
    b = awc.parse_stations_xml(STATIONS_XML)["41001"]
    assert b["country"] is None and b["state"] is None and b["elev_m"] is None
    assert b["name"] == "Cape Hatteras 150E"


def test_station_xml_garbage_is_empty_not_an_exception():
    assert awc.parse_stations_xml("not xml at all") == {}
    assert awc.parse_stations_xml("") == {}


@pytest.mark.asyncio
async def test_station_reference_prefers_local_file(monkeypatch, tmp_path):
    import gzip

    from app.services import local_data

    awc.reset_cache()
    path = tmp_path / "awc-stations.xml.gz"
    path.write_bytes(gzip.compress(STATIONS_XML.encode("utf-8")))
    monkeypatch.setattr(local_data, "local_file_or_none", lambda _id: path)

    async def boom(*_a, **_k):
        raise AssertionError("本地已有站点表时不得再打上游")

    monkeypatch.setattr(awc, "_fetch_text", boom)
    st = await awc.station_reference()
    assert set(st) == {"VHHH", "41001"}


@pytest.mark.asyncio
async def test_station_reference_falls_back_to_empty_on_failure(monkeypatch):
    from app.services import local_data

    awc.reset_cache()
    monkeypatch.setattr(local_data, "local_file_or_none", lambda _id: None)

    async def boom(*_a, **_k):
        raise RuntimeError("upstream down")

    monkeypatch.setattr(awc, "_fetch_text", boom)
    # 站名只是锦上添花，取不到要降级成空表，而不是把航空气象接口拖挂
    assert await awc.station_reference() == {}
