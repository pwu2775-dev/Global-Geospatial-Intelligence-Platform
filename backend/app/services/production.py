"""Published annual production and production-factor statistics, not factory telemetry."""
from __future__ import annotations

import asyncio
from datetime import datetime, timezone

from app.services import livelihood, macro

FAMILIES = {"agriculture": "农业生产", "industry": "工业制造", "productivity": "生产率与投入"}
INDICATORS = {}
for family, key, code, label, unit, description in [
    ("agriculture", "agriculture_value", "NV.AGR.TOTL.CD", "农林渔业增加值", "现价美元", "名义增加值受价格及汇率影响，不等于实物产量。"),
    ("agriculture", "agriculture_share", "NV.AGR.TOTL.ZS", "农林渔业增加值占 GDP", "%", "农林渔业在经济中的增加值份额。"),
    ("agriculture", "agriculture_growth", "NV.AGR.TOTL.KD.ZG", "农林渔业实际增加值增长", "%", "按不变本币价格计算的年度增长率。"),
    ("agriculture", "cereal_production", "AG.PRD.CREL.MT", "谷物产量", "吨", "谷物干籽粒产量；不包括青饲料等用途的收获。"),
    ("agriculture", "cereal_yield", "AG.YLD.CREL.KG", "谷物单产", "千克/公顷", "每公顷谷物收获面积的干籽粒产量。"),
    ("agriculture", "arable_land", "AG.LND.ARBL.HA", "可耕地面积", "公顷", "包括临时作物、临时草地及临时休耕地；不是当年谷物收获面积。"),
    ("industry", "manufacturing_value", "NV.IND.MANF.CD", "制造业增加值", "现价美元", "名义制造业增加值受价格及汇率影响，不等于实际增长。"),
    ("industry", "manufacturing_share", "NV.IND.MANF.ZS", "制造业增加值占 GDP", "%", "制造业在经济中的增加值份额。"),
    ("industry", "manufacturing_growth", "NV.IND.MANF.KD.ZG", "制造业实际增加值增长", "%", "按不变本币价格计算的年度增长率。"),
    ("industry", "industry_share", "NV.IND.TOTL.ZS", "工业增加值占 GDP（含建筑业）", "%", "工业包括采矿、制造、建筑、电力、水及燃气。"),
    ("industry", "hightech_share", "NV.MNF.TECH.ZS.UN", "中高技术制造业增加值占比", "%", "占制造业增加值的比例，来源 UNIDO CIP；不是高技术出口份额。"),
    ("industry", "industry_employment", "SL.IND.EMPL.ZS", "工业就业占比（ILO 模型估计）", "%", "占总就业比例，工业包括建筑业；非制造业独有就业。"),
    ("productivity", "labor_productivity", "SL.GDP.PCAP.EM.KD", "每名就业者 GDP", "2021 年不变 PPP 国际元/人", "GDP 除以总就业人数；采用 2021 年不变购买力平价，不是现价美元。"),
    ("productivity", "agriculture_productivity", "NV.AGR.EMPL.KD", "农林渔业每名劳动者增加值", "2015 年不变美元/人", "部门增加值除以该部门就业人数；与 PPP 指标价格口径不同。"),
    ("productivity", "industry_productivity", "NV.IND.EMPL.KD", "工业每名劳动者增加值（含建筑业）", "2015 年不变美元/人", "工业增加值除以该部门就业人数，包括建筑业。"),
    ("productivity", "rd_expenditure", "GB.XPD.RSDV.GD.ZS", "研发支出占 GDP", "%", "研发投入强度，是生产投入因素，不是生产率产出。"),
    ("productivity", "researchers", "SP.POP.SCIE.RD.P6", "研发研究人员密度", "人/百万人", "研发研究人员全时当量，每百万人口；不是全部科技从业人数。"),
    ("productivity", "fixed_investment", "NE.GDI.FTOT.ZS", "固定资本形成占 GDP", "%", "固定资本形成投入比例，不是资本存量或总要素生产率。"),
]:
    INDICATORS[key] = {"label": label, "unit": unit, "description": description,
        "source_code": code, "family": family, "frequency": "annual", "source_id": 2,
        "source": "World Bank WDI" + (" / UNIDO" if key == "hightech_share" else " / FAO" if key in {"cereal_production", "cereal_yield", "arable_land"} else ""),
        "method_url": f"https://databank.worldbank.org/metadataglossary/world-development-indicators/series/{code}"}


