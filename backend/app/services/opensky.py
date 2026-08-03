"""OpenSky Network API client for ADS-B aircraft data.

API docs: https://openskynetwork.github.io/opensky-api/
Rate limits (anonymous): 10-second intervals
"""

from __future__ import annotations

import logging
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Optional

import httpx

from app.config import settings

logger = logging.getLogger(__name__)

OPENSKY_STATES_URL = "https://opensky-network.org/api/states/all"
OPENSKY_TRACK_URL = "https://opensky-network.org/api/tracks/all"


@dataclass
class AircraftState:
    """Parsed ADS-B state vector for a single aircraft."""

    icao24: str
    callsign: str | None
    origin_country: str
    time_position: int | None
    last_contact: int
    longitude: float | None
    latitude: float | None
    altitude: float | None
    on_ground: bool
    velocity: float | None
    heading: float | None
    vertical_rate: float | None
    squawk: str | None
    spi: bool
    position_source: int


class OpenSkyClient:
    """Client for OpenSky Network REST API."""

    def __init__(self, client: httpx.AsyncClient | None = None) -> None:
        self._client = client
        self._username = settings.opensky_username or None
        self._password = settings.opensky_password or None

    @property
    def client(self) -> httpx.AsyncClient:
        if self._client is None:
            auth = None
            if self._username and self._password:
                auth = (self._username, self._password)
            self._client = httpx.AsyncClient(
                timeout=httpx.Timeout(30.0),
                auth=auth,
            )
        return self._client

    async def close(self) -> None:
        if self._client is not None:
            await self._client.aclose()
            self._client = None

    async def get_all_states(self) -> list[AircraftState]:
        """Fetch all current aircraft state vectors.

        Returns a list of parsed AircraftState objects.
        Returns empty list on error or no data.
        """
        try:
            response = await self.client.get(OPENSKY_STATES_URL)
            response.raise_for_status()
            data = response.json()

            if data.get("states") is None:
                return []

            return [self._parse_state_vector(sv) for sv in data["states"]]
        except httpx.HTTPError as e:
            logger.error("OpenSky API error: %s", e)
            return []
        except Exception as e:
            logger.exception("Unexpected error fetching OpenSky states: %s", e)
            return []

    async def get_tracks(self, icao24: str, time: int | None = None) -> dict:
        """Fetch historical track for a specific aircraft.

        Args:
            icao24: ICAO 24-bit address of the aircraft.
            time: Unix timestamp (seconds) — tracks from this time onward.

        Returns:
            Dict with 'icao24', 'callsign', 'startTime', 'endTime', 'path'.
        """
        try:
            params = {"icao24": icao24}
            if time is not None:
                params["time"] = time
            response = await self.client.get(OPENSKY_TRACK_URL, params=params)
            response.raise_for_status()
            return response.json()
        except httpx.HTTPError as e:
            logger.error("OpenSky track API error for %s: %s", icao24, e)
            return {}
        except Exception as e:
            logger.exception("Unexpected error fetching track for %s: %s", icao24, e)
            return {}

    @staticmethod
    def _parse_state_vector(sv: list) -> AircraftState:
        """Parse a raw state vector list into an AircraftState."""
        return AircraftState(
            icao24=sv[0] if sv[0] else "",
            callsign=sv[1].strip() if sv[1] else None,
            origin_country=sv[2] if sv[2] else "",
            time_position=int(sv[3]) if sv[3] else None,
            last_contact=int(sv[4]) if sv[4] else 0,
            longitude=float(sv[5]) if sv[5] is not None else None,
            latitude=float(sv[6]) if sv[6] is not None else None,
            altitude=float(sv[7]) if sv[7] is not None else None,
            on_ground=bool(sv[8]),
            velocity=float(sv[9]) if sv[9] is not None else None,
            heading=float(sv[10]) if sv[10] is not None else None,
            vertical_rate=float(sv[11]) if sv[11] is not None else None,
            squawk=sv[14] if len(sv) > 14 and sv[14] else None,
            spi=bool(sv[15]) if len(sv) > 15 else False,
            position_source=int(sv[16]) if len(sv) > 16 else 0,
        )


# Module-level singleton
opensky_client = OpenSkyClient()
