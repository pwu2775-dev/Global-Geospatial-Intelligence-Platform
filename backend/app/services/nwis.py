"""USGS NWIS 水文服务——美国**实时**水位/流量与站点目录。

USGS National Water Information System（NWIS）的 waterservices 免密钥（实测 200）：

- ``GET /nwis/iv/``：实时值（instantaneous values），``format=json``。响应里
  ``value.timeSeries[].values[].value[]``，每条 ``{value, qualifiers, dateTime}``。
- ``GET /nwis/site/``：站点目录，``format=rdb``。返回 **RDB 制表文本**（``#`` 注释 +
  ``\t`` 分隔表头 + 一行「格式行」如 ``5s 15s ...`` + 数据行），**不是 JSON**。

诚实口径（必须原样告知用户）：

- 仅覆盖**美国**（USGS 全国水位网），**不是全球**；``sites_in_huc`` 按水文分区码(HUC)取站点。
- 参数码：``00060`` 流量(cfs)、``00065`` 水位/标尺(ft)、``00010`` 水温(°C)、``00045`` 降水(in)、``00400`` pH。
  **``00065`` 是当地标尺读数（本地基准），不是绝对高程。**
- 实时值多为**临时数据**（provisional），后续可能被修订。
- 缺失值（``-999999`` 填充值 / 空串 / 非数字，常见于结冰期 qualifier ``Ice``）一律 ``None``，
  **绝不写 0**（0 是合法实测值）；qualifier 与 dateTime 照常保留。

上游失败时**抛异常**，绝不返回空列表冒充「没有站点/没有数据」。
"""

from __future__ import annotations

import math
import re
import time

from app.core.bounded_cache import BoundedLRUCache
import httpx

_BASE = "https://waterservices.usgs.gov/nwis"
ATTRIBUTION = "USGS National Water Information System（NWIS）· 美国地质调查局"
UA = {"User-Agent": "GGIP/1.0"}

PARAM = {
    "00060": ("流量", "cfs"),
    "00065": ("水位", "ft"),
    "00010": ("水温", "°C"),
    "00045": ("降水", "in"),
    "00400": ("pH", ""),
}

MAX_SITES = 10            # iv 一次最多查 10 站，避免超大响应
IV_TTL = 300.0            # 实时值约 15 分钟更新，缓存 5 分钟
SITES_TTL = 24 * 3600.0   # 站点目录基本不变，缓存 24 小时

NOTE = (
    "仅覆盖**美国**（美国地质调查局 USGS 全国水位网 NWIS），**不是全球**；"
    "``00065`` 水位是**当地标尺读数**（本地基准），**不是绝对高程**；"
    "实时值为**临时数据**（provisional），可能随后修订；缺失值以 None 表示，绝不写 0。"
)

_FILL = -999999.0
# RDB 的「格式行」形如 `5s 15s 50s ...`，全部由「数字+单字符类型码」组成，须跳过
_FORMAT_RE = re.compile(r"^\d+[sndf]$")

_cache = BoundedLRUCache(256)   # 站点/坐标键 → 封顶；到期时刻形态，不传 max_age


def reset_cache() -> None:
    """清空内存缓存（测试用）。"""
    _cache.clear()


def _num(value: object) -> float | None:
    """转 float；缺失 / 空串 / 非数字 / USGS 填充值 ``-999999`` → ``None``。

    0 是合法实测值，照常保留。
    """
    if value is None or isinstance(value, bool):
        return None
    text = str(value).strip()
    if not text:
        return None
    try:
        number = float(text)
    except (TypeError, ValueError):
        return None
    if number == _FILL:
        return None
    if math.isnan(number) or math.isinf(number):
        return None
    return number


def _is_format_line(fields: list[str]) -> bool:
    """RDB 的格式行（列宽声明）判定：非空字段全部形如 ``5s``/``16n``。"""
    nonempty = [f.strip() for f in fields if f.strip()]
    return bool(nonempty) and all(_FORMAT_RE.match(f) for f in nonempty)


def parse_iv(payload: dict) -> dict:
    """``iv`` JSON 响应 → ``{"series": [...]}``，每条为一个站点-参数序列。纯函数，无 IO。

    取 ``values[0]`` 里 **dateTime 最大**（最新）的一条：``value`` 缺失/填充 → ``None``，
    qualifier 与 dateTime 照常保留（如结冰期 qualifier ``Ice``、value 为 None）。
    """
    value = payload.get("value") if isinstance(payload, dict) else None
    value = value or {}
    series_in = value.get("timeSeries") or []
    series: list[dict] = []
    for ts in series_in:
        if not isinstance(ts, dict):
            continue
        src = ts.get("sourceInfo") or {}
        site_codes = src.get("siteCode") or []
        site = None
        if isinstance(site_codes, list) and site_codes:
            first = site_codes[0] or {}
            site = first.get("value") if isinstance(first, dict) else None
        geo = (src.get("geoLocation") or {}).get("geogLocation") or {}
        var = ts.get("variable") or {}
        codes = var.get("variableCode") or []
        param = None
        if isinstance(codes, list) and codes:
            first = codes[0] or {}
            param = first.get("value") if isinstance(first, dict) else None
        label, unit_hint = PARAM.get(param, (None, None))
        unit = (var.get("unit") or {}).get("unitCode") or unit_hint

        latest = None
        blocks = ts.get("values") or []
        if isinstance(blocks, list) and blocks:
            vals = (blocks[0] or {}).get("value") or []
            if isinstance(vals, list) and vals:
                latest = max(vals, key=lambda v: (v or {}).get("dateTime") or "")
        series.append({
            "site": site,
            "name": src.get("siteName"),
            "parameter": param,
            "param_label": label,
            "unit": unit,
            "value": _num((latest or {}).get("value")),
            "qualifiers": list((latest or {}).get("qualifiers") or []),
            "dateTime": (latest or {}).get("dateTime"),
            "geolocation": {"lat": _num(geo.get("latitude")), "lon": _num(geo.get("longitude"))},
        })
    return {"series": series}


