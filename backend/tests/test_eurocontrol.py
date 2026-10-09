"""EUROCONTROL 欧洲机场每日运行量：CSV 解析、统计、本地优先/上游回退与失败语义。

全部用合成数据 + monkeypatch，不联网（真实文件 5–8 MB）。
"""

import httpx
import pytest

from app.services import eurocontrol as ec
from app.services import local_data

_HEADER = ("YEAR,MONTH_NUM,MONTH_MON,FLT_DATE,APT_ICAO,APT_NAME,STATE_NAME,"
           "FLT_DEP_1,FLT_ARR_1,FLT_TOT_1,FLT_DEP_IFR_2,FLT_ARR_IFR_2,FLT_TOT_IFR_2")


def csv_text(*rows: str) -> str:
    return "\n".join([_HEADER, *rows])


def record(date, icao, dep=0, arr=0, total=0, ifr=None, airport="A", state="S"):
    return {"date": date, "year": 2026, "month": 1, "icao": icao, "airport": airport,
            "state": state, "dep": dep, "arr": arr, "total": total,
            "ifr_dep": None, "ifr_arr": None, "ifr_total": ifr}


@pytest.fixture(autouse=True)
def _clear_cache():
    ec.reset_cache()
    yield
    ec.reset_cache()


# ── csv_url / available_years ─────────────────────────────────────────────────

def test_csv_url_for_valid_year():
    assert ec.csv_url(2026) == "https://www.eurocontrol.int/performance/data/download/csv/airport_traffic_2026.csv"


@pytest.mark.parametrize("year", [2015, 2027])
def test_csv_url_rejects_out_of_range(year):
    with pytest.raises(ValueError):
        ec.csv_url(year)


def test_available_years_descending_and_covers_bounds():
    years = ec.available_years()
    assert years == sorted(years, reverse=True)
    assert years[0] == 2026 and years[-1] == 2016
    assert 2016 in years and 2026 in years


def test_local_dataset_id_format():
    assert ec.local_dataset_id(2026) == "eurocontrol-airport-traffic-2026"


# ── parse_csv ─────────────────────────────────────────────────────────────────

def test_parse_csv_empty_ifr_is_none_and_zero_is_kept():
    text = csv_text(
        "2026,01,JAN,2026-01-01,LOWW,Vienna,Austria,279,255,534,,,",
        "2026,01,JAN,2026-01-01,EGLL,Heathrow,United Kingdom,0,0,0,0,0,0",
    )
    rows = ec.parse_csv(text)
    assert len(rows) == 2
    loww, egll = rows
    assert loww["ifr_dep"] is None and loww["ifr_arr"] is None and loww["ifr_total"] is None
    assert loww["dep"] == 279 and loww["total"] == 534
    assert egll["ifr_total"] == 0 and egll["total"] == 0
    assert isinstance(loww["year"], int) and isinstance(loww["month"], int)


def test_parse_csv_skips_rows_missing_date_or_icao():
    text = csv_text(
        "2026,01,JAN,,EGLL,Heathrow,UK,1,1,2,1,1,2",
        "2026,01,JAN,2026-01-02,,NoIcao,X,1,1,2,1,1,2",
        "2026,01,JAN,2026-01-03,LOWW,Vienna,Austria,1,1,2,1,1,2",
    )
    rows = ec.parse_csv(text)
    assert len(rows) == 1 and rows[0]["icao"] == "LOWW"


def test_parse_csv_non_numeric_value_is_none():
    text = csv_text("2026,01,JAN,2026-01-01,LOWW,Vienna,Austria,N/A,255,abc,279,254,533")
    row = ec.parse_csv(text)[0]
    assert row["dep"] is None and row["total"] is None
    assert row["arr"] == 255 and row["ifr_dep"] == 279


# ── summarize ─────────────────────────────────────────────────────────────────

def test_summarize_date_range_is_inclusive():
    rows = [record("2026-01-01", "AAAA", total=1),
            record("2026-01-02", "AAAA", total=2),
            record("2026-01-03", "AAAA", total=4)]
    s = ec.summarize(rows, start="2026-01-01", end="2026-01-02")
    assert s["rows"] == 2 and s["days"] == 2
    assert s["range"] == {"start": "2026-01-01", "end": "2026-01-02"}
    assert s["totals"]["total"] == 3


def test_summarize_counts_airports_with_ifr_and_note_matches_data():
    rows = [record("2026-01-01", "LOWW", total=10, ifr=10),
            record("2026-01-02", "LOWW", total=20, ifr=20),
            record("2026-01-01", "EGLL", total=30),
            record("2026-01-01", "EDDF", total=40)]
    s = ec.summarize(rows)
    assert s["airports_total"] == 3
    assert s["airports_with_ifr"] == 1
    assert "1" in s["ifr_note"] and "3" in s["ifr_note"]


def test_summarize_totals_ignore_none_but_count_real_zero():
    rows = [record("2026-01-01", "AAAA", dep=5, arr=None, total=5),
            record("2026-01-02", "AAAA", dep=0, arr=0, total=0)]
    s = ec.summarize(rows)
    assert s["totals"] == {"dep": 5, "arr": 0, "total": 5}


