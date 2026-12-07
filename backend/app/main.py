"""GGIP Backend - FastAPI Application Entry Point."""

from __future__ import annotations

import os
import sys
from contextlib import AsyncExitStack, asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.api.router import api_v1_router
from app.api.websocket import start_listeners, stop_listeners, ws_router
from app.config import settings
from app.core.database import engine
from app.core import httpx_tuning
from app.core.redis import close_redis
from app.services.aisstream import ais_service
from app.services.lightning import lightning_service
from app.services.openmeteo import openmeteo_client
from app.services.track_recorder import track_recorder


# 雨滴流向等纯 Python CPU 循环跑在工作线程里时，默认 5 ms 的 GIL 切换间隔会让事件循环线程每次拿锁都排队，
# 实测同进程其他接口延迟从 ~30 ms 涨到 ~800 ms；调小到 0.5 ms 让出得更勤。
sys.setswitchinterval(0.0005)
httpx_tuning.install()   # 每个 AsyncClient() 不再各自花 ~1 s 同步加载 CA 包（见模块说明）


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Application lifespan: startup and shutdown events."""
    async with AsyncExitStack() as resources:
        resources.push_async_callback(engine.dispose)
        resources.push_async_callback(close_redis)
        resources.push_async_callback(openmeteo_client.close)
        resources.push_async_callback(lightning_service.stop)

        # Subscribers retry in the background, including after a Redis outage during startup.
        await start_listeners()
        resources.push_async_callback(stop_listeners)
        ais_service.start()
        resources.push_async_callback(ais_service.stop)
        track_recorder.start()
        resources.push_async_callback(track_recorder.stop)
        yield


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
        expose_headers=["X-Total-Matched", "X-Truncated", "Content-Range", "ETag"],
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

    _mount_frontend(app)
    return app


class _SpaStaticFiles(StaticFiles):
    """前端静态文件；找不到的非接口路径回退到 index.html（前端路由）。"""

    async def get_response(self, path: str, scope):  # type: ignore[override]
        try:
            response = await super().get_response(path, scope)
        except StarletteHTTPException as exc:
            # path 在 Windows 上是反斜杠分隔的文件路径，接口前缀要看原始 URL 路径。
            if exc.status_code != 404 or scope["path"].startswith(("/api/", "/ws", "/docs", "/redoc")):
                raise
            response = await super().get_response("index.html", scope)
        # 入口页不带哈希，必须每次向后端确认，否则 WebView2 升级后仍加载缓存的旧界面
        if response.headers.get("content-type", "").startswith("text/html"):
            response.headers["cache-control"] = "no-cache"
        return response


def _mount_frontend(app: FastAPI) -> None:
    """桌面版：设置 GGIP_FRONTEND_DIST 时由后端同源提供构建好的前端，外壳只需打开 http://127.0.0.1:端口/。

    开发模式不设这个变量，前端照旧走 Vite 开发服务器。必须在所有路由之后挂载。
    """
    dist = os.environ.get("GGIP_FRONTEND_DIST", "").strip()
    if not dist:
        return
    root = Path(dist).expanduser().resolve()
    if not (root / "index.html").is_file():
        raise RuntimeError(f"GGIP_FRONTEND_DIST 下没有 index.html：{root}")
    app.mount("/", _SpaStaticFiles(directory=root, html=True), name="frontend")


app = create_app()
