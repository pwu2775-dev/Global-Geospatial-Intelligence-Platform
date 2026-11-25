"""Transitland GTFS endpoints and streaming archive parsing tests (network mocked)."""

from __future__ import annotations

import asyncio
import io
import threading
import zipfile

import httpx
import pytest

from app.api.v1 import transport


def _response(status_code: int, *, content: bytes = b"", json: object | None = None,
              headers: dict[str, str] | None = None) -> httpx.Response:
    return httpx.Response(
        status_code,
        content=content if json is None else None,
        json=json,
        headers=headers,
        request=httpx.Request("GET", "https://transit.land/test"),
    )


def _mock_network_download(monkeypatch, handler):
    client_type = httpx.AsyncClient
    download_transport = httpx.MockTransport(handler)
    monkeypatch.setattr(transport.key_store, "is_configured", lambda source: source == "transitland")
    monkeypatch.setattr(transport.httpx, "AsyncClient", lambda **kwargs: client_type(
        transport=download_transport, **kwargs,
    ))

    async def request_with_rotation(source, call):
        assert source == "transitland"
        return await call("test-key")

    monkeypatch.setattr(transport, "request_with_rotation", request_with_rotation)


def _gtfs_zip() -> bytes:
    files = {
        "routes.txt": (
            "route_id,route_short_name,route_long_name,route_type,route_color\n"
            "metro,M,Metro,1,\n"
            "bus,B,Bus,3,\n"
            "unknown,U,Unknown,99,\n"
        ),
        "trips.txt": (
            "route_id,service_id,trip_id,shape_id\n"
            "metro,weekday,metro-first,metro-shape-first\n"
            "metro,weekday,metro-second,metro-shape-second\n"
            "bus,weekday,bus-first,bus-shape\n"
        ),
        "shapes.txt": (
            "shape_id,shape_pt_lat,shape_pt_lon,shape_pt_sequence\n"
            "metro-shape-first,10.2,20.2,2\n"
            "unused-shape,1.1,2.1,1\n"
            "metro-shape-second,30.1,40.1,1\n"
            "bus-shape,50.1,60.1,1\n"
            "metro-shape-first,10.1,20.1,1\n"
            "bus-shape,50.2,60.2,2\n"
            "unused-shape,1.2,2.2,2\n"
            "metro-shape-second,30.2,40.2,2\n"
        ),
        "stops.txt": (
            "stop_id,stop_name,stop_lat,stop_lon,location_type\n"
            "s1,Stop 1,10.0,20.0,0\n"
            "s2,Stop 2,11.0,21.0,0\n"
            "s3,Stop 3,12.0,22.0,0\n"
            "s4,Stop 4,13.0,23.0,0\n"
            "s5,Stop 5,14.0,24.0,0\n"
            "parent,Station Parent,15.0,25.0,1\n"
        ),
    }
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        for name, text in files.items():
            archive.writestr(name, text)
    return buffer.getvalue()


@pytest.fixture(autouse=True)
def clear_transit_cache(monkeypatch, tmp_path):
    transport._cache.clear()
    monkeypatch.setattr(transport, "_TRANSIT_NETWORK_CACHE_DIR", tmp_path / "transit_networks")
    yield
    transport._cache.clear()


async def test_transit_feeds_rejects_reversed_and_oversized_bbox():
    reversed_bbox = await transport.transit_feeds(south=2, west=1, north=1, east=2)
    oversized_bbox = await transport.transit_feeds(south=0, west=0, north=3.1, east=1)

    assert reversed_bbox.status_code == 400
    assert oversized_bbox.status_code == 400


async def test_transit_feeds_returns_empty_not_configured_result(monkeypatch):
    monkeypatch.setattr(transport.key_store, "is_configured", lambda source: False)

    result = await transport.transit_feeds(south=1, west=2, north=1.5, east=2.5)

    assert result == {"feeds": [], "meta": {"count": 0, "configured": False}}


