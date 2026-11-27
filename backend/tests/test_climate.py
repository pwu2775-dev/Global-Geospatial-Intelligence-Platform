"""全球气候服务与路由测试：全部使用手写夹具，不访问网络，不写真实 data/local。"""

from __future__ import annotations

import json

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api.v1 import climate as climate_api
from app.services import climate, local_data

# ---------------------------------------------------------------- 夹具文本

def _gml(rows: list[tuple[int, int, float, float]], with_trend: bool = True) -> str:
    head = "# 说明行\n# NOTE: x\n# \n"
    head += ("# year   month       decimal       average   average_unc         trend     trend_unc\n"
             if with_trend else "# year   month       decimal       average   average_unc\n")
    body = ""
    for y, m, avg, trend in rows:
        body += f"  {y}  {m:2d}  {y + (m - .5) / 12:.3f}  {avg:.2f}  0.10  " + (f"{trend:.2f}  0.06\n" if with_trend else "\n")
    return head + body


# 2015-06 -> 2025-06 CO2：手算参考 trend 差 = 427.2 - 401.0 = 26.2
CO2_ROWS = [(2015, 6, 402.0, 401.0), (2025, 5, 428.0, 426.0), (2025, 6, 427.5, 427.2)]

GISTEMP = """Land-Ocean: Global Means
Year,Jan,Feb,Mar,Apr,May,Jun,Jul,Aug,Sep,Oct,Nov,Dec,J-D,D-N,DJF,MAM,JJA,SON
2014,.1,.1,.1,.1,.1,.1,.1,.1,.1,.1,.1,.1,.90,.9,.9,.9,.9,.9
2015,.1,.1,.1,.1,.1,.1,.1,.1,.1,.1,.1,.1,1.00,1.0,1,1,1,1
2024,1,1,1,1,1,1,1,1,1,1,1,1,1.30,1.3,1,1,1,1
2025,1,1,1,1,1,1,1,1,1,1,1,1,1.25,1.2,1,1,1,1
2026,1.09,1.25,1.32,1.17,1.13,1.18,1.25,1.40,***,***,***,***,***,***,1.13,1.21,1.28,***
"""


def _json_years(spec: dict[str, list]) -> str:
    return json.dumps([{"name": k, "data": v} for k, v in spec.items()])


def _seaice() -> str:
    rows = ["Year, Month, Day,     Extent,    Missing, Source Data",
            "YYYY,    MM,  DD, 10^6 sq km, 10^6 sq km, Source data product web sites: http://x"]
    # 1981-2010 内两年同为 9 月 20 日：值 6.0 与 8.0 -> 均值 7.0
    for y, v in [(1985, 6.0), (1990, 8.0), (2025, 5.0), (2026, 4.7)]:
        rows.append(f"{y},    09,  20,      {v:.3f},      0.000,\"['/a.nc', '/b.nc']\"")
    return "\n".join(rows)


OWID = """country,year,iso_code,population,co2,co2_per_capita
World,2024,,8000000000,40000.0,5.0
Asia,2024,,4000000000,20000.0,5.0
China,2024,CHN,1400000000,12000.0,8.6
United States,2024,USA,340000000,5000.0,14.7
India,2024,IND,1400000000,3000.0,2.2
Kosovo,2024,OWID_KOS,1800000,,
World,2023,,7900000000,39000.0,4.9
China,2023,CHN,1400000000,11500.0,8.2
"""

OCEAN = json.dumps({"error": None, "result": {"2015": {"departure": 0.5}, "2025": {"departure": 0.9}}})


# ---------------------------------------------------------------- 解析

def test_gml_uses_trend_column_and_notes_it():
    pts, used, note = climate.parse_noaa_gml(_gml(CO2_ROWS))
    assert used == "trend" and "trend" in note
    assert pts[-1] == ("2025-06", 427.2)


def test_gml_falls_back_to_average_and_drops_missing():
    text = _gml(CO2_ROWS, with_trend=False) + "  2025   7  2025.542  -999.99  -9.99\n"
    pts, used, note = climate.parse_noaa_gml(text)
    assert used == "average" and "average" in note
    assert pts[-1] == ("2025-06", 427.5)  # -999.99 缺测被丢弃


