"""MCP 反向地图聚焦通道。

Agent 产出的标注文字属于不可信数据而非可执行指令；前端渲染属性文字时必须遵循项目
``utils/html`` 的既定转义规则，将其作为数据进行 HTML 转义，绝不可插入为 HTML。
"""

from __future__ import annotations

import json
import logging
import math
import re
from typing import Any, Self

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, ConfigDict, ValidationError, field_validator, model_validator

from app.core.redis import redis_client

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/mcp", tags=["mcp"])

FOCUS_KEY = "ggip:mcp:focus"
FOCUS_CHANNEL = "mcp:focus"
# GeoJSON 会直接交给地图渲染；限制为 1 MB 可避免单次 Agent 推送耗尽浏览器主线程和内存。
MAX_ANNOTATIONS_BYTES = 1 * 1024 * 1024
_TOKEN_PATTERN = re.compile(r"ggip_mcp_[A-Za-z0-9_-]+")


def _redact_token_text(value: str | None) -> str | None:
    """不让上游误塞进说明或名称的令牌明文写入 Redis 或推到浏览器。"""
    if value is None:
        return None
    return _TOKEN_PATTERN.sub("[已脱敏令牌]", value)


def _is_number(value: Any) -> bool:
    """布尔值在 Python 中是 int 子类，不能把它误当作合法地图坐标。"""
    return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value)


def _validate_position(value: Any, name: str) -> None:
    if not isinstance(value, list) or len(value) != 2:
        raise ValueError(f"{name} 必须是 [经度, 纬度]")
    lon, lat = value
    if not _is_number(lon) or not _is_number(lat):
        raise ValueError(f"{name} 的经纬度必须是有限数字")
    if not -180 <= lon <= 180:
        raise ValueError(f"{name} 的经度必须在 -180 到 180 之间")
    if not -90 <= lat <= 90:
        raise ValueError(f"{name} 的纬度必须在 -90 到 90 之间")


def _validate_geometry_coordinates(geometry_type: str, coordinates: Any, index: int) -> None:
    prefix = f"annotations.features[{index}].geometry.coordinates"
    if geometry_type == "Point":
        _validate_position(coordinates, prefix)
        return
    if geometry_type == "LineString":
        if not isinstance(coordinates, list) or len(coordinates) < 2:
            raise ValueError(f"{prefix} 的 LineString 至少需要两个坐标点")
        for position in coordinates:
            _validate_position(position, prefix)
        return
    if not isinstance(coordinates, list) or not coordinates:
        raise ValueError(f"{prefix} 的 Polygon 至少需要一个闭合环")
    for ring in coordinates:
        if not isinstance(ring, list) or len(ring) < 4:
            raise ValueError(f"{prefix} 的 Polygon 环至少需要四个坐标点")
        for position in ring:
            _validate_position(position, prefix)
        if ring[0] != ring[-1]:
            raise ValueError(f"{prefix} 的 Polygon 环必须闭合")


def _validate_annotations(value: Any) -> dict[str, Any]:
    if not isinstance(value, dict):
        raise ValueError("annotations 必须是 GeoJSON FeatureCollection 对象")
    if value.get("type") != "FeatureCollection":
        raise ValueError('annotations.type 必须是 "FeatureCollection"')
    features = value.get("features")
    if not isinstance(features, list):
        raise ValueError("annotations.features 必须是数组")

    for index, feature in enumerate(features):
        if not isinstance(feature, dict) or feature.get("type") != "Feature":
            raise ValueError(f"annotations.features[{index}] 必须是 GeoJSON Feature")
        geometry = feature.get("geometry")
        if not isinstance(geometry, dict):
            raise ValueError(f"annotations.features[{index}].geometry 必须是对象")
        geometry_type = geometry.get("type")
        if geometry_type not in {"Point", "LineString", "Polygon"}:
            raise ValueError(
                f"annotations.features[{index}].geometry.type 只支持 Point、LineString 或 Polygon"
            )
        _validate_geometry_coordinates(geometry_type, geometry.get("coordinates"), index)
        properties = feature.get("properties")
        if properties is not None and not isinstance(properties, dict):
            raise ValueError(f"annotations.features[{index}].properties 必须是对象或 null")

    try:
        size = len(json.dumps(value, ensure_ascii=False, separators=(",", ":"), allow_nan=False).encode())
    except (TypeError, ValueError) as exc:
        raise ValueError("annotations 必须可序列化为标准 JSON") from exc
    if size > MAX_ANNOTATIONS_BYTES:
        raise ValueError("annotations 序列化后不能超过 1 MB")
    return value


