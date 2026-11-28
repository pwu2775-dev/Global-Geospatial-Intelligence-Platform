"""US Census Bureau 人口普查服务（需密钥）。

数据源：美国人口普查局官方 API，2020 十年普查 `dec/pl`（P.L. 94-171 重划选区数据），
`P1_001N` = 该地理单元 2020 年总人口：

  https://api.census.gov/data/2020/dec/pl?get=NAME,P1_001N&for=state:*&key={KEY}
  https://api.census.gov/data/2020/dec/pl?get=NAME,P1_001N&for=county:*&in=state:{FIPS}&key={KEY}

三个必须处理的真实陷阱：

1. **无 key / 假 key 返回 HTML 页（title=Missing Key / Invalid Key），不是 JSON**。
   故无 key 时必须**短路**，不请求上游——否则拿回来的是 HTML，解析必炸，且白白
   暴露一次无效请求。key 走 query 参数 `key=`。
2. **缺失就是缺失**：空串或非数字 → `None`，**绝不写 0**（0 是合法人口值）。
3. 这是**权威官方登记数**（十年一度，逐户普查），与 WorldPop 的模型估算不同。

密钥统一走项目 `key_store`（信源 id=`census`，主控已登记）。
"""

from __future__ import annotations

import time

import httpx

from app.core.redact import upstream_error_text
from app.services.key_store import key_store

_BASE = "https://api.census.gov/data/2020/dec/pl"
ATTRIBUTION = "US Census Bureau · 2020 十年普查 · 权威官方人口统计"
CENSUS_NOTE = ("未配置 CENSUS_API_KEY。免费申请：https://api.census.gov/data/key_signup.html ，"
               "在「密钥」面板填写后启用。")
_STATES_NOTE = "仅美国州级（50 州 + DC + 属地），2020 十年普查 P1_001N 总人口；官方登记数，非估算。"
_COUNTIES_NOTE = "仅该州下辖县（county），2020 十年普查 P1_001N 总人口；官方登记数，非估算。"

_TTL = 24 * 3600

_cache: dict[tuple, tuple[float, dict]] = {}


def reset_cache() -> None:
    """清空内存缓存（测试用）。"""
    _cache.clear()


def _population(value: object) -> int | None:
    """空串 / 非数字 → None；**不写 0**。"""
    if value is None:
        return None
    text = str(value).strip()
    if not text:
        return None
    try:
        return int(text)
    except ValueError:
        try:
            return int(float(text))
        except ValueError:
            return None


def parse_rows(payload: list) -> list[dict]:
    """Census JSON 数组 → [{"name","population","fips"}]。

    输入首行是列头（如 `["NAME","P1_001N","state"]`），其后是数据行。
    `fips` 取**最后一列**（state 或 county 依端点而定）；population 转 int，
    空串/非数字 → None。
    """
    if not isinstance(payload, list) or len(payload) < 2:
        return []
    header = payload[0]
    if not isinstance(header, list):
        raise ValueError("Census payload 首行不是列头")
    try:
        name_idx = header.index("NAME")
    except ValueError:
        name_idx = 0
    try:
        pop_idx = header.index("P1_001N")
    except ValueError:
        pop_idx = 1
    fips_idx = len(header) - 1
    out: list[dict] = []
    for row in payload[1:]:
        if not isinstance(row, list):
            continue
        name = row[name_idx] if name_idx < len(row) else None
        pop = _population(row[pop_idx] if pop_idx < len(row) else None)
        fips = row[fips_idx] if fips_idx < len(row) else None
        out.append({
            "name": name,
            "population": pop,
            "fips": fips if fips is None else str(fips),
        })
    return out


def _sort_desc(rows: list[dict]) -> list[dict]:
    """按人口降序；无人口值的排最后，同级按 fips 升序保证稳定。"""
    rows.sort(key=lambda r: (
        0 if r["population"] is not None else 1,
        -(r["population"] or 0),
        r["fips"] or "",
    ))
    return rows


def _disabled() -> dict:
    return {"enabled": False, "note": CENSUS_NOTE, "note_id": "censusMissingKey"}


async def _fetch(params: dict, key: str) -> list:
    try:
        async with httpx.AsyncClient(timeout=30, follow_redirects=True) as client:
            response = await client.get(
                _BASE, params={**params, "key": key},
                headers={"User-Agent": "GGIP/1.0"},
            )
            response.raise_for_status()
            return response.json()
    except httpx.HTTPError as exc:
        # Census 把 key 放在请求网址参数里，str(exc) 会带完整网址——健康记录与
        # 对外异常文案都只保留状态码/类名（审查报告 1.3）
        key_store.report_failure("census", f"请求失败: {upstream_error_text(exc)}")
        raise RuntimeError(f"US Census 请求失败: {upstream_error_text(exc)}") from exc
    except ValueError as exc:
        key_store.report_failure("census", "返回非 JSON（疑似密钥无效）")
        raise RuntimeError(f"US Census 返回非 JSON: {exc}") from exc


async def states() -> dict:
    """美国州级 2020 年总人口，按人口降序；无 key 时短路返回 enabled=False。"""
    if not key_store.is_configured("census"):
        return _disabled()
    key = key_store.active_value("census")
    if not key:
        return _disabled()

    key_cache = ("states",)
    now = time.time()
    hit = _cache.get(key_cache)
    if hit is not None and now - hit[0] < _TTL:
        return dict(hit[1])

    payload = await _fetch({"get": "NAME,P1_001N", "for": "state:*"}, key)
    rows = _sort_desc(parse_rows(payload))
    result = {
        "enabled": True,
        "dataset": "2020 dec/pl",
        "states": rows,
        "count": len(rows),
        "attribution": ATTRIBUTION,
        "note": _STATES_NOTE,
        "note_id": "censusStatesScope",
    }
    _cache[key_cache] = (now, result)
    return dict(result)


async def counties(state_fips: str) -> dict:
    """某州下辖县的 2020 年总人口，按人口降序；无 key 时短路返回 enabled=False。"""
    if not key_store.is_configured("census"):
        return _disabled()
    key = key_store.active_value("census")
    if not key:
        return _disabled()

    fips = (state_fips or "").strip()
    if not fips:
        raise ValueError("state_fips 不能为空")

    key_cache = ("counties", fips)
    now = time.time()
    hit = _cache.get(key_cache)
    if hit is not None and now - hit[0] < _TTL:
        return dict(hit[1])

    payload = await _fetch(
        {"get": "NAME,P1_001N", "for": "county:*", "in": f"state:{fips}"}, key)
    rows = _sort_desc(parse_rows(payload))
    result = {
        "enabled": True,
        "dataset": "2020 dec/pl",
        "state": fips,
        "counties": rows,
        "count": len(rows),
        "attribution": ATTRIBUTION,
        "note": _COUNTIES_NOTE,
        "note_id": "censusCountiesScope",
    }
    _cache[key_cache] = (now, result)
    return dict(result)
