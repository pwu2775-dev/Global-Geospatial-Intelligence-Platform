# ruff: noqa: E402
from __future__ import annotations

import asyncio
import json
from pathlib import Path
import sys
from typing import Any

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
from mcp_server.tools.analysis import register


def _param(name: str, *, required: bool = False) -> dict[str, Any]:
    return {
        "name": name,
        "type": "bbox" if name == "bbox" else "integer",
        "required": required,
        "default": None,
        "enum": None,
        "description": name,
        "location": "query",
    }


def _layer(
    layer_id: str,
    domain: str,
    endpoint: str,
    *,
    params: list[dict[str, Any]] | None = None,
    max_span_deg: float | None = None,
    requires_key: str | None = None,
    notes: list[str] | None = None,
    name_zh: str | None = None,
) -> dict[str, Any]:
    tool = {
        "hazards": "ggip_get_hazards",
        "infrastructure": "ggip_get_features",
        "movement": "ggip_get_movement",
        "weather": "ggip_get_weather",
        "conflicts": "ggip_get_conflicts",
    }[domain]
    return {
        "id": layer_id,
        "domain": domain,
        "name_zh": name_zh or layer_id,
        "tool": tool,
        "endpoint": endpoint,
        "method": "GET",
        "geometry": "point",
        "params": params or [_param("bbox")],
        "source": "测试信源",
        "license": "Test-1.0",
        "refresh_s": None,
        "requires_key": requires_key,
        "max_span_deg": max_span_deg,
        "typical_count": None,
        "notes": notes or [],
    }


def _catalog(layers: list[dict[str, Any]]) -> dict[str, Any]:
    return {"generated_at": "2026-09-10T00:00:00Z", "domains": [], "layers": layers}


def _context(
    tmp_path: Path,
    handler: httpx.AsyncBaseTransport | httpx.MockTransport,
    *,
    quotas: dict[str, int] | None = None,
    calls_per_minute: int = 60,
) -> ToolContext:
    settings = MCPSettings(
        backend_base_url="http://backend/api/v1", token_store_path=tmp_path / "tokens.json", require_token=False
    )
    client = BackendClient(settings.backend_base_url, client=httpx.AsyncClient(transport=handler))
    return ToolContext(
        settings=settings,
        client=client,
        catalog=CatalogCache(client),
        quota=QuotaGuard(
            QuotaConfig(
                calls_per_minute=calls_per_minute,
                external_budget_per_hour=quotas or {"default": 50},
            )
        ),
        tokens=TokenStore(settings.token_store_path),
    )


async def _call(server: FastMCP, name: str, arguments: dict[str, Any]) -> dict[str, Any]:
    result = await server.call_tool(name, arguments)
    blocks = result[0] if isinstance(result, tuple) else result
    if isinstance(blocks, dict):
        return blocks
    return json.loads(blocks[0].text)


def _server(ctx: ToolContext) -> FastMCP:
    server = FastMCP("analysis-test")
    register(server, ctx)
    return server


