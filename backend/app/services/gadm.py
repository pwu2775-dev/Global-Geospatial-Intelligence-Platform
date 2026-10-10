"""GADM 全球行政区划边界服务（免密钥）。

数据源：GADM（Database of Global Administrative Areas）v4.1，直接以 GeoJSON 提供
各国各级行政区划边界：

  https://geodata.ucdavis.edu/gadm/gadm4.1/json/gadm41_{ISO3}_{level}.json

level 0=国界、1=省/州、2=市/县、3=更低（小国常常没有 level 2/3）。实测
`gadm41_CHN_0.json` 返回 200、约 1.25 MB。目录页（同路径去掉文件名）是 HTML，
能正则提取 254 个 ISO3，但**目录里没有国家名**，故国家清单在本模块硬编码为
主要国家子集（中文名便于界面展示）。

三个必须写明的诚实点：

1. **不构成官方领土主张**。GADM 是第三方整理边界，对争议地区的画法并不等于任何
   一方官方立场——note 里必须写清楚，本平台只作参考图层。
2. **原始 GeoJSON 透传**：不在服务层裁剪、简化或改写 feature，避免丢失属性字段。
3. **上游 404 ⇒ 抛异常**，不返回空 features 冒充「该国没有边界」——小国没有
   level 2/3 是正常的，但「上游明确找不到」与「确实没有下级区划」不应混为一谈。
"""

from __future__ import annotations

import time

import httpx

_BASE = "https://geodata.ucdavis.edu/gadm/gadm4.1/json"
ATTRIBUTION = "GADM（全球行政区划数据库）· v4.1"
NOTE = "GADM 行政区划边界系第三方整理，不构成官方领土主张；本平台仅作参考图层"

_LEVELS = (0, 1, 2, 3)
_TTL = 24 * 3600  # 行政区划几乎不变，缓存 24h

# 主要国家子集：(ISO3 标准三字码, 中文名)。故意不覆盖全部 254 个 ISO3——
# 完整清单可由目录页正则提取，但目录页没有国家名，界面下拉用中文更友好。
COUNTRIES: list[tuple[str, str]] = [
    ("USA", "美国"), ("CHN", "中国"), ("RUS", "俄罗斯"), ("JPN", "日本"),
    ("IND", "印度"), ("BRA", "巴西"), ("DEU", "德国"), ("GBR", "英国"),
    ("FRA", "法国"), ("ITA", "意大利"), ("CAN", "加拿大"), ("AUS", "澳大利亚"),
    ("KOR", "韩国"), ("IDN", "印尼"), ("MEX", "墨西哥"), ("TUR", "土耳其"),
    ("SAU", "沙特"), ("NGA", "尼日利亚"), ("EGY", "埃及"), ("ZAF", "南非"),
    ("ARG", "阿根廷"), ("ESP", "西班牙"), ("NLD", "荷兰"), ("POL", "波兰"),
    ("UKR", "乌克兰"), ("SWE", "瑞典"), ("NOR", "挪威"), ("FIN", "芬兰"),
    ("CHE", "瑞士"), ("AUT", "奥地利"), ("THA", "泰国"), ("VNM", "越南"),
    ("PHL", "菲律宾"), ("MYS", "马来西亚"), ("PAK", "巴基斯坦"), ("IRN", "伊朗"),
    ("IRQ", "伊拉克"), ("ISR", "以色列"), ("NZL", "新西兰"), ("CHL", "智利"),
    ("PER", "秘鲁"), ("COL", "哥伦比亚"), ("VEN", "委内瑞拉"), ("CUB", "古巴"),
    ("KEN", "肯尼亚"), ("ETH", "埃塞俄比亚"),
]

# 键 (iso3, level) → (存入时间戳, 结果)；结果按国家+层级缓存（几乎不变）。
_cache: dict[tuple[str, int], tuple[float, dict]] = {}


def reset_cache() -> None:
    """清空内存缓存（测试用）。"""
    _cache.clear()


def country_list() -> list[dict]:
    """硬编码国家子集 → [{"iso3","name_zh"}]，按中文名排序。"""
    return [{"iso3": iso3, "name_zh": name_zh} for iso3, name_zh in sorted(COUNTRIES, key=lambda x: x[1])]


async def region(iso3: str, level: int = 0) -> dict:
    """取某国某级行政区划的原始 GeoJSON + 元数据。

    - level 只能是 0/1/2/3，否则 ValueError；
    - iso3 转大写；结果按 (iso3, level) 缓存 24h；
    - 上游 404 → RuntimeError（不返回空 features 冒充「无边界」）。
    """
    code = (iso3 or "").strip().upper()
    if not code:
        raise ValueError("iso3 不能为空")
    if level not in _LEVELS:
        raise ValueError(f"非法 level: {level}（仅支持 0/1/2/3）")

    key = (code, level)
    now = time.time()
    hit = _cache.get(key)
    if hit is not None and now - hit[0] < _TTL:
        return dict(hit[1])

    url = f"{_BASE}/gadm41_{code}_{level}.json"
    try:
        async with httpx.AsyncClient(timeout=120, follow_redirects=True) as client:
            response = await client.get(url, headers={"User-Agent": "GGIP/1.0"})
    except httpx.HTTPError as exc:
        raise RuntimeError(f"GADM {code} L{level} 请求失败: {exc}") from exc

    if response.status_code == 404:
        raise RuntimeError(f"GADM 无 {code} 的 level {level} 边界数据（上游 404）")
    try:
        response.raise_for_status()
    except httpx.HTTPError as exc:
        raise RuntimeError(f"GADM {code} L{level} 上游返回 HTTP {response.status_code}") from exc
    try:
        payload = response.json()
    except ValueError as exc:
        raise RuntimeError(f"GADM {code} L{level} 返回非 JSON: {exc}") from exc

    features = payload.get("features") or []
    result = {
        "iso3": code,
        "level": level,
        "type": payload.get("type") or "FeatureCollection",
        "features": features,
        "count": len(features),
        "attribution": ATTRIBUTION,
        "note": NOTE,
    }
    _cache[key] = (now, result)
    return dict(result)
