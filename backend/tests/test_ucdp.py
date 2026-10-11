"""UCDP GED 服务单元测试：字段清洗、检索/分面/汇总、zip 解析与本地优先加载。

全部用**合成 CSV + monkeypatch**，**不联网**。
"""

from __future__ import annotations

import csv
import io
import zipfile

import pytest

from app.services import local_data, ucdp

HEADER = [
    "id", "year", "type_of_violence", "conflict_name", "dyad_name", "side_a", "side_b",
    "country", "country_id", "region", "latitude", "longitude", "where_prec",
    "date_start", "date_end", "deaths_a", "deaths_b", "deaths_civilians", "deaths_unknown",
    "best", "high", "low", "event_clarity",
]


def _row(**kw) -> list[str]:
    values = {col: "" for col in HEADER}
    values.update({k: ("" if v is None else str(v)) for k, v in kw.items()})
    return [values[col] for col in HEADER]


def _csv(*rows: list[str]) -> str:
    buffer = io.StringIO()
    writer = csv.writer(buffer, lineterminator="\n")
    writer.writerow(HEADER)
    writer.writerows(rows)
    return buffer.getvalue()


def _zip_bytes(members) -> bytes:
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        for name, body in members:
            archive.writestr(name, body)
    return buffer.getvalue()


A = _row(id=1, year=2017, type_of_violence=1, conflict_name="Syrian Civil War",
         dyad_name="Gov vs Rebels", side_a="Gov", side_b="Rebels", country="Syria",
         country_id=652, region="Middle East", latitude=35.0, longitude=38.0, where_prec=1,
         date_start="2017-01-01", date_end="2017-01-02", deaths_a=10, deaths_b=20,
         deaths_civilians=5, deaths_unknown=0, best=100, high=150, low=50, event_clarity=1)
B = _row(id=2, year=2020, type_of_violence=3, conflict_name="One-sided", country="Syria",
         country_id=652, region="Middle East", latitude="", longitude="", where_prec=6,
         best=0, event_clarity=2)                     # best=0 合法；lat/lon 空；其余死亡空
C = _row(id=3, year=2015, type_of_violence=2, conflict_name="Non-state", country="Nigeria",
         country_id=566, region="Africa", latitude=9.0, longitude=8.0, where_prec=2,
         best=50, high=60, low=40)
D = _row(id=4, year="notayear", type_of_violence=1, country="Syria", best=999)   # 年份非法，跳过
E = _row(id=5, year=2017, type_of_violence=9, conflict_name="Other", country="Nigeria",
         country_id=566, region="Africa", latitude=6.0, longitude=3.0, where_prec=3, best="")
F = _row(id=6, year=2016, type_of_violence=1, conflict_name="Syrian Civil War", country="Syria",
         country_id=652, region="Middle East", latitude=36.0, longitude=37.0, where_prec=1,
         best=25)

CSV = _csv(A, B, C, D, E, F)
ITEMS = ucdp.parse_csv(CSV)
BY_ID = {r["id"]: r for r in ITEMS}


@pytest.fixture(autouse=True)
def _clear():
    ucdp.reset_cache()
    yield
    ucdp.reset_cache()


# ── parse_csv ────────────────────────────────────────────────────────────────

def test_parse_skips_unparseable_year():
    assert len(ITEMS) == 5
    assert "4" not in BY_ID


def test_type_label_mapping_and_fallback():
    assert BY_ID["1"]["type"] == "1"
    assert BY_ID["1"]["type_label"] == "国家间/国内武装冲突"
    assert BY_ID["3"]["type_label"] == "非国家武装冲突"
    assert BY_ID["2"]["type_label"] == "针对平民的单方面暴力"
    assert BY_ID["5"]["type"] == "9"
    assert BY_ID["5"]["type_label"] == "其他"


def test_deaths_int_or_none_never_zero_except_real_zero():
    a = BY_ID["1"]
    assert (a["deaths_a"], a["deaths_b"], a["deaths_civilians"], a["deaths_unknown"]) == (10, 20, 5, 0)
    assert (a["best"], a["high"], a["low"]) == (100, 150, 50)
    # 空串 → None，不写 0
    e = BY_ID["5"]
    assert e["best"] is None and e["deaths_a"] is None and e["high"] is None
    # 真实 0 保留
    assert BY_ID["2"]["best"] == 0
    # low/high 缺失也是 None，不是 0
    assert BY_ID["2"]["low"] is None and BY_ID["2"]["high"] is None


def test_lat_lon_empty_is_none_and_values_kept():
    assert BY_ID["1"]["lat"] == pytest.approx(35.0)
    assert BY_ID["1"]["lon"] == pytest.approx(38.0)
    assert BY_ID["2"]["lat"] is None and BY_ID["2"]["lon"] is None


def test_remaining_fields_cleaned():
    a = BY_ID["1"]
    assert (a["id"], a["year"], a["conflict_name"], a["dyad_name"]) == (
        "1", "2017", "Syrian Civil War", "Gov vs Rebels")
    assert a["country"] == "Syria" and a["country_id"] == "652"
    assert a["where_prec"] == 1 and a["event_clarity"] == 1
    assert a["date_start"] == "2017-01-01" and a["date_end"] == "2017-01-02"
    assert BY_ID["5"]["event_clarity"] is None     # 空串 → None


# ── search ───────────────────────────────────────────────────────────────────

def test_search_country_substring_case_insensitive():
    page, total = ucdp.search(ITEMS, country="SYR")
    assert total == 3
    assert [r["id"] for r in page] == ["1", "6", "2"]     # best 100 / 25 / 0


