# ruff: noqa: E402
"""呈现层工具的注册、失败语义与导出内容测试。"""

from __future__ import annotations

import json
from pathlib import Path
import sys

import httpx
import pytest
from mcp.server.fastmcp import FastMCP

REPOSITORY_ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPOSITORY_ROOT))

from mcp_server.backend_client import BackendClient
from mcp_server.config import MCPSettings
from mcp_server.context import CatalogCache, ToolContext
from mcp_server.quota import QuotaConfig, QuotaGuard
from mcp_server.tokens import TokenStore
from mcp_server.tools.presentation import register


def _context(
    tmp_path: Path,
    transport: httpx.MockTransport,
    *,
    calls_per_minute: int = 60,
    token_groups: tuple[str, ...] | None = None,
) -> ToolContext:
    settings = MCPSettings(
        backend_base_url="http://backend/api/v1",
        token_store_path=tmp_path / "tokens.json",
        require_token=token_groups is not None,
    )
    http_client = httpx.AsyncClient(transport=transport)
    client = BackendClient(settings.backend_base_url, client=http_client)
    context = ToolContext(
        settings=settings,
        client=client,
        catalog=CatalogCache(client),
        quota=QuotaGuard(
            QuotaConfig(
                calls_per_minute=calls_per_minute,
                external_budget_per_hour={"default": 20, "overpass": 20, "open_meteo": 20},
            )
        ),
        tokens=TokenStore(settings.token_store_path),
    )
    if token_groups is not None:
        _, context.token = context.tokens.mint("呈现测试", token_groups)
    return context


def _server(context: ToolContext) -> FastMCP:
    server = FastMCP("presentation-test")
    register(server, context)
    return server


async def _call(server: FastMCP, name: str, arguments: dict | None = None) -> dict:
    result = await server.call_tool(name, arguments or {})
    blocks = result[0] if isinstance(result, tuple) else result
    if isinstance(blocks, dict):
        return blocks
    return json.loads(blocks[0].text)


def _elevation_rows() -> dict:
    return {"rows": [[1, 2], [3, 4]], "bbox": [100, 20, 101, 21], "cols": 2, "rows_n": 2}


def _features() -> dict:
    return {
        "type": "FeatureCollection",
        "features": [
            {
                "type": "Feature",
                "geometry": {"type": "LineString", "coordinates": [[100, 20], [101, 21]]},
                "properties": {"name": "A & B"},
            }
        ],
    }


@pytest.mark.asyncio
async def test_tools_are_hidden_without_presentation_grant(tmp_path: Path) -> None:
    """权限未授予时不列出工具，不能让 Agent 误判为可用输出通道。"""
    context = _context(tmp_path, httpx.MockTransport(lambda _: httpx.Response(500)), token_groups=("fetch",))

    names = {tool.name for tool in await _server(context).list_tools()}

    assert "ggip_focus_map" not in names
    assert "ggip_export_region" not in names


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("name", "arguments"),
    [
        ("ggip_focus_map", {"bbox": [0, 0, 1, 1]}),
        ("ggip_export_region", {"bbox": [0, 0, 1, 1], "kinds": ["elevation"]}),
    ],
)
async def test_each_tool_is_subject_to_call_quota(tmp_path: Path, name: str, arguments: dict) -> None:
    """两个输出工具必须与取数工具一样受统一调用闸门保护。"""
    async def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("/focus"):
            return httpx.Response(200, json={"focus": {}})
        return httpx.Response(200, json=_elevation_rows())

    server = _server(_context(tmp_path, httpx.MockTransport(handler), calls_per_minute=1))
    await _call(server, name, arguments)
    exhausted = await _call(server, name, arguments)

    assert exhausted["ok"] is False
    assert exhausted["error"]["kind"] == "quota_exceeded"


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "arguments",
    [
        {},
        {"bbox": [0, 0, 181, 1]},
        {"bbox": [0, 0, 1, 1], "annotations": {"type": "Feature", "features": []}},
    ],
)
async def test_focus_rejects_invalid_input_before_request(tmp_path: Path, arguments: dict) -> None:
    """本地拒绝必坏请求，避免 Agent 为后端 400 白等一个网络往返。"""
    calls = 0

    async def handler(_: httpx.Request) -> httpx.Response:
        nonlocal calls
        calls += 1
        return httpx.Response(200, json={})

    result = await _call(_server(_context(tmp_path, httpx.MockTransport(handler))), "ggip_focus_map", arguments)

    assert result["ok"] is False
    assert result["error"]["kind"] == "invalid_params"
    assert calls == 0


