"""UN/LOCODE 全球贸易运输地点代码服务。

数据源为联合国欧洲经济委员会（UNECE）公开发布的 UN/LOCODE 代码表
（https://unlocode.unece.org/downloads/unlocode-latest.zip），覆盖全球的港口、机场、
公路/铁路场站、内陆物流中心与边境口岸，**完全公开、无需任何密钥**。

压缩包内 `release/csv/UNLOCODE CodeListPart{1,2,3}.csv` 是同一张表按行拆分，无表头；
本模块只读取这三个 CSV 成员，不碰同包内体积庞大的 `.ttl` / `.xml`。解析结果**本地优先**：
先用 `local_data.local_file_or_none` 找已下载的本地 zip，缺失时才回退到上游下载。
"""

from __future__ import annotations

import asyncio
import csv
import io
import re
import sys
import zipfile
from pathlib import Path
from typing import Iterable

import httpx

from app.services import local_data

DATASET_ID = "unlocode"
SOURCE_URL = "https://unlocode.unece.org/downloads/unlocode-latest.zip"
CSV_MEMBER_PREFIX = "release/csv/UNLOCODE CodeListPart"

ATTRIBUTION = "UNECE（联合国欧洲经济委员会）UN/LOCODE 代码表；引用与再发布须注明 UNECE 来源"

# 功能码位序：第 i 位**通常**等于 str(i) 即具备该功能（UN/LOCODE 规范）。
# 但实测有两处例外，见 parse_function() 的说明：第 8 位用字母 B（边境口岸），
# 第 1 位可能是 0（功能未标明）。FUNCTIONS 只保留"位号即数字"的 1–7 位。
FUNCTIONS: dict[str, str] = {
    "1": "port",
    "2": "rail",
    "3": "road",
    "4": "airport",
    "5": "post",
    "6": "inland",
    "7": "pipeline",
}

FUNCTION_ZH: dict[str, str] = {
    "port": "港口",
    "rail": "铁路场站",
    "road": "公路场站",
    "airport": "机场",
    "post": "邮局",
    "inland": "多式联运/内陆清关",
    "pipeline": "管道",
    "border": "边境口岸",
    "unknown": "功能未标明",
}

# 纬度为 DDMM 或 DDMMSS + N/S，经度为 DDDMM 或 DDDMMSS + E/W；位数会变，故用正则分别匹配。
_LAT_RE = re.compile(r"(\d{2})(\d{2})(\d{2})?\s*([NS])")
_LON_RE = re.compile(r"(\d{3})(\d{2})(\d{2})?\s*([EW])")

try:  # CSV 备注偶有长文本；Windows 上 C long 为 32 位，直接设 sys.maxsize 会溢出。
    csv.field_size_limit(sys.maxsize)
except OverflowError:  # pragma: no cover - 取决于平台
    csv.field_size_limit(2**31 - 1)

# 缓存键 → (items, meta)。本地文件键为 (路径, mtime_ns, size)，上游下载键为 "upstream"。
_cache: dict[object, tuple[list[dict], dict]] = {}


def _coord(match: re.Match[str], max_deg: int) -> float | None:
    deg = int(match.group(1))
    minutes = int(match.group(2))
    seconds = int(match.group(3) or 0)
    if deg > max_deg or minutes > 59 or seconds > 59:
        return None
    value = deg + minutes / 60 + seconds / 3600
    if match.group(4) in ("S", "W"):
        value = -value
    return value


def parse_coords(text: str) -> tuple[float | None, float | None]:
    """解析 "4230N 00131E" 形式的经纬度；无法解析或为空返回 (None, None)，绝不猜 0,0。"""
    if not text:
        return None, None
    lat_match = _LAT_RE.search(text)
    lon_match = _LON_RE.search(text)
    lat = _coord(lat_match, 90) if lat_match else None
    lon = _coord(lon_match, 180) if lon_match else None
    return lat, lon


def parse_function(code: str) -> list[str]:
    """8 位功能码 → 功能键列表，按位置顺序；空串或全横线返回 []。

    **实测修正**：本模块最初按"第 i 位等于 str(i)"实现，这在真实 11.6 万行里有问题——
      · 第 1–7 位确实是该位数字（`1`=港口 … `7`=管道），实测与规范一致；
      · 第 8 位用的是**字母 `B`**（边境口岸，489 条），从不出现数字 `8`；
        只认 `8` 会让 `border` 恒为 0，等于把 489 条口岸漏报；
      · 第 1 位还可能是 `0`（功能未标明，910 条）——它既不是港口，也不该被当成"无功能"丢掉。
    """
    if not code:
        return []
    out: list[str] = []
    for index in range(8):
        if index >= len(code):
            break
        char = code[index]
        if index == 0 and char == "0":
            out.append("unknown")
        elif index == 7 and char in ("B", "8"):
            out.append("border")
        elif char == str(index + 1):
            out.append(FUNCTIONS[char])
    return out


def parse_rows(rows: Iterable[list[str]]) -> list[dict]:
    """把 CSV 行序列转成记录列表；列数不足 12 或国家/地点码为空的行跳过。"""
    items: list[dict] = []
    for row in rows:
        if len(row) < 12:
            continue
        country = row[1].strip().upper()
        location = row[2].strip().upper()
        if not country or not location:
            continue
        function = row[6].strip()
        lat, lon = parse_coords(row[10])
        items.append({
            "code": country + location,
            "country": country,
            "location": location,
            "name": row[3].strip(),
            "name_ascii": row[4].strip(),
            "subdivision": row[5].strip(),
            "function": function,
            "functions": parse_function(function),
            "status": row[7].strip(),
            "iata": row[9].strip(),
            "date": row[8].strip(),
            "lat": lat,
            "lon": lon,
        })
    return items