async def test_transit_feeds_normalizes_successful_upstream_response(monkeypatch):
    # 真实 Transitland /feeds 响应实测：feed 对象本身几乎总是 name=null，且没有
    # operators/associated_operators 字段（跟官方文档描述不一致）——人类可读名称
    # 只能从独立的 /operators?bbox= 端点按 onestop_id 反查。这里按 call.__name__
    # 区分两个并发请求分别喂不同形状的真实响应结构。
    monkeypatch.setattr(transport.key_store, "is_configured", lambda source: source == "transitland")

    async def fake_request_with_rotation(source, call):
        assert source == "transitland"
        if call.__name__ == "_call_operators":
            return _response(200, json={"operators": [
                {"name": "Metro Transit", "feeds": [{"onestop_id": "f-metro"}]},
                {"name": "Bus Co", "feeds": [{"onestop_id": "f-bus"}, {"onestop_id": "f-bus-express"}]},
            ]})
        return _response(200, json={"feeds": [
            {"onestop_id": "f-metro", "name": None, "spec": "gtfs"},
            {"id": "f-bus", "spec": "gtfs"},
            {"onestop_id": "f-named", "name": "Explicit Feed Name", "spec": "gtfs"},
            "not-a-feed",
        ]})

    monkeypatch.setattr(transport, "request_with_rotation", fake_request_with_rotation)
    result = await transport.transit_feeds(south=1, west=2, north=1.5, east=2.5)

    assert result["feeds"] == [
        {"id": "f-metro", "name": "Metro Transit", "spec": "gtfs", "country": None},
        {"id": "f-bus", "name": "Bus Co", "spec": "gtfs", "country": None},
        {"id": "f-named", "name": "Explicit Feed Name", "spec": "gtfs", "country": None},
    ]
    assert result["meta"] == {"count": 3, "bbox": [2, 1, 2.5, 1.5], "configured": True}


async def test_transit_feeds_returns_502_when_upstream_fails(monkeypatch):
    monkeypatch.setattr(transport.key_store, "is_configured", lambda source: source == "transitland")

    async def fail_request_with_rotation(source, call):
        raise httpx.ConnectError("Transitland unavailable")

    monkeypatch.setattr(transport, "request_with_rotation", fail_request_with_rotation)
    result = await transport.transit_feeds(south=1, west=2, north=1.5, east=2.5)

    assert result.status_code == 502


async def test_transit_network_returns_empty_not_configured_result(monkeypatch):
    monkeypatch.setattr(transport.key_store, "is_configured", lambda source: False)

    result = await transport.transit_network(feed_id="f-example")

    assert result["routes"] == {"type": "FeatureCollection", "features": []}
    assert result["stops"] == {"type": "FeatureCollection", "features": []}
    assert result["meta"] == {"feed_id": "f-example", "configured": False}


async def test_transit_network_builds_representative_shapes_and_filters_stops(monkeypatch):
    request_count = 0
    event_loop_thread = threading.get_ident()
    build_network = transport._build_network_geojson

    def download(request):
        nonlocal request_count
        request_count += 1
        assert request.url.params["apikey"] == "test-key"
        return _response(200, content=_gtfs_zip())

    def build(*args):
        assert threading.get_ident() != event_loop_thread
        return build_network(*args)

    _mock_network_download(monkeypatch, download)
    monkeypatch.setattr(transport, "_build_network_geojson", build)
    result, duplicate = await asyncio.gather(
        transport.transit_network(feed_id="f-example"),
        transport.transit_network(feed_id="f-example"),
    )
    assert result == duplicate

    routes = {feature["properties"]["route_id"]: feature for feature in result["routes"]["features"]}
    assert len(routes) == 2
    assert routes["metro"]["properties"]["color"] == "#2255aa"
    assert routes["bus"]["properties"]["color"] == "#4caf50"
    assert transport._route_color(99, None) == "#888888"
    assert routes["metro"]["geometry"]["coordinates"] == [[20.1, 10.1], [20.2, 10.2]]
    assert len(result["stops"]["features"]) == 5
    assert "note" in result["meta"]
    assert await transport.transit_network(feed_id="f-example") == result
    assert request_count == 1


