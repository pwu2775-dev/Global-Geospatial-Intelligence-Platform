"""MCP 能力目录测试：防止声明式目录与实际 FastAPI 端点逐渐脱节。"""

from __future__ import annotations

import re

from fastapi.testclient import TestClient

from app.api.v1.mcp_catalog import DOMAINS, LAYERS
from app.main import create_app
from app.services.key_store import KEY_SOURCES


TOOLS = {
    "ggip_get_features",
    "ggip_get_conflicts",
    "ggip_get_hazards",
    "ggip_get_weather",
    "ggip_get_movement",
    "ggip_terrain",
    "ggip_route",
    "ggip_osm_query",
    "ggip_geocode",
    "ggip_get_track",
    "ggip_replay_snapshot",
    "ggip_simulate",
    "ggip_list_scenarios",
    "ggip_get_stats",
}


def test_catalog_layers_reference_declared_domains():
    domain_ids = {domain.id for domain in DOMAINS}
    invalid_layers = {
        layer.id: layer.domain
        for layer in LAYERS
        if layer.domain not in domain_ids
    }

    assert not invalid_layers, f"图层引用了未声明 domain：{invalid_layers}"


def test_catalog_layer_ids_are_unique():
    layer_ids = [layer.id for layer in LAYERS]

    assert len(layer_ids) == len(set(layer_ids))


def test_catalog_key_sources_exist():
    invalid_layers = {
        layer.id: layer.requires_key
        for layer in LAYERS
        if layer.requires_key is not None and layer.requires_key not in KEY_SOURCES
    }

    assert not invalid_layers, f"图层引用了未知密钥信源：{invalid_layers}"


def test_catalog_endpoints_exist_in_fastapi_route_table():
    app = create_app()
    # FastAPI resolves included routers when generating its public API schema.
    paths = set(app.openapi()["paths"])
    missing_endpoints = {
        layer.id: f"/api/v1{layer.endpoint}"
        for layer in LAYERS
        if f"/api/v1{layer.endpoint}" not in paths
    }

    assert not missing_endpoints, f"目录端点未注册到 FastAPI：{missing_endpoints}"


def test_catalog_endpoint_returns_contract_top_level_keys():
    client = TestClient(create_app())
    response = client.get("/api/v1/mcp/catalog")

    assert response.status_code == 200
    assert set(response.json()) == {"generated_at", "domains", "layers"}


def test_catalog_tools_are_mcp_tool_whitelist_members():
    invalid_layers = {
        layer.id: layer.tool
        for layer in LAYERS
        if layer.tool not in TOOLS
    }

    assert not invalid_layers, f"图层使用了未授权 MCP 工具：{invalid_layers}"


def test_catalog_registers_reviewed_endpoints():
    required_layer_ids = {
        "osint.radar",
        "osint.mil_aircraft",
        "osint.telegram",
        "osint.sanctions",
        "humanitarian.reliefweb",
        "humanitarian.who",
        "humanitarian.osm_disaster",
        "places.pois",
        "places.infrastructure",
        "places.infrastructure_all",
        "osint.cctv",
        "osint.cctv_live",
        "osint.ooni_countries",
        "osint.ooni_country",
        "osint.cyclones_list",
        "osint.timezone",
        "weather.marine_grid",
        "weather.tide_stations",
        "weather.tide",
        "weather.light_pollution",
        "timeseries.aircraft_track",
        "timeseries.ship_track",
        "timeseries.aircraft_replay_snapshot",
        "timeseries.ship_replay_snapshot",
        "timeseries.aircraft_replay_bounds",
        "timeseries.ship_replay_bounds",
        "simulation.nuclear",
        "simulation.nuclear_weapons",
        "simulation.earthquake",
        "simulation.earthquake_catalog",
        "simulation.flood",
        "simulation.flood_scenarios",
        "simulation.tsunami",
        "simulation.tsunami_catalog",
        "simulation.wildfire",
        "simulation.wildfire_scenarios",
        "simulation.storm",
        "simulation.evacuation",
        "simulation.evacuation_catalog",
        "macro.live",
        "macro.live_feed",
        "geography.bio_stats",
        "hazards.kev",
        "hazards.recent_cve",
    }
    actual_layer_ids = {layer.id for layer in LAYERS}
    missing_layer_ids = required_layer_ids - actual_layer_ids

    assert not missing_layer_ids, f"目录遗漏复核端点：{sorted(missing_layer_ids)}"


def test_catalog_parameters_declare_machine_readable_locations():
    params = {
        (layer.id, parameter.name): parameter
        for layer in LAYERS
        for parameter in layer.params
    }
    actual_locations = {
        key: getattr(params.get(key), "location", None)
        for key in (("osint.overpass", "query"), ("osint.ooni_country", "cc"))
    }

    assert actual_locations == {
        ("osint.overpass", "query"): "body",
        ("osint.ooni_country", "cc"): "path",
    }


def test_catalog_parameter_locations_are_supported():
    invalid_parameters = {
        f"{layer.id}.{parameter.name}": getattr(parameter, "location", None)
        for layer in LAYERS
        for parameter in layer.params
        if getattr(parameter, "location", None) not in {"query", "path", "body"}
    }

    assert not invalid_parameters, f"参数位置不受契约支持：{invalid_parameters}"


def test_catalog_path_parameters_match_endpoint_placeholders():
    mismatched_layers = {
        layer.id: {
            "endpoint_placeholders": sorted(re.findall(r"{([^{}]+)}", layer.endpoint)),
            "path_parameters": sorted(
                parameter.name for parameter in layer.params if parameter.location == "path"
            ),
        }
        for layer in LAYERS
        if set(re.findall(r"{([^{}]+)}", layer.endpoint))
        != {parameter.name for parameter in layer.params if parameter.location == "path"}
    }

    assert not mismatched_layers, f"路径参数声明与端点模板不一致：{mismatched_layers}"


def test_catalog_simulation_notes_distinguish_external_input_degradation():
    layers = {layer.id: layer for layer in LAYERS}
    tsunami_params = {parameter.name: parameter for parameter in layers["simulation.tsunami"].params}

    assert "且参考条目含震级时" in tsunami_params["magnitude"].description
    assert "人口不可用时只降级人口估算" in layers["simulation.evacuation"].notes
    assert "目的地或机场不可用时才会减少候选" in layers["simulation.evacuation"].notes


def test_acled_is_not_exposed_to_mcp_agents():
    """ACLED EULA 禁止通过 AI 工具让第三方访问/提取其内容（只有 ACLED 能分发原始数据），
    MCP 目录不得登记任何 ACLED 图层或端点。地图与宏观风险页用用户自己的账号查看不受影响。"""
    for layer in LAYERS:
        assert "acled" not in layer.id.lower(), layer.id
        assert "acled" not in layer.endpoint.lower(), layer.endpoint
        assert "acled" not in (layer.source or "").lower(), layer.source
        assert layer.requires_key != "acled", layer.id
