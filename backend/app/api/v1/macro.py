"""Macro dashboard routes with a strict entity/indicator/year allowlist."""

from datetime import datetime, timezone

from fastapi import APIRouter, HTTPException, Query

from app.services import macro

router = APIRouter(prefix="/macro", tags=["macro"])


async def _country(country: str) -> str:
    if not await macro.supports_country(country):
        raise HTTPException(422, "Unsupported country")
    return country


def _indicator(indicator: str) -> str:
    if indicator not in macro.INDICATORS:
        raise HTTPException(422, "Unsupported indicator")
    return indicator


def _year(year: str, latest: bool = True) -> str:
    if latest and year == "latest":
        return year
    if len(year) != 4 or not year.isascii() or not year.isdigit() or not 1960 <= int(year) <= datetime.now(timezone.utc).year:
        raise HTTPException(422, "Year must be an annual period from 1960 to the current year")
    return year


@router.get("/catalog")
async def catalog():
    return await macro.expanded_catalog()


@router.get("/snapshot")
async def snapshot(country: str = "WLD", year: str = "latest"):
    return await macro.snapshot(await _country(country), _year(year))


@router.get("/compare")
async def compare(countries: str = Query(..., max_length=64), indicator: str = "gdp", year: str = "2024"):
    codes = countries.split(",")
    if not 2 <= len(codes) <= 5 or len(set(codes)) != len(codes):
        raise HTTPException(422, "Choose 2 to 5 distinct countries")
    for code in codes:
        await _country(code)
    return await macro.compare(codes, _indicator(indicator), _year(year))


@router.get("/series")
async def series(country: str = "CHN", indicator: str = "gdp", start: int = 2015,
                 end: int = Query(default_factory=lambda: datetime.now(timezone.utc).year)):
    _year(str(start), latest=False)
    _year(str(end), latest=False)
    if start > end:
        raise HTTPException(422, "Start must not exceed end")
    return await macro.series(await _country(country), _indicator(indicator), start, end)
