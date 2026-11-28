"""MCP 令牌与调用审计的管理接口。"""

from __future__ import annotations

import json
import logging
import re
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from fastapi import APIRouter, HTTPException, Query
from pydantic import AliasChoices, BaseModel, ConfigDict, Field

from app.core.redis import redis_client
from app.paths import DATA_DIR

logger = logging.getLogger(__name__)

# 后端从 backend/ 启动，仓库根默认不在 sys.path；这里显式导入 MCP 的唯一令牌实现，
# 而不在 Web 进程复制安全敏感的哈希/吊销逻辑，避免两个实现随时间产生权限漂移。
_REPOSITORY_ROOT = Path(__file__).resolve().parents[4]
if str(_REPOSITORY_ROOT) not in sys.path:
    sys.path.insert(0, str(_REPOSITORY_ROOT))

_mcp_component_error: str | None = None
try:
    from mcp_server.tokens import DEFAULT_GROUPS, TOOL_GROUPS, TokenRecord, TokenStore
except ImportError as exc:
    # 允许只部署 backend 的场景继续提供其它平台能力；管理令牌时才明确提示组件缺失。
    DEFAULT_GROUPS: tuple[str, ...] = ()
    TOOL_GROUPS: tuple[str, ...] = ()
    TokenRecord = Any
    TokenStore = None
    _mcp_component_error = str(exc)


router = APIRouter(prefix="/mcp", tags=["mcp"])

CALL_LOG_KEY = "ggip:mcp:calls"
CALL_LOG_CHANNEL = "mcp:calls"
# 面板只需近期可见审计；固定 500 条可限制 Redis 内存与单次列表读取的延迟。
CALL_LOG_MAX_LENGTH = 500
_TOKEN_PATTERN = re.compile(r"ggip_mcp_[A-Za-z0-9_-]+")

_TOOL_GROUP_DETAILS = {
    "discovery": ("发现", "查看平台能力目录与图层说明。"),
    "fetch": ("取数", "读取平台的空间要素、冲突、灾害、气象与动目标数据。"),
    "timeseries": ("时序", "读取轨迹、历史快照及时间窗口数据。"),
    "terrain": ("地形与路径", "查询地形、路径和受限 OSM 数据。"),
    "simulation": ("推演", "运行平台提供的情景推演。"),
    "presentation": ("呈现", "向平台回传地图聚焦与标注等呈现结果。"),
    (
        "recon"
    ): (
        "主动探测",
        "对外主动探测（DNS/WHOIS/SSL/CVE/IP 情报），不是读取平台已有数据；默认不应授予。",
    ),
}


class CreateTokenBody(BaseModel):
    """签发请求只接收名称和权限组，令牌明文由服务端生成且不接受回传。"""

    name: str
    groups: list[str] | None = None


class CallLogBody(BaseModel):
    """只保留面板展示所需摘要，避免上报完整工具参数造成敏感信息扩散。"""

    model_config = ConfigDict(extra="ignore")

    timestamp: datetime | None = None
    token_name: str
    tool_name: str
    layer_id: str | None = None
    bbox: list[float] | None = None
    duration_ms: float | None = None
    count: int | None = Field(
        default=None,
        validation_alias=AliasChoices("count", "returned_count"),
    )
    truncated: bool = False
    error: bool = Field(
        default=False,
        validation_alias=AliasChoices("error", "has_error"),
    )
    error_type: str | None = None


def _load_token_store() -> Any | None:
    """组件或令牌文件异常时延迟为管理接口的可诊断 503，不能拖垮整个后端启动。"""
    global _mcp_component_error

    if TokenStore is None:
        return None
    try:
        return TokenStore(DATA_DIR / "mcp_tokens.json")
    except Exception as exc:
        _mcp_component_error = str(exc)
        return None


token_store = _load_token_store()


def _require_token_store() -> Any:
    """令牌边界失效时拒绝管理动作，避免把不可用误导成空令牌表。"""
    if token_store is None:
        raise HTTPException(
            status_code=503,
            detail={
                "code": "mcp_server_unavailable",
                "message": "MCP 服务器组件不可用",
                "reason": _mcp_component_error or "令牌存储不可用",
            },
        )
    return token_store


def _serialize_token(record: TokenRecord) -> dict[str, Any]:
    """显式列出可回显字段，新增存储字段不会意外穿透到管理面板。"""
    return {
        "id": record.id,
        "name": record.name,
        "groups": list(record.groups),
        "created_at": record.created_at,
        "last_used_at": record.last_used_at,
        "revoked": record.revoked,
        "preview": record.preview,
    }