def test_gistemp_skips_missing_annual():
    pts = climate.parse_gistemp(GISTEMP)
    assert pts[-1] == ("2025", 1.25)  # 2026 年 J-D 为 *** 被丢弃
    assert ("2026", 1.25) not in pts


def test_ocean_heat_and_daily_json_exclude_stat_entries():
    assert climate.parse_ocean_heat(OCEAN) == [("2015", 0.5), ("2025", 0.9)]
    text = _json_years({"2024": [1.0] * 366, "1991-2020": [9.0] * 366, "plus 2σ": [9.0] * 366})
    assert list(climate.parse_daily_json(text)) == [2024]


# ---------------------------------------------------------------- 闰年对齐

def test_leap_alignment_common_year_inserts_feb29_null():
    # 平年 JSON：365 个有效日值(值=序号)+末尾 null 补位
    data = [float(i) for i in range(365)] + [None]
    v = climate.align_year_values(2023, data)
    assert len(v) == 366
    assert v[58] == 58.0            # 2 月 28 日
    assert v[59] is None            # 平年 2 月 29 日槽位为空
    assert v[60] == 59.0            # 3 月 1 日 = 原第 60 天
    assert v[365] == 364.0          # 12 月 31 日


def test_leap_alignment_leap_year_kept_as_is():
    data = [float(i) for i in range(366)]
    v = climate.align_year_values(2024, data)
    assert v[59] == 59.0 and v[365] == 365.0


def test_slot_mapping_roundtrip():
    assert climate.slot_of(1, 1) == 0 and climate.slot_of(2, 29) == 59
    assert climate.slot_of(3, 1) == 60 and climate.slot_of(12, 31) == 365
    assert climate.slot_label(59) == (2, 29) and climate.slot_label(263) == (9, 20)


def test_seaice_aligned_to_slots_and_ignores_fake_feb29():
    text = _seaice() + "\n2023,    03,  01,      9.0,   0.0,x\n2023,    02,  29,      8.0,   0.0,x"
    years = climate.parse_seaice(text)
    assert years[2026][climate.slot_of(9, 20)] == 4.7
    assert years[2023][59] is None and years[2023][60] == 9.0


# ---------------------------------------------------------------- change_label

def test_monthly_change_ten_years_same_month():
    pts, _, _ = climate.parse_noaa_gml(_gml(CO2_ROWS))
    assert climate.monthly_change(pts, "ppm") == "较 10 年前同月 +26.2 ppm"


def test_monthly_change_none_without_ten_year_baseline():
    assert climate.monthly_change([("2025-06", 1.0)], "ppm") is None


def test_gistemp_change_label_and_latest():
    d = climate.build_indicator("gistemp", GISTEMP, "t")
    assert d["latest_value"] == 1.25 and d["latest_label"] == "2025"
    assert d["change_label"] == "较 10 年前 +0.25 ℃"  # 1.25 - 1.00


def test_build_indicator_adds_structured_note_and_change_fields():
    co2 = climate.build_indicator("co2", _gml(CO2_ROWS), "t")
    assert co2["note_id"] == "noaaTrend" and co2["note_params"] == {}
    assert co2["change_id"] == "monthly10y"
    assert co2["change_params"]["value"] == pytest.approx(26.2)
    assert co2["change_params"]["unit"] == "ppm" and co2["change_params"]["digits"] == 1
    assert co2["change_label"] == "较 10 年前同月 +26.2 ppm"

    gistemp = climate.build_indicator("gistemp", GISTEMP, "t")
    assert gistemp["note_id"] == "gistempAnomalyAnnual"
    assert gistemp["change_id"] == "annual10y"
    assert gistemp["change_params"]["value"] == pytest.approx(0.25)
    assert gistemp["change_params"]["unit"] == "℃" and gistemp["change_params"]["digits"] == 2

    seaice = climate.build_indicator("seaice", _seaice(), "t")
    assert seaice["change_id"] == "dailySameDay"
    assert seaice["change_params"]["value"] == pytest.approx(-2.3)
    assert seaice["change_params"]["unit"] == "百万 km²" and seaice["change_params"]["digits"] == 2
    assert seaice["change_params"]["baseStart"] == 1981 and seaice["change_params"]["baseEnd"] == 2010


