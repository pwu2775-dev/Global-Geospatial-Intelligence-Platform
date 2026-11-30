"""AI 模型连接：预设、本机存储、连通性测试与在线模型列表。

密钥只落盘在 DATA_DIR/ai_connections.json，任何对外视图只给打码预览；
环境变量 ANTHROPIC_API_KEY 暴露一条只读连接，不写进文件。
"""

from __future__ import annotations

import inspect
import json
import logging
import os
import re
import tempfile
import threading
import time
import uuid
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from typing import Any
from urllib.parse import urlsplit

import anthropic
import httpx

from app.core.bounded_cache import BoundedLRUCache
from app.core.redact import redact_secrets
from app.paths import APP_DIR, DATA_DIR

logger = logging.getLogger(__name__)

MAX_CONNECTIONS = 20
MAX_NAME = 40
MAX_URL = 300
MAX_MODEL = 120
MAX_KEY = 500
MAX_MODELS_BYTES = 2 * 1024 * 1024
MODEL_CACHE_TTL = 600
ENV_CONN_ID = "env-anthropic"
ENV_MODEL = "claude-opus-5-5"
PRESETS_PATH = APP_DIR / "data" / "ai_presets.json"

_PROTOCOLS = frozenset({"anthropic", "openai_compatible"})
_STORED_FIELDS = ("name", "protocol", "base_url", "api_key", "model", "preset_id", "last_test")
_LOCK = threading.Lock()
_MODEL_CACHE = BoundedLRUCache(64, max_age=MODEL_CACHE_TTL)
_ENV_LAST_TEST: dict[str, Any] | None = None
_URL_CREDENTIALS_RE = re.compile(r"(?<=//)[^/@\s]+:[^/@\s]+@")
_OTHER_MODEL_RE = re.compile(
    r"embed|embedding|rerank|tts|whisper|audio|speech|image|dall-e|moderation|ocr",
    re.IGNORECASE,
)


@dataclass(frozen=True)
class ResolvedConnection:
    """后端内部使用的完整连接（含明文密钥，绝不能直接作为接口返回值）。"""

    id: str
    name: str
    protocol: str
    base_url: str | None
    api_key: str
    model: str


class _Failure(Exception):
    """内部控制流：携带稳定的结果码，不是给前端的异常。"""

    def __init__(self, code: str) -> None:
        super().__init__(code)
        self.code = code


def _store_path() -> Path:
    """每次按模块级 DATA_DIR 取路径，便于测试隔离存储目录。"""
    return DATA_DIR / "ai_connections.json"


def _empty_payload() -> dict:
    return {"default_id": None, "connections": []}


def _text(value: object) -> str:
    return value if isinstance(value, str) else ""


def _load() -> dict:
    path = _store_path()
    if not path.exists():
        return _empty_payload()
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        logger.warning("ai_connections.json 解析失败，按空连接表处理：%s", redact_secrets(str(exc)[:300]))
        return _empty_payload()
    if not isinstance(raw, dict) or not isinstance(raw.get("connections"), list):
        logger.warning("ai_connections.json 结构非法，按空连接表处理")
        return _empty_payload()
    connections: list[dict] = []
    for item in raw["connections"]:
        if not isinstance(item, dict) or not isinstance(item.get("id"), str) or not item["id"]:
            continue
        if item.get("protocol") not in _PROTOCOLS:
            continue
        conn: dict[str, Any] = {"id": item["id"]}
        for field in _STORED_FIELDS:
            value = item.get(field)
            if field in ("name", "protocol", "base_url", "api_key", "model"):
                conn[field] = _text(value)
            elif field == "preset_id":
                conn[field] = _text(value) or None
            else:
                conn[field] = dict(value) if isinstance(value, dict) else None
        connections.append(conn)
    default_id = raw.get("default_id")
    if not isinstance(default_id, str) or not default_id:
        default_id = None
    return {"default_id": default_id, "connections": connections}


def _write(payload: dict) -> None:
    """原子写：临时文件 + os.replace，调用方持有 _LOCK。"""
    path = _store_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(prefix=".ai-connections-", suffix=".tmp", dir=path.parent)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as fh:
            json.dump(payload, fh, ensure_ascii=False, indent=2)
        os.replace(tmp, path)
    except BaseException:
        try:
            os.unlink(tmp)
        except OSError:
            pass
        raise


