"""Location photographs from the same Wikimedia index used by OsmAnd."""
from __future__ import annotations

import asyncio
import hashlib
import html
import math
import re
import time
from collections import OrderedDict
from urllib.parse import quote, unquote_plus, urlsplit

import httpx
from fastapi import APIRouter, HTTPException, Query, Response

router = APIRouter(prefix="/photos", tags=["photos"])
OSMAND = "https://osmand.net/routing/search/"
COMMONS_API = "https://commons.wikimedia.org/w/api.php"
HEADERS = {"User-Agent": "GGIP/0.1 (https://github.com/pwu2775-dev/Global-Geospatial-Intelligence-Platform; online location photo viewer)"}
MAX_IMAGE_BYTES = 32 * 1024 * 1024
_json_cache: dict[str, tuple[float, dict]] = {}
_image_cache: OrderedDict[str, tuple[float, bytes, str]] = OrderedDict()
_media_gate = asyncio.Semaphore(3)

def _plain(value, limit=2000) -> str:
    text = html.unescape(str(value or ""))
    text = re.sub(r"<(script|style)\b[^>]*>.*?</\1>", "", text, flags=re.I | re.S)
    return re.sub(r"\s+", " ", re.sub(r"<[^>]*>", "", text)).strip()[:limit]

def _filename(value: str) -> str:
    name = value.removeprefix("File:").replace(" ", "_")
    if len(name) > 600 or any(c in name for c in "/\\\r\n\x00") or ":" in name or name.startswith(".") or name.rsplit(".", 1)[-1].lower() not in {"jpg", "jpeg", "png", "webp", "gif"}:
        raise HTTPException(400, "不支持的图片文件名")
    return name

def _safe_media(url: str) -> str:
    try:
        parts = urlsplit(url)
        valid = parts.scheme == "https" and parts.hostname in {"data.osmand.net", "upload.wikimedia.org", "thumb.wikimedia.org"} and not parts.username and not parts.password and parts.port in (None, 443)
    except ValueError:
        valid = False
    if not valid:
        raise HTTPException(502, "照片来源地址无效")
    return url

def _license_url(license: str) -> str | None:
    code = license.upper().replace(" ", "-")
    match = re.fullmatch(r"CC-(BY(?:-SA)?)-(\d\.\d)", code)
    if match:
        return f"https://creativecommons.org/licenses/{match[1].lower()}/{match[2]}/"
    if code.startswith("CC0"):
        return "https://creativecommons.org/publicdomain/zero/1.0/"
    if re.fullmatch(r"Q\d+", code):
        return "https://www.wikidata.org/wiki/" + code
    return None

def _distance(lat, lon, a, b):
    p, q = math.radians(lat), math.radians(a)
    h = math.sin((q-p)/2)**2 + math.cos(p)*math.cos(q)*math.sin(math.radians(b-lon)/2)**2
    return 6371.0088 * 2 * math.asin(math.sqrt(min(1, max(0, h))))

def _bounds(lat, lon, radius):
    dy = radius / 111.32
    dx = min(180, radius / (111.32 * max(.01, math.cos(math.radians(lat)))))
    north, south = min(90, lat+dy), max(-90, lat-dy)
    west, east = lon-dx, lon+dx
    if west < -180:
        return [(north, south, -180, east), (north, south, west+360, 180)]
    if east > 180:
        return [(north, south, west, 180), (north, south, -180, east-360)]
    return [(north, south, west, east)]

async def _get_json(url, params, key, ttl=900):
    hit = _json_cache.get(key)
    if hit and time.monotonic()-hit[0] < ttl:
        return hit[1]
    try:
        async with httpx.AsyncClient(headers=HEADERS, timeout=10, follow_redirects=False) as client:
            result = await client.get(url, params=params)
            result.raise_for_status()
            if len(result.content) > 8 * 1024 * 1024:
                raise ValueError("response too large")
            data = result.json()
            if not isinstance(data, dict) or "error" in data or url.startswith(OSMAND) and not isinstance(data.get("features"), list):
                raise ValueError("invalid response")
    except (httpx.HTTPError, ValueError) as exc:
        raise HTTPException(503, "在线照片数据源暂不可用，请稍后重试") from exc
    if len(_json_cache) >= 256:
        _json_cache.pop(min(_json_cache, key=lambda k: _json_cache[k][0]))
    _json_cache[key] = (time.monotonic(), data)
    return data

