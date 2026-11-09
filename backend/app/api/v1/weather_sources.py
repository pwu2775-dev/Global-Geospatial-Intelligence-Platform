"""多源天气实况交叉校验端点。

`GET /weather/sources/compare?lat=&lon=` 并发返回 Open-Meteo、OpenWeatherMap One Call 3.0、
和风天气与 MET Norway（免密钥）四家归一化实况；单源失败/未配密钥不影响其余源。
`GET /weather/alerts?lat=&lon=` 返回 Open-Meteo 不提供的**官方气象预警**
（OpenWeatherMap One Call alerts + 和风天气实时天气预警 v1）。
前端默认折叠、点开才请求，避免每次点地图都消耗 One Call 的每日 1000 次免费额度。
"""

from __future__ import annotations

from fastapi import APIRouter, Query

from app.services import weather_sources

router = APIRouter(prefix="/weather", tags=["weather"])


@router.get("/sources/compare")
async def compare_weather_sources(
    lat: float = Query(ge=-90, le=90, description="纬度"),
    lon: float = Query(ge=-180, le=180, description="经度"),
):
    """四源实况对比（温度/湿度/风/气压/降水 + 状态、耗时、归属、能力范围）。"""
    return await weather_sources.compare(lat, lon)


@router.get("/alerts")
async def get_weather_alerts(
    lat: float = Query(ge=-90, le=90, description="纬度"),
    lon: float = Query(ge=-180, le=180, description="经度"),
):
    """官方气象预警（OpenWeatherMap One Call alerts + 和风天气实时预警 v1）。

    Open-Meteo 不提供预警数据，项目此前只有覆盖美国的 NWS 地图图层。
    端点始终 200：无预警、未配置密钥、单源失败都返回空列表 + 状态说明。
    """
    return await weather_sources.fetch_alerts(lat, lon)
