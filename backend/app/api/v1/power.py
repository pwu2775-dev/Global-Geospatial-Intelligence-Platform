"""电力运行数据聚合（侧栏「电力」子菜单，独立于「经济」的宏观价格口径）。

设计结论（详见 docs/energy-power-panel-research.md）：不存在统一的全球实时电力
数据源，本模块按地理拼图组装，如实标注各部分的覆盖范围：
  - 美国：EIA v2 electricity API（.env: EIA_API_KEY），精选 40 个平衡区域(BA)，
    逐小时负荷 + 分燃料发电构成。BA 坐标为人工核实的近似位置（主要城市/总部
    所在地，非精确辖区形心），仅用于地图标注定位，不代表精确边界。
  - 英国：UK Carbon Intensity API（免密钥），全国口径实时碳强度 + 发电构成。
  - 全球其余地区：Electricity Maps 免费层 `/v3/zones` 只有分区名录，没有坐标
    也没有实时数值（真正的 carbon-intensity/latest 等端点需要付费密钥）——
    本模块原样列出分区名称供检索参考，不在地图上标注、不编造数值。
"""

from __future__ import annotations

import asyncio
import csv
import re
import time

import httpx
from fastapi import APIRouter, HTTPException, Query

from app.api.v1._errors import upstream_error
from app.core.redact import upstream_error_text
from app.services import owid_energy, power_plants, renewable_resource
from app.services.key_store import key_store

router = APIRouter(prefix="/power", tags=["power"])

_UA = {"User-Agent": "GGIP/1.0 (+https://ggip.local)"}
_cache: dict[str, tuple[float, object]] = {}

_EIA = "https://api.eia.gov/v2"
_UK_CI = "https://api.carbonintensity.org.uk"
_EMAPS = "https://api.electricitymap.org/v3"
_WORLDBANK = "https://api.worldbank.org/v2"

_EIA_NOTE = ("未配置 EIA_API_KEY。免费申请：https://www.eia.gov/opendata/register.php ，"
             "填入根目录 .env 或在左侧「密钥」面板手动填写即可启用。")
_EIA_ATTR = "EIA（美国能源信息署）Open Data API v2"

# EIA international 产品号 → (内部键, 中文名)。五类一次能源构成，单位统一为 quadrillion Btu。
ENERGY_PRODUCTS: dict[str, tuple[str, str]] = {
    "4411": ("coal", "煤炭"),
    "4413": ("gas", "天然气"),
    "4415": ("oil", "石油及其他液体"),
    "4417": ("nuclear", "核能"),
    "4418": ("renewables", "可再生及其他"),
}
PRIMARY_ENERGY_PRODUCT = "44"          # 一次能源总量
PRIMARY_ENERGY_UNIT = "MTOE"           # 必须按单位过滤，见 world_energy 内的说明
# 原油进口表里 originType="CTY" 才是国家；"World"/"Non-OPEC"/"Canada (Region)" 是聚合层级
COUNTRY_ORIGIN_TYPE = "CTY"
ACTIVITIES = {"1": "生产", "2": "消费"}

# World Bank 能源指标（免密钥）
WB_ENERGY_INDICATORS: list[tuple[str, str, str]] = [
    ("EG.ELC.RNEW.ZS", "可再生发电占比", "%"),
    ("EG.USE.PCAP.KG.OE", "人均能源使用", "千克油当量/人"),
    ("EG.FEC.RNEW.ZS", "可再生占最终能源消费", "%"),
]


def _cached(key: str, ttl: float):
    hit = _cache.get(key)
    if hit and time.time() - hit[0] < ttl:
        return hit[1]
    return None


def _store(key: str, val):
    _cache[key] = (time.time(), val)
    return val


def _num(value: object) -> float | None:
    """转 float；空串/None/非数字一律视为缺失(``None``)，绝不写成 0。"""
    if value is None or isinstance(value, bool):
        return None
    try:
        return float(value)  # type: ignore[arg-type]
    except (TypeError, ValueError):
        return None


def _int(value: object) -> int | None:
    number = _num(value)
    return int(number) if number is not None else None


