"""OWID 全球能源数据集服务测试。

三个真实陷阱各有一组测试钉住：聚合实体不能当国家、各国最新年份不一致时不能假设"全球最新年"、
缺失不能写成 0。全部用合成 CSV，不联网。
"""

from __future__ import annotations

import httpx
import pytest

from app.services import local_data, owid_energy as oe

MIX_SUFFIXES = ("consumption", "electricity", "share_energy", "share_elec", "per_capita")
FUELS = ("coal", "oil", "gas", "nuclear", "hydro", "wind", "solar", "biofuel", "other_renewables")

BASE_COLS = ["country", "year", "iso_code", "population", "gdp", "primary_energy_consumption",
             "electricity_generation", "electricity_demand", "energy_per_capita",
             "energy_per_gdp", "carbon_intensity_elec"]
# 这三个聚合前缀不属于 FUELS，必须被排除在 mix 之外
AGG_COLS = [f"{p}_{s}" for p in ("fossil", "renewables", "low_carbon") for s in MIX_SUFFIXES]


def _header() -> list[str]:
    return BASE_COLS + [f"{f}_{s}" for f in FUELS for s in MIX_SUFFIXES] + AGG_COLS


def _row(**kw) -> list[str]:
    """按表头顺序产出一行；未指定的列填空串（代表"缺失"）。"""
    values = {c: "" for c in _header()}
    values.update({k: str(v) for k, v in kw.items() if v is not None})
    for k, v in kw.items():
        if v is None:
            values[k] = ""
    return [values[c] for c in _header()]


def _csv(*rows: list[str]) -> str:
    import csv as _csvmod
    import io as _io
    buf = _io.StringIO()
    writer = _csvmod.writer(buf)
    writer.writerow(_header())
    writer.writerows(rows)
    return buf.getvalue()


CHINA_2024 = _row(country="China", year=2024, iso_code="CHN", population=1419321273,
                  primary_energy_consumption=48987.102, coal_share_energy=52.807,
                  gas_share_energy=8.961, solar_share_energy=4.221, coal_consumption=60000,
                  coal_electricity=55000, coal_share_elec=60.0, coal_per_capita=42000,
                  fossil_share_energy=70.0)
CHINA_2023 = _row(country="China", year=2023, iso_code="CHN",
                  primary_energy_consumption=47072.012, coal_share_energy=54.028,
                  solar_share_energy=3.057)
# 中国在 2022 年没有一次能源值——用来验证"不补 0、也不回退年份"
CHINA_2022 = _row(country="China", year=2022, iso_code="CHN", coal_share_energy=55.309)
# 美国 2024 有行但**没有一次能源值**，只有 2021 有值：
# 用来验证"取最新一个有值的年份"，而不是简单取最新年份
USA_2024 = _row(country="United States", year=2024, iso_code="USA",
                gas_share_energy=30.0)
USA_2021 = _row(country="United States", year=2021, iso_code="USA",
                primary_energy_consumption=25000.0)
IND_2024 = _row(country="India", year=2024, iso_code="IND",
                primary_energy_consumption=11336.057, coal_share_energy=45.0)
# 聚合实体：iso_code 为空 / 非三位字母
WORLD = _row(country="World", year=2024, iso_code="", primary_energy_consumption=999999.0)
EU27 = _row(country="European Union (27)", year=2024, iso_code="EU27",
            primary_energy_consumption=50000.0)
# 有国家名、但没有一次能源值
NOPRIMARY = _row(country="Nowhere", year=2024, iso_code="NWR")
# 年份无法解析 → 应被跳过
BADYEAR = _row(country="China", year="", iso_code="CHN", primary_energy_consumption=1.0)

SAMPLE = _csv(CHINA_2024, CHINA_2023, CHINA_2022, USA_2024, USA_2021, IND_2024,
              WORLD, EU27, NOPRIMARY, BADYEAR)


# ── is_country ──────────────────────────────────────────────────────────────

def test_is_country_accepts_only_three_letter_iso():
    for code in ("CHN", "chn", " USA "):
        assert oe.is_country(code) is True
    for code in (None, "", "World", "EU27", "OWID_KOS", "CH", "CHNX", "12A"):
        assert oe.is_country(code) is False


