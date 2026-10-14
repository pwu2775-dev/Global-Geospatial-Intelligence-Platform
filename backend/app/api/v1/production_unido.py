"""Separate monthly/quarterly industrial monitoring routes."""
from typing import Literal
from fastapi import APIRouter, HTTPException, Query
from app.services import production_unido

router = APIRouter(prefix="/production/unido", tags=["production"])


@router.get("/catalog")
async def catalog(dataset: Literal["IIP", "CIP"] = "IIP"):
    return await production_unido.catalog(dataset)


@router.get("/series")
async def series(country: str = Query("CHN", pattern="^[A-Z]{3}$"), dataset: Literal["IIP", "CIP"] = "IIP",
                 variable: str | None = None, activity: str = "C",
                 frequency: Literal["monthly", "quarterly", "annual"] = "monthly", limit: int = Query(24, ge=1, le=24)):
    try:
        return await production_unido.series(country, dataset, variable, activity, frequency, limit)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
