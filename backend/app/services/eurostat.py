"""EU Eurostat 官方统计服务（海运货物、航空客货）。

数据源：Eurostat dissemination API 的统计接口
``https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/{code}``，
**完全免密钥**，返回 JSON-stat 2.0。维度过滤直接写成 query 参数（``geo=DE``、
``rep_mar=DE``），可把动辄 50MB 的全量响应缩到单个国家/港口。

口径与陷阱（必须原样告知用户）：

1. **不是实时数据**。Eurostat 官方发布有明确滞后：**海运季度数据滞后约 10 个月、
   年度数据滞后约 16 个月**；航空统计同样存在发布滞后。不要把最新年份里缺值
   当成"当年为零"。
2. **不同数据集的维度名不同**，不能假设统一。海运用 ``rep_mar``（报告的海运实体：
   国家或港口），航空用 ``geo``。航空数据集还带 ``freq`` / ``unit`` / ``tra_meas`` /
   ``tra_cov`` / ``schedule`` 等维度，只按 ``geo`` 过滤会得到多条序列，必须再收窄。
3. **缺失就是缺失**。JSON-stat 的 ``value`` 是**稀疏平坦数组**（标准形态是
   ``{"<线性下标>": 值}``，缺失的下标不出现在 dict 里），缺失时点保留为 ``None``，
   **绝不补 0**（0 是"确实是 0"的合法值）。
4. 值为**模型/统计汇总**，机场/港口级的聚合会同时出现在国家行里，未过滤维度求和
   会重复计数——按需下钻到单条序列。

上游失败时**抛异常**（``RuntimeError`` 带原因），绝不返回空 dict 冒充"没有数据"。
"""

from __future__ import annotations

import time
import re

import httpx

_BASE = "https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data"
ATTRIBUTION = "Eurostat（欧盟统计局）· 官方统计"

# 已确认的数据集：code -> 中文名
DATASETS = {
    "mar_go_aa": "海运货物总量",   # rep_mar=国家/港口，unit=THS_T 千吨
    "avia_paoc": "航空旅客",       # geo=国家
    "avia_gooc": "航空货运",       # geo=国家
    "avia_paoa": "机场月度旅客/商业客运航班",
    "avia_gooa": "机场月度货邮吞吐",
    "mar_tf_qm": "港口季度到港船次",
    **{f"mar_go_qm_c{year}": "港口季度集装箱 TEU" for year in range(2008, 2027, 2)},
}

# 航空 kind -> (数据集 code, tra_meas 度量, unit 单位)。实测 CAF_PAS/CAF_FRM 对 DE
# 为空，故采用有数据的 PAS_CRD（承运旅客）/ FRM_BRD（装机货物）。
_AVIATION_KINDS = {
    "passengers": ("avia_paoc", "PAS_CRD", "PAS"),
    "freight": ("avia_gooc", "FRM_BRD", "T"),
}

_MARITIME_DIRECTIONS = ("IN", "OUT", "TOTAL")

MARITIME_NOTE = "海运货物吞吐（千吨）；海运季度数据滞后约 10 个月、年度数据滞后约 16 个月，非实时"
AVIATION_NOTE = "Eurostat 官方航空运输统计，按年平均口径；存在发布滞后，非实时"

CACHE_TTL = 3600  # 上游一天只更新一次，按 (code, filters) 缓存 1 小时

_cache: dict[tuple, tuple[float, dict]] = {}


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


