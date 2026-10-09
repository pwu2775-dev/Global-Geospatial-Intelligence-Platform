"""UN/LOCODE 服务单元测试：坐标/功能码解析、CSV 解析、zip 读取、检索、统计与本地优先。"""

from __future__ import annotations

import csv
import io
import zipfile

import httpx
import pytest

from app.services import local_data, unlocode

PREFIX = "release/csv/UNLOCODE CodeListPart"


def _row(
    country,
    location,
    name,
    *,
    name_ascii=None,
    subdivision="",
    function="--3-----",
    status="",
    date="",
    iata="",
    coords="",
    remark="",
    change="",
):
    return [
        change,
        country,
        location,
        name,
        name if name_ascii is None else name_ascii,
        subdivision,
        function,
        status,
        date,
        iata,
        coords,
        remark,
    ]


def _csv_bytes(*rows):
    buffer = io.StringIO()
    writer = csv.writer(buffer, lineterminator="\n")
    for row in rows:
        writer.writerow(row)
    return buffer.getvalue().encode("utf-8")


def _zip_bytes(members):
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        for name, body in members:
            archive.writestr(name, body)
    return buffer.getvalue()


def _item(code, name, *, functions=(), iata="", country=None):
    return {
        "code": code,
        "country": country or code[:2],
        "location": code[2:],
        "name": name,
        "name_ascii": name,
        "subdivision": "",
        "function": "",
        "functions": list(functions),
        "status": "",
        "iata": iata,
        "date": "",
        "lat": None,
        "lon": None,
    }


SAMPLE = [
    _item("CNPEK", "Beijing Capital International", functions=["airport"], iata="PEK"),
    _item("USJFK", "New York John F Kennedy", functions=["airport"], iata="JFK"),
    _item("ADALV", "Andorra la Vella", functions=["road", "airport", "inland"]),
    _item("DEHAM", "Hamburg", functions=["port", "rail", "road"], iata="HAM"),
]


# ── parse_coords ────────────────────────────────────────────────────────────

def test_parse_coords_degrees_minutes():
    lat, lon = unlocode.parse_coords("4230N 00131E")
    assert abs(lat - 42.5) < 1e-3
    assert abs(lon - 1.5167) < 1e-3


@pytest.mark.parametrize(
    "text,expected_lat,expected_lon",
    [
        ("4230S 00131W", -42.5, -1.5167),
        ("0000N 00000E", 0.0, 0.0),
    ],
)
def test_parse_coords_hemispheres(text, expected_lat, expected_lon):
    lat, lon = unlocode.parse_coords(text)
    assert lat == pytest.approx(expected_lat, abs=1e-3)
    assert lon == pytest.approx(expected_lon, abs=1e-3)


def test_parse_coords_seconds_precision():
    lat, lon = unlocode.parse_coords("423015N 0013130E")
    assert lat == pytest.approx(42 + 30 / 60 + 15 / 3600, abs=1e-9)
    assert lon == pytest.approx(1 + 31 / 60 + 30 / 3600, abs=1e-9)


@pytest.mark.parametrize("text", ["", "   ", "not-a-coord", "?????", "1234"])
def test_parse_coords_unparseable_is_none(text):
    assert unlocode.parse_coords(text) == (None, None)


# ── parse_function ──────────────────────────────────────────────────────────

def test_parse_function_position_order():
    assert unlocode.parse_function("--34-6--") == ["road", "airport", "inland"]
    assert unlocode.parse_function("--3-----") == ["road"]
    assert unlocode.parse_function("1-------") == ["port"]


@pytest.mark.parametrize("code", ["", "--------"])
def test_parse_function_empty(code):
    assert unlocode.parse_function(code) == []


# ── parse_rows ──────────────────────────────────────────────────────────────

def test_parse_rows_skips_short_and_blank_keys():
    rows = [
        _row("AD", "ALV", "Andorra la Vella", function="--34-6--", status="AI",
             date="0601", coords="4230N 00131E"),
        ["", "AD", "ALV"],                    # 短行
        _row("", "XXX", "No Country"),        # 国家码空
        _row("AD", "", "No Location"),        # 地点码空
        _row("us", "nyc", "New York"),        # 小写需归一
    ]
    items = unlocode.parse_rows(rows)
    assert [item["code"] for item in items] == ["ADALV", "USNYC"]
    assert items[0]["functions"] == ["road", "airport", "inland"]
    assert items[0]["status"] == "AI"
    assert items[0]["date"] == "0601"
    assert items[0]["lat"] == pytest.approx(42.5, abs=1e-3)


def test_parse_rows_remark_with_comma_is_not_split():
    line = (
        ',AD,ALV,Andorra la Vella,Andorra la Vella,,--34-6--,AI,0601,,4230N 00131E,'
        '"and, with comma"\n'
    )
    tokens = next(csv.reader([line]))
    assert len(tokens) == 12
    assert len(line.split(",")) != 12     # 朴素按逗号切会切错

    items = unlocode.parse_rows([tokens])
    assert len(items) == 1
    assert items[0]["code"] == "ADALV"
    assert items[0]["name"] == "Andorra la Vella"


