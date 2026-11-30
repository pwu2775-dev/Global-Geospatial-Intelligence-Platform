"""桌面版界面设置的本机备份。

界面设置存在 WebView 的 localStorage 里，而 localStorage 按「地址 + 端口」分开存。桌面版优先用固定端口，
但 Windows（Hyper-V / WSL / Docker）会动态保留端口段，固定端口被占时后端只能换随机端口，
界面就像换了一个站点，设置全部「消失」。所以前端把整份 localStorage 同步一份到这里，
换端口后发现本地为空时从这里恢复。

只在桌面模式（设置了 GGIP_DATA_DIR）下启用；源码运行 / 网页版返回 enabled=false，不读写任何文件。
文件写在数据目录的 ui-settings.json，先写临时文件再原子替换。
"""

from __future__ import annotations

import json
import os
import tempfile
import time
from pathlib import Path

from fastapi import APIRouter, HTTPException, Request

from app import paths

router = APIRouter(prefix="/desktop", tags=["desktop"])

MAX_BYTES = 12 * 1024 * 1024
MAX_KEYS = 2000
FILE_NAME = "ui-settings.json"


def _file() -> Path | None:
    return paths.USER_DIR / FILE_NAME if paths.USER_DIR is not None else None


def _validate(entries: object) -> dict[str, str]:
    if not isinstance(entries, dict) or len(entries) > MAX_KEYS:
        raise HTTPException(400, "entries 必须是不超过 2000 项的对象")
    for k, v in entries.items():
        if not isinstance(k, str) or not isinstance(v, str) or not k or len(k) > 256:
            raise HTTPException(400, "entries 的键和值都必须是字符串")
    return entries  # type: ignore[return-value]


@router.get("/settings")
async def get_settings():
    f = _file()
    if f is None:
        return {"enabled": False, "entries": None, "saved_at": None}
    try:
        data = json.loads(f.read_text(encoding="utf-8"))
        entries = _validate(data.get("entries"))
        return {"enabled": True, "entries": entries, "saved_at": data.get("saved_at")}
    except FileNotFoundError:
        return {"enabled": True, "entries": None, "saved_at": None}
    except (ValueError, HTTPException, AttributeError):
        # 文件损坏时当作没有备份，下次同步会覆盖
        return {"enabled": True, "entries": None, "saved_at": None}


@router.put("/settings")
async def put_settings(request: Request):
    f = _file()
    if f is None:
        raise HTTPException(404, "仅桌面版可用")
    body = await request.body()
    if len(body) > MAX_BYTES:
        raise HTTPException(413, "设置过大")
    try:
        payload = json.loads(body)
    except ValueError:
        raise HTTPException(400, "不是合法的 JSON") from None
    entries = _validate(payload.get("entries") if isinstance(payload, dict) else None)
    saved_at = time.strftime("%Y-%m-%dT%H:%M:%S%z")
    text = json.dumps({"saved_at": saved_at, "entries": entries}, ensure_ascii=False)
    f.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(prefix=".ui-settings-", suffix=".tmp", dir=f.parent)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as fh:
            fh.write(text)
        os.replace(tmp, f)
    except BaseException:
        try:
            os.unlink(tmp)
        except OSError:
            pass
        raise
    return {"ok": True, "saved_at": saved_at, "count": len(entries)}