def parse_sites(rdb_text: str) -> list[dict]:
    """NWIS RDB 站点文本 → 站点记录。纯函数，无 IO。

    - 跳过 ``#`` 注释行与空行；首个非 ``#`` 行是**列头**；
    - 跳过紧随其后的「格式行」（``5s 15s ...``）；
    - **按列名定位**取值（不依赖固定下标），未知列忽略、缺失列得 ``None``；
    - 没有 ``site_no`` 的行丢弃。
    """
    lines = [ln for ln in rdb_text.splitlines() if ln.strip() and not ln.startswith("#")]
    if not lines:
        return []
    header = [c.strip() for c in lines[0].split("\t")]
    out: list[dict] = []
    for line in lines[1:]:
        fields = line.split("\t")
        if _is_format_line(fields):
            continue
        row = dict(zip(header, fields, strict=False))
        site_no = row.get("site_no")
        if not site_no:
            continue
        out.append({
            "site_no": site_no,
            "name": row.get("station_nm"),
            "lat": _num(row.get("dec_lat_va")),
            "lon": _num(row.get("dec_long_va")),
            "agency": row.get("agency_cd"),
            "site_type": row.get("site_tp_cd"),
            "huc": row.get("huc_cd"),
            "alt": _num(row.get("alt_va")),
        })
    return out


async def _get_json(url: str, params: dict) -> dict:
    async with httpx.AsyncClient(timeout=60, follow_redirects=True) as client:
        response = await client.get(url, params=params, headers=UA)
        response.raise_for_status()
        return response.json()


async def _get_text(url: str, params: dict) -> str:
    async with httpx.AsyncClient(timeout=60, follow_redirects=True) as client:
        response = await client.get(url, params=params, headers=UA)
        response.raise_for_status()
        return response.text


def _check_parameter(parameter: str) -> None:
    if parameter not in PARAM:
        raise ValueError(f"未知参数码 {parameter!r}；可用：{', '.join(PARAM)}")


async def current(sites: str, parameter: str = "00060") -> dict:
    """一个或多个站点的最新实时值；按 (sites, parameter) 缓存 5 分钟。上游失败抛异常。

    ``sites`` 为逗号分隔的站号，**最多 10 个**（超出抛 ``ValueError``，避免超大响应）。
    """
    _check_parameter(parameter)
    codes = [s.strip() for s in sites.split(",") if s.strip()]
    if not codes:
        raise ValueError("sites 不能为空")
    if len(codes) > MAX_SITES:
        raise ValueError(f"sites 最多 {MAX_SITES} 个，收到 {len(codes)} 个")
    key = ("iv", ",".join(codes), parameter)
    hit = _cache.get(key)
    if hit is not None and hit[0] > time.time():
        return hit[1]

    payload = await _get_json(f"{_BASE}/iv/", {
        "format": "json",
        "sites": ",".join(codes),
        "parameterCd": parameter,
        "siteStatus": "all",
    })
    parsed = parse_iv(payload)
    label, unit = PARAM[parameter]
    out = {
        "sites": parsed["series"],
        "parameter": parameter,
        "param_label": label,
        "unit": unit,
        "attribution": ATTRIBUTION,
        "note": NOTE,
    }
    _cache[key] = (time.time() + IV_TTL, out)
    return out


async def sites_in_huc(huc: str, parameter: str = "00060") -> dict:
    """按水文分区码(HUC)拉站点目录；缓存 24 小时。上游失败抛异常。"""
    _check_parameter(parameter)
    key = ("huc", huc, parameter)
    hit = _cache.get(key)
    if hit is not None and hit[0] > time.time():
        return hit[1]

    text = await _get_text(f"{_BASE}/site/", {
        "format": "rdb",
        "huc": huc,
        "parameterCd": parameter,
        "siteStatus": "all",
    })
    out = {
        "huc": huc,
        "parameter": parameter,
        "sites": parse_sites(text),
        "attribution": ATTRIBUTION,
        "note": NOTE,
    }
    _cache[key] = (time.time() + SITES_TTL, out)
    return out
