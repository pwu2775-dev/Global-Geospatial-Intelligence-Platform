"""桌面版检查更新接口。逻辑在 app/services/app_update.py。"""

from __future__ import annotations

import asyncio

from fastapi import APIRouter, HTTPException

from app import version
from app.services import app_update as svc

router = APIRouter(prefix="/app/update", tags=["app-update"])


def _call(fn, *args):
    try:
        return fn(*args)
    except svc.UpdateError as exc:
        raise HTTPException(exc.status, str(exc)) from None


@router.get("/info")
async def update_info():
    return {"current_version": version.APP_VERSION, "channel": svc.detect_channel(),
            "store_url": svc.STORE_UPDATES_URL, "releases_url": svc.RELEASES_URL}


@router.get("/check")
async def update_check(force: int = 0):
    return await svc.check(force=bool(force))


@router.get("/progress")
async def update_progress():
    return svc.progress()


@router.post("/download")
async def update_download():
    _call(svc.start_download)
    return {"ok": True}


@router.post("/install")
async def update_install():
    _call(svc.launch_install)
    return {"ok": True}


@router.post("/open-store")
async def update_open_store():
    if svc.detect_channel() != "store":
        raise HTTPException(400, "仅微软商店版可用")
    if not await asyncio.to_thread(svc.open_store):
        raise HTTPException(500, "无法打开微软商店")
    return {"ok": True}
