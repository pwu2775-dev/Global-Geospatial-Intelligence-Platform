"""Open-Meteo API client for weather data.

Open-Meteo is a free weather API — no API key required.
API docs: https://open-meteo.com/en/docs
"""

from __future__ import annotations

import asyncio
import logging
from dataclasses import dataclass, field
from datetime import datetime, timezone

import httpx


logger = logging.getLogger(__name__)
_CITY_REQUEST_CONCURRENCY = 5

# Major cities for global weather coverage
DEFAULT_CITIES = [
    ("Tokyo", "JP", 35.6762, 139.6503),
    ("Singapore", "SG", 1.3521, 103.8198),
    ("London", "GB", 51.5074, -0.1278),
    ("New York", "US", 40.7128, -74.0060),
    ("Shanghai", "CN", 31.2304, 121.4737),
    ("Dubai", "AE", 25.2048, 55.2708),
    ("Sydney", "AU", -33.8688, 151.2093),
    ("Moscow", "RU", 55.7558, 37.6173),
    ("Istanbul", "TR", 41.0082, 28.9784),
    ("São Paulo", "BR", -23.5505, -46.6333),
    ("Cairo", "EG", 30.0444, 31.2357),
    ("Los Angeles", "US", 34.0522, -118.2437),
    ("Paris", "FR", 48.8566, 2.3522),
    ("Mumbai", "IN", 19.0760, 72.8777),
    ("Beijing", "CN", 39.9042, 116.4074),
    ("Jakarta", "ID", -6.2088, 106.8456),
    ("Seoul", "KR", 37.5665, 126.9780),
    ("Mexico City", "MX", 19.4326, -99.1332),
    ("Berlin", "DE", 52.5200, 13.4050),
    ("Cape Town", "ZA", -33.9249, 18.4241),
]


@dataclass
class WeatherData:
    """Parsed weather observation/forecast for a location."""

    latitude: float
    longitude: float
    city_name: str | None = None
    country_code: str | None = None
    temperature_2m: float | None = None
    apparent_temperature: float | None = None
    relative_humidity_2m: int | None = None
    precipitation: float | None = None
    rain: float | None = None
    snowfall: float | None = None
    pressure_msl: float | None = None
    cloud_cover: int | None = None
    wind_speed_10m: float | None = None
    wind_direction_10m: int | None = None
    wind_gusts_10m: float | None = None
    weather_code: int | None = None
    is_forecast: bool = False
    forecast_hours: int | None = None
    observation_time: datetime | None = None
    # 时区=auto 时 Open-Meteo 返回的地点 UTC 偏移秒数：hourly.time 是「地点本地」
    # 墙钟字符串，前端本地历算（晨昏蒙影/暗窗）是浏览器本地时间，二者对齐
    # （如天文暗窗内的夜间均云量）需要这个偏移量。
    utc_offset_seconds: int | None = None
    hourly: list[dict] = field(default_factory=list)
    daily: list[dict] = field(default_factory=list)


