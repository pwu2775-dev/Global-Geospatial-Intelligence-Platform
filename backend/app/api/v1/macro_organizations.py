"""International organization membership and bounded annual aggregates."""
from datetime import datetime, timezone

from fastapi import APIRouter, HTTPException

from app.services import macro_organizations

router = APIRouter(prefix="/macro/organizations", tags=["macro"])


@router.get("")
async def catalog():
    return macro_organizations.catalog()


@router.get("/{organization}")
async def snapshot(organization: str, year: str = "latest"):
    if organization not in macro_organizations.ORGANIZATIONS:
        raise HTTPException(422, "Unsupported organization")
    if year != "latest" and (len(year) != 4 or not year.isascii() or not year.isdigit()
            or not macro_organizations.MIN_YEAR <= int(year) <= datetime.now(timezone.utc).year):
        raise HTTPException(422, "Year must be latest or 2015 through the current year")
    return await macro_organizations.snapshot(organization, year)