@pytest.mark.asyncio
async def test_focus_forwards_real_body_shape_and_redis_503_is_failure(tmp_path: Path) -> None:
    """地图呈现没有可靠送达时必须失败，不能伪装成用户已看见结论。"""
    async def handler(request: httpx.Request) -> httpx.Response:
        assert request.method == "POST"
        assert request.url.path.endswith("/mcp/focus")
        assert json.loads(request.content) == {
            "bbox": [100, 20, 101, 21],
            "layers": ["roads"],
            "note": "研判结论",
            "token_name": "呈现测试",
        }
        return httpx.Response(503, json={"detail": "聚焦通道不可用：Redis 未连接"})

    result = await _call(
        _server(_context(tmp_path, httpx.MockTransport(handler), token_groups=("presentation",))),
        "ggip_focus_map",
        {"bbox": [100, 20, 101, 21], "layers": ["roads"], "note": "研判结论"},
    )

    assert result["ok"] is False
    assert result["error"]["kind"] == "upstream_error"
    assert result["meta"]["upstream_status"] == 503


@pytest.mark.asyncio
async def test_export_region_writes_elevation_ascii_grid(tmp_path: Path) -> None:
    """高程文件必须保留后端南北语义并在导出时反转为 ESRI 行序。"""
    async def handler(request: httpx.Request) -> httpx.Response:
        assert request.url.path.endswith("/osint/elevation-grid")
        assert request.url.params["bbox"] == "100,20,101,21"
        assert request.extensions["timeout"]["read"] == MCPSettings().slow_timeout_s
        return httpx.Response(200, json=_elevation_rows())

    result = await _call(
        _server(_context(tmp_path, httpx.MockTransport(handler))),
        "ggip_export_region",
        {"bbox": [100, 20, 101, 21], "kinds": ["elevation"]},
    )

    assert result["ok"] is True
    assert result["data"]["files"][0]["name"] == "elevation.asc"
    assert result["data"]["files"][0]["content"].splitlines()[6:] == ["3 4", "1 2"]
    assert any("80~100 秒" in warning for warning in result["warnings"])


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("kind", "stem", "selector"),
    [
        ("roads", "roads", 'way["highway"](20.000000,100.000000,21.000000,101.000000)'),
        ("admin_boundaries", "admin_boundaries", 'relation["boundary"="administrative"]["admin_level"](20.000000,100.000000,21.000000,101.000000)'),
    ],
)
async def test_export_region_writes_geojson_and_kml_and_uses_overpass_order(
    tmp_path: Path, kind: str, stem: str, selector: str
) -> None:
    """Overpass 坐标次序一旦与平台 bbox 混用便会取错区域，故直接断言请求体。"""
    async def handler(request: httpx.Request) -> httpx.Response:
        assert request.url.path.endswith("/osint/overpass")
        query = json.loads(request.content)["query"]
        assert selector in query
        return httpx.Response(200, json=_features())

    result = await _call(
        _server(_context(tmp_path, httpx.MockTransport(handler))),
        "ggip_export_region",
        {"bbox": [100, 20, 101, 21], "kinds": [kind]},
    )

    files = {item["name"]: item["content"] for item in result["data"]["files"]}
    assert set(files) == {f"{stem}.geojson", f"{stem}.kml"}
    assert '"FeatureCollection"' in files[f"{stem}.geojson"]
    assert "<kml " in files[f"{stem}.kml"]
    if kind == "admin_boundaries":
        assert any("散落 LineString" in warning for warning in result["warnings"])


