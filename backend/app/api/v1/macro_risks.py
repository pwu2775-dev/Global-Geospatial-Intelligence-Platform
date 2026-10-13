"""Bounded macro risk observation API."""
import asyncio

from fastapi import APIRouter, HTTPException, Query

from app.services import macro, macro_risks

router = APIRouter(prefix="/macro", tags=["macro"])


@router.get("/risks")
async def risks(country: str = Query("WLD", max_length=3), days: int = 7):
    if days not in (1, 7, 30):
        raise HTTPException(422, "Days must be 1, 7 or 30")
    async def assemble():
        if not await macro.supports_country(country):
            raise HTTPException(422, "Unsupported country")
        return await macro_risks.snapshot(country, days)

    try:
        return await asyncio.wait_for(assemble(), timeout=30)
    except TimeoutError as exc:
        raise HTTPException(504, "Risk snapshot deadline exceeded; source coverage unknown") from exc