def _photo(properties, coordinates=None, distance=None):
    raw = properties.get("imageTitle", "")
    if not isinstance(raw, str):
        return None
    if raw.startswith("https://"):
        try:
            _safe_media(raw)
        except HTTPException:
            return None
        raw = unquote_plus(urlsplit(raw).path.rsplit("/", 1)[-1])
    try:
        name = _filename(raw)
    except HTTPException:
        return None
    license = _plain(properties.get("license"), 100)
    return {"title": name, "label": name.rsplit(".", 1)[0].replace("_", " "), "author": _plain(properties.get("author"), 500), "license": license, "license_url": _license_url(license), "date": _plain(properties.get("date"), 100), "description": _plain(properties.get("description")), "source_url": "https://commons.wikimedia.org/wiki/File:" + quote(name, safe=""), "coordinates": coordinates, "distance_km": round(distance, 2) if distance is not None else None}

def _normalize(raw, lat, lon, radius, limit, located):
    photos, seen = [], set()
    for feature in raw.get("features", []) or []:
        if not isinstance(feature, dict):
            continue
        coordinates, distance = None, None
        if located:
            point = feature.get("geometry", {}).get("coordinates", [])
            if len(point) < 2 or not all(isinstance(v, (int, float)) and math.isfinite(v) for v in point[:2]):
                continue
            coordinates = point[:2]
            distance = _distance(lat, lon, point[1], point[0])
            if distance > radius:
                continue
        photo = _photo(feature.get("properties", {}), coordinates, distance)
        if photo and photo["title"] not in seen:
            seen.add(photo["title"])
            photos.append(photo)
    if located:
        photos.sort(key=lambda item: item["distance_km"])
    return photos[:limit]

async def _nearby(lat, lon, radius, limit):
    geo_features, places, warnings = [], [], []
    successes = 0
    for north, south, west, east in _bounds(lat, lon, radius):
        params = {"northWest": f"{north},{west}", "southEast": f"{south},{east}"}
        results = await asyncio.gather(
            _get_json(OSMAND+"get-wiki-images", params, f"geo:{params}"),
            _get_json(OSMAND+"get-wiki-data", {**params, "lang": "zh,en", "zoom": 14, "filters": ""}, f"places:{params}"), return_exceptions=True)
        for index, value in enumerate(results):
            if isinstance(value, Exception):
                warnings.append("附近照片暂不可用" if index == 0 else "关联地点暂不可用")
                continue
            successes += 1
            if index == 0:
                geo_features.extend(value.get("features", []))
                continue
            for feature in value.get("features", []):
                prop = feature.get("properties", {})
                point = feature.get("geometry", {}).get("coordinates", [])
                identifier = str(prop.get("id", "")).removeprefix("Q")
                if not identifier.isdigit() or len(point) < 2 or not all(isinstance(v, (int, float)) and math.isfinite(v) for v in point[:2]):
                    continue
                distance = _distance(lat, lon, point[1], point[0])
                if distance > radius:
                    continue
                name = prop.get("wikiTitle") or prop.get("name") or prop.get("wikiTitle:en") or f"Wikidata Q{identifier}"
                if isinstance(name, dict):
                    name = name.get("title") or name.get("zh") or name.get("en") or f"Wikidata Q{identifier}"
                places.append({"id": "Q"+identifier, "name": _plain(name, 150), "distance_km": round(distance, 2)})
    if not successes:
        raise HTTPException(503, "在线照片数据源暂不可用，请稍后重试")
    places = sorted({p["id"]: p for p in places}.values(), key=lambda p: p["distance_km"])[:20]
    return {"photos": _normalize({"features": geo_features}, lat, lon, radius, limit, True), "places": places, "warnings": sorted(set(warnings)), "radius_km": radius, "source": "OsmAnd / Wikimedia Commons"}

@router.get("/gallery")
async def gallery(lat: float = Query(ge=-90, le=90), lon: float = Query(ge=-180, le=180), radius: float = Query(default=5, ge=.2, le=30), limit: int = Query(default=60, ge=1, le=100), place: str = Query(default="nearby", pattern=r"^(nearby|Q[1-9]\d{0,14})$")):
    result = await _nearby(lat, lon, radius, limit)
    if place != "nearby":
        raw = await _get_json(OSMAND+"get-photos", {"wikidataId": place}, "place:"+place)
        result["photos"] = _normalize(raw, lat, lon, radius, limit, False)
    result["group"] = place
    return result

