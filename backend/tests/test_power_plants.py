"""WRI 全球电厂清单服务测试。

专项钉住：缺失不写 0、快照口径（estimated_generation_gwh 从 2017 起回调）、
``None`` 容量排最后且被 min_capacity 排除。全部用合成 CSV + monkeypatch，**不联网**。
"""

from __future__ import annotations

import pytest

from app.services import local_data, power_plants as pp

HEADER = [
    "country", "country_long", "name", "capacity_mw", "latitude", "longitude",
    "primary_fuel", "other_fuel1", "other_fuel2", "other_fuel3",
    "commissioning_year", "owner", "year_of_capacity_data",
    "estimated_generation_gwh_2013", "estimated_generation_gwh_2014",
    "estimated_generation_gwh_2015", "estimated_generation_gwh_2016",
    "estimated_generation_gwh_2017",
]


def _row(**kw) -> list[str]:
    values = {col: "" for col in HEADER}
    values.update({k: str(v) for k, v in kw.items() if v is not None})
    return [values[col] for col in HEADER]


def _csv(*rows: list[str]) -> str:
    import csv as _csvmod
    import io as _io
    buf = _io.StringIO()
    writer = _csvmod.writer(buf)
    writer.writerow(HEADER)
    writer.writerows(rows)
    return buf.getvalue()


CHINA_COAL = _row(country="CHN", country_long="China", name="Alpha", capacity_mw=1000,
                  latitude=30.0, longitude=120.0, primary_fuel="Coal",
                  other_fuel1="Gas", other_fuel3="Oil", commissioning_year=2000,
                  owner="AlphaCo", year_of_capacity_data=2019,
                  estimated_generation_gwh_2017=5000)
# empty capacity/lat/lon/commissioning_year/year_of_capacity_data，估计发电量也没有
CHINA_HYDRO_MISSING = _row(country="CHN", country_long="China", name="Beta",
                           capacity_mw="", latitude="", longitude="",
                           primary_fuel="Hydro", commissioning_year="",
                           year_of_capacity_data="", estimated_generation_gwh_2017="")
# 2017/2016 都没有，只有 2015 → 回调取 2015
USA_SOLAR = _row(country="USA", country_long="United States", name="Gamma",
                 capacity_mw=200, latitude=35.0, longitude=-110.0,
                 primary_fuel="Solar", year_of_capacity_data=2020,
                 estimated_generation_gwh_2015=300)
GER_WIND = _row(country="DEU", country_long="Germany", name="Delta", capacity_mw=50,
                latitude=50.0, longitude=8.0, primary_fuel="Wind",
                year_of_capacity_data="")
# 空燃料 → fuel_facets 归 Other；只有 2016 的估计发电量
NO_FUEL = _row(country="FRA", country_long="France", name="Epsilon", capacity_mw="",
               primary_fuel="", estimated_generation_gwh_2016=10)
# 空国 → countries 归 ??/未知；capacity_mw=0 是合法 0，必须保留
UNKNOWN_COUNTRY = _row(country="", country_long="", name="Zeta", capacity_mw=0,
                       primary_fuel="Coal", year_of_capacity_data=2021)

SAMPLE = _csv(CHINA_COAL, CHINA_HYDRO_MISSING, USA_SOLAR, GER_WIND, NO_FUEL, UNKNOWN_COUNTRY)

ITEMS = pp.parse_csv(SAMPLE)
BY_NAME = {r["name"]: r for r in ITEMS}


@pytest.fixture(autouse=True)
def _clear():
    pp.reset_cache()
    yield
    pp.reset_cache()


# ── parse_csv ────────────────────────────────────────────────────────────────

def test_missing_numbers_are_none_never_zero():
    beta = BY_NAME["Beta"]
    assert beta["capacity_mw"] is None
    assert beta["lat"] is None and beta["lon"] is None
    assert beta["commissioning_year"] is None
    assert beta["year_of_capacity_data"] is None
    assert beta["estimated_generation_gwh"] is None


def test_real_zero_is_kept():
    assert BY_NAME["Zeta"]["capacity_mw"] == 0.0


def test_other_fuels_only_non_empty():
    assert BY_NAME["Alpha"]["other_fuels"] == ["Gas", "Oil"]   # other_fuel2 空串被丢弃
    assert BY_NAME["Beta"]["other_fuels"] == []


def test_estimated_generation_falls_back_to_2013_and_none():
    assert BY_NAME["Alpha"]["estimated_generation_gwh"] == pytest.approx(5000)   # 2017
    assert BY_NAME["Gamma"]["estimated_generation_gwh"] == pytest.approx(300)    # 2015
    assert BY_NAME["Epsilon"]["estimated_generation_gwh"] == pytest.approx(10)   # 2016
    assert BY_NAME["Beta"]["estimated_generation_gwh"] is None


def test_country_is_upper_and_remaining_columns():
    alpha = BY_NAME["Alpha"]
    assert alpha["country"] == "CHN"
    assert alpha["country_long"] == "China"
    assert alpha["name"] == "Alpha"
    assert alpha["owner"] == "AlphaCo"
    assert alpha["commissioning_year"] == 2000
    assert alpha["year_of_capacity_data"] == 2019
    assert alpha["primary_fuel"] == "Coal"


# ── fuel_facets / countries ──────────────────────────────────────────────────