def _tool_groups_payload() -> list[dict[str, str]]:
    """从唯一令牌实现的组枚举生成面板目录，避免管理端另维护许可集合。"""
    return [
        {
            "id": group,
            "name_zh": _TOOL_GROUP_DETAILS.get(group, (group, ""))[0],
            "description": _TOOL_GROUP_DETAILS.get(group, (group, ""))[1],
        }
        for group in TOOL_GROUPS
    ]


def _redact_token_text(value: str | None) -> str | None:
    """即使上游错误地把令牌塞进名称或错误信息，也不能写入审计 Redis。"""
    if value is None:
        return None
    return _TOKEN_PATTERN.sub("[已脱敏令牌]", value)


def _serialize_call(body: CallLogBody) -> dict[str, Any]:
    """生成可序列化的最小审计条目，完全不接收或保存完整参数摘要。"""
    timestamp = body.timestamp or datetime.now(timezone.utc)
    if timestamp.tzinfo is None:
        timestamp = timestamp.replace(tzinfo=timezone.utc)
    return {
        "timestamp": timestamp.astimezone(timezone.utc).isoformat(),
        "token_name": _redact_token_text(body.token_name),
        "tool_name": _redact_token_text(body.tool_name),
        "layer_id": _redact_token_text(body.layer_id),
        "bbox": body.bbox,
        "duration_ms": body.duration_ms,
        "count": body.count,
        "truncated": body.truncated,
        "error": body.error,
        "error_type": _redact_token_text(body.error_type),
    }


@router.get("/tokens")
def list_tokens() -> dict[str, Any]:
    """返回脱敏令牌与可授权范围；明文从未进入此响应路径。"""
    store = _require_token_store()
    return {
        "tokens": [_serialize_token(record) for record in store.list_tokens()],
        "tool_groups": _tool_groups_payload(),
        "default_groups": list(DEFAULT_GROUPS),
    }


@router.post("/tokens")
def create_token(body: CreateTokenBody) -> dict[str, Any]:
    """签发时仅此一次交付令牌明文，后续操作只使用预览和令牌 ID。"""
    store = _require_token_store()
    try:
        plaintext, record = store.mint(
            body.name,
            tuple(body.groups) if body.groups is not None else DEFAULT_GROUPS,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return {
        "token": plaintext,
        "plain_text_notice": "令牌明文仅在本次响应中返回，之后不会再次显示。",
        **_serialize_token(record),
    }


@router.delete("/tokens/{token_id}")
def revoke_token(token_id: str) -> dict[str, Any]:
    """保留已吊销记录供审计，而非删除后让历史调用失去归属。"""
    store = _require_token_store()
    if not store.revoke(token_id):
        raise HTTPException(status_code=404, detail="令牌不存在")
    return {"id": token_id, "revoked": True}


@router.get("/calls")
async def list_calls(
    limit: int = Query(default=100, ge=1, le=CALL_LOG_MAX_LENGTH),
    include_message_code: bool = False,
) -> dict[str, Any]:
    """最近调用按 LPUSH 的倒序返回；离线 Redis 必须显式披露而不能伪装为空日志。"""
    try:
        raw_calls = await redis_client.lrange(CALL_LOG_KEY, 0, limit - 1)
    except Exception:
        return {
            "calls": [],
            "logs_available": False,
            **({"message_code": "redis_disconnected"} if include_message_code else {}),
            "message": "日志不可用：Redis 未连接",
        }

    calls: list[dict[str, Any]] = []
    for raw_call in raw_calls:
        try:
            call = json.loads(raw_call)
        except (TypeError, json.JSONDecodeError):
            continue
        if isinstance(call, dict):
            calls.append(call)
    return {"calls": calls, "logs_available": True}


@router.post("/calls")
async def record_call(body: CallLogBody) -> dict[str, bool]:
    """Redis 断开时吞掉审计写入失败，确保 Agent 工具调用不会被辅助日志反向阻断。"""
    payload = json.dumps(_serialize_call(body), ensure_ascii=False, separators=(",", ":"))
    try:
        await redis_client.lpush(CALL_LOG_KEY, payload)
        await redis_client.ltrim(CALL_LOG_KEY, 0, CALL_LOG_MAX_LENGTH - 1)
        await redis_client.publish(CALL_LOG_CHANNEL, payload)
    except Exception:
        # 对调用方仍返回成功（审计不该反向阻断 Agent 的取数），但**不能连异常
        # 本身也吞掉**——否则面板一直没日志时，没有任何线索能指向真正的原因。
        logger.warning("MCP 调用日志写入 Redis 失败", exc_info=True)
    return {"accepted": True}
