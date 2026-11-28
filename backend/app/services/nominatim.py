"""Nominatim geocoding API client (OpenStreetMap).

Usage policy: max 1 request per second (anonymous).
API docs: https://nominatim.org/release-docs/latest/api/Overview/
"""

from __future__ import annotations

import logging
from dataclasses import dataclass

import httpx

from app.config import settings

logger = logging.getLogger(__name__)


@dataclass
class GeocodingResult:
    """Parsed Nominatim search result."""

    display_name: str
    lat: float
    lon: float
    category: str | None
    type: str | None
    importance: float | None
    osm_id: int | None
    address: dict
    bbox: list[float] | None = None
    hazard_tags: dict[str, str] | None = None
    # OpenHistoricalMap 要素的有效期（start_date/end_date 原文拼接），仅历史检索返回。
    period: str | None = None


class NominatimClient:
    """Client for Nominatim geocoding API."""

    BASE_URL = "https://nominatim.openstreetmap.org"

    def __init__(self, client: httpx.AsyncClient | None = None, base_url: str | None = None) -> None:
        self._client = client
        if base_url:
            self.BASE_URL = base_url

    @property
    def client(self) -> httpx.AsyncClient:
        if self._client is None:
            self._client = httpx.AsyncClient(
                timeout=httpx.Timeout(10.0),
                headers={"User-Agent": settings.nominatim_user_agent},
            )
        return self._client

    async def close(self) -> None:
        if self._client is not None:
            await self._client.aclose()
            self._client = None

    async def search(
        self,
        query: str,
        limit: int = 10,
        language: str = "en",
        viewbox: tuple[float, float, float, float] | None = None,
        bounded: bool = False,
    ) -> list[GeocodingResult]:
        """Forward geocoding: search for a place by name.

        Args:
            query: Place name or address to search for.
            limit: Maximum number of results.
            language: Preferred language for results (Nominatim accepts a
                comma-separated fallback chain, e.g. "zh-CN,zh,en").
            viewbox: Optional (min_lon, min_lat, max_lon, max_lat) — biases
                ranking toward this area, or hard-restricts to it when
                ``bounded`` is true.
            bounded: When true with a viewbox set, only return results
                inside that box ("仅当前视图" 检索).

        Returns:
            List of GeocodingResult objects.
        """
        params: dict[str, str | int] = {
            "q": query,
            "format": "jsonv2",
            "limit": limit,
            "accept-language": language,
            "extratags": 1,
        }
        if viewbox is not None:
            min_lon, min_lat, max_lon, max_lat = viewbox
            # Nominatim's viewbox corners are left,top,right,bottom.
            params["viewbox"] = f"{min_lon},{max_lat},{max_lon},{min_lat}"
            if bounded:
                params["bounded"] = 1

        results = await self._raw_search(params)

        # Fuzzy fallback: a literal 0-result search on a name that only
        # differs by punctuation/spacing (common with pasted addresses or
        # CJK text with stray full-width spaces) shouldn't dead-end the
        # search — retry once with a normalized query before giving up.
        # Skipped for coordinate-looking queries (handled client-side) and
        # already-normalized queries (avoid a pointless duplicate request).
        if not results:
            normalized = " ".join(query.replace(",", " ").split())
            if normalized and normalized != query:
                params["q"] = normalized
                results = await self._raw_search(params)

        return results

    async def _raw_search(self, params: dict[str, str | int]) -> list[GeocodingResult]:
        """请求并解析。**失败时抛出**而非吞掉返回 []：

        geosearch 聚合层靠异常把该源标成 failed——吞掉后聚合层只能看到「0 结果」，
        会与自身「绝不把失败写成 0 结果」的契约相悖（审查报告 2.35）。
        places.py 的单源端点自行捕获并保持原有的空列表行为。"""
        try:
            response = await self.client.get(
                f"{self.BASE_URL}/search", params=params
            )
            response.raise_for_status()
            data = response.json()

            results: list[GeocodingResult] = []
            for item in data:
                bbox_raw = item.get("boundingbox")
                bbox = None
                if bbox_raw and len(bbox_raw) == 4:
                    try:
                        bbox = [float(v) for v in bbox_raw]
                    except (TypeError, ValueError):
                        bbox = None
                extra = item.get("extratags")
                hazard_tags = {
                    key: str(extra[key])
                    for key in ("hazard", "damage:event", "damage:type", "damage:date")
                    if isinstance(extra, dict) and extra.get(key) not in (None, "")
                } or None
                start = str(extra.get("start_date", "")) if isinstance(extra, dict) else ""
                end = str(extra.get("end_date", "")) if isinstance(extra, dict) else ""
                period = f"{start or '?'} – {end or '?'}" if (start or end) else None
                results.append(
                    GeocodingResult(
                        display_name=item.get("display_name", ""),
                        lat=float(item["lat"]),
                        lon=float(item["lon"]),
                        category=item.get("category"),
                        type=item.get("type"),
                        importance=item.get("importance"),
                        osm_id=item.get("osm_id"),
                        address=item.get("address", {}),
                        bbox=bbox,
                        hazard_tags=hazard_tags,
                        period=period,
                    )
                )
            return results
        except httpx.HTTPError as e:
            logger.error("Nominatim search error: %s", e)
            raise
        except Exception as e:
            logger.exception("Unexpected error in Nominatim search: %s", e)
            raise

    async def reverse(
        self,
        lat: float,
        lon: float,
        language: str = "en",
    ) -> GeocodingResult | None:
        """Reverse geocoding: get address from coordinates.

        Args:
            lat: Latitude.
            lon: Longitude.
            language: Preferred language for results.

        Returns:
            GeocodingResult or None on error.
        """
        params = {
            "lat": lat,
            "lon": lon,
            "format": "jsonv2",
            "accept-language": language,
        }

        try:
            response = await self.client.get(
                f"{self.BASE_URL}/reverse", params=params
            )
            response.raise_for_status()
            data = response.json()

            if "error" in data or "lat" not in data:
                return None

            return GeocodingResult(
                display_name=data.get("display_name", ""),
                lat=float(data["lat"]),
                lon=float(data["lon"]),
                category=data.get("category"),
                type=data.get("type"),
                importance=None,
                osm_id=data.get("osm_id"),
                address=data.get("address", {}),
            )
        except httpx.HTTPError as e:
            logger.error(
                "Nominatim reverse error for (%s, %s): %s", lat, lon, e
            )
            return None
        except Exception as e:
            logger.exception("Unexpected error in Nominatim reverse: %s", e)
            return None


# Module-level singleton
nominatim_client = NominatimClient()

# OpenHistoricalMap 自己部署的 Nominatim：同一套接口，数据是带有效期的历史要素（城市、行政区、道路等）。
ohm_nominatim_client = NominatimClient(base_url="https://nominatim.openhistoricalmap.org")