async def _eia_table(client: httpx.AsyncClient, key: str, route: str, params: dict,
                     value_field: str = "value") -> dict:
    """EIA v2 表格端点 → ``{"latest": {...}, "series": [...]}``（按上游返回顺序）。

    `params` 需自带 ``data[0]``/``frequency``/``facets``/``sort``/``length``；
    本函数只补 api_key。无有效数据时抛异常（由调用方决定如何降级）。
    """
    r = await client.get(f"{_EIA}/{route}", params={"api_key": key, **params})
    r.raise_for_status()
    payload = (r.json() or {}).get("response") or {}
    rows = payload.get("data") or []
    series: list[dict] = []
    units: str | None = None
    for row in rows:
        value = _num(row.get(value_field))
        period = row.get("period")
        if value is None or period is None:
            continue
        series.append({"period": period, "value": value})
        if units is None:
            units = row.get(f"{value_field}-units") or row.get("units")
    if not series:
        raise ValueError("上游无有效数据")
    if len({s["period"] for s in series}) != len(series):
        raise ValueError("上游包含重复报告期，不能混合绘图")
    series.sort(key=lambda s: s["period"], reverse=True)
    return {
        "latest": {"period": series[0]["period"], "value": series[0]["value"], "units": units},
        "series": [{"period": s["period"], "value": s["value"]} for s in series],
    }


def _facet_items(payload: object) -> list[dict]:
    """EIA facet 端点返回的条目列表（不同 facet 的容器键名不一，逐一探测）。"""
    response = (payload or {}).get("response") or {}
    for key in ("countries", "facets", "regions", "data"):
        value = response.get(key)
        if isinstance(value, list):
            return value
    for value in response.values():
        if isinstance(value, list):
            return value
    return []


# ── 美国：精选 40 个平衡区域(BA)，覆盖全美主要 ISO/公用事业辖区 ────────────────
# 坐标为人工核实的近似位置（总部/主要城市），非精确辖区形心，仅用于地图标注。
US_BAS: list[tuple[str, str, float, float]] = [
    ("CISO", "加州 ISO", -121.18, 38.68),
    ("ERCO", "德州电力可靠性委员会(ERCOT)", -97.409, 30.573),
    ("PJM", "PJM 互联", -75.41, 40.09),
    ("MISO", "中陆独立系统运营商", -86.118, 39.978),
    ("SWPP", "西南电力联营", -92.29, 34.75),
    ("NYIS", "纽约 ISO", -73.75, 42.65),
    ("ISNE", "新英格兰 ISO", -72.61, 42.20),
    ("TVA", "田纳西河谷管理局", -83.92, 35.96),
    ("DUK", "杜克能源卡罗来纳", -80.84, 35.23),
    ("SOCO", "南方公司", -84.39, 33.75),
    ("FPL", "佛罗里达电力与照明", -80.09, 26.88),
    ("FPC", "杜克能源佛罗里达", -82.64, 27.77),
    ("AZPS", "亚利桑那公共服务", -112.07, 33.45),
    ("SRP", "盐河项目", -111.94, 33.39),
    ("PNM", "新墨西哥公共服务", -106.65, 35.08),
    ("PSCO", "科罗拉多公共服务", -104.99, 39.74),
    ("WACM", "西部电力管理局-落基山区", -104.83, 40.40),
    ("WALC", "西部电力管理局-西南沙漠区", -114.83, 35.98),
    ("NEVP", "内华达电力(NV Energy)", -115.14, 36.17),
    ("IPCO", "爱达荷电力", -116.20, 43.62),
    ("PACE", "太平洋电力-东", -111.89, 40.76),
    ("PACW", "太平洋电力-西", -122.68, 45.52),
    ("BPAT", "邦纳维尔电力管理局", -122.66, 45.63),
    ("PSEI", "普吉特海湾能源", -122.20, 47.61),
    ("SCL", "西雅图市电力局", -122.33, 47.61),
    ("AVA", "阿维斯塔", -117.43, 47.66),
    ("NWMT", "西北能源(蒙大拿)", -112.53, 46.00),
    ("BANC", "北加州电力管理局", -121.49, 38.58),
    ("LDWP", "洛杉矶水电局", -118.24, 34.05),
    ("IID", "帝国灌溉区", -115.57, 32.85),
    ("TEPC", "图森电力", -110.97, 32.22),
    ("EPE", "艾尔帕索电力", -106.49, 31.76),
    ("AECI", "美国联合电力合作社", -93.30, 37.19),
    ("LGEE", "LG&E 与 KU(肯塔基)", -85.76, 38.25),
    ("SC", "南卡罗来纳公共服务局", -80.01, 33.19),
    ("SCEG", "多米尼恩能源南卡", -81.07, 33.97),
    ("CPLE", "杜克能源进步-东", -78.64, 35.78),
    ("GVL", "盖恩斯维尔区域公用事业", -82.32, 29.65),
    ("JEA", "杰克逊维尔电力局(JEA)", -81.66, 30.33),
    ("SPA", "西南电力管理局", -95.99, 36.15),
]
_US_BA_IDS = {bid for bid, *_ in US_BAS}


