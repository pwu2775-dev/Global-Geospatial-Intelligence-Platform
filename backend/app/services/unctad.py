"""UNCTAD UNCTADstat 官方统计服务（LSCI / PLSCI 班轮航运连通性指数）。

数据源：UNCTADstat 新版 DataMart 的 OData 事实接口
``https://unctadstat-api.unctad.org/datamart-api/{report}/cur/Facts``，
**免密钥**（官方 DataViewer 的 "Generate API code" 生成的示例即调用该接口）。
取数方式为 ``POST`` + ``application/x-www-form-urlencoded``，表单字段：

- ``$select``：要返回的列，如 ``Economy/Code,Economy/Label,Quarter/Code,M6047/Value``；
- ``$filter``：可选，按实体码过滤，如 ``Economy/Code eq '008'``；
- ``culture``：必填，``en``；
- ``$format=csv`` 配合 ``compress=gz`` 可换 CSV 二进制流（本服务改用默认 JSON）。

返回形如 ``{"value": [ {"Economy":{"Code","Label"}, "Quarter":{"Code"},
``M6047":{"Value"}}, ... ]}``。季度时间轴另取 ``/{report}/{report_version}/Quarters``。

口径与陷阱（必须原样告知用户）：

1. **不是实时数据**。LSCI/PLSCI 是季度指数，官方发布滞后，最新季度通常落后当前
   日期数月；不要因为尾部缺季度就当成 0。
2. **实体编码不是常见代码**。LSCI 的 ``Economy`` 用 UN M49 数字码（如阿尔巴尼亚
   ``008``、安哥拉 ``024``），不是 ISO 两字母码；PLSCI 的 ``Port`` 用 UNCTAD 港口码
   （如 ``AEAJM``）。
3. **指数不能相加**。同一时点不同实体各自是独立指数，跨实体求和毫无意义；本服务
   **按实体分别返回**，绝不跨实体合并或求和。
4. **缺失就是缺失**。某实体缺失的季度保留 ``None``，绝不补 0（0 不是合法指数值）。
5. 度量固定为默认指数 ``M6047``（"Index (average Q1 2023 = 100)"），版本用别名
   ``cur``（当前版本）。

上游失败时**抛异常**（``RuntimeError`` 带原因），绝不返回空结构冒充“没有数据”。
"""

from __future__ import annotations

import time
import re

import httpx

_BASE = "https://unctadstat-api.unctad.org/datamart-api"
ATTRIBUTION = "UNCTAD（联合国贸易和发展会议）· UNCTADstat 官方统计"

# 报表代码：LSCI 按经济体、PLSCI 按港口
LSCI = "US.LSCI"
PLSCI = "US.PLSCI"

# 报表 -> 实体（OData 实体名：LSCI 为 Economy，PLSCI 为 Port）
ENTITY = {LSCI: "Economy", PLSCI: "Port"}

# 默认版本别名：cur = 当前发布的版本（也可用具体版本号，如 10013）
DEFAULT_VERSION = "cur"

# 默认度量：Index (average Q1 2023 = 100)
MEASURE = "M6047"
TIME_KEY = "Quarter"

UNIT_LABEL = "连通性指数（2023Q1 均值 = 100）"
LSCI_NOTE = "经济体班轮航运连通性指数（季度）；官方统计，非实时船位；季度发布存在滞后"
PLSCI_NOTE = "港口班轮航运连通性指数（季度）；官方统计，非实时船位；季度发布存在滞后"

CACHE_TTL = 3600  # 官方季度发布，按 (report, version, filters) 缓存 1 小时

_cache: dict[tuple, tuple[float, object]] = {}


def reset_cache() -> None:
    """清空内存缓存（测试用）。"""
    _cache.clear()


def _num(value: object) -> float | None:
    """转 float；``None`` / 非数字一律 ``None``，**不写 0**。"""
    if value is None or isinstance(value, bool):
        return None
    try:
        return float(value)  # type: ignore[arg-type]
    except (TypeError, ValueError):
        return None