async def _info(title):
    name = _filename(title)
    data = await _get_json(COMMONS_API, {"action": "query", "format": "json", "prop": "imageinfo", "iiprop": "url|extmetadata|size", "iiurlwidth": 1280, "titles": "File:"+name}, "info:"+name, ttl=3600)
    page = next(iter(data.get("query", {}).get("pages", {}).values()), {})
    info = (page.get("imageinfo") or [None])[0]
    if not info:
        raise HTTPException(404, "未找到图片信息，请查看来源页面")
    meta = info.get("extmetadata", {})
    get = lambda key: _plain(meta.get(key, {}).get("value"))
    original = _safe_media(info.get("url", ""))
    preview = _safe_media(info.get("thumburl") or original)
    license_url = get("LicenseUrl")
    if urlsplit(license_url).hostname not in {"creativecommons.org", "www.creativecommons.org"}:
        license_url = None
    return {"author": get("Artist"), "license": get("LicenseShortName"), "license_url": license_url, "date": get("DateTimeOriginal") or get("DateTime"), "description": get("ImageDescription"), "original_url": original, "display_url": preview, "width": info.get("width"), "height": info.get("height")}

@router.get("/info")
async def info(title: str = Query(min_length=1, max_length=600)):
    return await _info(title)

async def _read_image(url, params):
    _safe_media(url)
    async with _media_gate:
        try:
            async with httpx.AsyncClient(headers=HEADERS, timeout=25, follow_redirects=False) as client:
                async with client.stream("GET", url, params=params) as result:
                    result.raise_for_status()
                    mime = result.headers.get("content-type", "").split(";", 1)[0]
                    if mime not in {"image/jpeg", "image/png", "image/webp", "image/gif"}:
                        raise HTTPException(502, "来源未返回可浏览的图片")
                    if int(result.headers.get("content-length", "0")) > MAX_IMAGE_BYTES:
                        raise HTTPException(413, "原图超过 32 MB，请前往来源页面下载")
                    body = bytearray()
                    async for chunk in result.aiter_bytes():
                        body.extend(chunk)
                        if len(body) > MAX_IMAGE_BYTES:
                            raise HTTPException(413, "原图超过 32 MB，请前往来源页面下载")
                    return bytes(body), mime
        except (httpx.HTTPError, ValueError) as exc:
            raise HTTPException(503, "图片暂不可用，请重试或打开来源页面") from exc

@router.get("/image")
async def image(title: str = Query(min_length=1, max_length=600), variant: str = Query(default="thumbnail", pattern="^(thumbnail|display|original)$"), download: bool = False):
    name = _filename(title)
    key = name+":"+variant
    hit = _image_cache.get(key)
    if hit and time.monotonic()-hit[0] < 1800:
        _image_cache.move_to_end(key)
        body, mime = hit[1:]
    else:
        if variant == "original":
            metadata = await _info(name)
            body, mime = await _read_image(metadata["original_url"], {})
        else:
            digest = hashlib.md5(name.encode("utf-8"), usedforsecurity=False).hexdigest()
            url = f"https://data.osmand.net/wikimedia/images-1280/{digest[0]}/{digest[:2]}/{quote(name, safe='')}"
            try:
                body, mime = await _read_image(url, {"width": 480} if variant == "thumbnail" else {})
            except HTTPException:
                metadata = await _info(name)
                body, mime = await _read_image(metadata["display_url"], {})
        if len(body) <= 2 * 1024 * 1024:
            _image_cache[key] = (time.monotonic(), body, mime)
            while _image_cache and sum(len(v[1]) for v in _image_cache.values()) > 32 * 1024 * 1024:
                _image_cache.popitem(last=False)
    headers = {"Cache-Control": "public, max-age=900", "X-Content-Type-Options": "nosniff"}
    if download:
        headers["Content-Disposition"] = f"attachment; filename=photo.{name.rsplit('.', 1)[-1]}; filename*=UTF-8''{quote(name, safe='')}"
    return Response(body, media_type=mime, headers=headers)