async def _eia_region(client: httpx.AsyncClient, ba: str, key: str) -> dict | None:
    try:
        r = await client.get(f"{_EIA}/electricity/rto/region-data/data/", params={
            "api_key": key, "frequency": "hourly", "data[0]": "value",
            "facets[type][]": "D", "facets[respondent][]": ba,
            "sort[0][column]": "period", "sort[0][direction]": "desc", "length": 1,
        })
        r.raise_for_status()
        rows = ((r.json() or {}).get("response") or {}).get("data") or []
    except (httpx.HTTPError, ValueError):
        return None
    if not rows:
        return None
    try:
        return {"value": float(rows[0]["value"]), "period": rows[0]["period"], "unit": "MWh"}
    except (TypeError, ValueError, KeyError):
        return None


async def _eia_fuel_mix(client: httpx.AsyncClient, ba: str, key: str) -> list[dict]:
    try:
        r = await client.get(f"{_EIA}/electricity/rto/fuel-type-data/data/", params={
            "api_key": key, "frequency": "hourly", "data[0]": "value",
            "facets[respondent][]": ba,
            "sort[0][column]": "period", "sort[0][direction]": "desc", "length": 20,
        })
        r.raise_for_status()
        rows = ((r.json() or {}).get("response") or {}).get("data") or []
    except (httpx.HTTPError, ValueError):
        return []
    if not rows:
        return []
    # 20 行里混着多个小时的记录（每个燃料类型每小时各一行）——只取最新那个
    # period 对应的行，否则会把上一小时的余量当成当前构成一起画出来。
    latest_period = rows[0].get("period")
    out: list[dict] = []
    for row in rows:
        if row.get("period") != latest_period:
            continue
        try:
            out.append({
                "fuel": row["fueltype"],
                "name": row.get("type-name", row["fueltype"]),
                "value": float(row["value"]),
            })
        except (TypeError, ValueError, KeyError):
            continue
    return out


@router.get("/us/regions")
async def us_regions():
    """精选 40 个美国平衡区域(BA)的坐标与名称（静态清单，24h 缓存）。"""
    ck = "power:us:regions"
    if (c := _cached(ck, 86400)):
        return c
    return _store(ck, {
        "regions": [{"id": bid, "name": name, "lon": lon, "lat": lat} for bid, name, lon, lat in US_BAS],
    })


@router.get("/us")
async def us_power(ba: str = Query(..., description="EIA 平衡区域代码，如 CISO")):
    """指定美国平衡区域的实时负荷 + 分燃料发电构成（需 EIA_API_KEY）。"""
    ba = ba.upper()
    if ba not in _US_BA_IDS:
        raise HTTPException(404, f"未收录的平衡区域: {ba}")
    if not key_store.is_configured("eia"):
        return {"enabled": False, "note": "未配置 EIA_API_KEY。免费申请："
                                           "https://www.eia.gov/opendata/register.php ，"
                                           "填入根目录 .env 或在左侧「密钥」面板手动填写即可启用。"}
    ck = f"power:us:{ba}"
    if (c := _cached(ck, 1800)):
        return c
    key = key_store.active_value("eia")
    if not key:
        return {"enabled": False, "note": "EIA 密钥不可用"}
    async with httpx.AsyncClient(timeout=30, headers=_UA, follow_redirects=True) as client:
        demand, mix = await asyncio.gather(_eia_region(client, ba, key), _eia_fuel_mix(client, ba, key))
    if demand is None and not mix:
        key_store.report_failure("eia", f"{ba} 请求无有效数据，疑似密钥失效或额度耗尽")
        # 双 None 是失败结果，不按 1800s 完整 TTL 缓存（审查报告 2.27）：
        # 缓存会把"密钥失效"钉住半小时，且换 key 后也不会重试
        return {"enabled": True, "ba": ba, "demand": demand, "generation": mix}
    return _store(ck, {"enabled": True, "ba": ba, "demand": demand, "generation": mix})