def parse_jsonstat(payload: dict) -> dict:
    """JSON-stat 2.0 payload → 连续时间序列。纯函数，无 IO。

    返回 ``{"id": [...], "labels": {...}, "time": [...], "values": [...],
    "unit": str | None, "unit_label": str | None}``。

    实现要点：``dimension.time.category.index`` 给出时间轴（``标签 -> 位置``）；
    ``value`` 是按 ``size`` 逐维展开的**稀疏平坦数组**（C 序，第一维变化最慢，
    时间通常是最快变化的最后一维），其键是展开后的**线性下标**。对每个存在的
    下标反解出多维坐标，落到对应时点；同一时点若有多条序列（未过滤的其它维度）
    则**相加**，缺失时点保留 ``None``。

    注意：仅当调用方已把除 ``time`` 外的维度都过滤成单值时，结果才是一条干净序列；
    否则求和会把聚合层级（如欧盟汇总 + 成员国 + 单个港口）重复计入。
    """
    if not isinstance(payload, dict):
        raise ValueError("JSON-stat payload 必须是 dict")

    ids = payload.get("id")
    sizes = payload.get("size")
    dims = payload.get("dimension") or {}
    if not ids or not sizes or "time" not in ids or "time" not in dims:
        raise ValueError("JSON-stat payload 缺少 id/size/dimension.time")
    if len(ids) != len(sizes):
        raise ValueError("JSON-stat 的 id 与 size 长度不一致")

    sizes = [int(s) for s in sizes]
    time_pos = ids.index("time")
    n_time = sizes[time_pos]

    time_cat = dims["time"].get("category") or {}
    time_index = time_cat.get("index") or {}
    time_labels = time_cat.get("label") or {}

    time_slots: list[str] = [str(i) for i in range(n_time)]
    for label, pos in time_index.items():
        p = int(pos)
        if 0 <= p < n_time:
            time_slots[p] = time_labels.get(label, label)

    # C 序步长：最后一维变化最快
    strides = [1] * len(sizes)
    acc = 1
    for i in range(len(sizes) - 1, -1, -1):
        strides[i] = acc
        acc *= sizes[i]

    raw = payload.get("value")
    values: list[float | None] = [None] * n_time
    if isinstance(raw, dict):
        items: list[tuple[int, object]] = []
        for key, val in raw.items():
            try:
                items.append((int(key), val))
            except (TypeError, ValueError):
                continue
    elif isinstance(raw, list):
        items = list(enumerate(raw))
    else:
        items = []

    for linear, val in items:
        number = _num(val)
        if number is None:
            continue
        multi = [(linear // strides[d]) % sizes[d] for d in range(len(sizes))]
        t = multi[time_pos]
        if 0 <= t < n_time:
            values[t] = number if values[t] is None else values[t] + number

    labels: dict[str, str] = {}
    for dim in ids:
        if dim == "time":
            continue
        cat = (dims.get(dim) or {}).get("category") or {}
        index = cat.get("index") or {}
        cat_labels = cat.get("label") or {}
        if len(index) == 1:
            code = next(iter(index))
            labels[dim] = cat_labels.get(code, code)
        else:
            labels[dim] = (dims.get(dim) or {}).get("label") or dim

    unit, unit_label = None, None
    if "unit" in dims:
        cat = (dims["unit"] or {}).get("category") or {}
        index = cat.get("index") or {}
        cat_labels = cat.get("label") or {}
        if len(index) == 1:
            code = next(iter(index))
            unit = code
            unit_label = cat_labels.get(code, code)
        elif index:
            codes = sorted(index, key=index.get)
            unit = codes[0]
            unit_label = "，".join(cat_labels.get(c, c) for c in codes)

    return {
        "id": list(ids),
        "labels": labels,
        "time": time_slots,
        "values": values,
        "unit": unit,
        "unit_label": unit_label,
    }


async def _get(code: str, filters: dict[str, str]) -> dict:
    """真正打上游；任何失败都抛 ``RuntimeError``。"""
    params = {"format": "JSON", "lang": "EN", **filters}
    try:
        async with httpx.AsyncClient(timeout=90, follow_redirects=True) as client:
            response = await client.get(
                f"{_BASE}/{code}", params=params, headers={"User-Agent": "GGIP/1.0"})
            response.raise_for_status()
            payload = response.json()
    except httpx.HTTPError as exc:
        raise RuntimeError(f"Eurostat 数据集 {code} 请求失败: {exc}") from exc
    except ValueError as exc:
        raise RuntimeError(f"Eurostat 数据集 {code} 返回非 JSON: {exc}") from exc

    if not isinstance(payload, dict) or "id" not in payload:
        raise RuntimeError(f"Eurostat 数据集 {code} 返回体不是 JSON-stat: {str(payload)[:200]}")
    return payload


async def fetch(code: str, filters: dict[str, str] | None = None) -> dict:
    """取原始 JSON-stat payload；按 ``(code, frozenset(filters))`` 缓存 1 小时。

    维度过滤直接作为 query 参数（``{"geo": "DE"}``）。上游失败抛异常。
    """
    flat = {str(k): str(v) for k, v in (filters or {}).items()}
    key = (code, frozenset(flat.items()))
    hit = _cache.get(key)
    if hit is not None and hit[0] > time.time():
        return hit[1]
    payload = await _get(code, flat)
    _cache[key] = (time.time() + CACHE_TTL, payload)
    return payload


async def maritime_goods(country: str | None = None, series: str = "TOTAL") -> dict:
    """海运货物吞吐（``mar_go_aa``，单位千吨）。

    ``series`` 是货流方向，只接受 ``IN``/``OUT``/``TOTAL``。``country`` 可为国家或
    港口代码（``rep_mar``）；不传时不过滤报告实体，会命中多条序列（求和，可能
    重复计入聚合层级，建议显式指定国家/港口）。
    """
    want = str(series).strip().upper()
    if want not in _MARITIME_DIRECTIONS:
        raise ValueError(f"未知 direct（货流方向）: {series}；可选 {_MARITIME_DIRECTIONS}")

    filters: dict[str, str] = {"direct": want}
    if country:
        code = str(country).strip()
        # rep_mar 值做格式白名单：Eurostat 代码只含字母/数字/下划线（含 EU27_2020
        # 这类聚合码）——拦住引号/等号等改写查询语义的输入（审查报告 2.27）
        if not re.fullmatch(r"[A-Za-z0-9_]{1,40}", code):
            raise ValueError(f"国家/港口代码格式非法：{country!r}")
        filters["rep_mar"] = code

    parsed = parse_jsonstat(await fetch("mar_go_aa", filters))
    return {
        "dataset": "mar_go_aa",
        "series": want,
        "country": country,
        "unit": parsed["unit"] or "THS_T",
        "unit_label": "千吨",
        "labels": parsed["labels"],
        "time": parsed["time"],
        "values": parsed["values"],
        "attribution": ATTRIBUTION,
        "note": MARITIME_NOTE,
    }


async def aviation_movements(country: str | None = None, kind: str = "passengers") -> dict:
    """航空旅客/货运量（``avia_paoc`` / ``avia_gooc``，按年平均口径）。

    ``kind`` 只接受 ``passengers`` / ``freight``。``country``（``geo`` 国家代码）**必填**：
    不过滤 geo 会拉取约 50MB 全量数据。函数内部把 ``freq``/``unit``/``tra_meas``/
    ``tra_cov``/``schedule`` 一并收窄到单条序列。
    """
    want = str(kind).strip().lower()
    if want not in _AVIATION_KINDS:
        raise ValueError(f"未知 kind: {kind}；可选 {tuple(_AVIATION_KINDS)}")
    if not country:
        raise ValueError("country（geo 国家代码）必填：不过滤 geo 会拉取约 50MB 全量数据")

    code, tra_meas, unit = _AVIATION_KINDS[want]
    geo = str(country).strip()
    # geo 值做格式白名单（同 rep_mar：Eurostat 代码只含字母/数字/下划线，审查 2.27）
    if not re.fullmatch(r"[A-Za-z0-9_]{1,40}", geo):
        raise ValueError(f"country（geo 国家代码）格式非法：{country!r}")
    filters = {
        "geo": geo,
        "freq": "A",
        "tra_meas": tra_meas,
        "unit": unit,
        "schedule": "TOTAL",
        "tra_cov": "TOTAL",
    }
    parsed = parse_jsonstat(await fetch(code, filters))
    return {
        "dataset": code,
        "kind": want,
        "country": country,
        "unit": parsed["unit"],
        "unit_label": parsed["unit_label"],
        "labels": parsed["labels"],
        "time": parsed["time"],
        "values": parsed["values"],
        "attribution": ATTRIBUTION,
        "note": AVIATION_NOTE,
    }


async def airport_statistics(airport: str, kind: str = "passengers", frequency: str = "M") -> dict:
    airport = airport.strip().upper()
    if not re.fullmatch(r"[A-Z]{2}_[A-Z0-9]{4}", airport):
        raise ValueError("机场代码格式为国家_ICAO，如 DE_EDDF")
    if frequency not in {"M", "Q", "A"}:
        raise ValueError("频率只能为 M/月、Q/季度、A/年度")
    metrics = {"passengers": ("avia_paoa", "PAS_CRD", "PAS", "人次"),
               "freight": ("avia_gooa", "FRM_LD_NLD", "T", "吨"),
               "flights": ("avia_paoa", "CAF_PAS", "FLIGHT", "商业客运航班架次")}
    if kind not in metrics:
        raise ValueError("未知机场统计指标")
    dataset, measure, unit, label = metrics[kind]
    filters = {"rep_airp": airport, "freq": frequency, "tra_meas": measure,
               "unit": unit, "schedule": "TOTAL", "tra_cov": "TOTAL", "sinceTimePeriod": "2015"}
    parsed = _single_transport_series(await fetch(dataset, filters))
    return {**parsed, "dataset": dataset, "airport": airport, "kind": kind, "unit_label": label,
            "attribution": ATTRIBUTION, "note": "机场官方统计，非实时；客流为承运旅客，货邮为装卸货邮总吨数，航班指标仅含商业客运航班；缺失期保留为空。"}


async def port_statistics(port: str, kind: str = "containers", period_end: int = 2026) -> dict:
    port = port.strip().upper()
    if not re.fullmatch(r"[A-Z]{2}_[A-Z0-9]{6}", port):
        raise ValueError("港口代码格式如 NL_0NLRTM")
    if kind == "vessels":
        dataset = "mar_tf_qm"
        filters = {"rep_mar": port, "unit": "NR", "vessel": "TOTAL", "tonnage": "TOTAL", "sinceTimePeriod": "2015"}
        unit = "到港船次"
    elif kind == "containers":
        if period_end not in range(2008, 2027, 2):
            raise ValueError("集装箱数据分片末年须为 2008–2026 的偶数年")
        dataset = f"mar_go_qm_c{period_end}"
        filters = {"rep_mar": port, "unit": "TEU", "par_mar": "TOTAL", "direct": "TOTAL", "cargo": "TOTAL", "loadstat": "TOTAL"}
        unit = "TEU"
    else:
        raise ValueError("未知港口统计指标")
    parsed = _single_transport_series(await fetch(dataset, filters))
    return {**parsed, "dataset": dataset, "port": port, "kind": kind, "unit_label": unit,
            "attribution": ATTRIBUTION, "note": "港口季度官方统计，非实时；TEU 包含重箱与空箱，船次不是不同船舶数量；地区、方向和分类均过滤为单一合计口径。"}


def _single_transport_series(payload: dict) -> dict:
    if len(payload.get("id", [])) != len(payload.get("size", [])):
        raise RuntimeError("Eurostat 维度结构异常")
    for name, size in zip(payload.get("id", []), payload.get("size", []), strict=True):
        if name != "time" and size > 1:
            raise RuntimeError(f"Eurostat {name} 维度未收敛为单条序列，拒绝重复求和")
    return parse_jsonstat(payload)