# ── read_zip ────────────────────────────────────────────────────────────────

def test_read_zip_reads_only_csv_parts_sorted_by_name():
    part1 = _csv_bytes(_row("AA", "AAA", "Alpha"), _row("AA", "AAB", "Beta"))
    part3 = _csv_bytes(_row("ZZ", "ZZZ", "Omega"))
    data = _zip_bytes([
        (PREFIX + "3.csv", part3),                              # 故意先写 Part3
        (PREFIX + "1.csv", part1),
        ("release/csv/SubdivisionCodes.csv", b"AD,04,Andorra\n"),
        ("release/unlocode.ttl", b"@prefix un: <http://example/> .\n"),
    ])
    items = unlocode.read_zip(data)
    assert [item["code"] for item in items] == ["AAAAA", "AAAAB", "ZZZZZ"]


# ── search ──────────────────────────────────────────────────────────────────

def test_search_code_exact_ranks_first():
    page, total = unlocode.search(SAMPLE, "cnpek")
    assert page[0]["code"] == "CNPEK"
    assert total == 1


def test_search_matches_name_substring():
    page, _ = unlocode.search(SAMPLE, "york")
    assert [item["code"] for item in page] == ["USJFK"]


def test_search_matches_code_prefix():
    page, _ = unlocode.search(SAMPLE, "de")
    assert page[0]["code"] == "DEHAM"


def test_search_filters_by_function():
    page, total = unlocode.search(SAMPLE, "", function="airport")
    assert total == 3
    assert all("airport" in item["functions"] for item in page)


def test_search_filters_by_country_is_case_insensitive():
    page, total = unlocode.search(SAMPLE, "", country="ad")
    assert total == 1
    assert page[0]["code"] == "ADALV"


def test_search_pagination_disjoint_and_complete():
    items = [_item(f"AA{index:03d}", f"Place {index}") for index in range(10)]
    seen: list[str] = []
    total = None
    for offset in (0, 3, 6, 9):
        page, total = unlocode.search(items, "", limit=3, offset=offset)
        seen.extend(item["code"] for item in page)
    assert total == 10
    assert len(seen) == 10
    assert len(set(seen)) == 10


# ── lookup ──────────────────────────────────────────────────────────────────

def test_lookup_hit_and_miss():
    assert unlocode.lookup(SAMPLE, "usjfk")["code"] == "USJFK"
    assert unlocode.lookup(SAMPLE, "  DEHAM ")["code"] == "DEHAM"
    assert unlocode.lookup(SAMPLE, "NOPE") is None
    assert unlocode.lookup(SAMPLE, "") is None


# ── stats ───────────────────────────────────────────────────────────────────

def test_stats_covers_all_function_keys():
    result = unlocode.stats(SAMPLE)
    assert result["count"] == 4
    assert result["countries"] == 4
    assert set(result["by_function"]) == set(unlocode.FUNCTION_ZH)
    assert result["by_function"]["port"] == 1
    assert result["by_function"]["rail"] == 1
    assert result["by_function"]["pipeline"] == 0
    assert all(value >= 0 for value in result["by_function"].values())


# ── entries ─────────────────────────────────────────────────────────────────

def _sample_zip_bytes():
    part1 = _csv_bytes(_row("AD", "ALV", "Andorra la Vella", function="--34-6--"))
    part2 = _csv_bytes(_row("CN", "PEK", "Beijing", function="---4----", iata="PEK"))
    return _zip_bytes([(PREFIX + "1.csv", part1), (PREFIX + "2.csv", part2)])


async def test_entries_prefers_local_file(tmp_path, monkeypatch):
    unlocode.reset_cache()
    path = tmp_path / "unlocode.zip"
    path.write_bytes(_sample_zip_bytes())
    monkeypatch.setattr(local_data, "local_file_or_none", lambda dataset_id: path)

    items, meta = await unlocode.entries()
    assert meta["source"] == "local"
    assert meta["count"] == 2
    assert [item["code"] for item in items] == ["ADALV", "CNPEK"]
    assert set(meta["by_function"]) == set(unlocode.FUNCTION_ZH)
    assert meta["countries"] == 2


async def test_entries_missing_local_and_failed_download_raises(monkeypatch):
    unlocode.reset_cache()
    monkeypatch.setattr(local_data, "local_file_or_none", lambda dataset_id: None)

    class _BoomClient:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def get(self, *args, **kwargs):
            raise httpx.ConnectError("boom")

    monkeypatch.setattr(unlocode.httpx, "AsyncClient", _BoomClient)
    with pytest.raises(RuntimeError):
        await unlocode.entries()