@router.get("/uk")
async def uk_power():
    """英国全国口径：实时碳强度 + 发电燃料构成（免密钥）。"""
    ck = "power:uk"
    if (c := _cached(ck, 1800)):
        return c
    try:
        async with httpx.AsyncClient(timeout=20, headers=_UA) as client:
            ri, rg = await asyncio.gather(
                client.get(f"{_UK_CI}/intensity"),
                client.get(f"{_UK_CI}/generation"),
            )
        ri.raise_for_status()
        rg.raise_for_status()
        idoc, gdoc = ri.json(), rg.json()
        if not isinstance(idoc, dict) or not isinstance(gdoc, dict):
            # 上游 JSON 不是对象（数组/字符串）时 .get 抛 AttributeError → 裸 500
            #（审查报告 2.26）：转成 ValueError 走统一的「请求失败」降级
            raise ValueError("UK CI 返回体不是对象")
        data = idoc.get("data") or [{}]
        idata = data[0] if isinstance(data, list) and data and isinstance(data[0], dict) else {}
        gdata = gdoc.get("data") or {}
        if not isinstance(gdata, dict):
            gdata = {}
    except (httpx.HTTPError, ValueError, IndexError):
        return {"enabled": False, "note": "UK Carbon Intensity 请求失败"}
    return _store(ck, {
        "enabled": True,
        "intensity": idata.get("intensity"),
        "period": {"from": idata.get("from"), "to": idata.get("to")},
        "generation": gdata.get("generationmix") or [],
    })


@router.get("/zones")
async def zones_directory():
    """Electricity Maps 免费层分区名录（无坐标、无实时数值，仅供检索参考）。"""
    ck = "power:zones"
    if (c := _cached(ck, 86400)):
        return c
    try:
        async with httpx.AsyncClient(timeout=20, headers=_UA) as client:
            r = await client.get(f"{_EMAPS}/zones")
        r.raise_for_status()
        raw = r.json()
    except (httpx.HTTPError, ValueError):
        return {"enabled": False, "note": "Electricity Maps 分区目录请求失败", "zones": []}
    zones = [
        {
            "zoneKey": key,
            "zoneName": (info or {}).get("zoneName", key),
            "countryCode": (info or {}).get("countryCode"),
        }
        for key, info in (raw or {}).items()
    ] if isinstance(raw, dict) else []
    zones.sort(key=lambda z: z["zoneName"])
    return _store(ck, {"enabled": True, "zones": zones})


# ── 美国化石能源快照（需 EIA_API_KEY；三项互不影响）────────────────────────────
_US_FUEL_SPECS: list[tuple[str, str, dict, str]] = [
    ("natural_gas_storage", "natural-gas/stor/wkly/data/", {
        "frequency": "weekly", "data[0]": "value",
        "facets[series][]": "NW2_EPG0_SWO_R48_BCF",
        "sort[0][column]": "period", "sort[0][direction]": "desc", "length": 60,
    }, "value"),
    ("crude_production", "petroleum/crd/crpdn/data/", {
        "frequency": "monthly", "data[0]": "value", "facets[duoarea][]": "NUS",
        "facets[series][]": "MCRFPUS1",  # Monthly total MBBL; MCRFPUS2 is daily average MBBL/D.
        "sort[0][column]": "period", "sort[0][direction]": "desc", "length": 24,
    }, "value"),
    ("coal_production", "coal/aggregate-production/data/", {
        "frequency": "annual", "data[0]": "production",
        "facets[stateRegionId][]": "US", "facets[coalRankId][]": "TOT",
        "facets[mineTypeId][]": "ALL",
        "sort[0][column]": "period", "sort[0][direction]": "desc", "length": 10,
    }, "production"),
]


