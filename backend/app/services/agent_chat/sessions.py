"""应用内对话的会话与设置存储（数据目录 agent_chat/，桌面版在 %APPDATA%\\GGIP）。

- 每个会话一个 JSON：元信息 + native（模型协议原生格式的历史，回放给模型用）+ display（给界面看的消息）。
- 上限：会话总数 MAX_SESSIONS（超出删最旧）、单会话消息数 MAX_DISPLAY_MESSAGES、单文件 MAX_SESSION_BYTES。
- 写文件一律临时文件 + os.replace。会话里只有对话内容，不存任何密钥（连接只记 id 与名称）。
"""

from __future__ import annotations

import json
import logging
import os
import re
import tempfile
import threading
import time
import uuid
from pathlib import Path
from typing import Any

from app.paths import DATA_DIR

logger = logging.getLogger(__name__)

MAX_SESSIONS = 100
MAX_DISPLAY_MESSAGES = 200
MAX_SESSION_BYTES = 4 * 1024 * 1024
EFFORTS = ("low", "medium", "high")
_ID_RE = re.compile(r"^[0-9a-f]{32}$")
_lock = threading.Lock()


def _root() -> Path:
    path = DATA_DIR / "agent_chat"
    (path / "sessions").mkdir(parents=True, exist_ok=True)
    return path


def _atomic_write(path: Path, payload: dict[str, Any]) -> None:
    text = json.dumps(payload, ensure_ascii=False)
    fd, tmp = tempfile.mkstemp(prefix=".tmp-", suffix=".json", dir=path.parent)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as fh:
            fh.write(text)
        os.replace(tmp, path)
    except BaseException:
        try:
            os.unlink(tmp)
        except OSError:
            pass
        raise


def _read(path: Path) -> dict[str, Any] | None:
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return None
    except (OSError, ValueError):
        logger.warning("对话文件损坏，忽略：%s", path.name)
        return None
    return data if isinstance(data, dict) else None


# ── 设置 ───────────────────────────────────────────────────────────────────────

def load_settings() -> dict[str, Any]:
    from .tools_bridge import DEFAULT_IN_APP_GROUPS

    data = _read(_root() / "settings.json") or {}
    effort = data.get("effort") if data.get("effort") in EFFORTS else "medium"
    groups = data.get("groups")
    if not isinstance(groups, list) or not all(isinstance(g, str) for g in groups):
        groups = list(DEFAULT_IN_APP_GROUPS)
    return {
        "connection_id": data.get("connection_id") if isinstance(data.get("connection_id"), str) else None,
        "model": data.get("model") if isinstance(data.get("model"), str) else None,
        "effort": effort,
        "groups": groups,
    }


def save_settings(update: dict[str, Any]) -> dict[str, Any]:
    from .tools_bridge import all_group_ids

    with _lock:
        current = load_settings()
        if "connection_id" in update:
            value = update["connection_id"]
            if value is not None and (not isinstance(value, str) or len(value) > 64):
                raise ValueError("invalid_connection_id")
            current["connection_id"] = value
        if "model" in update:
            value = update["model"]
            if value is not None and (not isinstance(value, str) or not value.strip() or len(value) > 120):
                raise ValueError("invalid_model")
            current["model"] = value.strip() if isinstance(value, str) else None
        if "effort" in update:
            if update["effort"] not in EFFORTS:
                raise ValueError("invalid_effort")
            current["effort"] = update["effort"]
        if "groups" in update:
            groups = update["groups"]
            valid = set(all_group_ids())
            if not isinstance(groups, list) or any(g not in valid for g in groups):
                raise ValueError("invalid_groups")
            current["groups"] = sorted(set(groups))
        _atomic_write(_root() / "settings.json", current)
        return current


# ── 会话 ───────────────────────────────────────────────────────────────────────

def _path(session_id: str) -> Path:
    if not _ID_RE.match(session_id or ""):
        raise KeyError(session_id)
    return _root() / "sessions" / f"{session_id}.json"


def meta(session: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": session["id"],
        "title": session.get("title") or "",
        "connection_id": session.get("connection_id"),
        "connection_name": session.get("connection_name") or "",
        "model": session.get("model") or "",
        "protocol": session.get("protocol") or "",
        "created_at": session.get("created_at"),
        "updated_at": session.get("updated_at"),
        "message_count": len(session.get("display") or []),
    }


def list_sessions() -> list[dict[str, Any]]:
    out = []
    for path in (_root() / "sessions").glob("*.json"):
        data = _read(path)
        if data and _ID_RE.match(str(data.get("id", ""))):
            out.append(meta(data))
    out.sort(key=lambda m: m.get("updated_at") or 0, reverse=True)
    return out


def create(*, connection_id: str, connection_name: str, protocol: str, model: str) -> dict[str, Any]:
    now = time.time()
    session = {
        "id": uuid.uuid4().hex, "title": "", "connection_id": connection_id,
        "connection_name": connection_name, "protocol": protocol, "model": model,
        "created_at": now, "updated_at": now, "native": [], "display": [],
    }
    with _lock:
        _atomic_write(_path(session["id"]), session)
        _prune()
    return session


def load(session_id: str) -> dict[str, Any]:
    data = _read(_path(session_id))
    if data is None:
        raise KeyError(session_id)
    data.setdefault("native", [])
    data.setdefault("display", [])
    return data


def save(session: dict[str, Any]) -> None:
    session["updated_at"] = time.time()
    display = session.get("display") or []
    if len(display) > MAX_DISPLAY_MESSAGES:
        session["display"] = display[-MAX_DISPLAY_MESSAGES:]
    text_size = len(json.dumps(session, ensure_ascii=False).encode("utf-8"))
    if text_size > MAX_SESSION_BYTES:
        # 超大会话：裁掉最早的原生历史（保留从某条 user 文本消息开始的完整尾部，避免切断工具配对）
        native = session.get("native") or []
        while native and len(json.dumps(session, ensure_ascii=False).encode("utf-8")) > MAX_SESSION_BYTES:
            native.pop(0)
            while native and not _is_plain_user(native[0]):
                native.pop(0)
        session["native"] = native
    with _lock:
        _atomic_write(_path(session["id"]), session)


def _is_plain_user(message: dict[str, Any]) -> bool:
    return message.get("role") == "user" and isinstance(message.get("content"), str)


def delete(session_id: str) -> None:
    path = _path(session_id)
    with _lock:
        if not path.exists():
            raise KeyError(session_id)
        path.unlink()


def _prune() -> None:
    files = sorted((_root() / "sessions").glob("*.json"), key=lambda p: p.stat().st_mtime, reverse=True)
    for path in files[MAX_SESSIONS:]:
        try:
            path.unlink()
        except OSError:
            pass
