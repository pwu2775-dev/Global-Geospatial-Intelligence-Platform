"""Official daily reference FX dashboard endpoints."""
import asyncio

from fastapi import APIRouter, HTTPException, Query

from app.services import forex

router = APIRouter(prefix="/economy/fx", tags=["economy"])


async def _serve(call):
    try:
        async with asyncio.timeout(30):
            return await call
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    except TimeoutError as exc:
        raise HTTPException(503, "Official reference source timed out") from exc
    except forex.SourceError as exc:
        raise HTTPException(503, str(exc)) from exc


@router.get("/catalog")
async def catalog():
    return await _serve(forex.catalog())


@router.get("/latest")
async def latest(base: str = "USD", quotes: str = Query("CNY,EUR,JPY,GBP,HKD", max_length=1000),
                 provider: str = Query("blended", max_length=16)):
    return await _serve(forex.latest(base, quotes.split(","), provider))


@router.get("/history")
async def history(base: str, quote: str, start: str, end: str,
                  provider: str = Query("blended", max_length=16)):
    return await _serve(forex.history(base, quote, start, end, provider))
