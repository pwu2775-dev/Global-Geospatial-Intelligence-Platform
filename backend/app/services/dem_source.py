"""雨滴流向等后端 DEM 消费者的高程源选择：Mapterhorn（有高精度覆盖时）优先，否则 AWS Terrarium。

Mapterhorn（https://mapterhorn.com，免费公共瓦片，Cloudflare 赞助，未见公开限流条款）：
  · 地址 https://tiles.mapterhorn.com/{z}/{x}/{y}.webp，terrarium 编码，512×512；
  · 全球只到 z12（Copernicus GLO-30，约 30 m，与 AWS 同档）；更高缩放只在有高精度数据的地区才有，
    超出覆盖返回 404，**不会自动退到上一级**（实测：苏黎世 z17、东京/丹佛 z16、宫崎 z14、广州仅 z12）。
所以不能无脑切换：先探测落点所在 z13 瓦片是否存在，存在才用 Mapterhorn z13（512 px，赤道约 9.6 m/像素），
否则沿用 AWS Terrarium z12。探测结果按瓦片缓存；探测失败（网络/限流）一律当作"没有覆盖"，保证随时能退回 AWS。
没有社区公布的 SLA，所以 AWS 始终是兜底。
"""

from __future__ import annotations

import math
from collections import OrderedDict
from dataclasses import dataclass

import httpx

from app.services.terrarium import TERRARIUM_URL

MAPTERHORN_URL = "https://tiles.mapterhorn.com/{z}/{x}/{y}.webp"
MAPTERHORN_ZOOM = 13
ATTRIBUTION_MAPTERHORN = "© Mapterhorn（地形数据来自多个开放数据源，署名见 mapterhorn.com/attribution）"
ATTRIBUTION_AWS = "AWS Terrain Tiles (Mapzen Terrarium)"


@dataclass(frozen=True)
class DemSource:
    name: str            # "aws" | "mapterhorn"
    label: str
    url: str
    tile_size: int
    zoom: int
    max_tile_fetch: int  # 一次追踪最多取这么多块瓦片（512 px 的瓦片覆盖面积是同级 256 px 的 1/4，需要更多块）
    ext: str


AWS = DemSource("aws", ATTRIBUTION_AWS, TERRARIUM_URL, 256, 12, 400, "png")


def mapterhorn_source(zoom: int = MAPTERHORN_ZOOM) -> DemSource:
    return DemSource("mapterhorn", ATTRIBUTION_MAPTERHORN, MAPTERHORN_URL, 512, zoom, 900, "webp")


def tile_of(lon: float, lat: float, z: int) -> tuple[int, int]:
    n = 2 ** z
    lat = max(-85.05112878, min(85.05112878, lat))
    x = int((lon + 180) / 360 * n)
    y = int((1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n)
    return max(0, min(n - 1, x)), max(0, min(n - 1, y))


_coverage: "OrderedDict[tuple[int, int, int], bool]" = OrderedDict()
_COVERAGE_CAP = 2000


async def mapterhorn_covers(client: httpx.AsyncClient, lon: float, lat: float, zoom: int = MAPTERHORN_ZOOM) -> bool:
    """落点所在的 Mapterhorn z{zoom} 瓦片是否存在（HEAD 探测，按瓦片缓存；失败按"没有"处理，且不缓存失败）。"""
    x, y = tile_of(lon, lat, zoom)
    key = (zoom, x, y)
    if key in _coverage:
        _coverage.move_to_end(key)
        return _coverage[key]
    try:
        r = await client.head(MAPTERHORN_URL.format(z=zoom, x=x, y=y), timeout=8.0)
    except httpx.HTTPError:
        return False
    if r.status_code == 200:
        covered = True
    elif r.status_code == 404:
        covered = False
    else:
        return False        # 429/5xx 等：不下结论、不缓存
    _coverage[key] = covered
    while len(_coverage) > _COVERAGE_CAP:
        _coverage.popitem(last=False)
    return covered


async def pick_source(client: httpx.AsyncClient, lon: float, lat: float, prefer: str = "auto") -> DemSource:
    """prefer: "auto"（有覆盖用 Mapterhorn）| "aws"（强制 AWS）。"""
    if prefer == "aws":
        return AWS
    return mapterhorn_source() if await mapterhorn_covers(client, lon, lat) else AWS