# ── parse_csv ───────────────────────────────────────────────────────────────

def test_missing_values_are_none_never_zero():
    rows = oe.parse_csv(SAMPLE)
    china2022 = next(r for r in rows if r["iso"] == "CHN" and r["year"] == 2022)
    # 该年没有一次能源值 —— 必须是 None，不能写 0
    assert china2022["primary_energy"] is None
    assert china2022["population"] is None
    assert china2022["mix"]["coal"]["consumption"] is None


def test_literal_null_is_treated_as_missing_but_real_zero_is_kept():
    text = _csv(_row(country="Zero", year=2024, iso_code="ZRO",
                     primary_energy_consumption=0, coal_share_energy="null"))
    row = oe.parse_csv(text)[0]
    assert row["primary_energy"] == 0.0          # 真的 0 要保留
    assert row["mix"]["coal"]["share_energy"] is None   # 字面量 null 是缺失


def test_aggregate_entities_are_kept_but_flagged_not_country():
    rows = {r["country"]: r for r in oe.parse_csv(SAMPLE)}
    assert rows["World"]["is_country"] is False
    assert rows["European Union (27)"]["is_country"] is False
    assert rows["China"]["is_country"] is True


def test_row_with_unparseable_year_is_skipped():
    rows = oe.parse_csv(SAMPLE)
    assert all(isinstance(r["year"], int) for r in rows)
    assert len(rows) == len(SAMPLE.strip().splitlines()) - 1 - 1   # 减表头、减 BADYEAR


def test_mix_covers_all_nine_fuels_and_excludes_aggregate_prefixes():
    row = oe.parse_csv(SAMPLE)[0]
    assert set(row["mix"]) == set(FUELS)
    # 聚合前缀不能混进 mix
    assert "fossil" not in row["mix"] and "renewables" not in row["mix"]
    assert "low_carbon" not in row["mix"]
    # 每种燃料的字段键齐全（缺的值为 None 而不是没有键）
    assert set(row["mix"]["biofuel"]) == set(MIX_SUFFIXES)


# ── countries ───────────────────────────────────────────────────────────────

def test_countries_excludes_aggregates_and_sorts_by_latest_primary_energy():
    rows = oe.countries(oe.parse_csv(SAMPLE))
    isos = [r["iso"] for r in rows]
    assert "EU27" not in isos and "" not in isos
    # CHN(48987) > IND(11336) > USA(25000 @2021)  —— USA 用 2021 而不是 2024（2024 无值）
    assert isos[:3] == ["CHN", "USA", "IND"]
    usa = next(r for r in rows if r["iso"] == "USA")
    assert usa["latest_year"] == 2021
    # 没有一次能源值的国家排最后
    assert isos[-1] == "NWR"


# ── country_series ──────────────────────────────────────────────────────────

def test_country_series_is_ascending_and_range_is_closed():
    series = oe.country_series(oe.parse_csv(SAMPLE), "CHN", start=2022, end=2024)
    assert [y["year"] for y in series["years"]] == [2022, 2023, 2024]
    assert series["range"] == {"start": 2022, "end": 2024}


def test_country_series_closed_interval_includes_boundaries():
    items = oe.parse_csv(SAMPLE)
    assert [y["year"] for y in oe.country_series(items, "CHN", start=2023, end=2023)["years"]] == [2023]
    assert [y["year"] for y in oe.country_series(items, "CHN", start=2023)["years"]] == [2023, 2024]
    assert [y["year"] for y in oe.country_series(items, "CHN", end=2023)["years"]] == [2022, 2023]


def test_country_series_unknown_iso_is_none():
    assert oe.country_series(oe.parse_csv(SAMPLE), "ZZZ") is None
    assert oe.country_series(oe.parse_csv(SAMPLE), "") is None


def test_country_series_does_not_zero_fill_a_missing_year():
    series = oe.country_series(oe.parse_csv(SAMPLE), "CHN")
    y2022 = next(y for y in series["years"] if y["year"] == 2022)
    assert y2022["primary_energy"] is None      # 不是 0


# ── compare ─────────────────────────────────────────────────────────────────