@router.get("/fuels/us")
async def us_fuels():
    """美国化石能源快照：天然气库存(周) + 原油产量(月) + 煤炭产量(年)。

    三项各自独立抓取，任一失败只在该项下给 ``error``，不影响其余，也不把整个端点变 502。
    """
    if not key_store.is_configured("eia"):
        return {"enabled": False, "note": _EIA_NOTE}
    ck = "power:fuels:us:v2"
    if (c := _cached(ck, 3600)):
        return c
    key = key_store.active_value("eia")
    if not key:
        return {"enabled": False, "note": "EIA 密钥不可用"}
    async with httpx.AsyncClient(timeout=30, headers=_UA, follow_redirects=True) as client:
        results = await asyncio.gather(*[
            _eia_table(client, key, route, params, field)
            for _name, route, params, field in _US_FUEL_SPECS
        ], return_exceptions=True)
    out: dict = {"enabled": True, "attribution": _EIA_ATTR}
    for (name, *_rest), res in zip(_US_FUEL_SPECS, results, strict=True):
        # EIA 把 api_key 放在请求网址参数里，str(res) 会带完整网址——只保留状态码/类名
        out[name] = {"error": upstream_error_text(res)} if isinstance(res, BaseException) else res
    if all(isinstance(r, BaseException) for r in results):
        key_store.report_failure("eia", "美国化石能源快照三项均失败，疑似密钥失效或额度耗尽")
    return _store(ck, out)


@router.get("/fuels/imports")
async def us_crude_imports(months: int = Query(12, ge=1, le=120),
                           limit: int = Query(12, ge=1, le=100)):
    """美国原油进口来源：最近 months 个月的 quantity（千桶）按来源国汇总降序取前 limit。"""
    if not key_store.is_configured("eia"):
        return {"enabled": False, "note": _EIA_NOTE}
    ck = f"power:fuels:imports:{months}:{limit}"
    if (c := _cached(ck, 3600)):
        return c
    key = key_store.active_value("eia")
    if not key:
        return {"enabled": False, "note": "EIA 密钥不可用"}
    try:
        async with httpx.AsyncClient(timeout=30, headers=_UA, follow_redirects=True) as client:
            r = await client.get(f"{_EIA}/crude-oil-imports/data/", params={
                "api_key": key, "frequency": "monthly", "data[0]": "quantity",
                "sort[0][column]": "period", "sort[0][direction]": "desc", "length": 5000,
            })
            r.raise_for_status()
            rows = ((r.json() or {}).get("response") or {}).get("data") or []
    except (httpx.HTTPError, ValueError) as exc:
        return upstream_error({"enabled": True, "error": upstream_error_text(exc), "origins": [], "total_kbbl": 0})

    periods: list = []
    for row in rows:
        if row.get("period") not in periods:
            periods.append(row.get("period"))
    selected = set(periods[:months])       # 上游按 period 降序，前 months 个即最近
    totals: dict[str, float] = {}
    for row in rows:
        if row.get("period") not in selected:
            continue
        # **只认国家级来源**：上游把 "World"、"Non-OPEC"、"Canada (Region)" 这类聚合层级
        # 也放在同一张表里。混进来会与国家重复计数（Canada 与 Canada (Region) 各算一遍）、
        # 占比之和还会超过 100%，排行榜因此没有意义。
        if row.get("originType") != COUNTRY_ORIGIN_TYPE:
            continue
        qty = _num(row.get("quantity"))    # 空串 → None → 不计入（也不当 0）
        if qty is None:
            continue
        origin = row.get("originName") or row.get("originId") or "未知"
        totals[origin] = totals.get(origin, 0.0) + qty
    total = sum(totals.values())
    ordered = sorted(totals.items(), key=lambda kv: (-kv[1], kv[0]))[:limit]
    origins = [
        {"origin": origin, "quantity_kbbl": round(qty, 3),
         "share_pct": round(qty / total * 100, 2) if total else 0.0}
        for origin, qty in ordered
    ]
    return _store(ck, {
        "enabled": True,
        "range": {"start": periods[:months][-1] if selected else None,
                  "end": periods[0] if selected else None},
        "total_kbbl": int(round(total)),
        "origins": origins,
        "note": "数量为千桶（thousand barrels）；仅统计**国家级**来源（上游表中的 "
                "World / OPEC / Non-OPEC / 地区行是聚合层级，已排除，否则会重复计数），"
                "share_pct 为各来源国占这些国家级来源合计的比例。",
        "attribution": _EIA_ATTR,
    })