def read_zip(data: bytes) -> list[dict]:
    """解析 UN/LOCODE zip 字节；只读 CSV_MEMBER_PREFIX 开头的成员，按名排序后拼接。"""
    items: list[dict] = []
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        names = sorted(name for name in archive.namelist() if name.startswith(CSV_MEMBER_PREFIX))
        for name in names:
            with archive.open(name) as handle:
                text = io.TextIOWrapper(handle, encoding="utf-8-sig", errors="replace", newline="")
                items.extend(parse_rows(csv.reader(text)))
    return items


def _rank(item: dict, query: str) -> int | None:
    code = item["code"].lower()
    if code == query:
        return 0
    if code.startswith(query):
        return 1
    name = item["name"].lower()
    name_ascii = item["name_ascii"].lower()
    if name.startswith(query) or name_ascii.startswith(query):
        return 2
    if query in name or query in name_ascii:
        return 3
    iata = (item.get("iata") or "").lower()
    if iata and iata.startswith(query):
        return 3
    return None


def search(
    items: list[dict],
    query: str,
    *,
    function: str | None = None,
    country: str | None = None,
    limit: int = 50,
    offset: int = 0,
) -> tuple[list[dict], int]:
    """检索并分页，返回 (当前页, 过滤后总数)。

    排序口径：code 完全相等 > code 前缀 > 名称前缀 > 其余（名称子串 / IATA 匹配）；
    同级按 code 升序，保证分页稳定不重不漏。
    """
    query_key = (query or "").strip().lower()
    country_key = (country or "").strip().lower()
    rows = [
        item
        for item in items
        if (not function or function in item["functions"])
        and (not country_key or item["country"].lower() == country_key)
    ]
    if query_key:
        matched = [(rank, item) for item in rows if (rank := _rank(item, query_key)) is not None]
        matched.sort(key=lambda pair: (pair[0], pair[1]["code"]))
        rows = [item for _, item in matched]
    else:
        rows.sort(key=lambda item: item["code"])
    total = len(rows)
    page = rows[offset: offset + limit] if limit > 0 else []
    return page, total


def lookup(items: list[dict], code: str) -> dict | None:
    """按 code 精确查找（不区分大小写），未命中返回 None。"""
    target = (code or "").strip().upper()
    if not target:
        return None
    for item in items:
        if item["code"] == target:
            return item
    return None


def stats(items: list[dict]) -> dict:
    """条目总数、国家数、按功能计数，以及**坐标覆盖率**。

    坐标覆盖率必须一并给出：实测整体 80.5% 有条目坐标，但**机场类只有 33.9%**
    （9,084 条里 3,076 条）。界面若不说这一点，用户会以为筛出来的机场都能落图。
    """
    by_function: dict[str, int] = dict.fromkeys(FUNCTION_ZH, 0)
    countries: set[str] = set()
    with_coords = 0
    for item in items:
        countries.add(item["country"])
        if item.get("lat") is not None and item.get("lon") is not None:
            with_coords += 1
        for name in item["functions"]:
            if name in by_function:
                by_function[name] += 1
    return {
        "count": len(items),
        "countries": len(countries),
        "by_function": by_function,
        "with_coords": with_coords,
        "without_coords": len(items) - with_coords,
    }


def _local_zip_path() -> Path | None:
    try:
        return local_data.local_file_or_none(DATASET_ID)
    except (KeyError, ValueError, OSError):
        return None


async def _fetch_upstream() -> bytes:
    try:
        async with httpx.AsyncClient(timeout=120, follow_redirects=True) as client:
            response = await client.get(SOURCE_URL, headers={"User-Agent": "GGIP/1.0"})
            response.raise_for_status()
            return response.content
    except httpx.HTTPError as exc:
        raise RuntimeError(f"UN/LOCODE 上游下载失败: {exc}") from exc


async def entries() -> tuple[list[dict], dict]:
    """返回 (记录列表, meta)。本地优先，缺失时下载上游；解析结果按文件标识缓存。

    下载失败且无本地文件时抛 RuntimeError，不以空列表伪装成"没有数据"。
    """
    path = _local_zip_path()
    key: object = "upstream"
    if path is not None:
        try:
            stat = path.stat()
        except OSError:
            path = None
        else:
            key = (str(path), stat.st_mtime_ns, stat.st_size)
    hit = _cache.get(key)
    if hit is not None:
        return hit

    data: bytes | None = None
    source = "upstream"
    if path is not None:
        try:
            data = await asyncio.to_thread(path.read_bytes)
        except OSError:
            data = None
        else:
            source = "local"
    if data is None:
        key = "upstream"
        data = await _fetch_upstream()
        source = "upstream"

    parsed = await asyncio.to_thread(read_zip, data)
    summary = stats(parsed)
    meta = {
        "count": summary["count"],
        "source": source,
        "by_function": summary["by_function"],
        "countries": summary["countries"],
        # 坐标覆盖率一并下发：机场类只有约三分之一有坐标，界面必须说明，
        # 否则用户会以为筛出来的机场都能落图。
        "with_coords": summary["with_coords"],
        "without_coords": summary["without_coords"],
    }
    _cache[key] = (parsed, meta)
    return parsed, meta


def reset_cache() -> None:
    """清空内存缓存（测试用）。"""
    _cache.clear()