def _env_enabled() -> bool:
    return bool(os.environ.get("ANTHROPIC_API_KEY", "").strip())


def _env_connection() -> dict:
    return {
        "id": ENV_CONN_ID,
        "name": "ANTHROPIC_API_KEY",
        "protocol": "anthropic",
        "base_url": None,
        "api_key": os.environ.get("ANTHROPIC_API_KEY", ""),
        "model": ENV_MODEL,
        "preset_id": None,
        "last_test": _ENV_LAST_TEST,
    }


def _all_raw(payload: dict) -> list[tuple[dict, str]]:
    """用户连接在前，环境变量连接在后。"""
    items = [(dict(conn), "user") for conn in payload["connections"]]
    if _env_enabled():
        items.append((_env_connection(), "env"))
    return items


def _effective_default(payload: dict) -> str | None:
    ids = [conn["id"] for conn in payload["connections"]]
    if _env_enabled():
        ids.append(ENV_CONN_ID)
    chosen = payload.get("default_id")
    if chosen in ids:
        return chosen
    return ids[0] if ids else None


def _safe_url(url: object) -> str | None:
    text = _text(url)
    if not text:
        return None
    return _URL_CREDENTIALS_RE.sub("***@", text)


def _key_preview(key: str) -> str | None:
    if not key:
        return None
    return "••••" + key[-4:] if len(key) >= 8 else "••••"


def _view(raw: dict, source: str, default: str | None) -> dict:
    key = _text(raw.get("api_key"))
    last_test = raw.get("last_test")
    return {
        "id": raw["id"],
        "name": _text(raw.get("name")),
        "protocol": _text(raw.get("protocol")),
        "base_url": _safe_url(raw.get("base_url")),
        "model": _text(raw.get("model")),
        "preset_id": raw.get("preset_id"),
        "has_key": bool(key),
        "key_preview": _key_preview(key),
        "source": source,
        "is_default": default == raw["id"],
        "last_test": dict(last_test) if isinstance(last_test, dict) else None,
    }


def _check_text(value: object, code: str, limit: int, *, allow_empty: bool = False) -> str:
    if not isinstance(value, str):
        raise ValueError(code)
    text = value.strip()
    if not text and not allow_empty:
        raise ValueError(code)
    if len(text) > limit:
        raise ValueError(code)
    return text


def _check_base_url(value: object, protocol: str) -> str | None:
    if value is None or value == "":
        if protocol == "openai_compatible":
            raise ValueError("invalid_base_url")
        return None
    if not isinstance(value, str) or len(value) > MAX_URL:
        raise ValueError("invalid_base_url")
    try:
        parts = urlsplit(value)
    except ValueError:
        raise ValueError("invalid_base_url") from None
    if parts.scheme.lower() not in ("http", "https") or not parts.netloc:
        raise ValueError("invalid_base_url")
    return value


def _validate(body: dict, existing: dict | None = None) -> dict:
    """合并并校验字段；未提供的更新字段沿用原值，空 api_key 表示保留。"""
    base = dict(existing) if existing else {}
    creating = existing is None
    fields: dict[str, Any] = {}
    fields["name"] = _check_text(
        body.get("name") if creating or "name" in body else base.get("name"),
        "invalid_name", MAX_NAME,
    )
    protocol = body.get("protocol") if creating or "protocol" in body else base.get("protocol")
    if protocol not in _PROTOCOLS:
        raise ValueError("invalid_protocol")
    fields["protocol"] = protocol
    protocol = fields.get("protocol", base.get("protocol"))
    fields["base_url"] = _check_base_url(
        body.get("base_url") if creating or "base_url" in body else base.get("base_url"), protocol
    )
    fields["model"] = _check_text(
        body.get("model") if creating or "model" in body else base.get("model"),
        "invalid_model", MAX_MODEL,
    )
    if creating:
        fields["api_key"] = _check_text(
            body.get("api_key") or "", "invalid_api_key", MAX_KEY, allow_empty=True
        )
    elif "api_key" in body and body.get("api_key") not in (None, ""):
        fields["api_key"] = _check_text(body["api_key"], "invalid_api_key", MAX_KEY, allow_empty=True)
    else:
        fields["api_key"] = _text(base.get("api_key"))
    if creating or "preset_id" in body:
        preset_id = body.get("preset_id")
        if preset_id is None or preset_id == "":
            fields["preset_id"] = None
        elif isinstance(preset_id, str) and len(preset_id) <= 64:
            fields["preset_id"] = preset_id
        else:
            raise ValueError("invalid_preset_id")
    else:
        fields["preset_id"] = base.get("preset_id")
    fields["last_test"] = base.get("last_test")
    return fields


