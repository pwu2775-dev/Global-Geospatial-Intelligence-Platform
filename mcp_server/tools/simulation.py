"""推演层工具：复用取数流水线，并为模型结论补上必要的证据边界。"""

from __future__ import annotations

import math
import re
from collections.abc import Mapping
from typing import Any

from mcp.server.fastmcp import FastMCP

from ..backend_client import BackendError
from ..context import ToolContext
from ..envelope import Meta, error_envelope, ok_envelope
from ..guard import guarded_tool
from .fetch import _execute, _invalid_params


_MODEL_WARNING = "推演结果为模型输出非观测事实，不得当作实测数字或事件事实。"

# `kind` 是面向 Agent 的短名称；这里仅存索引而不存场景内容，才能让无参数调用
# 不触发后端请求、更不会把多类场景一次性塞满上下文。
_SCENARIO_INDEX: tuple[dict[str, str | None], ...] = (
    {
        "kind": "nuclear",
        "name": "核打击效应推演",
        "simulate_layer_id": "simulation.nuclear",
        "catalog_layer_id": "simulation.nuclear_weapons",
    },
    {
        "kind": "earthquake",
        "name": "地震烈度推演",
        "simulate_layer_id": "simulation.earthquake",
        "catalog_layer_id": "simulation.earthquake_catalog",
    },
    {
        "kind": "flood",
        "name": "洪水淹没推演",
        "simulate_layer_id": "simulation.flood",
        "catalog_layer_id": "simulation.flood_scenarios",
    },
    {
        "kind": "tsunami",
        "name": "海啸传播推演",
        "simulate_layer_id": "simulation.tsunami",
        "catalog_layer_id": "simulation.tsunami_catalog",
    },
    {
        "kind": "wildfire",
        "name": "野火蔓延推演",
        "simulate_layer_id": "simulation.wildfire",
        "catalog_layer_id": "simulation.wildfire_scenarios",
    },
    {
        "kind": "storm",
        "name": "风暴影响推演",
        "simulate_layer_id": "simulation.storm",
        "catalog_layer_id": None,
    },
    {
        "kind": "evacuation",
        "name": "人员疏散推演",
        "simulate_layer_id": "simulation.evacuation",
        "catalog_layer_id": "simulation.evacuation_catalog",
    },
    {
        "kind": "utility",
        "name": "供水供电异常推演",
        "simulate_layer_id": "simulation.utility",
        "catalog_layer_id": None,
    },
    {
        "kind": "asteroid",
        "name": "小行星撞击推演",
        "simulate_layer_id": "simulation.asteroid",
        "catalog_layer_id": "simulation.asteroid_catalog",
    },
)

_NUMBER = r"-?(?:\d+(?:\.\d+)?|\.\d+)"
_RANGE = re.compile(
    rf"(?P<left>[\(\[])?\s*(?P<lower>{_NUMBER})\s*(?:~|,|至)\s*"
    rf"(?P<upper>{_NUMBER})\s*(?P<right>[\)\]])?"
)
_GREATER_THAN = re.compile(rf"(?:必须|须)大于\s*(?P<bound>{_NUMBER})")
_AT_LEAST = re.compile(rf"(?:不得|必须不)小于\s*(?P<bound>{_NUMBER})")
_NO_MORE_THAN = re.compile(rf"(?:不得|必须不)超过\s*(?P<bound>{_NUMBER})")


def _with_model_warning(result: dict[str, Any]) -> dict[str, Any]:
    """即使后端报错也保留模型边界，防止调用方只记住错误前的数值上下文。"""
    warnings = list(result.get("warnings") or [])
    if _MODEL_WARNING not in warnings:
        warnings.append(_MODEL_WARNING)
    result["warnings"] = warnings
    return result


def _range_error(name: str, value: Any, description: str) -> str | None:
    """目录把数值范围写在说明中；本地识别常见格式可避免无效请求白等一次。"""
    match = _RANGE.search(description)
    if match is not None:
        if isinstance(value, bool) or not isinstance(value, (int, float)):
            return f"参数 {name} 必须是数值；允许范围 {match.group(0).strip()}。"
        number = float(value)
        if not math.isfinite(number):
            return f"参数 {name} 必须是有限数值；允许范围 {match.group(0).strip()}。"
        lower = float(match["lower"])
        upper = float(match["upper"])
        lower_ok = number > lower if match["left"] == "(" else number >= lower
        upper_ok = number < upper if match["right"] == ")" else number <= upper
        if not lower_ok or not upper_ok:
            return f"参数 {name}={value!r} 超出允许范围 {match.group(0).strip()}。"
        return None

    for pattern, predicate, label in (
        (_GREATER_THAN, lambda number, bound: number > bound, "必须大于"),
        (_AT_LEAST, lambda number, bound: number >= bound, "不得小于"),
        (_NO_MORE_THAN, lambda number, bound: number <= bound, "不得超过"),
    ):
        match = pattern.search(description)
        if match is None:
            continue
        bound = float(match["bound"])
        if isinstance(value, bool) or not isinstance(value, (int, float)):
            return f"参数 {name} 必须是数值；{label} {match['bound']}。"
        number = float(value)
        if not math.isfinite(number) or not predicate(number, bound):
            return f"参数 {name}={value!r} 不满足限制：{label} {match['bound']}。"
        return None
    return None