def test_search_year_and_type_exact():
    page, total = ucdp.search(ITEMS, year="2017")
    assert total == 2 and {r["id"] for r in page} == {"1", "5"}
    page, total = ucdp.search(ITEMS, year=2017)           # int 亦可
    assert total == 2
    page, total = ucdp.search(ITEMS, type_="1")
    assert total == 2
    assert [r["id"] for r in page] == ["1", "6"]


def test_search_combined_filters():
    page, total = ucdp.search(ITEMS, country="syria", type_="1", year="2016")
    assert total == 1 and page[0]["id"] == "6"


def test_search_sorts_best_desc_none_last():
    page, _ = ucdp.search(ITEMS)
    assert [r["best"] for r in page] == [100, 50, 25, 0, None]
    assert page[-1]["id"] == "5"                          # best=None 排最后


def test_search_pagination_total_and_disjoint():
    page, total = ucdp.search(ITEMS, limit=2, offset=0)
    assert total == 5 and [r["id"] for r in page] == ["1", "3"]
    page, total = ucdp.search(ITEMS, limit=2, offset=2)
    assert total == 5 and [r["id"] for r in page] == ["6", "2"]
    page, total = ucdp.search(ITEMS, limit=2, offset=4)
    assert total == 5 and [r["id"] for r in page] == ["5"]


# ── summary ──────────────────────────────────────────────────────────────────

def test_summary_totals_and_best_deaths():
    s = ucdp.summary(ITEMS)
    assert s["total_events"] == 5
    assert s["total_best_deaths"] == 175                  # 100+0+50+25，None 跳过
    assert s["year_range"] == {"start": 2015, "end": 2020}
    assert s["countries"] == 2
    assert s["note"] == ucdp.NOTE
    assert "25" in s["note"] and "1989" in s["note"]


def test_summary_by_type_buckets():
    by_type = {b["type"]: b for b in ucdp.summary(ITEMS)["by_type"]}
    assert by_type["1"] == {"type": "1", "label": "国家间/国内武装冲突", "events": 2, "deaths": 125}
    assert by_type["2"]["events"] == 1 and by_type["2"]["deaths"] == 50
    assert by_type["3"]["deaths"] == 0                    # best=0 聚合为 0
    assert by_type["9"]["deaths"] is None                 # 无 best → None
    order = [b["type"] for b in ucdp.summary(ITEMS)["by_type"]]
    assert order == ["1", "2", "3", "9"]                  # 事件数降序，同级按 type 升序


def test_summary_no_best_deaths_is_none():
    items = [r for r in ITEMS if r["best"] is None]
    assert ucdp.summary(items)["total_best_deaths"] is None


# ── facets ───────────────────────────────────────────────────────────────────

def test_facets_countries_sorted_by_events_desc():
    f = ucdp.facets(ITEMS)
    assert [c["country"] for c in f["countries"]] == ["Syria", "Nigeria"]
    by_name = {c["country"]: c for c in f["countries"]}
    assert by_name["Syria"] == {"country": "Syria", "country_id": "652", "events": 3}
    assert by_name["Nigeria"]["country_id"] == "566"
    assert by_name["Nigeria"]["events"] == 2


def test_facets_types_and_year_range():
    f = ucdp.facets(ITEMS)
    assert [t["type"] for t in f["types"]] == ["1", "2", "3", "9"]
    assert f["year_range"] == {"start": 2015, "end": 2020}


# ── read_zip_csv ─────────────────────────────────────────────────────────────

def test_read_zip_csv_picks_first_csv():
    data = _zip_bytes([("GEDEvent_v24_1.csv", CSV), ("readme.txt", b"ignore")])
    assert "Syrian Civil War" in ucdp.read_zip_csv(data)


# ── load ─────────────────────────────────────────────────────────────────────

def _zip_path(tmp_path):
    path = tmp_path / "ged241-csv.zip"
    path.write_bytes(_zip_bytes([("GEDEvent_v24_1.csv", CSV)]))
    return path


async def test_load_prefers_local_and_caches(tmp_path, monkeypatch):
    path = _zip_path(tmp_path)
    monkeypatch.setattr(local_data, "local_file_or_none", lambda _id: path)

    items, meta = await ucdp.load()
    assert meta["source"] == "local"
    assert meta["rows"] == len(items) == 5
    assert meta["countries"] == 2
    assert meta["year_range"] == {"start": 2015, "end": 2020}
    assert meta["attribution"] == ucdp.ATTRIBUTION

    items2, meta2 = await ucdp.load()
    assert items2 is items                       # 第二次命中缓存，不重新解析
    assert meta2 == meta


async def test_load_downloads_via_ensure_dataset_when_local_missing(tmp_path, monkeypatch):
    path = _zip_path(tmp_path)
    monkeypatch.setattr(local_data, "local_file_or_none", lambda _id: None)

    async def fake_ensure(_id):
        return path

    monkeypatch.setattr(local_data, "ensure_dataset", fake_ensure)
    items, meta = await ucdp.load()
    assert meta["source"] == "upstream"
    assert meta["rows"] == len(items) == 5


async def test_load_raises_when_no_local_and_download_fails(monkeypatch):
    monkeypatch.setattr(local_data, "local_file_or_none", lambda _id: None)

    async def boom(_id):
        raise RuntimeError("upstream down")

    monkeypatch.setattr(local_data, "ensure_dataset", boom)
    with pytest.raises(RuntimeError):
        await ucdp.load()