class FocusBody(BaseModel):
    """限定反向控制输入形状，避免未知字段绕过校验后直接进入地图渲染。"""

    model_config = ConfigDict(extra="forbid")

    bbox: list[float] | None = None
    center: list[float] | None = None
    zoom: float | None = None
    layers: list[str] | None = None
    annotations: dict[str, Any] | None = None
    note: str | None = None
    token_name: str

    @field_validator("bbox", mode="before")
    @classmethod
    def validate_bbox(cls, value: Any) -> Any:
        if value is None:
            return None
        if not isinstance(value, list) or len(value) != 4:
            raise ValueError("bbox 必须是 [西经度, 南纬度, 东经度, 北纬度] 四个数")
        if not all(_is_number(item) for item in value):
            raise ValueError("bbox 的四个值必须是有限数字")
        west, south, east, north = value
        if not -180 <= west <= 180 or not -180 <= east <= 180:
            raise ValueError("bbox 的经度必须在 -180 到 180 之间")
        if not -90 <= south <= 90 or not -90 <= north <= 90:
            raise ValueError("bbox 的纬度必须在 -90 到 90 之间")
        if west >= east or south >= north:
            raise ValueError("bbox 必须满足西经度小于东经度且南纬度小于北纬度")
        return value

    @field_validator("center", mode="before")
    @classmethod
    def validate_center(cls, value: Any) -> Any:
        if value is not None:
            _validate_position(value, "center")
        return value

    @field_validator("zoom", mode="before")
    @classmethod
    def validate_zoom(cls, value: Any) -> Any:
        if value is None:
            return None
        if not _is_number(value) or not 0 <= value <= 24:
            raise ValueError("zoom 必须是 0 到 24 之间的有限数字")
        return value

    @field_validator("layers", mode="before")
    @classmethod
    def validate_layers(cls, value: Any) -> Any:
        if value is None:
            return None
        if not isinstance(value, list) or not all(isinstance(layer, str) for layer in value):
            raise ValueError("layers 必须是字符串数组")
        return value

    @field_validator("annotations", mode="before")
    @classmethod
    def validate_annotations(cls, value: Any) -> Any:
        if value is not None:
            return _validate_annotations(value)
        return value

    @field_validator("note", "token_name", mode="before")
    @classmethod
    def validate_text(cls, value: Any, info: Any) -> Any:
        if value is None and info.field_name == "note":
            return None
        if not isinstance(value, str):
            raise ValueError(f"{info.field_name} 必须是字符串")
        return value

    @model_validator(mode="after")
    def require_exactly_one_location(self) -> Self:
        if self.bbox is None and self.center is None:
            raise ValueError("bbox 或 center 必须提供一个")
        if self.bbox is not None and self.center is not None:
            raise ValueError("bbox 与 center 必须二选一")
        return self


def _validation_detail(error: ValidationError) -> str:
    """FastAPI 默认会返回 422；此通道向 Agent 明确约定所有输入错误均为 400。"""
    messages = []
    for item in error.errors():
        location = ".".join(str(part) for part in item["loc"]) or "请求体"
        messages.append(f"{location}: {item['msg']}")
    return "请求参数无效：" + "；".join(messages)