@router.get("/world/countries")
async def world_countries():
    """EIA 国际口径可查国家清单（缓存 24h）。只保留 3 位大写字母 id，聚合实体不收录。"""
    if not key_store.is_configured("eia"):
        return {"enabled": False, "note": _EIA_NOTE, "countries": []}
    ck = "power:world:countries"
    if (c := _cached(ck, 86400)):
        return c
    key = key_store.active_value("eia")
    if not key:
        return {"enabled": False, "note": "EIA 密钥不可用", "countries": []}
    try:
        async with httpx.AsyncClient(timeout=30, headers=_UA, follow_redirects=True) as client:
            r = await client.get(f"{_EIA}/international/facet/countryRegionId/",
                                 params={"api_key": key, "length": 500})
            r.raise_for_status()
            items = _facet_items(r.json())
    except (httpx.HTTPError, ValueError) as exc:
        return upstream_error({"enabled": True, "countries": [], "error": upstream_error_text(exc)})
    countries: list[dict] = []
    for item in items:
        raw = str(item.get("id") or "").strip()
        if len(raw) == 3 and raw.isalpha() and raw.isupper():
            countries.append({"id": raw, "name": item.get("name") or raw})
    countries.sort(key=lambda x: x["id"])
    return _store(ck, {"enabled": True, "countries": countries, "attribution": _EIA_ATTR})


def _eia_row_product(row: dict) -> str:
    return str(row.get("productId") or row.get("product") or "")


@router.get("/world/energy")
async def world_energy(country: str = Query("CHN"), activity: str = Query("1")):
    """某国一次能源构成（五类，quadrillion Btu）+ 一次能源总量序列（MTOE）。"""
    activity = str(activity)
    if activity not in ACTIVITIES:
        raise HTTPException(400, "activity 只接受 '1'(生产) 或 '2'(消费)")
    if not key_store.is_configured("eia"):
        return {"enabled": False, "note": _EIA_NOTE}
    country = country.strip().upper()
    ck = f"power:world:energy:{country}:{activity}"
    if (c := _cached(ck, 86400)):
        return c
    key = key_store.active_value("eia")
    if not key:
        return {"enabled": False, "note": "EIA 密钥不可用"}
    product_ids = list(ENERGY_PRODUCTS) + [PRIMARY_ENERGY_PRODUCT]
    try:
        async with httpx.AsyncClient(timeout=30, headers=_UA, follow_redirects=True) as client:
            r = await client.get(f"{_EIA}/international/data/", params={
                "api_key": key, "frequency": "annual", "data[0]": "value",
                "facets[activityId][]": activity, "facets[productId][]": product_ids,
                "facets[countryRegionId][]": country,
                "sort[0][column]": "period", "sort[0][direction]": "desc", "length": 5000,
            })
            r.raise_for_status()
            rows = ((r.json() or {}).get("response") or {}).get("data") or []
    except (httpx.HTTPError, ValueError) as exc:
        return upstream_error({"enabled": True, "country": country, "error": upstream_error_text(exc)})

    mix_rows = [row for row in rows if _eia_row_product(row) in ENERGY_PRODUCTS]
    primary_rows = [row for row in rows if _eia_row_product(row) == PRIMARY_ENERGY_PRODUCT]
    years = [y for y in (_int(row.get("period")) for row in mix_rows) if y is not None]
    year = max(years) if years else None
    # 取最近年份的五类值；每种燃料只认该年第一条有效值（上游已按 period 降序）
    by_product: dict[str, float] = {}
    for row in mix_rows:
        if _int(row.get("period")) != year:
            continue
        pid = _eia_row_product(row)
        value = _num(row.get("value"))
        if value is not None and pid not in by_product:
            by_product[pid] = value
    present_total = sum(by_product.values())
    # share_pct 只在同一单位(quadrillion Btu)的五类内部计算
    mix = [
        {"fuel": fuel, "label": label, "value": by_product.get(pid),
         "unit": "quadrillion Btu",
         "share_pct": round(by_product[pid] / present_total * 100, 2)
         if pid in by_product and present_total else None}
        for pid, (fuel, label) in ENERGY_PRODUCTS.items()
    ]
    # productId=44 上游会**同时返回同一序列的三种单位**（MTOE / QBTU / TJ）。
    # 不过滤单位就会把 TJ 的量级（中国 2024 约 1.8 亿）当成 MTOE 展示——
    # 实测正确的 MTOE 值是 4298.53。
    primary: list[dict] = []
    seen_years: set[int] = set()
    for row in primary_rows:
        if (row.get("unit") or "").upper() != PRIMARY_ENERGY_UNIT:
            continue
        y = _int(row.get("period"))
        value = _num(row.get("value"))
        if y is None or value is None or y in seen_years:
            continue
        seen_years.add(y)
        primary.append({"year": y, "value": value})
    primary.sort(key=lambda x: x["year"])
    return _store(ck, {
        "enabled": True,
        "country": country,
        "activity": activity,
        "activity_name": ACTIVITIES[activity],
        "year": year,
        "mix": mix,
        "primary_energy": {"unit": PRIMARY_ENERGY_UNIT, "series": primary},
        "note": "一次能源构成的五类合计单位为 quadrillion Btu；总量单位为 MTOE，"
                "两者口径不同，不要互相换算。",
        "attribution": "EIA International Energy Statistics",
    })