def parse_facts(
    payload: dict, entity: str, time_key: str = TIME_KEY, measure: str = MEASURE
) -> dict[str, dict]:
    """Facts payload → ``{实体码: {"code", "label", "points": {季度: 值}}}``。纯函数，无 IO。

    同一实体缺失的季度不会出现在 ``points`` 里；调用方按完整季度轴对齐并保留 ``None``。
    非数字/缺失的度量值保留 ``None``。
    """
    if not isinstance(payload, dict) or not isinstance(payload.get("value"), list):
        raise ValueError("UNCTAD Facts payload 必须是含 value 数组的 dict")

    groups: dict[str, dict] = {}
    for row in payload["value"]:
        if not isinstance(row, dict):
            continue
        ent = row.get(entity) or {}
        code = ent.get("Code")
        if code is None:
            continue
        code = str(code)
        item = groups.setdefault(code, {"code": code, "label": ent.get("Label"), "points": {}})
        if item["label"] is None and ent.get("Label") is not None:
            item["label"] = ent.get("Label")
        quarter = (row.get(time_key) or {}).get("Code")
        if quarter is not None:
            item["points"][str(quarter)] = _num((row.get(measure) or {}).get("Value"))
    return groups


async def _get(report: str, version: str, body: dict[str, str]) -> dict:
    """真正打上游 Facts 接口；任何失败都抛 ``RuntimeError``。"""
    url = f"{_BASE}/{report}/{version}/Facts"
    try:
        async with httpx.AsyncClient(timeout=90, follow_redirects=True) as client:
            response = await client.post(url, data=body, headers={"User-Agent": "GGIP/1.0"})
            response.raise_for_status()
            payload = response.json()
    except httpx.HTTPError as exc:
        raise RuntimeError(f"UNCTAD {report} Facts 请求失败: {exc}") from exc
    except ValueError as exc:
        raise RuntimeError(f"UNCTAD {report} 返回非 JSON: {exc}") from exc

    if not isinstance(payload, dict) or not isinstance(payload.get("value"), list):
        raise RuntimeError(f"UNCTAD {report} 返回体缺少 value 数组: {str(payload)[:200]}")
    return payload


async def fetch(report: str, version: str = DEFAULT_VERSION,
                filters: dict[str, str] | None = None) -> dict:
    """取原始 Facts payload；按 ``(report, version, frozenset(filters))`` 缓存 1 小时。

    上游失败抛异常。
    """
    flat = {str(k): str(v) for k, v in (filters or {}).items()}
    key = (report, version, frozenset(flat.items()))
    hit = _cache.get(key)
    if hit is not None and hit[0] > time.time():
        return hit[1]  # type: ignore[return-value]
    payload = await _get(report, version, flat)
    _cache[key] = (time.time() + CACHE_TTL, payload)
    return payload


def _quarter_axis(payload: dict) -> list[str]:
    """把 ``Quarters`` 维度 payload 转成按 ``Order`` 排序的季度代码列表。纯函数，无 IO。"""
    rows = payload.get("value") if isinstance(payload, dict) else None
    if not isinstance(rows, list):
        raise ValueError("UNCTAD Quarters payload 缺少 value 数组")
    ordered = [row for row in rows if isinstance(row, dict) and row.get("Code") is not None]
    ordered.sort(key=lambda row: (row.get("Order") is None, row.get("Order")))
    return [str(row["Code"]) for row in ordered]


async def _get_quarter_axis(report: str, version: str) -> list[str]:
    """取季度时间轴（完整有序季度列表），按 ``(report, version)`` 缓存 1 小时。"""
    key = ("axis", report, version)
    hit = _cache.get(key)
    if hit is not None and hit[0] > time.time():
        return hit[1]  # type: ignore[return-value]

    url = f"{_BASE}/{report}/{version}/Quarters"
    try:
        async with httpx.AsyncClient(timeout=60, follow_redirects=True) as client:
            response = await client.get(
                url, params={"culture": "en"}, headers={"User-Agent": "GGIP/1.0"})
            response.raise_for_status()
            payload = response.json()
    except httpx.HTTPError as exc:
        raise RuntimeError(f"UNCTAD {report} 季度轴请求失败: {exc}") from exc
    except ValueError as exc:
        raise RuntimeError(f"UNCTAD {report} 季度轴返回非 JSON: {exc}") from exc

    codes = _quarter_axis(payload)
    _cache[key] = (time.time() + CACHE_TTL, codes)
    return codes