def test_compare_uses_only_the_requested_year_and_never_falls_back():
    items = oe.parse_csv(SAMPLE)
    # 2024 有值
    assert oe.compare(items, ["CHN"], 2024, "primary_energy")[0]["value"] == pytest.approx(48987.102)
    # 2022 没值 → None，**不能**回退到 2023/2024
    assert oe.compare(items, ["CHN"], 2022, "primary_energy")[0]["value"] is None
    # 完全没有的年份也一样
    assert oe.compare(items, ["CHN"], 1800, "primary_energy")[0]["value"] is None


def test_compare_unknown_metric_raises():
    with pytest.raises(ValueError):
        oe.compare(oe.parse_csv(SAMPLE), ["CHN"], 2024, "nope")


def test_compare_mix_share_is_the_sum_of_fuel_energy_shares():
    items = oe.parse_csv(SAMPLE)
    row = oe.compare(items, ["CHN"], 2024, "mix_share")[0]
    assert row["value"] == pytest.approx(52.807 + 8.961 + 4.221)


# ── by_year ─────────────────────────────────────────────────────────────────

def test_by_year_sorts_desc_and_applies_limit():
    rows = oe.by_year(oe.parse_csv(SAMPLE), 2024, limit=2)
    assert [r["iso"] for r in rows] == ["CHN", "IND"]
    assert all(r["value"] is not None for r in rows)


def test_by_year_excludes_aggregates_and_missing_values():
    rows = oe.by_year(oe.parse_csv(SAMPLE), 2024, limit=50)
    isos = {r["iso"] for r in rows}
    assert "EU27" not in isos          # 聚合实体
    assert "NWR" not in isos           # 该年无值


# ── load ────────────────────────────────────────────────────────────────────

@pytest.mark.asyncio
async def test_load_prefers_local_file(monkeypatch, tmp_path):
    oe.reset_cache()
    path = tmp_path / "owid-energy-data.csv"
    path.write_text(SAMPLE, encoding="utf-8")
    monkeypatch.setattr(local_data, "local_file_or_none", lambda _id: path)

    async def boom(*_a, **_k):
        raise AssertionError("本地已有该数据集时不得再打上游")

    monkeypatch.setattr(oe, "_fetch_upstream", boom)

    items, meta = await oe.load()
    assert meta["source"] == "local"
    assert meta["rows"] == len(items)
    assert meta["aggregates"] == sum(1 for r in items if not r["is_country"])
    assert meta["year_range"] == {"start": 2021, "end": 2024}
    assert meta["countries_distinct"] == 4      # CHN / USA / IND / NWR


@pytest.mark.asyncio
async def test_load_uses_upstream_when_no_local_copy(monkeypatch):
    oe.reset_cache()
    monkeypatch.setattr(local_data, "local_file_or_none", lambda _id: None)

    async def fake_fetch():
        return SAMPLE

    monkeypatch.setattr(oe, "_fetch_upstream", fake_fetch)
    _items, meta = await oe.load()
    assert meta["source"] == "upstream"


@pytest.mark.asyncio
async def test_load_raises_when_no_local_and_all_upstream_fail(monkeypatch):
    oe.reset_cache()
    monkeypatch.setattr(local_data, "local_file_or_none", lambda _id: None)
    real = httpx.AsyncClient
    transport = httpx.MockTransport(
        lambda request: (_ for _ in ()).throw(httpx.ConnectError("down")))
    monkeypatch.setattr(oe.httpx, "AsyncClient", lambda **kw: real(transport=transport, **kw))

    with pytest.raises(RuntimeError):
        await oe.load()


@pytest.mark.asyncio
async def test_load_is_cached_by_local_file_fingerprint(monkeypatch, tmp_path):
    oe.reset_cache()
    path = tmp_path / "owid-energy-data.csv"
    path.write_text(SAMPLE, encoding="utf-8")
    monkeypatch.setattr(local_data, "local_file_or_none", lambda _id: path)

    calls = {"n": 0}
    real_parse = oe.parse_csv

    def counting_parse(text):
        calls["n"] += 1
        return real_parse(text)

    monkeypatch.setattr(oe, "parse_csv", counting_parse)
    await oe.load()
    await oe.load()
    assert calls["n"] == 1, "同一份本地文件不应重复解析 9 MB CSV"