class OpenMeteoClient:
    """Client for Open-Meteo weather API."""

    BASE_URL = "https://api.open-meteo.com/v1"

    # Current weather parameters to request
    CURRENT_PARAMS = [
        "temperature_2m",
        "apparent_temperature",
        "relative_humidity_2m",
        "precipitation",
        "rain",
        "snowfall",
        "pressure_msl",
        "cloud_cover",
        "wind_speed_10m",
        "wind_direction_10m",
        "wind_gusts_10m",
        "weather_code",
    ]

    HOURLY_PARAMS = [
        "temperature_2m",
        "apparent_temperature",
        "relative_humidity_2m",
        "precipitation_probability",
        "precipitation",
        "wind_speed_10m",
        "wind_gusts_10m",
        "wind_direction_10m",
        "pressure_msl",
        "cloud_cover",
    ]

    DAILY_PARAMS = [
        "temperature_2m_max",
        "temperature_2m_min",
        "precipitation_sum",
        "wind_speed_10m_max",
        "weather_code",
    ]

    def __init__(self, client: httpx.AsyncClient | None = None) -> None:
        self._client = client

    @property
    def client(self) -> httpx.AsyncClient:
        if self._client is None:
            self._client = httpx.AsyncClient(
                timeout=httpx.Timeout(30.0),
            )
        return self._client

    async def close(self) -> None:
        if self._client is not None:
            await self._client.aclose()
            self._client = None

    async def get_forecast(
        self,
        lat: float,
        lon: float,
        forecast_hours: int = 24,
        city_name: str | None = None,
        country_code: str | None = None,
    ) -> WeatherData | None:
        """Fetch current weather and forecast for a location.

        Args:
            lat: Latitude (-90 to 90).
            lon: Longitude (-180 to 180).
            forecast_hours: Number of hours to forecast (max 168).
            city_name: Optional city name for labeling.
            country_code: Optional ISO country code.

        Returns:
            WeatherData object or None on error.
        """
        params = {
            "latitude": lat,
            "longitude": lon,
            "current": ",".join(self.CURRENT_PARAMS),
            "hourly": ",".join(self.HOURLY_PARAMS),
            "daily": ",".join(self.DAILY_PARAMS),
            "forecast_hours": min(forecast_hours, 168),
            # 之前固定用 "UTC"：hourly/daily 的 time 字符串都是 UTC 时刻，但 48 小时气象图
            # 直接把 "HH" 当作该地点的本地小时显示，等于把 UTC 小时误标成本地小时——离 UTC
            # 越远的地点（如东京 UTC+8/+9）偏差越大。改成 "auto"（与 location-detail 端点一致）
            # 后，Open-Meteo 直接按该经纬度的时区返回本地时刻字符串，前端无需再做时区换算。
            "timezone": "auto",
        }

        # 部分网络下 api.open-meteo.com 时通时断：最多 2 次尝试（1 次重试；短超时快速失败，总耗时 < 前端超时）
        data = None
        last_err: Exception | None = None
        for attempt in range(2):
            try:
                response = await self.client.get(
                    f"{self.BASE_URL}/forecast", params=params, timeout=6.0
                )
                response.raise_for_status()
                data = response.json()
                break
            except (httpx.HTTPError, ValueError) as e:
                last_err = e
                logger.warning("Open-Meteo forecast attempt %d failed: %s", attempt + 1, e)
        if data is None:
            logger.error("Open-Meteo forecast unreachable for (%s, %s): %s", lat, lon, last_err)
            return None

        try:
            current = data.get("current", {})
            hourly = data.get("hourly", {})
            daily = data.get("daily", {})

            # Build hourly list
            hourly_list = self._zip_time_series(hourly)

            # Build daily list
            daily_list = self._zip_time_series(daily)

            return WeatherData(
                latitude=lat,
                longitude=lon,
                city_name=city_name,
                country_code=country_code,
                temperature_2m=current.get("temperature_2m"),
                apparent_temperature=current.get("apparent_temperature"),
                relative_humidity_2m=current.get("relative_humidity_2m"),
                precipitation=current.get("precipitation"),
                rain=current.get("rain"),
                snowfall=current.get("snowfall"),
                pressure_msl=current.get("pressure_msl"),
                cloud_cover=current.get("cloud_cover"),
                wind_speed_10m=current.get("wind_speed_10m"),
                wind_direction_10m=current.get("wind_direction_10m"),
                wind_gusts_10m=current.get("wind_gusts_10m"),
                weather_code=current.get("weather_code"),
                is_forecast=forecast_hours > 0,
                forecast_hours=forecast_hours,
                observation_time=datetime.now(timezone.utc),
                utc_offset_seconds=data.get("utc_offset_seconds"),
                hourly=hourly_list,
                daily=daily_list,
            )
        except httpx.HTTPError as e:
            logger.error(
                "Open-Meteo API error for (%s, %s): %s", lat, lon, e
            )
            return None
        except Exception as e:
            logger.exception(
                "Unexpected error fetching weather for (%s, %s): %s", lat, lon, e
            )
            return None

    async def get_weather_for_cities(
        self, cities: list[tuple[str, str, float, float]] | None = None
    ) -> list[WeatherData]:
        """Fetch weather for multiple cities concurrently.

        Args:
            cities: List of (city_name, country_code, lat, lon) tuples.
                    Uses DEFAULT_CITIES if not provided.

        Returns:
            List of WeatherData objects (errors excluded).
        """
        if cities is None:
            cities = DEFAULT_CITIES

        slots = asyncio.Semaphore(_CITY_REQUEST_CONCURRENCY)

        async def fetch_city(name: str, cc: str, lat: float, lon: float) -> WeatherData | None:
            async with slots:
                return await self.get_forecast(lat=lat, lon=lon, city_name=name, country_code=cc)

        async with asyncio.TaskGroup() as group:
            pending = [group.create_task(fetch_city(*city)) for city in cities]
        results = [weather for task in pending if (weather := task.result()) is not None]

        logger.info(
            "Fetched weather for %d/%d cities", len(results), len(cities)
        )
        return results

    @staticmethod
    def _zip_time_series(data: dict) -> list[dict]:
        """Convert Open-Meteo time-series dict to list of {time, ...} dicts."""
        times = data.get("time", [])
        if not times:
            return []

        result = []
        for key, values in data.items():
            if key == "time":
                continue
            for i, val in enumerate(values):
                if i >= len(result):
                    result.append({"time": times[i] if i < len(times) else None})
                result[i][key] = val

        return result


# Module-level singleton
openmeteo_client = OpenMeteoClient()