async def catalog():
    directory = await macro.expanded_catalog()
    return {"countries": directory["countries"], "country_catalog": directory["country_catalog"],
            "indicators": [{"id": key, **meta} for key, meta in INDICATORS.items()],
            "families": FAMILIES, "note": "来源发布的年度生产与投入统计；不是工厂实时监控。缺失不代表零；全球使用来源汇总。"}


async def _observations(country, indicator):
    return await livelihood._source(country, INDICATORS[indicator]["source_code"], 2)


def _provenance(country, indicator):
    return livelihood._provenance.get((country, INDICATORS[indicator]["source_code"], 2), {})


def _metric(indicator, observations, year, country):
    values, source_status = observations
    value, period, status = macro._select(values, source_status, year)
    previous_years = [p for p, v in values.items() if v is not None and period is not None and p < int(period)]
    previous = max(previous_years) if previous_years and value is not None else None
    previous_value = values[previous] if previous is not None else None
    consecutive = previous is not None and int(period) - previous == 1
    change = value - previous_value if consecutive else None
    percent = change / abs(previous_value) * 100 if consecutive and previous_value != 0 else None
    return {**INDICATORS[indicator], **_provenance(country, indicator), "value": value,
            "period": period, "status": status, "previous_period": str(previous) if previous is not None else None,
            "previous_value": previous_value, "annual_change": change, "annual_change_pct": percent,
            "change_status": "ok" if consecutive else "gap" if previous is not None else "missing",
            "note": macro._note(status) + " " + INDICATORS[indicator]["description"]}


async def snapshot(country, year, family="agriculture"):
    keys = [key for key, meta in INDICATORS.items() if meta["family"] == family]
    observations = await asyncio.gather(*[_observations(country, key) for key in keys])
    return {"country": country, "label": macro.COUNTRY_MAP[country]["name"], "family": family,
            "metrics": {key: _metric(key, data, year, country) for key, data in zip(keys, observations, strict=True)},
            "checked_at": datetime.now(timezone.utc).isoformat()}


async def series(country, indicator, start, end):
    observations = await _observations(country, indicator)
    metrics = [_metric(indicator, observations, str(year), country) for year in range(start, end + 1)]
    return {**INDICATORS[indicator], **_provenance(country, indicator), "indicator": indicator,
            "country": country, "time": [str(year) for year in range(start, end + 1)],
            "values": [item["value"] for item in metrics],
            "status": "failed" if observations[1] == "failed" else "ok" if any(item["value"] is not None for item in metrics) else "missing",
            "note": INDICATORS[indicator]["description"]}


async def compare(countries, indicator, year):
    observations = await asyncio.gather(*[_observations(code, indicator) for code in countries])
    resolved = year
    if year == "latest":
        available = [{p for p, v in values.items() if v is not None} for values, _ in observations]
        common = set.intersection(*available) if all(status == "ok" for _, status in observations) else set()
        resolved = str(max(common)) if common else None
    rows = []
    for country, data in zip(countries, observations, strict=True):
        metric = _metric(indicator, data if resolved is not None else ({}, data[1]), resolved or "latest", country)
        meta = macro.COUNTRY_MAP[country]
        rows.append({**metric, "code": country, "name": meta["name"], "flag": meta["flag"]})
    return {**INDICATORS[indicator], "indicator": indicator, "period": resolved,
            "requested_period": year, "rows": rows,
            "note": "只比较共同有效年份；无共同年份不展示跨年排名。全球仅使用来源汇总。"}
