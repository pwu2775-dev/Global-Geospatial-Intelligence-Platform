"""日球层空间天气：DONKI 归一化、连链、X 射线近似、太阳风合并、接口参数校验（离线）。"""
from __future__ import annotations

from datetime import datetime, timezone

import pytest

from app.services import heliosphere as h

UTC = timezone.utc

CME = {
    "activityID": "2024-05-08T05:36:00-CME-001", "catalog": "M2M_CATALOG", "startTime": "2024-05-08T05:36Z",
    "sourceLocation": "S17W02", "activeRegionNum": 13664,
    "linkedEvents": [{"activityID": "2024-05-08T04:37:00-FLR-001"}, {"activityID": "2024-05-10T16:36:00-IPS-001"}],
    "cmeAnalyses": [
        {"isMostAccurate": False, "latitude": -10, "longitude": 5, "halfAngle": 30, "speed": 700, "time21_5": "2024-05-08T10:00Z"},
        {"isMostAccurate": True, "latitude": -17.0, "longitude": 9.0, "halfAngle": 43.0, "speed": 870.0, "time21_5": "2024-05-08T09:10Z",
         "type": "C", "enlilList": [
            {"estimatedShockArrivalTime": "2024-05-10T12:14Z", "isEarthGB": False, "kp_90": 6, "kp_180": 8,
             "impactList": [{"location": "STEREO A", "arrivalTime": "2024-05-10T07:28Z", "isGlancingBlow": False, "isMinorImpact": False},
                            {"location": "Lucy", "arrivalTime": None}]},
            {"estimatedShockArrivalTime": "2024-05-11T00:00Z"}]},
    ],
}
FLR = {"flrID": "2024-05-08T04:37:00-FLR-001", "beginTime": "2024-05-08T04:37Z", "peakTime": "2024-05-08T05:09Z",
       "endTime": "2024-05-08T05:30Z", "classType": "X1.0", "sourceLocation": "S22W12",
       "linkedEvents": [{"activityID": "2024-05-08T05:36:00-CME-001"}]}
IPS = {"activityID": "2024-05-10T16:36:00-IPS-001", "eventTime": "2024-05-10T16:36Z", "location": "Earth", "catalog": "M2M_CATALOG"}
SEP = {"sepID": "2024-05-11T02:15:00-SEP-001", "eventTime": "2024-05-11T02:15Z", "linkedEvents": []}


def test_normalize_cme_picks_most_accurate_and_enlil():
    c = h.normalize_cme(CME)
    assert c["geometry"] == {"lat": -17.0, "lon": 9.0, "half_angle": 43.0, "speed": 870.0, "time21_5": "2024-05-08T09:10:00Z"}
    assert c["enlil"]["kp_max"] == 8
    locs = [(i["location"], i["arrival"]) for i in c["enlil"]["impacts"]]
    assert locs == [("Earth", "2024-05-10T12:14:00Z"), ("STEREO A", "2024-05-10T07:28:00Z")]   # 缺到达时间的 Lucy 丢弃；只取第一条模拟


def test_normalize_cme_without_geometry_is_kept_but_marked():
    row = {**CME, "cmeAnalyses": [{"isMostAccurate": True, "latitude": None, "longitude": 9, "halfAngle": 40, "speed": 500}]}
    c = h.normalize_cme(row)
    assert c is not None and c["geometry"] is None and c["enlil"] is None


def test_normalize_events_and_chains():
    out = h.normalize_events({"CME": [CME], "FLR": [FLR], "SEP": [SEP], "IPS": [IPS, {**IPS, "catalog": "WINSLOW_CATALOG", "activityID": "x"}]})
    ids = [e["id"] for e in out["events"]]
    assert "x" not in ids and len(ids) == 4
    assert ids[0] == FLR["flrID"]                              # 按时间排序
    chain = next(c for c in out["chains"] if FLR["flrID"] in c)
    assert chain == [FLR["flrID"], CME["activityID"], IPS["activityID"]]
    assert [SEP["sepID"]] in out["chains"]