def test_fuel_facets_aggregates_and_empty_fuel_to_other():
    facets = {f["fuel"]: f for f in pp.fuel_facets(ITEMS)}
    assert facets["Coal"]["plants"] == 2                                # Alpha + Zeta
    assert facets["Coal"]["capacity_mw"] == pytest.approx(1000)         # 1000 + 0
    assert facets["Hydro"]["capacity_mw"] is None                       # 全缺失 → None
    assert facets["Other"]["plants"] == 1                               # Epsilon 空燃料
    assert facets["Other"]["label"] == "其他"
    assert facets["Hydro"]["label"] == "水电"
    assert [f["fuel"] for f in pp.fuel_facets(ITEMS)][0] == "Coal"      # 按 plants 降序


def test_countries_aggregates_and_unknown():
    by_code = {c["code"]: c for c in pp.countries(ITEMS)}
    assert by_code["CHN"]["plants"] == 2
    assert by_code["CHN"]["country"] == "China"
    assert by_code["CHN"]["capacity_mw"] == pytest.approx(1000)
    assert by_code["??"]["country"] == "未知"
    assert by_code["??"]["capacity_mw"] == pytest.approx(0)
    ordered = [c["code"] for c in pp.countries(ITEMS)]
    assert ordered == ["CHN", "USA", "DEU", "??", "FRA"]                # 无容量排最后


# ── browse ──────────────────────────────────────────────────────────────────

def test_browse_filters_by_country_code_and_name():
    by_code = [r["name"] for r in pp.browse(ITEMS, country="deu", limit=50)[0]]
    assert by_code == ["Delta"]
    by_name = [r["name"] for r in pp.browse(ITEMS, country="china", limit=50)[0]]
    assert set(by_name) == {"Alpha", "Beta"}


def test_browse_filters_by_fuel_min_capacity_and_q():
    assert [r["name"] for r in pp.browse(ITEMS, fuel="Solar", limit=50)[0]] == ["Gamma"]
    # min_capacity 排除 None 容量（Beta）与小容量（Delta/Zeta/Epsilon）
    got = [r["name"] for r in pp.browse(ITEMS, min_capacity=100, limit=50)[0]]
    assert got == ["Alpha", "Gamma"]
    # q：name 子串，大小写不敏感
    assert [r["name"] for r in pp.browse(ITEMS, q="GA", limit=50)[0]] == ["Gamma"]


def test_browse_sorts_capacity_desc_with_none_last():
    page, total = pp.browse(ITEMS, limit=50)
    assert total == 6
    capacities = [r["capacity_mw"] for r in page]
    # 0 是合法值排在最后 None 之前；全 None 的行按 name 升序（Beta 在 Epsilon 前）
    assert [r["name"] for r in page] == ["Alpha", "Gamma", "Delta", "Zeta", "Beta", "Epsilon"]
    assert capacities == [1000.0, 200.0, 50.0, 0.0, None, None]
    assert page[-1]["capacity_mw"] is None


def test_browse_pagination_total_is_unfiltered_count():
    page, total = pp.browse(ITEMS, limit=2, offset=0)
    assert total == 6 and [r["name"] for r in page] == ["Alpha", "Gamma"]
    page, total = pp.browse(ITEMS, limit=2, offset=4)
    assert total == 6 and [r["name"] for r in page] == ["Beta", "Epsilon"]
    page, total = pp.browse(ITEMS, country="CHN", limit=1, offset=1)
    assert total == 2 and [r["name"] for r in page] == ["Beta"]


# ── stats ───────────────────────────────────────────────────────────────────

def test_stats_counts_coords_and_year_range():
    s = pp.stats(ITEMS)
    assert s["rows"] == 6
    assert s["countries"] == 4                              # CHN/USA/DEU/FRA，空国不计
    assert s["total_capacity_mw"] == pytest.approx(1250)    # 1000+200+50+0
    assert s["with_coords"] == 3                            # Alpha/Gamma/Delta
    assert s["year_range"] == {"min": 2019, "max": 2021}    # 用 year_of_capacity_data


def test_stats_all_missing_years_gives_none():
    s = pp.stats([BY_NAME["Beta"], BY_NAME["Delta"]])
    assert s["year_range"] is None
    assert s["total_capacity_mw"] == pytest.approx(50)


# ── load ────────────────────────────────────────────────────────────────────

@pytest.mark.asyncio
async def test_load_prefers_local_file(monkeypatch, tmp_path):
    path = tmp_path / "global_power_plant_database.csv"
    path.write_text(SAMPLE, encoding="utf-8")
    monkeypatch.setattr(local_data, "local_file_or_none", lambda _id: path)

    async def boom(*_a, **_k):
        raise AssertionError("本地已有该数据集时不得再打上游")

    monkeypatch.setattr(pp, "_fetch_upstream", boom)
    items, meta = await pp.load()
    assert meta["source"] == "local"
    assert meta["rows"] == len(items) == 6
    assert meta["attribution"] == pp.ATTRIBUTION


@pytest.mark.asyncio
async def test_load_uses_upstream_when_no_local_copy(monkeypatch):
    monkeypatch.setattr(local_data, "local_file_or_none", lambda _id: None)

    async def fake_fetch():
        return SAMPLE

    monkeypatch.setattr(pp, "_fetch_upstream", fake_fetch)
    _items, meta = await pp.load()
    assert meta["source"] == "upstream"


@pytest.mark.asyncio
async def test_load_raises_when_no_local_and_upstream_fails(monkeypatch):
    monkeypatch.setattr(local_data, "local_file_or_none", lambda _id: None)

    async def boom():
        raise RuntimeError("upstream down")

    monkeypatch.setattr(pp, "_fetch_upstream", boom)
    with pytest.raises(RuntimeError):
        await pp.load()