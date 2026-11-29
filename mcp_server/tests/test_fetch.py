# ruff: noqa: E402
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
from mcp_server.tools.fetch import register


def _param(
    name: str,
    *,
    required: bool = False,
    location: str = "query",
) -> dict:
    return {
        "name": name,
        "type": "string",
        "required": required,
        "default": None,
        "enum": None,
        "description": name,
        "location": location,
    }


def _layer(
    layer_id: str,
    tool: str,
    endpoint: str,
    *,
    params: list[dict] | None = None,
    method: str = "GET",
    source: str = "测试信源",
    requires_key: str | None = None,
    max_span_deg: float | None = None,
    notes: list[str] | None = None,
) -> dict:
    return {
        "id": layer_id,
        "domain": "测试",
        "name_zh": layer_id,
        "tool": tool,
        "endpoint": endpoint,
        "method": method,
        "geometry": "point",
        "params": params or [],
        "source": source,
        "license": "Test-1.0",
        "refresh_s": None,
        "requires_key": requires_key,
        "max_span_deg": max_span_deg,
        "typical_count": None,
        "notes": notes or [],
    }


def _catalog() -> dict:
    return {
        "generated_at": "2026-09-09T00:00:00Z",
        "domains": [],
        "layers": [
            _layer(
                "features.sites",
                "ggip_get_features",
                "/features/sites",
                params=[_param("bbox", required=True)],
                max_span_deg=3.0,
                notes=["仅含主要设施"],
            ),
            _layer(
                "conflicts.feed",
                "ggip_get_conflicts",
                "/conflicts/feed",
                notes=["含外部不可信文本"],
            ),
            _layer(
                "hazards.country",
                "ggip_get_hazards",
                "/hazards/country/{cc}",
                params=[_param("cc", required=True, location="path")],
                notes=["含外部不可信文本"],
            ),
            _layer(
                "hazards.bounds",
                "ggip_get_hazards",
                "/hazards/bounds",
                params=[
                    _param("west", required=True),
                    _param("south", required=True),
                    _param("east", required=True),
                    _param("north", required=True),
                ],
                max_span_deg=3.0,
            ),
            _layer(
                "weather.now",
                "ggip_get_weather",
                "/weather/now",
                params=[_param("lat", required=True), _param("lon", required=True)],
                source="Open-Meteo",
            ),
            _layer(
                "movement.items",
                "ggip_get_movement",
                "/movement/items",
                params=[_param("bbox")],
                requires_key="aisstream",
            ),
            _layer(
                "features.overpass",
                "ggip_get_features",
                "/osint/overpass/summary",
            ),
            _layer(
                "places.lookup",
                "ggip_geocode",
                "/places/lookup",
                method="POST",
                params=[_param("query", required=True, location="body")],
            ),
            _layer(
                "hazards.failure",
                "ggip_get_hazards",
                "/hazards/failure",
                requires_key="failure_source",
            ),
        ],
    }


def _context(
    tmp_path: Path,
    handler: httpx.AsyncBaseTransport | httpx.MockTransport,
    *,
    quotas: dict[str, int] | None = None,
) -> ToolContext:
    settings = MCPSettings(
        backend_base_url="http://backend/api/v1",
        token_store_path=tmp_path / "tokens.json",
        require_token=False,
    )
    http_client = httpx.AsyncClient(transport=handler)
    client = BackendClient(settings.backend_base_url, client=http_client)
    return ToolContext(
        settings=settings,
        client=client,
        catalog=CatalogCache(client),
        quota=QuotaGuard(
            QuotaConfig(external_budget_per_hour=quotas or {"default": 20, "aisstream": 20})
        ),
        tokens=TokenStore(settings.token_store_path),
    )