def test_flare_class_flux():
    assert h.flare_class_flux("X1.0") == pytest.approx(1e-4)
    assert h.flare_class_flux("M2.5") == pytest.approx(2.5e-5)
    assert h.flare_class_flux("C") == pytest.approx(1e-6)
    assert h.flare_class_flux("bogus") is None and h.flare_class_flux(None) is None


def test_approx_xray_peaks_at_flare_peak_and_background_otherwise():
    fl = [h.normalize_flare(FLR)]
    at_peak = h.approx_xray(fl, datetime(2024, 5, 8, 5, 9, tzinfo=UTC))
    assert at_peak["flux"] == pytest.approx(1e-4) and at_peak["flare"] == FLR["flrID"] and at_peak["approx"]
    rising = h.approx_xray(fl, datetime(2024, 5, 8, 4, 53, tzinfo=UTC))["flux"]
    assert 1e-6 < rising < 1e-4
    assert h.approx_xray(fl, datetime(2024, 5, 8, 12, 0, tzinfo=UTC))["flux"] == h.BACKGROUND_FLUX


def test_parse_omni_hourly_and_merge():
    text = "<pre>YEAR DOY HR 1 2 3 4 5\n2024 131  0  -5.0  12.0  750.  83 -150\n2024 131  1 999.9 999.9 9999. 99 99999\n</pre>"
    omni = h.parse_omni_hourly(text)
    assert omni[0] == {"time": "2024-05-10T00:00:00Z", "bz": -5.0, "density": 12.0, "speed": 750.0, "kp": 8.3, "source": "OMNI2"}
    assert omni[1]["speed"] is None and omni[1]["kp"] is None and omni[1]["bz"] is None
    wind = [{"time_tag": "2024-05-10T01:10:00", "proton_speed": 600, "proton_density": 10, "active": True},
            {"time_tag": "2024-05-10T01:40:00", "proton_speed": 700, "proton_density": 20, "active": True}]
    kp = [{"time_tag": "2024-05-10T00:00:00", "Kp": 7.0}]
    mag = [{"time_tag": "2024-05-10T01:20:00", "bz_gsm": -20, "active": True}]
    rows = h.merge_conditions(omni, wind, kp, datetime(2024, 5, 10, 0, tzinfo=UTC), datetime(2024, 5, 10, 2, tzinfo=UTC), mag)
    assert [(r["density"], r["bz"], r["bz_source"]) for r in rows] == [(12.0, -5.0, "OMNI2"), (15.0, -20.0, "SWPC"), (None, None, None)]
    assert [(r["speed"], r["speed_source"]) for r in rows] == [(750.0, "OMNI2"), (650.0, "SWPC"), (None, None)]
    assert [(r["kp"], r["kp_source"]) for r in rows] == [(8.3, "OMNI2"), (7.0, "SWPC"), (7.0, "SWPC")]


def test_events_endpoint_rejects_long_span_and_returns_empty_before_2010():
    from fastapi.testclient import TestClient
    from app.main import create_app
    c = TestClient(create_app())
    r = c.get("/api/v1/space/solar-system/heliosphere/events?start=2024-01-01T00:00:00Z&end=2024-04-01T00:00:00Z")
    assert r.status_code == 400
    r = c.get("/api/v1/space/solar-system/heliosphere/events?start=2005-01-01T00:00:00Z&end=2005-01-20T00:00:00Z")
    assert r.status_code == 200 and r.json()["events"] == []


def test_events_endpoint_502_on_upstream_failure(monkeypatch):
    from fastapi.testclient import TestClient
    from app.main import create_app

    async def boom(*a, **k):
        raise RuntimeError("down")
    monkeypatch.setattr(h.solar, "fetch", boom)
    h._cache.clear()
    r = TestClient(create_app()).get("/api/v1/space/solar-system/heliosphere/events?start=2024-05-01T00:00:00Z&end=2024-05-20T00:00:00Z")
    assert r.status_code == 502 and "不代表" in r.json()["error"]