async def _parse_body(request: Request) -> FocusBody:
    try:
        payload = await request.json()
    except (json.JSONDecodeError, UnicodeDecodeError) as exc:
        raise HTTPException(status_code=400, detail="请求体必须是合法 JSON") from exc
    try:
        return FocusBody.model_validate(payload)
    except ValidationError as exc:
        raise HTTPException(status_code=400, detail=_validation_detail(exc)) from exc


def _focus_payload(body: FocusBody) -> dict[str, Any]:
    """存储最小且已脱敏的状态，而不是保留 Agent 的原始请求文本。"""
    focus = body.model_dump(exclude_none=True)
    focus["token_name"] = _redact_token_text(body.token_name)
    if body.note is not None:
        focus["note"] = _redact_token_text(body.note)
    # 该字段让消费者无法把 Agent 产出的属性文字误判为平台可信内容。
    focus["trust"] = "agent_generated"
    return focus


def _serialize_focus(focus: dict[str, Any]) -> str:
    return json.dumps(focus, ensure_ascii=False, separators=(",", ":"), allow_nan=False)


# Redis 不可用时的进程内通道（桌面版与未装 Redis 的本机开发都是这种情况）：
# 后端是单进程，地图的 /ws/mcp/focus 连接就在本进程的 ConnectionManager 里，直接广播即可，
# 消息格式与 Redis 监听器转发的完全一致。最近一次聚焦存在内存里供面板初次打开时恢复。
_LOCAL_FOCUS: str | None = None


async def _broadcast_local(message: str) -> None:
    from app.api.websocket import manager

    await manager.broadcast(FOCUS_CHANNEL, message)


@router.post("/focus")
async def set_focus(request: Request) -> dict[str, Any]:
    """覆盖当前聚焦状态并通知地图；没有可靠送达就不能让 Agent 误以为用户已看见。"""
    body = await _parse_body(request)
    focus = _focus_payload(body)
    serialized = _serialize_focus(focus)
    global _LOCAL_FOCUS
    try:
        await redis_client.set(FOCUS_KEY, serialized)
        await redis_client.publish(FOCUS_CHANNEL, serialized)
    except Exception:
        # 聚焦是面向用户的结果交付，不能静默丢掉：Redis 不可用就改走进程内通道直接推给地图
        logger.info("MCP 聚焦：Redis 不可用，改用进程内通道")
        _LOCAL_FOCUS = serialized
        await _broadcast_local(serialized)
        return {"focus": focus, "channel": "local"}
    _LOCAL_FOCUS = serialized
    return {"focus": focus}


@router.get("/focus")
async def get_focus() -> dict[str, Any]:
    """供面板初次打开恢复最新状态；Redis 离线不能与“当前为空”混为一谈。"""
    try:
        raw_focus = await redis_client.get(FOCUS_KEY)
    except Exception:
        raw_focus = _LOCAL_FOCUS  # Redis 不可用：用进程内保存的最近一次聚焦
    if raw_focus is None:
        return {"focus": None}
    if isinstance(raw_focus, bytes):
        raw_focus = raw_focus.decode("utf-8")
    try:
        focus = json.loads(raw_focus)
    except (TypeError, UnicodeDecodeError, json.JSONDecodeError) as exc:
        logger.error("MCP 聚焦状态数据损坏", exc_info=True)
        raise HTTPException(status_code=503, detail="聚焦通道不可用：状态数据损坏") from exc
    if not isinstance(focus, dict):
        raise HTTPException(status_code=503, detail="聚焦通道不可用：状态数据损坏")
    return {"focus": focus}


@router.delete("/focus")
async def clear_focus() -> dict[str, bool]:
    """清除状态后广播空值，使已打开的地图也同步移除 Agent 标注。"""
    clear_message = json.dumps({"focus": None}, ensure_ascii=False, separators=(",", ":"))
    global _LOCAL_FOCUS
    _LOCAL_FOCUS = None
    try:
        await redis_client.delete(FOCUS_KEY)
        await redis_client.publish(FOCUS_CHANNEL, clear_message)
    except Exception:
        await _broadcast_local(clear_message)
    return {"cleared": True}
