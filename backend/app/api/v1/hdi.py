"""UNDP development indicators, local dataset, no API key required."""
from __future__ import annotations

import httpx
from fastapi import APIRouter, HTTPException, Query

from app.api.v1._errors import upstream_error
from app.services import hdi

router = APIRouter(prefix="/hdi", tags=["hdi"])


async def _respond(call):
    try:
        return await call
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from None
    except KeyError as exc:
        raise HTTPException(404, str(exc)) from None
    except (httpx.HTTPError, RuntimeError, OSError) as exc:
        return upstream_error({"error": f"UNDP HDI 数据不可用：{exc}"})


@router.get("/countries")
async def countries():
    return await _respond(hdi.countries())


@router.get("/catalog")
async def catalog():
    return await _respond(hdi.catalog())


@router.get("/series")
async def series(
    iso3: str = Query(..., description="三位国家码；全球为 WLD"),
    indicator: str = Query("hdi", description="hdi / ihdi / gnipc / le / eys / mys"),
    start: int = Query(1990, ge=1990, le=2100),
    end: int | None = Query(None, ge=1990, le=2100),
):
    return await _respond(hdi.series(iso3, indicator=indicator, start=start, end=end))


@router.get("/snapshot")
async def snapshot(
    iso3: str = Query(..., description="三位国家码；全球为 WLD"),
    year: str = Query("latest", description="四位年份；latest 取该指标最新有效值"),
    indicator: str = Query("hdi", description="hdi / ihdi / gnipc / le / eys / mys"),
):
    return await _respond(hdi.snapshot(iso3, year=year, indicator=indicator))


@router.get("/compare")
async def compare(
    countries: str = Query(..., description="逗号分隔 2–5 个不同国家，如 CHN,USA"),
    indicator: str = Query("hdi"),
    year: str = Query("latest", description="四位年份；latest 取所选国家共同有效的最新年份"),
):
    return await _respond(hdi.compare(countries, indicator=indicator, year=year))