# ── OWID 全球能源数据集（免密钥，本地优先）─────────────────────────────────────

async def _owid_load():
    """取 OWID 条目与 meta；异常 → (None, None)，由端点统一转 502。

    csv.Error 继承 Exception 而非 ValueError——OWID CSV 坏行时 DictReader 迭代
    会抛它（审查报告 2.25），不接住就是 500。"""
    try:
        return await owid_energy.load()
    except (httpx.HTTPError, ValueError, OSError, RuntimeError, csv.Error):
        return None, None


@router.get("/world/owid/countries")
async def owid_countries():
    """OWID 国家清单（排除聚合实体），按最新有值年份的一次能源消费降序。"""
    items, meta = await _owid_load()
    if items is None:
        return upstream_error({"error": "OWID 上游/本地数据不可用", "countries": []})
    return {"countries": owid_energy.countries(items), "meta": meta}


@router.get("/world/owid/series")
async def owid_series(iso: str = Query(""), start: int | None = Query(None),
                      end: int | None = Query(None)):
    """某国逐年序列（start/end 为闭区间）。iso 为空或未命中 → found=False。"""
    items, meta = await _owid_load()
    if items is None:
        return upstream_error({"error": "OWID 上游/本地数据不可用", "found": False, "iso": iso})
    series = owid_energy.country_series(items, iso, start, end)
    if series is None:
        return {"found": False, "iso": (iso or "").strip().upper(), "meta": meta}
    return {"found": True, **series, "meta": meta}


@router.get("/world/owid/compare")
async def owid_compare(isos: str = Query(""), year: int = Query(...),
                       metric: str = Query("primary_energy")):
    """这些 ISO 在指定年份的值对比（未知 metric → 400；该年无值即 None，不回退年份）。"""
    items, meta = await _owid_load()
    if items is None:
        return upstream_error({"error": "OWID 上游/本地数据不可用", "values": []})
    iso_list = [part.strip() for part in isos.split(",") if part.strip()]
    try:
        rows = owid_energy.compare(items, iso_list, year, metric)
    except ValueError as exc:
        raise HTTPException(400, f"未知 metric: {metric}（{exc}）") from exc
    return {"found": any(r["value"] is not None for r in rows),
            "metric": metric, "year": year, "values": rows, "meta": meta}


# ── World Bank 能源指标（免密钥）───────────────────────────────────────────────