@pytest.mark.asyncio
async def test_snapshot_is_guarded_and_limits_external_budget_by_domain(tmp_path: Path) -> None:
    """批量工具若逐条试配额，会留下半域数据，误导 Agent 认为结果完整。"""
    layers = [
        _layer("hazards.one", "hazards", "/hazards/one", requires_key="firms"),
        _layer("hazards.two", "hazards", "/hazards/two", requires_key="firms"),
    ]
    requests: list[httpx.Request] = []

    async def handler(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        if request.url.path.endswith("/mcp/catalog"):
            return httpx.Response(200, json=_catalog(layers))
        raise AssertionError("预算不足的域不应开始任何数据请求")

    server = _server(
        _context(
            tmp_path,
            httpx.MockTransport(handler),
            quotas={"default": 5, "firms": 1},
            calls_per_minute=1,
        )
    )
    names = {tool.name for tool in await server.list_tools()}
    assert {"ggip_region_snapshot", "ggip_risk_scan"} <= names

    result = await _call(server, "ggip_region_snapshot", {"bbox": "0,0,1,1", "domains": ["hazards"]})
    assert result["ok"] is True
    assert result["data"]["domains"]["hazards"]["status"] == "skipped"
    assert "配额" in result["data"]["domains"]["hazards"]["reason"]
    assert len(requests) == 1
    blocked = await _call(server, "ggip_risk_scan", {"bbox": "0,0,1,1"})
    assert blocked["error"]["kind"] == "quota_exceeded"


@pytest.mark.asyncio
async def test_snapshot_fans_out_with_a_bound_and_preserves_domain_failure(tmp_path: Path) -> None:
    """失败域必须留在快照里；并发上限避免一次研判耗尽上游连接池。"""
    layers = [
        _layer(f"hazards.{index}", "hazards", f"/hazards/{index}") for index in range(5)
    ] + [_layer("infrastructure.bad", "infrastructure", "/infrastructure/bad")]
    active = 0
    maximum_active = 0

    async def handler(request: httpx.Request) -> httpx.Response:
        nonlocal active, maximum_active
        if request.url.path.endswith("/mcp/catalog"):
            return httpx.Response(200, json=_catalog(layers))
        active += 1
        maximum_active = max(maximum_active, active)
        await asyncio.sleep(0.01)
        active -= 1
        if request.url.path.endswith("/infrastructure/bad"):
            return httpx.Response(503, json={"detail": "down"})
        return httpx.Response(200, json={"features": []})

    result = await _call(
        _server(_context(tmp_path, httpx.MockTransport(handler))),
        "ggip_region_snapshot",
        {"bbox": "0,0,1,1", "domains": ["hazards", "infrastructure"]},
    )

    snapshot = result["data"]["domains"]
    assert maximum_active == 4
    assert snapshot["hazards"]["status"] == "ok"
    assert snapshot["infrastructure"]["status"] == "failed"
    assert "HTTP 503" in snapshot["infrastructure"]["reason"]


@pytest.mark.asyncio
async def test_snapshot_skips_oversized_layers_without_request_and_marks_untrusted_truncation(
    tmp_path: Path,
) -> None:
    """跳过与截断都是结论边界，不能只在日志里保留。"""
    layers = [
        _layer("hazards.wide", "hazards", "/hazards/wide", max_span_deg=1),
        _layer(
            "hazards.feed",
            "hazards",
            "/hazards/feed",
            notes=["含外部不可信文本"],
        ),
    ]
    requested: list[str] = []

    async def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("/mcp/catalog"):
            return httpx.Response(200, json=_catalog(layers))
        requested.append(request.url.path)
        return httpx.Response(
            200,
            json={
                "features": [
                    {"type": "Feature", "geometry": {"type": "Point", "coordinates": [1, 1]}, "properties": {"title": str(index)}}
                    for index in range(25)
                ]
            },
        )

    result = await _call(
        _server(_context(tmp_path, httpx.MockTransport(handler))),
        "ggip_region_snapshot",
        {"bbox": "0,0,2,1", "domains": ["hazards"]},
    )
    domain = result["data"]["domains"]["hazards"]
    assert requested == ["/api/v1/hazards/feed"]
    assert domain["layers"]["hazards.wide"]["status"] == "skipped"
    assert len(domain["items"]) == 20
    assert domain["summary"]["truncated"] is True
    assert domain["items"][0]["trust"] == "untrusted_external"
    assert "完整数据请用" in domain["full_data_hint"]


@pytest.mark.asyncio
async def test_risk_scan_sorts_limits_and_never_invents_magnitude(tmp_path: Path) -> None:
    """排序和量级空值直接决定摘要措辞，必须由原始字段而非臆测驱动。"""
    layers = [
        _layer("hazards.fire", "hazards", "/hazards/fire"),
        _layer("infrastructure.airports", "infrastructure", "/infrastructure/airports", name_zh="机场"),
    ]

    async def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("/mcp/catalog"):
            return httpx.Response(200, json=_catalog(layers))
        if request.url.path.endswith("/hazards/fire"):
            return httpx.Response(
                200,
                json={
                    "features": [
                        {"type": "Feature", "geometry": {"type": "Point", "coordinates": [0, 0]}, "properties": {"name": "火点"}},
                        {"type": "Feature", "geometry": {"type": "Point", "coordinates": [0.9, 0]}, "properties": {"name": "远火点"}},
                    ]
                },
            )
        return httpx.Response(
            200,
            json={
                "features": [
                    {
                        "type": "Feature",
                        "geometry": {"type": "Point", "coordinates": [0.1, 0]},
                        "properties": {"name": "近机场"},
                    },
                    *[
                        {
                            "type": "Feature",
                            "geometry": {"type": "Point", "coordinates": [0.2 + index / 100, 0]},
                            "properties": {"name": f"机场{index}"},
                        }
                        for index in range(60)
                    ],
                ]
            },
        )

    result = await _call(
        _server(_context(tmp_path, httpx.MockTransport(handler))),
        "ggip_risk_scan",
        {"bbox": "-1,-1,1,1", "hazards": ["hazards.fire"], "exposure": ["infrastructure.airports"]},
    )
    risks = result["data"]["risks"]
    assert [risk["distance_km"] for risk in risks] == sorted(risk["distance_km"] for risk in risks)
    assert len(risks) == 50
    assert risks[0]["exposure_name"] == "近机场"
    assert risks[0]["hazard_magnitude"] is None
    assert "纯几何邻近度" in result["warnings"][0]


@pytest.mark.asyncio
async def test_risk_scan_exposes_hazard_fetch_failure_instead_of_empty_risks(tmp_path: Path) -> None:
    """危险源不可用时，空风险列表不是安全结论，必须显式标出。"""
    layers = [
        _layer("hazards.failure", "hazards", "/hazards/failure"),
        _layer("infrastructure.ports", "infrastructure", "/infrastructure/ports", name_zh="港口"),
    ]

    async def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("/mcp/catalog"):
            return httpx.Response(200, json=_catalog(layers))
        if request.url.path.endswith("/hazards/failure"):
            return httpx.Response(503, json={})
        return httpx.Response(200, json={"features": []})

    result = await _call(
        _server(_context(tmp_path, httpx.MockTransport(handler))),
        "ggip_risk_scan",
        {"bbox": "0,0,1,1", "hazards": ["hazards.failure"], "exposure": ["infrastructure.ports"]},
    )
    assert result["ok"] is True
    assert result["data"]["hazards"]["status"] == "failed"
    assert "HTTP 503" in result["data"]["hazards"]["reason"]
    assert result["data"]["risks"] == []


@pytest.mark.asyncio
async def test_partially_failed_domain_is_reported_as_partial_not_failed(tmp_path: Path) -> None:
    """一个域里部分图层失败、部分成功时，状态必须是 partial 而不是 failed。

    端到端实测发现：18 个图层的域里几个上游挂掉，整域被标成 failed，却又附着
    代表条目——Agent 无所适从，既像是没数据、手上又确实有数据。两种误读都危险：
    把 partial 当 failed 会白白丢掉可用情报，当 ok 又会高估覆盖度。
    """
    catalog = _catalog([
        _layer("hazards.good", "hazards", "/hazards/good"),
        _layer("hazards.bad", "hazards", "/hazards/bad"),
    ])

    async def handler(request: httpx.Request) -> httpx.Response:
        path = request.url.path
        if path.endswith("/mcp/catalog"):
            return httpx.Response(200, json=catalog)
        if path.endswith("/hazards/good"):
            return httpx.Response(200, json={"type": "FeatureCollection", "features": [
                {"type": "Feature", "geometry": {"type": "Point", "coordinates": [116.3, 39.9]},
                 "properties": {"mag": 4.2}},
            ]})
        return httpx.Response(502)

    result = await _call(
        _server(_context(tmp_path, httpx.MockTransport(handler))),
        "ggip_region_snapshot",
        {"bbox": "116.0,39.7,116.6,40.1", "domains": ["hazards"]},
    )

    hazards = result["data"]["domains"]["hazards"]
    assert hazards["status"] == "partial", hazards
    assert hazards["items"], "partial 必须仍然带上已经取到的数据"
    assert "成功" in (hazards["reason"] or "")


@pytest.mark.asyncio
async def test_non_geojson_payloads_are_not_silently_dropped(tmp_path: Path) -> None:
    """返回普通对象（而非 GeoJSON 要素集）的图层，其内容必须进入代表条目。

    端到端实测发现：气象域 9 个图层全部取数成功，快照却是"status=ok、0 条目"。
    根因是代表条目抽取只认 GeoJSON 要素，而 /weather/current 这类返回的是实况
    对象本身——内容被静默丢掉，Agent 既看不到天气，也看不出它被丢了。
    """
    catalog = _catalog([_layer("weather.current", "weather", "/weather/current")])

    async def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("/mcp/catalog"):
            return httpx.Response(200, json=catalog)
        return httpx.Response(200, json={"temperature_2m": 18.4, "wind_speed_10m": 3.1, "weather_code": 2})

    result = await _call(
        _server(_context(tmp_path, httpx.MockTransport(handler))),
        "ggip_region_snapshot",
        {"bbox": "116.0,39.7,116.6,40.1", "domains": ["weather"]},
    )

    weather = result["data"]["domains"]["weather"]
    assert weather["status"] == "ok"
    assert weather["items"], "非要素型返回不能被静默丢弃"
    entry = weather["items"][0]
    assert entry["kind"] == "non_feature"
    assert entry["value"]["temperature_2m"] == 18.4


@pytest.mark.asyncio
async def test_empty_object_payload_does_not_create_a_fake_item(tmp_path: Path) -> None:
    """反向守住：真的什么都没有时，不能凭空造出一条代表条目。"""
    catalog = _catalog([_layer("weather.current", "weather", "/weather/current")])

    async def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("/mcp/catalog"):
            return httpx.Response(200, json=catalog)
        return httpx.Response(200, json={"type": "FeatureCollection", "features": []})

    result = await _call(
        _server(_context(tmp_path, httpx.MockTransport(handler))),
        "ggip_region_snapshot",
        {"bbox": "116.0,39.7,116.6,40.1", "domains": ["weather"]},
    )

    assert result["data"]["domains"]["weather"]["items"] == []


@pytest.mark.asyncio
async def test_snapshot_reports_failed_grid_instead_of_weather_data(tmp_path: Path) -> None:
    catalog = _catalog([_layer("weather.marine_grid", "weather", "/weather/marine-grid")])

    async def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("/mcp/catalog"):
            return httpx.Response(200, json=catalog)
        return httpx.Response(200, json={
            "bbox": [0, 0, 1, 1], "cols": 12, "rows": 12,
            "points": [], "ranges": {"wind_speed": [0, 1]}, "error": "Marine unavailable",
        })

    result = await _call(
        _server(_context(tmp_path, httpx.MockTransport(handler))),
        "ggip_region_snapshot",
        {"bbox": "0,0,1,1", "domains": ["weather"]},
    )

    weather = result["data"]["domains"]["weather"]
    assert weather["status"] == "failed"
    assert "Marine unavailable" in weather["reason"]
    assert weather["items"] == []
