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


class NominatimClient:
    """Client for Nominatim geocoding API."""

    BASE_URL = "https://nominatim.openstreetmap.org"

    def __init__(self, client: httpx.AsyncClient | None = None) -> None:
        self._client = client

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
    ) -> list[GeocodingResult]:
        """Forward geocoding: search for a place by name.

        Args:
            query: Place name or address to search for.
            limit: Maximum number of results.
            language: Preferred language for results.

        Returns:
            List of GeocodingResult objects.
        """
        params = {
            "q": query,
            "format": "jsonv2",
            "limit": limit,
            "accept-language": language,
        }

        try:
            response = await self.client.get(
                f"{self.BASE_URL}/search", params=params
            )
            response.raise_for_status()
            data = response.json()

            results: list[GeocodingResult] = []
            for item in data:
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
                    )
                )
            return results
        except httpx.HTTPError as e:
            logger.error("Nominatim search error for '%s': %s", query, e)
            return []
        except Exception as e:
            logger.exception("Unexpected error in Nominatim search: %s", e)
            return []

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
