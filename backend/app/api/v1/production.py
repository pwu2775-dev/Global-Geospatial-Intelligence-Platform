"""Validated annual production research endpoints."""
from datetime import datetime, timezone
from typing import Literal

from fastapi import APIRouter, HTTPException, Query

from app.api.v1.macro import _country, _year
from app.services import production

router = APIRouter(prefix="/production", tags=["production"])


def _indicator(indicator):
    if indicator not in production.INDICATORS:
        raise HTTPException(422, "Unsupported indicator")
    return indicator


@router.get("/catalog")
async def catalog():
    return await production.catalog()


@router.get("/snapshot")
async def snapshot(country: str = "WLD", year: str = "latest",
                   family: Literal["agriculture", "industry", "productivity"] = "agriculture"):
    return await production.snapshot(await _country(country), _year(year), family)


@router.get("/series")
async def series(country: str = "CHN", indicator: str = "cereal_production", start: int = 2015,
                 end: int = Query(default_factory=lambda: datetime.now(timezone.utc).year)):
    key = _indicator(indicator)
    _year(str(start), latest=False)
    _year(str(end), latest=False)
    if start > end:
        raise HTTPException(422, "Start must not exceed end")
    return await production.series(await _country(country), key, start, end)


@router.get("/compare")
async def compare(countries: str = Query(..., max_length=64), indicator: str = "cereal_production", year: str = "latest"):
    key, period = _indicator(indicator), _year(year)
    codes = countries.split(",")
    if not 2 <= len(codes) <= 5 or len(set(codes)) != len(codes):
        raise HTTPException(422, "Choose 2 to 5 distinct countries")
    for code in codes:
        await _country(code)
    return await production.compare(codes, key, period)