@pytest.mark.asyncio
async def test_export_region_marks_byte_cap_truncation(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """达到大小上限时省略装不下的文件，已经返回的文件仍能打开。"""
    import mcp_server.tools.presentation as presentation

    # The KML fits on its own, while the larger GeoJSON exceeds this budget.
    kml = presentation.geojson_to_kml(_features(), "路网")
    budget = len(kml.encode("utf-8"))
    monkeypatch.setattr(presentation, "MAX_EXPORT_BYTES", budget)

    async def handler(_: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json=_features())

    result = await _call(
        _server(_context(tmp_path, httpx.MockTransport(handler))),
        "ggip_export_region",
        {"bbox": [100, 20, 101, 21], "kinds": ["roads"]},
    )

    assert result["ok"] is True
    assert result["meta"]["truncated"] is True
    assert result["meta"]["truncation_reason"] == "byte_cap"
    assert result["data"]["files"] == [{"name": "roads.kml", "content": kml, "bytes": budget}]


@pytest.mark.asyncio
async def test_export_polygon_clipping_has_expected_nodata_ratio(tmp_path: Path) -> None:
    """固定前端的采样节点裁切比例，防止两端的边界处理分叉。"""
    grid = {"rows": [[1] * 4 for _ in range(4)], "bbox": [0, 0, 4, 4], "cols": 4, "rows_n": 4}

    async def handler(_: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json=grid)

    result = await _call(
        _server(_context(tmp_path, httpx.MockTransport(handler))),
        "ggip_export_region",
        {
            "bbox": [0, 0, 4, 4],
            "kinds": ["elevation"],
            "polygon": [[0, 0], [0, 4], [4, 0]],
        },
    )

    data_lines = result["data"]["files"][0]["content"].splitlines()[6:]
    assert sum(line.split().count("-9999") for line in data_lines) == 8


@pytest.mark.asyncio
@pytest.mark.parametrize("name", ["ggip_focus_map", "ggip_export_region"])
async def test_bbox_accepts_the_same_comma_string_as_every_other_tool(tmp_path: Path, name: str) -> None:
    """bbox 必须接受 `"w,s,e,n"` 字符串，与取数/地形/研判层保持一致。

    端到端实测发现：这两个工具原先只收数组，而 Agent 从其余工具学到的是字符串写法。
    更糟的是失败发生在 pydantic 入参校验阶段——**早于工具守卫**，Agent 拿到的是
    一条无结构的 MCP 协议错误（isError=true，没有信封），既看不出该怎么改，也
    绕过了本项目"所有失败都以结构化信封呈现"的设计约定。
    """
    async def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("/mcp/focus"):
            return httpx.Response(200, json={"focus": {}})
        return httpx.Response(200, json={"type": "FeatureCollection", "features": []})

    arguments: dict = {"bbox": "116.0,39.7,116.6,40.1"}
    if name == "ggip_export_region":
        arguments["kinds"] = ["roads"]

    result = await _call(_server(_context(tmp_path, httpx.MockTransport(handler))), name, arguments)

    # 关键是没有在入参校验处炸掉，且 bbox 被正确解析成四个数。
    assert "error" not in result or result["error"]["kind"] != "invalid_params", result.get("error")
    assert result["meta"]["bbox"] == [116.0, 39.7, 116.6, 40.1]


@pytest.mark.asyncio
async def test_malformed_bbox_string_is_reported_as_a_structured_envelope(tmp_path: Path) -> None:
    """格式错误的 bbox 字符串要以信封形式报错，而不是协议层异常。"""
    async def handler(request: httpx.Request) -> httpx.Response:
        raise AssertionError("参数非法时不应发出任何请求")

    result = await _call(
        _server(_context(tmp_path, httpx.MockTransport(handler))),
        "ggip_focus_map",
        {"bbox": "116.0,39.7,116.6"},
    )

    assert result["ok"] is False
    assert result["error"]["kind"] == "invalid_params"
    assert "w,s,e,n" in result["error"]["message"]