def _validate_declared_values(layer: Mapping[str, Any], params: dict[str, Any]) -> str | None:
    """仅校验目录能无歧义表达的规则，条件必填等领域规则仍交给后端裁定。"""
    declarations = {str(item["name"]): item for item in layer.get("params") or []}
    for name, value in params.items():
        if value is None or name not in declarations:
            continue
        declaration = declarations[name]
        choices = declaration.get("enum")
        if choices is not None and value not in choices:
            allowed = ", ".join(str(choice) for choice in choices)
            return f"参数 {name}={value!r} 不在允许枚举中；允许值：{allowed}。"
        error = _range_error(name, value, str(declaration.get("description") or ""))
        if error is not None:
            return error
    return None


def _degradation_warnings(data: Any) -> list[str]:
    """后端已结构化标记降级时转成 Agent 易读警告，明确输入可能不是实测值。"""
    if not isinstance(data, dict):
        return []
    model_meta = data.get("meta")
    if not isinstance(model_meta, dict):
        return []
    sources = model_meta.get("sources")
    unavailable: list[str] = []
    if isinstance(sources, dict):
        unavailable = [
            f"{name}={status}"
            for name, status in sources.items()
            if status not in ("ok", True, None)
        ]
    if model_meta.get("degraded") is True or unavailable:
        detail = f"（{', '.join(unavailable)}）" if unavailable else ""
        return [
            "后端标记推演输入已降级"
            f"{detail}：结果可能采用默认参数或省略对应增强分析；请结合 data.meta.sources 判断输入来源。"
        ]
    return []


async def _simulate(ctx: ToolContext, layer_id: str, params: dict | None) -> dict[str, Any]:
    """先读取同一份目录做可判定拦截，再交回 `_execute` 保持请求语义完全一致。"""
    if not isinstance(params, dict):
        return await _execute(ctx, "ggip_simulate", layer_id, params, {})
    try:
        layer = await ctx.catalog.layer(layer_id)
    except BackendError:
        # 目录失败的分类、可重试性和信封已有统一实现，不能为了本地校验另造分支。
        return await _execute(ctx, "ggip_simulate", layer_id, params, {})

    if layer is None or layer.get("tool") != "ggip_simulate":
        return await _execute(ctx, "ggip_simulate", layer_id, params, {})

    invalid = _validate_declared_values(layer, params)
    if invalid is not None:
        return _invalid_params(layer, invalid)
    return await _execute(ctx, "ggip_simulate", layer_id, params, {})


def _kind_entry(kind: str) -> dict[str, str | None] | None:
    """短名称只用于选择一类目录，避免把后端 layer_id 暴露成另一套必记名称。"""
    return next((entry for entry in _SCENARIO_INDEX if entry["kind"] == kind), None)


async def _list_scenarios(ctx: ToolContext, kind: str | None) -> dict[str, Any]:
    """无筛选时只给导航索引；有筛选才委托 `_execute` 发出相应目录请求。"""
    if kind is None:
        return ok_envelope(
            {"kinds": [dict(entry) for entry in _SCENARIO_INDEX]},
            Meta(source="平台内置推演目录", count=len(_SCENARIO_INDEX)),
            [_MODEL_WARNING],
        )

    entry = _kind_entry(kind)
    if entry is None:
        allowed = ", ".join(item["kind"] for item in _SCENARIO_INDEX)
        return error_envelope(
            "invalid_params",
            f"未知推演种类 {kind!r}；允许值：{allowed}。",
            retryable=False,
            warnings=[_MODEL_WARNING],
        )
    catalog_layer_id = entry["catalog_layer_id"]
    if catalog_layer_id is None:
        return error_envelope(
            "invalid_params",
            f"{entry['name']}没有独立场景目录；请用 ggip_capabilities 查看 {entry['simulate_layer_id']} 的参数后调用 ggip_simulate。",
            retryable=False,
            warnings=[_MODEL_WARNING],
        )
    return _with_model_warning(
        await _execute(ctx, "ggip_list_scenarios", catalog_layer_id, {}, {})
    )


def register(mcp: FastMCP, ctx: ToolContext) -> None:
    """经统一守卫注册推演组，令授权与调用配额无法被新工具绕开。"""

    @guarded_tool(
        mcp,
        ctx,
        group="simulation",
        name="ggip_list_scenarios",
        description=(
            "列出推演的参数目录或指定种类的场景数据。kind 留空时只返回各推演种类、"
            "simulate layer_id 与参数目录 layer_id 的索引，不请求后端也不展开全部场景。"
            "推演结果为模型输出非观测事实，不得当作实测数字或事件事实。"
        ),
    )
    async def list_scenarios(kind: str | None = None) -> dict[str, Any]:
        return await _list_scenarios(ctx, kind)

    @guarded_tool(
        mcp,
        ctx,
        group="simulation",
        name="ggip_simulate",
        description=(
            "按 simulation domain 的 ggip_simulate layer_id 执行具体推演；先用 "
            "ggip_capabilities 或 ggip_list_scenarios 确认参数。结果为模型输出非观测事实，"
            "不得当作实测数字或事件事实；目录 notes 与后端降级标记会披露实时输入或默认参数。"
        ),
    )
    async def simulate(layer_id: str, params: dict) -> dict[str, Any]:
        result = await _simulate(ctx, layer_id, params)
        result = _with_model_warning(result)
        for warning in _degradation_warnings(result.get("data")):
            if warning not in result["warnings"]:
                result["warnings"].append(warning)
        return result
