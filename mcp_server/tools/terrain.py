"""地形与路径工具：复用取数层骨架，仅补足各工具的领域语义。"""

from __future__ import annotations

from typing import Any

from mcp.server.fastmcp import FastMCP

from ..context import ToolContext
from ..guard import guarded_tool
from .fetch import _execute


_ROUTE_PROFILES = {"driving", "walking", "cycling"}


def _route_profile_warning(params: dict) -> str | None:
    """后端会静默改变非法 profile，MCP 必须把会影响研判的事实显式交代。"""
    profile = params.get("profile")
    if profile is None or profile in _ROUTE_PROFILES:
        return None
    return f"profile={profile!r} 不受支持：后端会静默回退为 driving，本次结果应按驾车路线解读。"


def register(mcp: FastMCP, ctx: ToolContext) -> None:
    """注册同属 terrain 权限组的工具，避免绕开统一的授权和调用配额闸门。"""

    @guarded_tool(
        mcp,
        ctx,
        group="terrain",
        name="ggip_terrain",
        description=(
            "查询高程剖面、区域高程网格、地形视域与点位地形地质；先用 "
            "ggip_capabilities 获取 layer_id。osint.elevation_grid 的 cols×rows 会拆成每 100 点一批 "
            "请求 Open-Meteo；该上游为分钟级滑动窗口限流，接近 90×90 上限的大网格实测约需 "
            "80~100 秒。请等待结果且不要因看似卡住而重试，否则会进一步触发限流。"
        ),
    )
    async def terrain(
        layer_id: str,
        params: dict | None = None,
        bbox: str | None = None,
        lat: float | None = None,
        lon: float | None = None,
    ) -> dict[str, Any]:
        return await _execute(
            ctx,
            "ggip_terrain",
            layer_id,
            params,
            {"bbox": bbox, "lat": lat, "lon": lon},
        )

    @guarded_tool(
        mcp,
        ctx,
        group="terrain",
        name="ggip_route",
        description=(
            "规划 osint.route 路线。params 必须含 coords（lon,lat;lon,lat[;...]）；profile 仅接受 "
            "driving、walking、cycling，其他值后端会静默回退为 driving，并在 warnings 中披露。"
        ),
    )
    async def route(params: dict) -> dict[str, Any]:
        result = await _execute(ctx, "ggip_route", "osint.route", params, {})
        warning = _route_profile_warning(params)
        if warning is not None:
            # `_execute` 已汇集目录 warnings；只在其返回信封上补本次输入造成的语义变化。
            result["warnings"] = [*result.get("warnings", []), warning]
        return result

    @guarded_tool(
        mcp,
        ctx,
        group="terrain",
        name="ggip_osm_query",
        description=(
            "执行受限的 osint.overpass OSM 查询。params.query 只接受带标签和显式 bbox 的 "
            "node/way/relation selector，最多 12 个 selector、4096 字符，响应最多 8MB；selector "
            "内 bbox 顺序必须是 Overpass 惯例 s,w,n,e，不是 w,s,e,n。查询 relation 时成员会被 "
            "拍平成散落 LineString，不是闭合面。"
        ),
    )
    async def osm_query(params: dict) -> dict[str, Any]:
        return await _execute(ctx, "ggip_osm_query", "osint.overpass", params, {})