def test_build_series_adds_structured_note_fields():
    co2 = climate.build_series("co2", _gml(CO2_ROWS), "t")
    assert co2["note_id"] == "noaaTrend" and co2["note_params"] == {}
    gistemp = climate.build_series("gistemp", GISTEMP, "t")
    assert gistemp["note_id"] == "gistempAnomalySeries"
    seaice = climate.build_series("seaice", _seaice(), "t")
    assert seaice["note_id"] == "dailySlotAlignment"
    assert seaice["note_params"] == {"slots": climate.SLOTS, "leap_index": 59}


def test_seaice_change_vs_1981_2010_same_day_mean():
    d = climate.build_indicator("seaice", _seaice(), "t")
    assert d["latest_label"] == "2026-09-20" and d["latest_value"] == 4.7
    # 均值 (6+8)/2 = 7.0；4.7-7.0 = -2.3
    assert d["change_label"] == "较 1981–2010 同日均值 -2.30 百万 km²"


def test_era5_change_vs_1991_2020_mean():
    a = [10.0] * 365 + [None]
    b = [12.0] * 365 + [None]
    c = [15.0] * 365 + [None]
    text = _json_years({"1995": a, "1999": b, "2025": c})
    d = climate.build_indicator("era5_t2", text, "t")
    assert d["latest_label"] == "2025-12-31"
    assert d["change_label"] == "较 1991–2020 同日均值 +4.00 ℃"  # 15 - 11


