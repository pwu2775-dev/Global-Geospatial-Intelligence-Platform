"""GGIP Backend - FastAPI Application Entry Point."""

from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.router import api_v1_router
from app.api.websocket import start_listeners, ws_router
from app.config import settings
from app.core.database import engine
from app.core.redis import close_redis, redis_client
from app.services.aisstream import ais_service
from app.services.track_recorder import track_recorder


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Application lifespan: startup and shutdown events."""
    # Startup
    try:
        await redis_client.ping()
        # Start Redis pub/sub listeners for WebSocket broadcasting
        await start_listeners()
    except Exception:
        import logging
        logging.getLogger(__name__).warning(
            "Redis is not available — real-time features disabled"
        )

    # Start AIS ship ingestion if a key is configured
    if settings.aisstream_api_key:
        ais_service.start()

    # Start server-side aircraft track recorder
    track_recorder.start()

    yield
    # Shutdown
    await track_recorder.stop()
    await ais_service.stop()
    await close_redis()
    await engine.dispose()


def create_app() -> FastAPI:
    """Create and configure the FastAPI application."""
    app = FastAPI(
        title="GGIP - Global Geospatial Intelligence Platform",
        description="全球全能地图信息平台 API",
        version="0.1.0",
        docs_url="/docs",
        redoc_url="/redoc",
        lifespan=lifespan,
    )

    # CORS middleware
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
        # 自定义响应头默认不在浏览器 CORS 安全清单里，不显式暴露前端读不到——
        # X-Total-Matched/X-Truncated 用于向前端披露密集目标被截断（见 aircraft.py）。
        expose_headers=["X-Total-Matched", "X-Truncated"],
    )

    # Mount routers
    app.include_router(api_v1_router)
    app.include_router(ws_router)

    # Health check
    @app.get("/api/v1/health", tags=["health"])
    async def health_check():
        return {
            "status": "ok",
            "version": "0.1.0",
            "environment": settings.environment,
        }

    return app


app = create_app()
