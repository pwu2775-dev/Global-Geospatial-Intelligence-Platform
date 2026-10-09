"""点位级可再生资源评估：NASA POWER 气候态 + Global Solar Atlas 长期平均。

两个信源**完全免密钥**，用于「能源」面板回答「给定经纬度，这里的光伏/风电资源如何」。

关键口径（必须原样告知用户）：

- 两者**均为模型/再分析推算值，不是现场实测**。
- NASA POWER 使用的是 **2001–2020 的 20 年气候态**（MERRA-2 等再分析资料），
  不是当前或近期实测，也不代表某一年的具体天气。
- Global Solar Atlas 的值由 Solargis 模型推算（如 ``method="PV simulation model"``），
  有效期与版本见响应的 ``layers`` 元数据。

上游失败时**抛异常**，绝不返回空 dict 冒充「该地没有资源数据」。
"""

from __future__ import annotations

import asyncio
import time

import httpx

POWER_URL = "https://power.larc.nasa.gov/api/temporal/climatology/point"
SOLAR_ATLAS_URL = "https://api.globalsolaratlas.info/data/lta"

POWER_PARAMS = ("ALLSKY_SFC_SW_DWN", "ALLSKY_SFC_SW_DNI", "ALLSKY_SFC_SW_DIFF",
                "CLRSKY_SFC_SW_DWN", "WS10M", "WS50M", "WD50M", "T2M")
PARAM_ZH = {"ALLSKY_SFC_SW_DWN": "水平面总辐照", "ALLSKY_SFC_SW_DNI": "直接法向辐照",
            "ALLSKY_SFC_SW_DIFF": "散射辐照", "CLRSKY_SFC_SW_DWN": "晴空辐照",
            "WS10M": "10 米风速", "WS50M": "50 米风速", "WD50M": "50 米风向", "T2M": "2 米气温"}
SOLAR_FIELD_ZH = {"PVOUT_csi": "光伏发电量(晶体硅)", "GHI": "水平面总辐照", "DNI": "直接法向辐照",
                  "DIF": "散射辐照", "GTI_opta": "最佳倾角面辐照", "OPTA": "最佳倾角",
                  "TEMP": "年均气温", "ELE": "海拔"}
ATTRIBUTION = "NASA POWER（MERRA-2 等再分析）· Global Solar Atlas / Solargis · 均为模型推算值"

POWER_NOTE = "20 年气候态（2001–2020），非当前实测；来自再分析/模型"
SOLAR_NOTE = "Solargis 模型推算值，非现场实测；有效期见 layers.period"

MONTHS = ("JAN", "FEB", "MAR", "APR", "MAY", "JUN",
          "JUL", "AUG", "SEP", "OCT", "NOV", "DEC")

CACHE_TTL = 24 * 3600  # 气候态不会变，按 (lat, lon) 缓存 24 小时

_cache: dict[tuple, tuple[float, dict]] = {}


def reset_cache() -> None:
    """清空内存缓存（测试用）。"""
    _cache.clear()


def _num(value: object) -> float | None:
    """转 float；非数字、NaN 与 NASA 填充值 ``-999`` 一律视为缺失(``None``)。"""
    if value is None or isinstance(value, bool):
        return None
    try:
        v = float(value)  # type: ignore[arg-type]
    except (TypeError, ValueError):
        return None
    if v != v:  # NaN
        return None
    if v == -999.0:  # NASA POWER 的缺测填充值
        return None
    return v


def parse_power(payload: dict) -> dict:
    """解析 NASA POWER 气候态 GeoJSON Feature。纯函数，无 IO。"""
    params_in = ((payload.get("properties") or {}).get("parameter")) or {}
    meta = payload.get("parameters") or {}
    coords = ((payload.get("geometry") or {}).get("coordinates")) or []
    header = payload.get("header") or {}

    annual: dict[str, float | None] = {}
    monthly: dict[str, dict[str, float | None]] = {}
    units: dict[str, str | None] = {}
    labels: dict[str, str | None] = {}
    for name in POWER_PARAMS:
        series = params_in.get(name)
        if not isinstance(series, dict):
            continue
        annual[name] = _num(series.get("ANN"))
        monthly[name] = {m: _num(series.get(m)) for m in MONTHS}
        info = meta.get(name) if isinstance(meta.get(name), dict) else {}
        units[name] = info.get("units")
        labels[name] = PARAM_ZH.get(name) or info.get("longname")

    return {
        "elevation_m": _num(coords[2]) if len(coords) > 2 else None,
        "annual": annual,
        "monthly": monthly,
        "units": units,
        "labels": labels,
        "sources": header.get("sources") or [],
        "period": header.get("range"),
        "note": POWER_NOTE,
    }