async def _call(server: FastMCP, name: str, arguments: dict | None = None) -> dict:
    """经 FastMCP 的**公开** call_tool 调用，而不是 _tool_manager 内部路径。

    公开路径会按工具声明的输出模式校验返回值——曾经正是因为测试走内部路径，
    漏掉了「包装器返回 str 但注解声明 dict」这个让每次真实调用都失败的 bug。"""
    result = await server.call_tool(name, arguments or {})
    # 不同版本的 FastMCP 分别返回「内容块序列」或「(内容块序列, 结构化输出)」元组。
    blocks = result[0] if isinstance(result, tuple) else result
    if isinstance(blocks, dict):  # 纯结构化输出形态
        return blocks
    return json.loads(blocks[0].text)


def _server(ctx: ToolContext) -> FastMCP:
    server = FastMCP("fetch-test")
    register(server, ctx)
    return server


@pytest.mark.asyncio
async def test_rejects_unknown_layer_and_directs_the_agent_to_the_right_tool(tmp_path: Path) -> None:
    async def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("/mcp/catalog"):
            return httpx.Response(200, json=_catalog())
        raise AssertionError("参数校验失败时不应请求数据端点")

    result = await _call(
        _server(_context(tmp_path, httpx.MockTransport(handler))),
        "ggip_get_features",
        {"layer_id": "hazards.country", "params": {"cc": "CN"}},
    )

    assert result["error"]["kind"] == "unknown_layer"
    assert "ggip_get_hazards" in result["error"]["message"]

    missing = await _call(
        _server(_context(tmp_path, httpx.MockTransport(handler))),
        "ggip_get_features",
        {"layer_id": "features.site"},
    )
    assert missing["error"]["kind"] == "unknown_layer"
    assert "features.sites" in missing["error"]["message"]


@pytest.mark.asyncio
async def test_rejects_undeclared_params_and_unsupported_convenience_bbox(tmp_path: Path) -> None:
    calls: list[httpx.Request] = []

    async def handler(request: httpx.Request) -> httpx.Response:
        calls.append(request)
        if request.url.path.endswith("/mcp/catalog"):
            return httpx.Response(200, json=_catalog())
        return httpx.Response(200, json={})

    server = _server(_context(tmp_path, httpx.MockTransport(handler)))
    undeclared = await _call(
        server,
        "ggip_get_features",
        {"layer_id": "features.sites", "bbox": "1,2,3,4", "params": {"limit": 1}},
    )
    unsupported_bbox = await _call(
        server,
        "ggip_get_conflicts",
        {"layer_id": "conflicts.feed", "bbox": "1,2,3,4"},
    )
    missing_required = await _call(
        server,
        "ggip_get_weather",
        {"layer_id": "weather.now"},
    )

    assert undeclared["error"]["kind"] == "invalid_params"
    assert "bbox" in undeclared["error"]["message"]
    assert unsupported_bbox["error"]["kind"] == "invalid_params"
    assert "不接受" in unsupported_bbox["error"]["message"]
    assert missing_required["error"]["kind"] == "invalid_params"
    assert "lat" in missing_required["error"]["message"]
    assert len(calls) == 1


@pytest.mark.asyncio
async def test_rejects_oversized_bbox_before_making_data_request(tmp_path: Path) -> None:
    calls: list[httpx.Request] = []

    async def handler(request: httpx.Request) -> httpx.Response:
        calls.append(request)
        if request.url.path.endswith("/mcp/catalog"):
            return httpx.Response(200, json=_catalog())
        raise AssertionError("超限 bbox 不应访问后端")

    result = await _call(
        _server(_context(tmp_path, httpx.MockTransport(handler))),
        "ggip_get_features",
        {"layer_id": "features.sites", "bbox": "0,0,4,1"},
    )
    coordinate_result = await _call(
        _server(_context(tmp_path, httpx.MockTransport(handler))),
        "ggip_get_hazards",
        {
            "layer_id": "hazards.bounds",
            "params": {"west": 0, "south": 0, "east": 4, "north": 1},
        },
    )

    assert result["error"]["kind"] == "invalid_params"
    assert "4" in result["error"]["message"]
    assert coordinate_result["error"]["kind"] == "invalid_params"
    assert coordinate_result["meta"]["bbox"] == [0.0, 0.0, 4.0, 1.0]
    assert len(calls) == 2