def test_summarize_daily_ascending_and_airports_sorted_then_by_icao():
    rows = [record("2026-01-02", "ZZZZ", total=5),
            record("2026-01-01", "AAAA", total=5),
            record("2026-01-01", "BBBB", total=9)]
    s = ec.summarize(rows)
    assert [d["date"] for d in s["daily"]] == ["2026-01-01", "2026-01-02"]
    assert [a["icao"] for a in s["airports"]] == ["BBBB", "AAAA", "ZZZZ"]


def test_summarize_top_limits_airports():
    rows = [record("2026-01-01", f"A{i:03d}", total=i) for i in range(5)]
    s = ec.summarize(rows, top=2)
    assert [a["icao"] for a in s["airports"]] == ["A004", "A003"]


def test_summarize_keeps_airports_without_ifr():
    rows = [record("2026-01-01", "LOWW", total=10, ifr=10),
            record("2026-01-01", "EGLL", total=5)]
    s = ec.summarize(rows)
    egll = next(a for a in s["airports"] if a["icao"] == "EGLL")
    assert egll["ifr_total"] is None and egll["total"] == 5


def test_summarize_airport_days_counts_distinct_dates():
    rows = [record("2026-01-01", "AAAA"), record("2026-01-02", "AAAA")]
    assert ec.summarize(rows)["airports"][0]["days"] == 2


def test_summarize_empty_input_does_not_crash():
    s = ec.summarize([])
    assert s["rows"] == 0 and s["days"] == 0 and s["range"] is None
    assert s["totals"] == {"dep": 0, "arr": 0, "total": 0}
    assert s["daily"] == [] and s["airports"] == []


# ── load_year ─────────────────────────────────────────────────────────────────

def test_load_year_reads_local_csv(monkeypatch, tmp_path):
    path = tmp_path / "2026.csv"
    path.write_text(csv_text(
        "2026,01,JAN,2026-01-01,LOWW,Vienna,Austria,279,255,534,279,254,533",
        "2026,01,JAN,2026-01-02,EGLL,Heathrow,UK,100,90,190,,,",
    ), encoding="utf-8")
    monkeypatch.setattr(local_data, "local_file_or_none", lambda _id: path)

    import asyncio
    rows, meta = asyncio.run(ec.load_year(2026))
    assert meta["source"] == "local" and meta["rows"] == 2
    assert meta["airports"] == 2 and meta["airports_with_ifr"] == 1
    assert meta["range"] == {"start": "2026-01-01", "end": "2026-01-02"}
    assert len(rows) == 2


def test_load_year_downloads_when_no_local(monkeypatch):
    monkeypatch.setattr(local_data, "local_file_or_none", lambda _id: None)
    body = csv_text("2026,01,JAN,2026-01-01,LOWW,Vienna,Austria,1,1,2,1,1,2")

    class _Resp:
        text = body

        def raise_for_status(self):
            pass

    class _Client:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *exc):
            return False

        async def get(self, url, headers=None):
            assert url == ec.csv_url(2026)
            assert headers and headers.get("User-Agent") == "GGIP/1.0"
            return _Resp()

    monkeypatch.setattr(ec.httpx, "AsyncClient", _Client)

    import asyncio
    rows, meta = asyncio.run(ec.load_year(2026))
    assert meta["source"] == "upstream" and meta["rows"] == 1
    assert rows[0]["icao"] == "LOWW"


def test_load_year_raises_when_local_missing_and_download_fails(monkeypatch):
    monkeypatch.setattr(local_data, "local_file_or_none", lambda _id: None)

    class _Boom:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *exc):
            return False

        async def get(self, *args, **kwargs):
            raise httpx.ConnectError("boom")

    monkeypatch.setattr(ec.httpx, "AsyncClient", _Boom)

    import asyncio
    with pytest.raises(RuntimeError):
        asyncio.run(ec.load_year(2026))


# ── IFR 口径警告（实测发现，防止被读成"占比"）────────────────────────────────

def test_summarize_carries_the_ifr_basis_caveat():
    """IFR 与总量不是子集关系——实测 LTFM 2026-01-01 的 IFR(1332) 就大于总量(1321)。"""
    csv_text = (
        "YEAR,MONTH_NUM,MONTH_MON,FLT_DATE,APT_ICAO,APT_NAME,STATE_NAME,"
        "FLT_DEP_1,FLT_ARR_1,FLT_TOT_1,FLT_DEP_IFR_2,FLT_ARR_IFR_2,FLT_TOT_IFR_2\n"
        "2026,1,JAN,2026-01-01,LTFM,Istanbul,Turkiye,666,655,1321,671,661,1332\n"
    )
    rows = ec.parse_csv(csv_text)
    out = ec.summarize(rows)

    assert "不构成子集关系" in out["ifr_basis_note"]
    # 两个数是各自独立的口径，不做减法也不做占比
    assert out["airports"][0]["total"] == 1321
    assert out["airports"][0]["ifr_total"] == 1332
    # 不得冒出任何"占比"字段
    assert not any(k in out for k in ("ifr_share", "ifr_ratio", "ifr_pct", "ifr_percent"))
