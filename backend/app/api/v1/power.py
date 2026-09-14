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
import time

import httpx
from fastapi import APIRouter, HTTPException, Query

from app.services.key_store import key_store

router = APIRouter(prefix="/power", tags=["power"])

_UA = {"User-Agent": "GGIP/1.0 (+https://ggip.local)"}
_cache: dict[str, tuple[float, object]] = {}

_EIA = "https://api.eia.gov/v2"
_UK_CI = "https://api.carbonintensity.org.uk"
_EMAPS = "https://api.electricitymap.org/v3"


def _cached(key: str, ttl: float):
    hit = _cache.get(key)
    if hit and time.time() - hit[0] < ttl:
        return hit[1]
    return None


def _store(key: str, val):
    _cache[key] = (time.time(), val)
    return val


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
        idata = (ri.json().get("data") or [{}])[0]
        gdata = rg.json().get("data") or {}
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