def test_ghg_indicator_has_spark_limit_and_group():
    rows = [(1990 + i // 12, i % 12 + 1, 350.0 + i * 0.1, 350.0 + i * 0.1) for i in range(400)]
    d = climate.build_indicator("co2", _gml(rows), "t")
    assert d["group"] == "ghg" and 0 < len(d["spark"]) <= 60 and d["spark"][-1] == d["latest_value"]


def test_downsample_keeps_last_and_limit():
    out = climate.downsample(list(range(1000)))
    assert len(out) == 60 and out[-1] == 999 and out[0] == 0


# ---------------------------------------------------------------- OWID

def test_owid_top_excludes_aggregates_and_missing():
    year, items, world = climate.parse_owid_top(OWID, 2024, 15)
    assert year == 2024 and world == 40000.0
    assert [i["iso_code"] for i in items] == ["CHN", "USA", "IND"]  # World/Asia/无 co2 的 Kosovo 均不在


def test_owid_world_series_uses_country_world():
    assert climate.parse_owid_world(OWID) == [("2023", 39000.0), ("2024", 40000.0)]
    d = climate.build_indicator("owid_emissions", OWID, "t")
    assert d["latest_value"] == 40000.0 and d["change_label"] is None  # 无 2014 年基线


# ---------------------------------------------------------------- 空气质量

@pytest.mark.parametrize("aqi,level", [(0, "优"), (50, "优"), (51, "中等"), (100, "中等"), (101, "对敏感人群不健康"),
                                        (150, "对敏感人群不健康"), (151, "不健康"), (200, "不健康"),
                                        (201, "非常不健康"), (300, "非常不健康"), (301, "有害"), (480, "有害")])
def test_aqi_bands(aqi, level):
    assert climate.aqi_level(aqi)[0] == level


def test_aqi_none_is_unknown_not_zero():
    assert climate.aqi_level(None)[0] == "暂无"


def test_city_list_is_40_unique_and_in_range():
    assert len(climate.CITIES) == 40
    assert len({c[0] for c in climate.CITIES}) == 40
    for _, zh, country, lat, lon in climate.CITIES:
        assert zh and country and -90 <= lat <= 90 and -180 <= lon <= 180
    names = {c[1] for c in climate.CITIES}
    assert {"北京", "香港", "新加坡", "多伦多", "波哥大"} <= names


def _aq_payload(n=40, null_index=None):
    rows = []
    for i in range(n):
        cur = {"time": "2026-09-21T14:00", "pm2_5": 10.0 + i, "us_aqi": 20 + i * 5}
        if i == null_index:
            cur = {"time": "2026-09-21T14:00", "pm2_5": None, "us_aqi": None}
        rows.append({"current": cur})
    return rows


def test_build_air_quality_preserves_nulls():
    cities = climate.build_air_quality(_aq_payload(null_index=3))
    assert len(cities) == 40
    assert cities[3]["us_aqi"] is None and cities[3]["level"] == "暂无"
    assert cities[0]["level"] == "优" and cities[0]["color"] == "#00e400"


def test_build_air_quality_rejects_wrong_count():
    with pytest.raises(ValueError):
        climate.build_air_quality(_aq_payload(n=39))


# ---------------------------------------------------------------- 路由(上游全部 mock)

@pytest.fixture
def client(tmp_path, monkeypatch):
    files = {
        "co2": ("co2.txt", _gml(CO2_ROWS)), "ch4": ("ch4.txt", _gml(CO2_ROWS)), "n2o": ("n2o.txt", _gml(CO2_ROWS)),
        "gistemp": ("gistemp.csv", GISTEMP),
        "era5_t2": ("era5.json", _json_years({"2024": [1.0] * 366})),
        "oisst": ("oisst.json", _json_years({"2024": [1.0] * 366})),
        "seaice": ("seaice.csv", _seaice()), "ocean_heat": ("oh.json", OCEAN), "owid_co2": ("owid.csv", OWID),
    }
    for _, (name, text) in files.items():
        (tmp_path / name).write_text(text, encoding="utf-8")

    async def fake_ensure(dataset_id):
        if dataset_id == "seaice" and getattr(fake_ensure, "fail_seaice", False):
            raise RuntimeError("下载失败: seaice")
        return tmp_path / files[dataset_id][0]

    monkeypatch.setattr(local_data, "ensure_dataset", fake_ensure)
    monkeypatch.setattr(local_data, "read_meta", lambda _id: None)
    climate._cache.clear()
    climate._aq_cache.update(at=0.0, data=None)
    app = FastAPI()
    app.include_router(climate_api.router)
    c = TestClient(app)
    c.fake_ensure = fake_ensure  # type: ignore[attr-defined]
    return c


def test_overview_all_available_and_gaps(client):
    body = client.get("/climate/overview").json()
    ids = [i["id"] for i in body["indicators"]]
    assert ids == climate.INDICATOR_IDS and len(ids) == 9
    assert all(i["available"] for i in body["indicators"])
    assert body["gaps"][0]["id"] == "sea_level"
    assert body["gaps"][0]["reason"] == "尚未找到可直接读取的可靠公开数据文件，暂不提供"
    assert body["gaps"][0]["reason_id"] == "seaLevelUnavailable"
    assert all(i["id"] != "sea_level" for i in body["indicators"])  # 不编造数值


def test_overview_degrades_when_one_dataset_fails(client):
    client.fake_ensure.fail_seaice = True
    r = client.get("/climate/overview")
    assert r.status_code == 200
    sea = next(i for i in r.json()["indicators"] if i["id"] == "seaice")
    assert sea["available"] is False and "seaice" in sea["note"] and sea["latest_value"] is None
    assert sum(i["available"] for i in r.json()["indicators"]) == 8


def test_series_monthly_and_daily_and_errors(client):
    m = client.get("/climate/series/co2").json()
    assert m["kind"] == "monthly" and m["points"][-1] == {"t": "2025-06", "v": 427.2}
    d = client.get("/climate/series/era5_t2").json()
    assert d["kind"] == "daily_by_year" and len(d["years"][0]["values"]) == 366
    assert client.get("/climate/series/nope").status_code == 404
    client.fake_ensure.fail_seaice = True
    assert client.get("/climate/series/seaice").status_code == 502


def test_emissions_top_route(client):
    body = client.get("/climate/emissions/top?year=2024&limit=2").json()
    assert body["year"] == 2024 and [i["iso_code"] for i in body["items"]] == ["CHN", "USA"]
    assert body["items"][0]["share_pct"] == pytest.approx(30.0)


def test_air_quality_route_ok_cached_and_502(client, monkeypatch):
    calls = {"n": 0}

    async def ok():
        calls["n"] += 1
        return _aq_payload()

    monkeypatch.setattr(climate, "_request_air_quality", ok)
    body = client.get("/climate/air-quality").json()
    assert len(body["cities"]) == 40 and body["source"]
    client.get("/climate/air-quality")
    assert calls["n"] == 1  # 30 分钟内命中缓存

    climate._aq_cache.update(at=0.0, data=None)

    async def bad():
        raise RuntimeError("boom")

    monkeypatch.setattr(climate, "_request_air_quality", bad)
    assert client.get("/climate/air-quality").status_code == 502