def test_sample_stops_uniformly_limits_large_lists():
    large_rows = [{"stop_id": str(i)} for i in range(25_000)]
    sampled, was_sampled = transport._sample_stops(large_rows, transport._MAX_STOPS)
    original, was_original_sampled = transport._sample_stops(large_rows[:100], transport._MAX_STOPS)

    assert len(sampled) == transport._MAX_STOPS
    assert was_sampled is True
    assert original == large_rows[:100]
    assert was_original_sampled is False


@pytest.mark.parametrize("announces_size, expected_chunks", [(True, 0), (False, 2)])
async def test_transit_network_closes_oversized_download_early(monkeypatch, announces_size, expected_chunks):
    chunk_size = 64 * 1024
    monkeypatch.setattr(transport, "_MAX_GTFS_ZIP_BYTES", chunk_size + 1)

    class ArchiveStream(httpx.AsyncByteStream):
        chunks_read = 0
        closed = False

        async def __aiter__(self):
            for _ in range(4):
                self.chunks_read += 1
                yield b"." * chunk_size

        async def aclose(self):
            self.closed = True

    stream = ArchiveStream()
    headers = {"content-length": str(4 * chunk_size)} if announces_size else {}
    _mock_network_download(monkeypatch, lambda _request: httpx.Response(200, stream=stream, headers=headers))

    result = await transport.transit_network(feed_id="f-example")

    assert result.status_code == 502
    assert b"80MB" in result.body
    assert stream.chunks_read == expected_chunks
    assert stream.closed


async def test_transit_network_rejects_archives_over_expanded_budget(monkeypatch):
    monkeypatch.setattr(transport, "_MAX_GTFS_EXPANDED_BYTES", 1)
    _mock_network_download(monkeypatch, lambda _request: _response(200, content=_gtfs_zip()))

    result = await transport.transit_network(feed_id="f-example")

    assert result.status_code == 502
    assert b"256MB" in result.body


@pytest.mark.parametrize("feed_id", ["with space", "../x"])
async def test_transit_network_rejects_invalid_feed_id(feed_id):
    result = await transport.transit_network(feed_id=feed_id)

    assert result.status_code == 400


async def test_transit_vehicles_returns_empty_not_configured_result(monkeypatch):
    monkeypatch.setattr(transport.key_store, "is_configured", lambda source: False)

    result = await transport.transit_feed_vehicles(feed_id="f-example")

    assert result == {"type": "FeatureCollection", "features": [],
                      "meta": {"feed_id": "f-example", "configured": False}}


async def test_transit_vehicles_returns_empty_for_missing_realtime_feed(monkeypatch):
    monkeypatch.setattr(transport.key_store, "is_configured", lambda source: source == "transitland")

    async def fake_request_with_rotation(source, call):
        return _response(404)

    monkeypatch.setattr(transport, "request_with_rotation", fake_request_with_rotation)
    result = await transport.transit_feed_vehicles(feed_id="f-example")

    assert result == {"type": "FeatureCollection", "features": [],
                      "meta": {"feed_id": "f-example", "has_realtime": False, "configured": True}}


async def test_transit_vehicles_reports_available_realtime_features(monkeypatch):
    monkeypatch.setattr(transport.key_store, "is_configured", lambda source: source == "transitland")

    async def fake_request_with_rotation(source, call):
        return _response(200, json={"type": "FeatureCollection", "features": [{"type": "Feature"}]})

    monkeypatch.setattr(transport, "request_with_rotation", fake_request_with_rotation)
    result = await transport.transit_feed_vehicles(feed_id="f-example")

    assert result["features"] == [{"type": "Feature"}]
    assert result["meta"] == {"feed_id": "f-example", "has_realtime": True, "configured": True}


async def test_transit_vehicles_returns_502_when_upstream_fails(monkeypatch):
    monkeypatch.setattr(transport.key_store, "is_configured", lambda source: source == "transitland")

    async def fail_request_with_rotation(source, call):
        raise httpx.ConnectError("Transitland unavailable")

    monkeypatch.setattr(transport, "request_with_rotation", fail_request_with_rotation)
    result = await transport.transit_feed_vehicles(feed_id="f-example")

    assert result.status_code == 502