def _monthly_series(value: object) -> list[float | None] | None:
    """月度序列：dict 取 JAN..DEC；list 按顺序取；两者都不是则 None。"""
    if isinstance(value, dict):
        return [_num(value.get(m)) for m in MONTHS]
    if isinstance(value, list):
        vals = [_num(v) for v in value[:12]]
        return vals + [None] * (12 - len(vals))
    return None


def parse_solar_atlas(payload: dict) -> dict:
    """解析 Global Solar Atlas 长期平均。纯函数，无 IO。"""
    annual_block = payload.get("annual") or {}
    monthly_block = payload.get("monthly") or {}
    annual_data = annual_block.get("data") or {}
    monthly_data = monthly_block.get("data") or {}

    annual: dict[str, float | None] = {}
    labels: dict[str, str | None] = {}
    if isinstance(annual_data, dict):
        for name, value in annual_data.items():
            annual[name] = _num(value)
            labels[name] = SOLAR_FIELD_ZH.get(name, name)

    monthly: dict[str, list[float | None] | None] = {}
    if isinstance(monthly_data, dict):
        for name, value in monthly_data.items():
            monthly[name] = _monthly_series(value)
            labels.setdefault(name, SOLAR_FIELD_ZH.get(name, name))

    layers: dict[str, dict] = {}
    raw_layers = (annual_block.get("metadata") or {}).get("layers") or {}
    if isinstance(raw_layers, dict):
        for name, info in raw_layers.items():
            if not isinstance(info, dict):
                continue
            layers[name] = {k: info.get(k)
                            for k in ("unit", "method", "period", "updated", "version", "sources")}

    return {"annual": annual, "monthly": monthly, "labels": labels,
            "layers": layers, "note": SOLAR_NOTE}


async def _get_json(url: str, params: dict) -> dict:
    """GET 上游并解析 JSON；任何失败都抛异常。"""
    async with httpx.AsyncClient(timeout=60, follow_redirects=True) as client:
        response = await client.get(url, params=params, headers={"User-Agent": "GGIP/1.0"})
        response.raise_for_status()
        return response.json()


def _cache_key(name: str, lat: float, lon: float) -> tuple:
    return (name, round(lat, 3), round(lon, 3))


async def power_climatology(lat: float, lon: float) -> dict:
    """NASA POWER 20 年气候态；按 (lat, lon) 缓存 24 小时。失败抛异常。"""
    key = _cache_key("power", lat, lon)
    hit = _cache.get(key)
    if hit is not None and hit[0] > time.time():
        return hit[1]
    payload = await _get_json(POWER_URL, {
        "parameters": ",".join(POWER_PARAMS),
        "community": "RE",
        "longitude": lon,
        "latitude": lat,
        "format": "JSON",
    })
    data = parse_power(payload)
    _cache[key] = (time.time() + CACHE_TTL, data)
    return data


async def solar_atlas(lat: float, lon: float) -> dict:
    """Global Solar Atlas 长期平均；按 (lat, lon) 缓存 24 小时。失败抛异常。"""
    key = _cache_key("solar", lat, lon)
    hit = _cache.get(key)
    if hit is not None and hit[0] > time.time():
        return hit[1]
    payload = await _get_json(SOLAR_ATLAS_URL, {"loc": f"{lat},{lon}"})
    data = parse_solar_atlas(payload)
    _cache[key] = (time.time() + CACHE_TTL, data)
    return data


async def resource(lat: float, lon: float) -> dict:
    """并发取两个信源；一方失败不拖垮另一方，失败原因如实进 errors。"""
    power, solar = await asyncio.gather(
        power_climatology(lat, lon), solar_atlas(lat, lon), return_exceptions=True)
    errors: dict[str, str] = {}
    if isinstance(power, BaseException):
        errors["power"] = str(power)
        power = None
    if isinstance(solar, BaseException):
        errors["solar_atlas"] = str(solar)
        solar = None
    return {"lat": lat, "lon": lon, "power": power, "solar_atlas": solar,
            "errors": errors, "available": power is not None or solar is not None,
            "attribution": ATTRIBUTION}