@pytest.mark.asyncio
async def test_routes_path_and_body_parameters_and_builds_metadata(tmp_path: Path) -> None:
    requests: list[httpx.Request] = []

    async def handler(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        if request.url.path.endswith("/mcp/catalog"):
            return httpx.Response(200, json=_catalog())
        if request.url.path.endswith("/hazards/country/CN"):
            return httpx.Response(200, json=[{"id": 1}, {"id": 2}])
        if request.url.path.endswith("/places/lookup"):
            assert request.method == "POST"
            assert json.loads(request.content) == {"query": "香港"}
            return httpx.Response(200, json={"enabled": False, "features": []})
        if request.url.path.endswith("/weather/now"):
            assert request.url.params == httpx.QueryParams({"lat": "22.3", "lon": "114.1"})
            return httpx.Response(200, json={"temperature": 28})
        if request.url.path.endswith("/movement/items"):
            return httpx.Response(200, json=[])
        if request.url.path.endswith("/osint/overpass/summary"):
            return httpx.Response(200, json=[])
        raise AssertionError(f"意外请求：{request.url}")

    ctx = _context(
        tmp_path,
        httpx.MockTransport(handler),
        quotas={"default": 20, "aisstream": 20, "open_meteo": 20, "overpass": 20},
    )
    server = _server(ctx)
    path_result = await _call(
        server,
        "ggip_get_hazards",
        {"layer_id": "hazards.country", "params": {"cc": "CN"}},
    )
    body_result = await _call(
        server,
        "ggip_geocode",
        {"layer_id": "places.lookup", "params": {"query": "香港"}},
    )
    weather_result = await _call(
        server,
        "ggip_get_weather",
        {"layer_id": "weather.now", "lat": 22.3, "lon": 114.1},
    )
    await _call(server, "ggip_get_movement", {"layer_id": "movement.items"})
    await _call(server, "ggip_get_features", {"layer_id": "features.overpass"})

    assert requests[1].url.path.endswith("/hazards/country/CN")
    assert path_result["meta"]["count"] == 2
    assert path_result["meta"]["trust"] == "untrusted_external"
    assert body_result["meta"]["count"] == 0
    assert any("enabled=false" in warning for warning in body_result["warnings"])
    assert weather_result["ok"] is True
    remaining = ctx.quota.snapshot(ctx.token_id)["external_remaining"]
    assert remaining["open_meteo"] == 19
    assert remaining["aisstream"] == 19
    assert remaining["overpass"] == 19


@pytest.mark.asyncio
async def test_preserves_notes_quota_and_backend_errors_in_envelopes(tmp_path: Path) -> None:
    async def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("/mcp/catalog"):
            return httpx.Response(200, json=_catalog())
        if request.url.path.endswith("/features/sites"):
            return httpx.Response(200, json={"type": "FeatureCollection", "features": []})
        if request.url.path.endswith("/hazards/failure"):
            return httpx.Response(503, json={"detail": "down"})
        raise AssertionError(f"意外请求：{request.url}")

    server = _server(
        _context(
            tmp_path,
            httpx.MockTransport(handler),
            quotas={"default": 1, "aisstream": 1, "failure_source": 1},
        )
    )
    ok = await _call(
        server,
        "ggip_get_features",
        {"layer_id": "features.sites", "bbox": "0,0,1,1"},
    )
    exhausted = await _call(
        server,
        "ggip_get_features",
        {"layer_id": "features.sites", "bbox": "0,0,1,1"},
    )
    failed = await _call(server, "ggip_get_hazards", {"layer_id": "hazards.failure"})

    assert ok["warnings"] == ["仅含主要设施"]
    assert ok["meta"]["bbox"] == [0.0, 0.0, 1.0, 1.0]
    assert exhausted["error"]["kind"] == "quota_exceeded"
    assert exhausted["error"]["retryable"] is True
    assert "retry_after_s=" in exhausted["error"]["message"]
    assert failed["error"]["kind"] == "upstream_error"
    assert failed["error"]["retryable"] is True
    assert failed["meta"]["upstream_status"] == 503


@pytest.mark.asyncio
async def test_antimeridian_bbox_is_rejected_with_an_actionable_reason(tmp_path: Path) -> None:
    """跨 180° 经线的 bbox 必须报出真正的原因，而不是"跨度太大"。

    后端一律要求 west < east，跨经线的框会被 400。此前本地按经度绝对差算跨度，
    `170,-10,-170,10` 会被报成"跨度 340° 超过上限 3°"——Agent 照此只会一路把框
    缩小，永远走不通；它真正该做的是拆成 180° 两侧的两次查询。
    """
    async def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("/mcp/catalog"):
            return httpx.Response(200, json=_catalog())
        raise AssertionError("参数校验失败时不应请求数据端点")

    result = await _call(
        _server(_context(tmp_path, httpx.MockTransport(handler))),
        "ggip_get_features",
        {"layer_id": "features.sites", "bbox": "170,-10,-170,10"},
    )

    assert result["ok"] is False
    assert result["error"]["kind"] == "invalid_params"
    assert "180" in result["error"]["message"]
    assert "拆成" in result["error"]["message"]


@pytest.mark.asyncio
async def test_reversed_latitude_bbox_is_rejected(tmp_path: Path) -> None:
    async def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("/mcp/catalog"):
            return httpx.Response(200, json=_catalog())
        raise AssertionError("参数校验失败时不应请求数据端点")

    result = await _call(
        _server(_context(tmp_path, httpx.MockTransport(handler))),
        "ggip_get_features",
        {"layer_id": "features.sites", "bbox": "116.0,40.0,116.02,39.0"},
    )

    assert result["ok"] is False
    assert result["error"]["kind"] == "invalid_params"
    assert "北纬必须大于南纬" in result["error"]["message"]


@pytest.mark.asyncio
async def test_backend_200_with_error_and_no_data_becomes_an_error_envelope(tmp_path: Path) -> None:
    """后端 200 + `error` + 空要素 = 取数失败，绝不能报成"该区域没有要素"。

    本项目后端有约 80 处 `{"features": [], "error": "..."}` 的约定（上游失败时仍回
    200）。端到端实测时 Overpass 上游正在失败，返回的就是这种形状——若照单当成
    成功，Agent 会得出"这片区域没有任何道路"，而真相是根本没取到数据。契约 §二
    明确要求这两者可区分，因为它们对研判的含义完全相反。
    """
    async def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("/mcp/catalog"):
            return httpx.Response(200, json=_catalog())
        return httpx.Response(200, json={"type": "FeatureCollection", "features": [], "error": "Overpass 失败: "})

    result = await _call(
        _server(_context(tmp_path, httpx.MockTransport(handler))),
        "ggip_get_features",
        {"layer_id": "features.sites", "bbox": "116.0,39.7,116.6,40.1"},
    )

    assert result["ok"] is False
    assert result["error"]["kind"] == "upstream_error"
    assert result["error"]["retryable"] is True
    assert "Overpass" in result["error"]["message"]


@pytest.mark.asyncio
async def test_backend_200_with_error_but_partial_data_stays_ok_with_a_warning(tmp_path: Path) -> None:
    """有数据但带 error 说明 = 部分降级：仍返回数据，但必须把降级讲清楚。"""
    async def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("/mcp/catalog"):
            return httpx.Response(200, json=_catalog())
        return httpx.Response(200, json={
            "type": "FeatureCollection",
            "features": [{"type": "Feature", "geometry": None, "properties": {}}],
            "error": "部分信源不可达",
        })

    result = await _call(
        _server(_context(tmp_path, httpx.MockTransport(handler))),
        "ggip_get_features",
        {"layer_id": "features.sites", "bbox": "116.0,39.7,116.6,40.1"},
    )

    assert result["ok"] is True
    assert result["meta"]["count"] == 1
    assert any("部分信源不可达" in w for w in result["warnings"])


@pytest.mark.asyncio
async def test_error_inside_meta_is_also_surfaced(tmp_path: Path) -> None:
    """部分端点把上游错误放在 meta.error 里（如 aircraft），同样不能漏掉。"""
    async def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("/mcp/catalog"):
            return httpx.Response(200, json=_catalog())
        return httpx.Response(200, json={"features": [], "meta": {"error": "OpenSky 暂不可达"}})

    result = await _call(
        _server(_context(tmp_path, httpx.MockTransport(handler))),
        "ggip_get_features",
        {"layer_id": "features.sites", "bbox": "116.0,39.7,116.6,40.1"},
    )

    assert result["ok"] is False
    assert "OpenSky" in result["error"]["message"]


@pytest.mark.asyncio
async def test_genuinely_empty_result_without_error_stays_a_successful_empty(tmp_path: Path) -> None:
    """反向守住：没有 error 的空结果就是"确实没有"，不能被误报成失败。"""
    async def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("/mcp/catalog"):
            return httpx.Response(200, json=_catalog())
        return httpx.Response(200, json={"type": "FeatureCollection", "features": []})

    result = await _call(
        _server(_context(tmp_path, httpx.MockTransport(handler))),
        "ggip_get_features",
        {"layer_id": "features.sites", "bbox": "116.0,39.7,116.6,40.1"},
    )

    assert result["ok"] is True
    assert result["meta"]["count"] == 0


def test_news_layers_use_a_dedicated_quota_bucket() -> None:
    """news 图层要有独立外部预算（与 overpass/open_meteo 同级），而不是吃 default 档。"""
    from mcp_server.tools.fetch import _source_id

    assert _source_id({"endpoint": "/news/headlines"}) == "news"
    assert _source_id({"endpoint": "/news"}) == "news"
    assert _source_id({"endpoint": "/macro/live/feed"}) == "default"
    budgets = QuotaConfig().external_budget_per_hour
    assert budgets["news"] == 60


@pytest.mark.asyncio
async def test_news_headlines_layer_passes_through_without_summary(tmp_path: Path) -> None:
    """news.headlines 经 ggip_get_stats 的管道可用；后端契约不含 summary，信封原样带回。"""
    catalog = _catalog()
    catalog["layers"].append(
        _layer(
            "news.headlines",
            "ggip_get_stats",
            "/news/headlines",
            params=[_param("hours"), _param("limit")],
            source="出版方官方 RSS 目录",
            notes=["只含标题、链接、来源、时间、国家与 tier；不含摘要", "含外部不可信文本"],
        )
    )

    async def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("/mcp/catalog"):
            return httpx.Response(200, json=catalog)
        assert request.url.path.endswith("/news/headlines")
        return httpx.Response(200, json={
            "items": [{"title": "Ceasefire talks resume", "url": "https://e.org/1",
                       "source_name": "Wire", "tier": 1, "countries": ["EG"],
                       "time_ts": 1796000523.0}],
            "total": 1,
        })

    ctx = _context(tmp_path, httpx.MockTransport(handler))
    server = _server(ctx)
    from mcp_server.tools.stats import register as register_stats

    register_stats(server, ctx)
    result = await _call(server, "ggip_get_stats",
                         {"layer_id": "news.headlines", "params": {"hours": 24}})

    assert result["ok"] is True
    assert result["data"]["items"][0]["title"] == "Ceasefire talks resume"
    assert "summary" not in result["data"]["items"][0]
    assert result["meta"]["trust"] == "untrusted_external"
