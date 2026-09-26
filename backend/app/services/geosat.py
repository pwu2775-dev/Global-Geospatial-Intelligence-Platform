"""静止卫星云图（NASA GIBS：GOES-East/West、Himawari-9）各图层的最新可用时刻。

GIBS 的瓦片本身由浏览器直连（网络墨卡托 WMTS，无需密钥），后端只负责一件事：
读 GetCapabilities（约 5.8 MB，只需其中 11 个图层的 Time 维度默认值）并缓存，告诉前端"最新一帧是几点"，
免得前端盲猜时刻请到空白瓦片。GIBS 的影像相对实际拍摄有约 1 小时延迟，帧间隔 10 分钟。
"""

from __future__ import annotations

import re
import time

import httpx

CAPS_URL = "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/1.0.0/WMTSCapabilities.xml"
TTL_S = 600
STEP_MINUTES = 10

LAYER_IDS = [
    "GOES-East_ABI_GeoColor", "GOES-East_ABI_Band2_Red_Visible_1km", "GOES-East_ABI_Band13_Clean_Infrared", "GOES-East_ABI_Air_Mass",
    "GOES-West_ABI_GeoColor", "GOES-West_ABI_Band2_Red_Visible_1km", "GOES-West_ABI_Band13_Clean_Infrared", "GOES-West_ABI_Air_Mass",
    "Himawari_AHI_Band3_Red_Visible_1km", "Himawari_AHI_Band13_Clean_Infrared", "Himawari_AHI_Air_Mass",
]

ATTRIBUTION = ("NASA GIBS / EOSDIS；GOES-R ABI（NOAA/NASA）、Himawari-9 AHI（日本气象厅 JMA）。"
               "影像相对实际拍摄约有 1 小时延迟，帧间隔 10 分钟。")


def parse_latest(xml: str, layer_ids: list[str]) -> dict[str, str]:
    out: dict[str, str] = {}
    for lid in layer_ids:
        i = xml.find(f"<ows:Identifier>{lid}</ows:Identifier>")
        if i < 0:
            continue
        end = xml.find("</Layer>", i)
        seg = xml[i: end if end > 0 else i + 4000]
        m = re.search(r"<Default>([^<]+)</Default>", seg)
        if m:
            out[lid] = m.group(1).strip()
    return out


_cache: dict[str, tuple[float, dict]] = {}


def _reset_cache() -> None:
    _cache.clear()


def _expire_cache() -> None:
    for k, (_, v) in list(_cache.items()):
        _cache[k] = (0.0, v)


async def _fetch_capabilities() -> str:
    async with httpx.AsyncClient(timeout=60, follow_redirects=True) as c:
        r = await c.get(CAPS_URL, headers={"User-Agent": "GGIP/1.0"})
        r.raise_for_status()
        return r.text


async def get_latest() -> tuple[dict[str, str], bool]:
    """(各图层最新时刻, 是否为过期旧数据)；冷启动失败抛异常。"""
    now = time.time()
    hit = _cache.get("latest")
    if hit and now - hit[0] < TTL_S:
        return hit[1], False
    try:
        latest = parse_latest(await _fetch_capabilities(), LAYER_IDS)
    except Exception:
        if hit:
            return hit[1], True
        raise
    _cache["latest"] = (now, latest)
    return latest, False