async def _series(report: str, code: str | None, version: str) -> dict:
    """按报表取数并组装按实体分组的季度序列。"""
    entity = ENTITY[report]
    if code:
        # OData $filter 的实体码做格式白名单：单引号可改写查询语义/刷上游额度
        #（审查报告 2.27）。LSCI 实体是 UN M49 数字码，PLSCI 是 5 位字母港口码。
        if entity == "Economy" and not re.fullmatch(r"\d{1,7}", code):
            raise ValueError(f"经济体需为 UN M49 数字码（如 008/156），收到 {code!r}")
        if entity == "Port" and not re.fullmatch(r"[A-Za-z]{5}", code):
            raise ValueError(f"港口代码需为 5 位字母（如 AEAJM），收到 {code!r}")
    filters = {
        "$select": f"{entity}/Code,{entity}/Label,{TIME_KEY}/Code,{MEASURE}/Value",
        "culture": "en",
    }
    if code:
        filters["$filter"] = f"{entity}/Code eq '{code}'"

    groups = parse_facts(await fetch(report, version, filters), entity)
    axis = await _get_quarter_axis(report, version)

    series = [
        {
            "code": groups[c]["code"],
            "label": groups[c]["label"],
            "time": list(axis),
            "values": [groups[c]["points"].get(q) for q in axis],
        }
        for c in sorted(groups)
    ]
    return {
        "dataset": report,
        "entity": entity,
        "code": code,
        "unit_label": UNIT_LABEL,
        "series": series,
        "attribution": ATTRIBUTION,
        "note": LSCI_NOTE if report == LSCI else PLSCI_NOTE,
    }


async def fetch_lsci(country: str | None = None, version: str = DEFAULT_VERSION) -> dict:
    """经济体班轮航运连通性指数（``US.LSCI``，季度）。

    ``country`` 是 **UN M49 数字码**（如 ``008``），不是 ISO 两字母码。传入时只返回
    该经济体的单条序列；不传时返回全部经济体，**按实体分组且不求和**。返回结构见
    ``_series``：``{"series": [{"code", "label", "time", "values"}]}``。
    """
    return await _series(LSCI, str(country).strip() if country else None, version)


async def fetch_plsci(port: str | None = None, version: str = DEFAULT_VERSION) -> dict:
    """港口班轮航运连通性指数（``US.PLSCI``，季度）。

    ``port`` 是 UNCTAD 港口码（如 ``AEAJM``）。传入时只返回该港口的单条序列；不传时
    返回全部港口，**按实体分组且不求和**。
    """
    return await _series(PLSCI, str(port).strip() if port else None, version)


async def transport_statistics(country: str, kind: str = "fleet", metric: str = "ships") -> dict:
    """已有 UNCTAD 适配器的年度扩展；Year 为整数，不是季度表的 Code 对象。"""
    if not re.fullmatch(r"\d{3,7}", country):
        raise ValueError("经济体需使用 UN M49 数字码，如 156")
    specs = {
        ("fleet", "ships"): ("US.MerchantFleet", "M6900", "艘"),
        ("fleet", "dwt"): ("US.MerchantFleet", "M2300", "载重吨 DWT"),
        ("fleet", "gt"): ("US.MerchantFleet", "M7000", "总吨 GT"),
        ("port", "median-time"): ("US.PortCalls", "M3761", "天"),
    }
    if (kind, metric) not in specs:
        raise ValueError("未知船队/在港统计指标")
    report, measure, unit = specs[(kind, metric)]
    extra = "ShipType/Code eq '0'" if kind == "fleet" else "CommercialMarket/Code eq '00' and Frequency/Code eq 'A'"
    payload = await fetch(report, filters={"culture": "en",
        "$select": f"Economy/Code,Economy/Label,Year,{measure}/Value",
        "$filter": f"Economy/Code eq '{country}' and {extra}"})
    points = {}
    label = None
    for row in payload["value"]:
        if str((row.get("Economy") or {}).get("Code")) != country:
            raise RuntimeError("UNCTAD 返回了非请求经济体，拒绝混合统计")
        year = str(row.get("Year", ""))
        if not re.fullmatch(r"\d{4}", year):
            raise RuntimeError("UNCTAD 年度字段异常")
        if year in points:
            raise RuntimeError("UNCTAD 同年出现多条序列，拒绝重复求和")
        points[year] = _num((row.get(measure) or {}).get("Value"))
        label = (row.get("Economy") or {}).get("Label") or label
    years = [str(y) for y in range(int(min(points)), int(max(points)) + 1)] if points else []
    return {"dataset": report, "country": country, "label": label, "metric": metric,
            "time": years, "values": [points.get(y) for y in years], "unit_label": unit,
            "attribution": ATTRIBUTION,
            "note": "年度统计，非实时。船队按船旗注册经济体归属，覆盖 100 GT 及以上机动商船；DWT 与 GT 不同。" if kind == "fleet" else "经济体年度在港时间中位数，单位天；基于 AIS 推导，并非某个港口的即时拥堵或官方装卸记录。"}