@router.get("/world/wb")
async def world_bank_energy(countries: str = Query("CHN;USA;IND"),
                            indicator: str = Query("EG.ELC.RNEW.ZS")):
    """World Bank 能源指标（最多 12 个 3 位 ISO3，分号分隔）。"""
    valid = {i[0]: i for i in WB_ENERGY_INDICATORS}
    if indicator not in valid:
        raise HTTPException(400, f"未知 indicator: {indicator}；允许值: {', '.join(valid)}")
    codes = []
    for part in countries.split(";"):
        part = part.strip().upper()
        if not part:
            continue
        # ISO3 白名单：countries 片段拼进 World Bank 请求路径，含 / ? 等字符会
        # 改写请求路径（审查报告 2.27/F 组），不合法直接 400
        if not re.fullmatch(r"[A-Z]{3}", part):
            raise HTTPException(400, f"国家代码需为 3 位字母 ISO3，收到 {part!r}")
        codes.append(part)
    codes = codes[:12]
    if not codes:
        raise HTTPException(400, "countries 不能为空")
    ck = f"power:world:wb:{indicator}:{';'.join(codes)}"
    if (c := _cached(ck, 86400)):
        return c
    _, name, unit = valid[indicator]
    try:
        async with httpx.AsyncClient(timeout=30, headers=_UA, follow_redirects=True) as client:
            r = await client.get(f"{_WORLDBANK}/country/{';'.join(codes)}/indicator/{indicator}",
                                 params={"format": "json", "mrv": 1, "per_page": 200})
            r.raise_for_status()
            payload = r.json()
    except (httpx.HTTPError, ValueError):
        return {"values": [], "note": "World Bank 暂不可达。"}
    rows = payload[1] if isinstance(payload, list) and len(payload) > 1 \
        and isinstance(payload[1], list) else []
    values: list[dict] = []
    for row in rows:
        value = _num(row.get("value"))
        if value is None:
            continue
        values.append({
            "iso": (row.get("countryiso3code") or "").upper(),
            "country": (row.get("country") or {}).get("value") or "",
            "year": row.get("date"), "value": value, "unit": unit,
        })
    return _store(ck, {
        "indicator": {"id": indicator, "name": name, "unit": unit},
        "values": values, "attribution": "World Bank",
    })


# ── 点位级可再生资源（免密钥）─────────────────────────────────────────────────

@router.get("/resource")
async def renewable_resource_at(lat: float = Query(..., description="纬度 -90..90"),
                                lon: float = Query(..., description="经度 -180..180")):
    """给定经纬度的 NASA POWER 气候态 + Global Solar Atlas 长期平均。"""
    if not -90 <= lat <= 90:
        raise HTTPException(400, "lat 必须在 -90..90 之间")
    if not -180 <= lon <= 180:
        raise HTTPException(400, "lon 必须在 -180..180 之间")
    try:
        result = await renewable_resource.resource(lat, lon)
    except (httpx.HTTPError, ValueError, OSError, RuntimeError) as exc:
        return upstream_error({"error": f"可再生资源服务不可用：{exc}",
                               "available": False, "errors": {}})
    if not result.get("available", False):
        # 不返回 200 空壳假装成功：两个信源都失败时给 502，并把各自原因一并带上
        return upstream_error({**result, "error": "NASA POWER 与 Global Solar Atlas 均不可用"})
    return result


# ── 全球电厂清单（WRI 快照库，本地优先，免密钥）─────────────────────────────────


@router.get("/plants")
async def power_plants_browse(
    country: str | None = Query(None, description="ISO 3166-1 alpha-3 三字码或国名，子串/前缀匹配"),
    fuel: str | None = Query(None, description="primary_fuel 精确值，如 Coal/Gas/Hydro"),
    min_capacity: float | None = Query(None, ge=0, description="容量下限(MW)"),
    q: str | None = Query(None, description="电厂名称关键字"),
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
):
    """检索全球电厂清单（WRI 快照库，装机数据截至各电厂 year_of_capacity_data，非实时）。"""
    try:
        items, meta = await power_plants.load()
    except (httpx.HTTPError, ValueError, OSError, RuntimeError) as exc:
        return upstream_error({"error": f"全球电厂清单不可用：{exc}", "items": [], "total": 0})
    page, total = power_plants.browse(
        items, country=(country or "").strip() or None, fuel=fuel,
        min_capacity=min_capacity, q=(q or "").strip() or None, limit=limit, offset=offset)
    return {"items": page, "total": total, "meta": meta, "attribution": power_plants.ATTRIBUTION}


@router.get("/plants/facets")
async def power_plants_facets():
    """电厂清单筛选面：燃料与国家的聚合（供前端下拉）。"""
    try:
        items, meta = await power_plants.load()
    except (httpx.HTTPError, ValueError, OSError, RuntimeError) as exc:
        return upstream_error({"error": f"全球电厂清单不可用：{exc}",
                               "fuels": [], "countries": []})
    return {"fuels": power_plants.fuel_facets(items),
            "countries": power_plants.countries(items),
            "stats": power_plants.stats(items),
            "meta": meta, "attribution": power_plants.ATTRIBUTION}
