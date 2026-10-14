from typing import Literal
from fastapi import APIRouter, HTTPException
from app.services import forex_intraday as fx

router = APIRouter(prefix="/economy/fx/intraday", tags=["economy"])


async def serve(call):
    try:
        return await call
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from None
    except fx.SourceError as exc:
        raise HTTPException(503, str(exc)) from None


@router.get("/status")
async def status():
    return fx.status()


@router.get("/quote")
async def quote(base: str = "USD", quote: str = "CNY"):
    return await serve(fx.quote(base, quote))


@router.get("/series")
async def series(base: str = "USD", quote: str = "CNY", interval: Literal["1min", "5min", "1h"] = "5min"):
    return await serve(fx.series(base, quote, interval))
