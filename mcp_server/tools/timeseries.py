"""时序工具：在通用取数骨架上补足实体路径与回放证据边界。"""

from __future__ import annotations

from typing import Any, Mapping

from mcp.server.fastmcp import FastMCP

from ..backend_client import BackendError
from ..context import ToolContext
from ..guard import guarded_tool
from .fetch import _execute


_EMPTY_REPLAY_WARNING = (
    "回放快照为空：可能不在录制区间，并不等于该时刻该区域确实没有目标；"
    "请先用同一数据源的 *_replay_bounds 图层查询实际可用时间区间。"
)


def _path_parameter_name(layer: Mapping[str, Any]) -> str | None:
    """目录才知道实体标识在 URL 中叫什么，避免工具代码把航空/船舶命名绑死。"""
    path_parameters = [
        str(parameter["name"])
        for parameter in layer.get("params") or []
        if parameter.get("location") == "path"
    ]
    return path_parameters[0] if len(path_parameters) == 1 else None


def _is_empty_collection(data: Any) -> bool:
    """后端的回放对象带 count；也兼容目录未来切换为列表或 GeoJSON 的空集合。"""
    if isinstance(data, list):
        return not data
    if not isinstance(data, dict):
        return False
    return data.get("count") == 0 or (
        isinstance(data.get("features"), list) and not data["features"]
    )


async def _get_track(
    ctx: ToolContext,
    layer_id: str,
    entity_id: str,
    params: dict | None,
) -> dict[str, Any]:
    """把通用 entity_id 映射到目录路径名，仍由 _execute 统一做所有其余校验。"""
    try:
        layer = await ctx.catalog.layer(layer_id)
    except BackendError:
        # 目录读取失败的信封由 _execute 生成，不能为这一个便利参数另造错误形状。
        return await _execute(ctx, "ggip_get_track", layer_id, params, {})

    if layer is None or layer.get("tool") != "ggip_get_track":
        # 图层归属与拼写提示也必须保持与其它取数工具一致。
        return await _execute(ctx, "ggip_get_track", layer_id, params, {})

    path_parameter = _path_parameter_name(layer)
    convenience = {path_parameter: entity_id} if path_parameter is not None else {}
    return await _execute(ctx, "ggip_get_track", layer_id, params, convenience)


def _add_empty_replay_warning(result: dict[str, Any], layer_id: str) -> dict[str, Any]:
    """只有快照的空集才有两种研判含义，bounds 的 unavailable 不能被误报为区域空无。"""
    if (
        result.get("ok")
        and layer_id.endswith("_replay_snapshot")
        and _is_empty_collection(result.get("data"))
    ):
        result["warnings"] = [*result.get("warnings", []), _EMPTY_REPLAY_WARNING]
    return result


def register(mcp: FastMCP, ctx: ToolContext) -> None:
    """通过统一守卫登记时序能力，使授权、调用配额和信封无法被绕开。"""

    @guarded_tool(
        mcp,
        ctx,
        group="timeseries",
        name="ggip_get_track",
        description=(
            "读取单个航空器或船舶的近期轨迹。entity_id 会按目录自动写入对应的路径参数 "
            "（icao24 或 mmsi）；先用 ggip_capabilities 获取 layer_id。"
        ),
    )
    async def get_track(
        layer_id: str,
        entity_id: str,
        params: dict | None = None,
    ) -> dict[str, Any]:
        return await _get_track(ctx, layer_id, entity_id, params)

    @guarded_tool(
        mcp,
        ctx,
        group="timeseries",
        name="ggip_replay_snapshot",
        description=(
            "查询航空器或船舶的历史回放快照与可用时间区间。正确顺序是：先用对应的 "
            "*_replay_bounds 图层查询历史数据实际覆盖的时间区间，再在该区间内以 at 查询 "
            "*_replay_snapshot。轨迹由服务端录制；录制开始前的时刻会返回空结果，这不表示 "
            "当时该区域确实没有目标。先用 ggip_capabilities 获取 layer_id。"
        ),
    )
    async def replay_snapshot(
        layer_id: str,
        params: dict | None = None,
        bbox: str | None = None,
    ) -> dict[str, Any]:
        result = await _execute(
            ctx,
            "ggip_replay_snapshot",
            layer_id,
            params,
            {"bbox": bbox},
        )
        return _add_empty_replay_warning(result, layer_id)
