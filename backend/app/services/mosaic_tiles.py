"""Fixed-origin imagery export proxy; preserve missing-tile status for the browser."""
from __future__ import annotations

import asyncio
from collections import OrderedDict
import time

import httpx
from fastapi import Response
from fastapi.responses import JSONResponse

_cache: OrderedDict[tuple, tuple[float, bytes, str, int]] = OrderedDict()
_slots = asyncio.Semaphore(8)


async def export_tile(source: str, z: int, x: int, y: int, release: int | None):
    if source not in {"esri", "wayback"} or not 0 <= z <= 19 or not (0 <= x < 2**z and 0 <= y < 2**z):
        return JSONResponse({"error": "无效的影像瓦片参数"}, status_code=400)
    if source == "wayback" and (release is None or not 1 <= release <= 10_000_000):
        return JSONResponse({"error": "请先选择有效的历史影像发布批次"}, status_code=400)
    if source == "esri":
        url = f"https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}?blankTile=false"
    else:
        url = f"https://wayback.maptiles.arcgis.com/arcgis/rest/services/World_Imagery/WMTS/1.0.0/default028mm/MapServer/tile/{release}/{z}/{y}/{x}"
    key = (source, release, z, x, y)
    cached = _cache.get(key)
    if cached and time.monotonic() - cached[0] < 600:
        _cache.move_to_end(key)
        return Response(cached[1], media_type=cached[2], status_code=cached[3])
    try:
        async with _slots:
            async with httpx.AsyncClient(timeout=15, follow_redirects=False) as client:
                async with client.stream("GET", url) as upstream:
                    if upstream.status_code in (404, 204):
                        _cache[key] = (time.monotonic(), b"", "application/octet-stream", 404)
                        while len(_cache) > 256:
                            _cache.popitem(last=False)
                        return Response(status_code=404)
                    if upstream.status_code != 200:
                        return JSONResponse({"error": f"影像上游 HTTP {upstream.status_code}", "upstream_status": upstream.status_code}, status_code=upstream.status_code if upstream.status_code in (401, 403, 429) else 502)
                    content_type = upstream.headers.get("content-type", "").split(";")[0]
                    if content_type not in {"image/jpeg", "image/png", "image/webp"}:
                        return JSONResponse({"error": "影像上游未返回图片"}, status_code=502)
                    data = bytearray()
                    async for chunk in upstream.aiter_bytes():
                        data.extend(chunk)
                        if len(data) > 2 * 1024 * 1024:
                            return JSONResponse({"error": "影像瓦片过大"}, status_code=502)
        payload = bytes(data)
        _cache[key] = (time.monotonic(), payload, content_type, 200)
        # Bound both entry count and byte size; never cache arbitrary URLs or credentials.
        while len(_cache) > 256 or sum(len(item[1]) for item in _cache.values()) > 16 * 1024 * 1024:
            _cache.popitem(last=False)
        return Response(payload, media_type=content_type, headers={"Cache-Control": "public, max-age=600"})
    except httpx.HTTPError:
        return JSONResponse({"error": "影像上游连接失败或超时"}, status_code=502)