def load_presets() -> list[dict]:
    try:
        data = json.loads(PRESETS_PATH.read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        logger.warning("ai_presets.json 读取失败：%s", redact_secrets(str(exc)[:300]))
        return []
    presets = data.get("presets") if isinstance(data, dict) else None
    if not isinstance(presets, list):
        return []
    return [preset for preset in presets if isinstance(preset, dict)]


def list_view() -> dict:
    payload = _load()
    default = _effective_default(payload)
    return {
        "connections": [_view(raw, source, default) for raw, source in _all_raw(payload)],
        "default_id": default,
        "presets": load_presets(),
    }


def create(body: dict) -> dict:
    with _LOCK:
        payload = _load()
        if len(payload["connections"]) >= MAX_CONNECTIONS:
            raise ValueError("too_many_connections")
        conn = {"id": uuid.uuid4().hex, **_validate(body)}
        payload["connections"].append(conn)
        _write(payload)
        return _view(conn, "user", _effective_default(payload))


def update(conn_id: str, body: dict) -> dict:
    if conn_id == ENV_CONN_ID and _env_enabled():
        raise PermissionError("read_only")
    with _LOCK:
        payload = _load()
        index = next((i for i, c in enumerate(payload["connections"]) if c["id"] == conn_id), None)
        if index is None:
            raise KeyError("not_found")
        conn = {"id": conn_id, **_validate(body, payload["connections"][index])}
        payload["connections"][index] = conn
        _write(payload)
        _MODEL_CACHE.pop(conn_id, None)  # 地址/密钥可能变了，旧的模型列表不再可信
        return _view(conn, "user", _effective_default(payload))


def delete(conn_id: str) -> None:
    if conn_id == ENV_CONN_ID and _env_enabled():
        raise PermissionError("read_only")
    with _LOCK:
        payload = _load()
        kept = [c for c in payload["connections"] if c["id"] != conn_id]
        if len(kept) == len(payload["connections"]):
            raise KeyError("not_found")
        payload["connections"] = kept
        if payload["default_id"] == conn_id:
            payload["default_id"] = None
        _write(payload)
        _MODEL_CACHE.pop(conn_id, None)


def set_default(conn_id: str) -> None:
    with _LOCK:
        payload = _load()
        is_env = conn_id == ENV_CONN_ID and _env_enabled()
        if not is_env and not any(c["id"] == conn_id for c in payload["connections"]):
            raise KeyError("not_found")
        if payload["default_id"] != conn_id:
            payload["default_id"] = conn_id
            _write(payload)


def resolve(conn_id: str) -> ResolvedConnection:
    if conn_id == ENV_CONN_ID and _env_enabled():
        raw = _env_connection()
    else:
        with _LOCK:
            payload = _load()
            raw = next((c for c in payload["connections"] if c["id"] == conn_id), None)
        if raw is None:
            raise KeyError("not_found")
    return ResolvedConnection(
        id=raw["id"],
        name=_text(raw.get("name")),
        protocol=_text(raw.get("protocol")),
        base_url=_text(raw.get("base_url")) or None,
        api_key=_text(raw.get("api_key")),
        model=_text(raw.get("model")),
    )


def default_id() -> str | None:
    return _effective_default(_load())


def _httpx_client() -> httpx.AsyncClient:
    """可由测试替换的客户端工厂（MockTransport，不联网）。"""
    return httpx.AsyncClient(timeout=15)


def _anthropic_client(resolved: ResolvedConnection):
    """可由测试替换的 anthropic 客户端工厂。"""
    return anthropic.AsyncAnthropic(api_key=resolved.api_key, base_url=resolved.base_url or None)


def _log_failure(stage: str, exc: BaseException) -> None:
    logger.warning("AI 连接 %s 失败：%s %s", stage, type(exc).__name__, redact_secrets(str(exc)[:400]))


def _status_code(status: int, text: str) -> str:
    if 200 <= status < 300:
        return "ok"
    if status in (401, 403):
        return "auth_failed"
    if status == 404:
        return "not_found"
    if status == 429:
        return "rate_limited"
    lowered = text.lower()
    if status == 400 and ("tool" in lowered or "function" in lowered):
        return "no_tools"
    return "upstream_error"


def _httpx_code(exc: BaseException) -> str:
    if isinstance(exc, httpx.TimeoutException):
        return "timeout"
    if isinstance(exc, httpx.RequestError):
        return "network"
    if isinstance(exc, httpx.HTTPError):
        return "upstream_error"
    return "bad_response"


def _anthropic_code(exc: BaseException) -> str:
    if isinstance(exc, (anthropic.AuthenticationError, anthropic.PermissionDeniedError)):
        return "auth_failed"
    if isinstance(exc, anthropic.NotFoundError):
        return "not_found"
    if isinstance(exc, anthropic.RateLimitError):
        return "rate_limited"
    if isinstance(exc, anthropic.APITimeoutError):
        return "timeout"
    if isinstance(exc, anthropic.APIConnectionError):
        return "network"
    if isinstance(exc, anthropic.BadRequestError):
        lowered = str(exc).lower()
        return "no_tools" if "tool" in lowered or "function" in lowered else "upstream_error"
    if isinstance(exc, anthropic.APIStatusError):
        return "upstream_error"
    return "upstream_error"


def _exception_code(exc: BaseException) -> str:
    if isinstance(exc, _Failure):
        return exc.code
    if isinstance(exc, anthropic.APIError):
        return _anthropic_code(exc)
    if isinstance(exc, httpx.HTTPError):
        return _httpx_code(exc)
    return "bad_response"


def _record_last_test(conn_id: str, result: dict) -> None:
    global _ENV_LAST_TEST
    entry = {k: result[k] for k in ("ok", "code", "tools_supported", "checked_at")}
    if conn_id == ENV_CONN_ID and _env_enabled():
        _ENV_LAST_TEST = entry
        return
    with _LOCK:
        payload = _load()
        for conn in payload["connections"]:
            if conn["id"] == conn_id:
                conn["last_test"] = entry
                _write(payload)
                return


async def _close_client(client: Any) -> None:
    close = getattr(client, "close", None)
    if not callable(close):
        return
    try:
        result = close()
        if inspect.isawaitable(result):
            await result
    except Exception as exc:
        _log_failure("close", exc)


async def test_connection(conn_id: str, model: str | None = None) -> dict:
    resolved = resolve(conn_id)
    chosen = model or resolved.model
    started = time.monotonic()
    checked_at = int(time.time())
    try:
        if resolved.protocol == "anthropic":
            client = _anthropic_client(resolved)
            try:
                await client.messages.create(
                    model=chosen,
                    max_tokens=16,
                    messages=[{"role": "user", "content": "ping"}],
                    tools=[{
                        "name": "ggip_ping",
                        "description": "connectivity check",
                        "input_schema": {"type": "object", "properties": {}},
                    }],
                )
            finally:
                await _close_client(client)
            code = "ok"
        else:
            headers = {"Content-Type": "application/json"}
            if resolved.api_key:
                headers["Authorization"] = f"Bearer {resolved.api_key}"
            async with _httpx_client() as client:
                resp = await client.post(
                    f"{resolved.base_url.rstrip('/')}/chat/completions",
                    json={
                        "model": chosen,
                        "messages": [{"role": "user", "content": "ping"}],
                        "max_tokens": 16,
                        "stream": False,
                        "tools": [{
                            "type": "function",
                            "function": {
                                "name": "ggip_ping",
                                "description": "connectivity check",
                                "parameters": {"type": "object", "properties": {}},
                            },
                        }],
                    },
                    headers=headers,
                )
            if 200 <= resp.status_code < 300:
                try:
                    body = resp.json()
                except ValueError:
                    code = "bad_response"
                else:
                    code = "ok" if isinstance(body, dict) else "bad_response"
            else:
                code = _status_code(resp.status_code, resp.text[:1000])
    except (_Failure, anthropic.APIError, httpx.HTTPError, ValueError, TypeError) as exc:
        code = _exception_code(exc)
        _log_failure("test", exc)
    except Exception as exc:
        code = "upstream_error"
        _log_failure("test", exc)
    result = {
        "ok": code == "ok",
        "code": code,
        "tools_supported": True if code == "ok" else False if code == "no_tools" else None,
        "latency_ms": int((time.monotonic() - started) * 1000),
        "checked_at": checked_at,
    }
    _record_last_test(conn_id, result)
    return result


def _recommended_for(conn_id: str) -> list[str]:
    preset_id = None
    if not (conn_id == ENV_CONN_ID and _env_enabled()):
        with _LOCK:
            payload = _load()
            conn = next((c for c in payload["connections"] if c["id"] == conn_id), None)
        preset_id = conn.get("preset_id") if conn else None
    for preset in load_presets():
        if preset.get("id") == preset_id:
            return [
                m["id"] for m in preset.get("models", [])
                if isinstance(m, dict) and isinstance(m.get("id"), str)
            ]
    return []


def _timestamp(value: object) -> int | None:
    if isinstance(value, datetime):
        return int(value.timestamp())
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        return int(value)
    if isinstance(value, str):
        try:
            return int(datetime.fromisoformat(value.replace("Z", "+00:00")).timestamp())
        except ValueError:
            return None
    return None


def _model_info(item: Any) -> dict | None:
    if isinstance(item, dict):
        mid = item.get("id")
        display = item.get("display_name") or item.get("name")
        created = item.get("created")
        if created is None:
            created = item.get("created_at")
        context = item.get("context_length") or item.get("context_window")
    else:
        mid = getattr(item, "id", None)
        display = getattr(item, "display_name", None) or getattr(item, "name", None)
        created = getattr(item, "created", None)
        if created is None:
            created = getattr(item, "created_at", None)
        context = getattr(item, "context_length", None) or getattr(item, "context_window", None)
    if not isinstance(mid, str) or not mid:
        return None
    info: dict[str, Any] = {"id": mid, "kind": "other" if _OTHER_MODEL_RE.search(mid) else "chat"}
    if isinstance(display, str) and display:
        info["display_name"] = display
    ts = _timestamp(created)
    if ts is not None:
        info["created"] = ts
    if isinstance(context, (int, float)) and not isinstance(context, bool):
        info["context_length"] = int(context)
    return info


async def _openai_models(resolved: ResolvedConnection) -> list[Any]:
    headers = {}
    if resolved.api_key:
        headers["Authorization"] = f"Bearer {resolved.api_key}"
    async with _httpx_client() as client:
        resp = await client.get(f"{resolved.base_url.rstrip('/')}/models", headers=headers)
    if len(resp.content) > MAX_MODELS_BYTES:
        raise _Failure("bad_response")
    if not (200 <= resp.status_code < 300):
        raise _Failure(_status_code(resp.status_code, resp.text[:1000]))
    try:
        body = resp.json()
    except ValueError:
        raise _Failure("bad_response") from None
    if not isinstance(body, dict):
        raise _Failure("bad_response")
    items = body.get("data")
    if not isinstance(items, list):
        items = body.get("models")
    if not isinstance(items, list):
        raise _Failure("bad_response")
    return items


async def _anthropic_models(resolved: ResolvedConnection) -> list[Any]:
    client = _anthropic_client(resolved)
    try:
        result = client.models.list()
        if hasattr(result, "__aiter__"):
            return [item async for item in result]
        if inspect.isawaitable(result):
            result = await result
        items = getattr(result, "data", None)
        if items is None and isinstance(result, (list, tuple)):
            items = result
        if not isinstance(items, (list, tuple)):
            raise _Failure("bad_response")
        return list(items)
    finally:
        await _close_client(client)


async def list_models(conn_id: str, refresh: bool = False) -> dict:
    resolved = resolve(conn_id)
    recommended = _recommended_for(conn_id)
    now = time.time()
    if not refresh:
        hit = _MODEL_CACHE.get(conn_id)
        if hit is not None and now - hit[0] < MODEL_CACHE_TTL:
            return {**hit[1], "cached": True}
    try:
        if resolved.protocol == "anthropic":
            items = await _anthropic_models(resolved)
        else:
            items = await _openai_models(resolved)
    except Exception as exc:
        code = _exception_code(exc)
        _log_failure("models", exc)
        return {"models": [], "recommended": recommended, "cached": False, "error_code": code}
    models = []
    for item in items:
        info = _model_info(item)
        if info is not None:
            models.append(info)
    payload = {"models": models, "recommended": recommended, "error_code": None}
    _MODEL_CACHE[conn_id] = (time.time(), payload)
    return {**payload, "cached": False}
