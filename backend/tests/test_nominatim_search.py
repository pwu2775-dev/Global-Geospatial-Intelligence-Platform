"""Tests for the Nominatim client: viewbox construction, bbox parsing, fuzzy fallback."""

from __future__ import annotations

import httpx
import pytest

from app.services.nominatim import NominatimClient


def _client_with_transport(handler) -> NominatimClient:
    transport = httpx.MockTransport(handler)
    client = NominatimClient(client=httpx.AsyncClient(transport=transport))
    return client


def _item(name="Beijing", lat="39.9", lon="116.4", bbox=None, category="place", type_="city"):
    d = {
        "display_name": name,
        "lat": lat,
        "lon": lon,
        "category": category,
        "type": type_,
        "importance": 0.8,
        "osm_id": 123,
        "address": {},
    }
    if bbox is not None:
        d["boundingbox"] = bbox
    return d


@pytest.mark.asyncio
async def test_search_sends_viewbox_as_left_top_right_bottom():
    captured = {}

    def handler(request: httpx.Request) -> httpx.Response:
        captured["params"] = dict(request.url.params)
        return httpx.Response(200, json=[_item()])

    client = _client_with_transport(handler)
    await client.search("beijing", viewbox=(116.0, 39.5, 117.0, 40.5))

    # Nominatim viewbox corners are left,top,right,bottom: (min_lon,max_lat,max_lon,min_lat)
    assert captured["params"]["viewbox"] == "116.0,40.5,117.0,39.5"
    assert "bounded" not in captured["params"]


@pytest.mark.asyncio
async def test_search_bounded_sets_bounded_flag():
    captured = {}

    def handler(request: httpx.Request) -> httpx.Response:
        captured["params"] = dict(request.url.params)
        return httpx.Response(200, json=[])

    client = _client_with_transport(handler)
    await client.search("x", viewbox=(1, 2, 3, 4), bounded=True)

    assert captured["params"]["bounded"] == "1"


@pytest.mark.asyncio
async def test_search_parses_bbox_as_south_north_west_east_floats():
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json=[_item(bbox=["39.8", "40.0", "116.2", "116.6"])])

    client = _client_with_transport(handler)
    results = await client.search("beijing")

    assert results[0].bbox == [39.8, 40.0, 116.2, 116.6]


@pytest.mark.asyncio
async def test_search_missing_bbox_is_none():
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json=[_item(bbox=None)])

    client = _client_with_transport(handler)
    results = await client.search("beijing")

    assert results[0].bbox is None


@pytest.mark.asyncio
async def test_search_malformed_bbox_falls_back_to_none():
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json=[_item(bbox=["not", "a", "number", "x"])])

    client = _client_with_transport(handler)
    results = await client.search("beijing")

    assert results[0].bbox is None


@pytest.mark.asyncio
async def test_search_retries_once_with_normalized_query_on_empty_result():
    calls = []

    def handler(request: httpx.Request) -> httpx.Response:
        q = dict(request.url.params)["q"]
        calls.append(q)
        if len(calls) == 1:
            return httpx.Response(200, json=[])
        return httpx.Response(200, json=[_item()])

    client = _client_with_transport(handler)
    results = await client.search("beijing,  china")

    assert calls == ["beijing,  china", "beijing china"]
    assert len(results) == 1


@pytest.mark.asyncio
async def test_search_does_not_retry_when_query_already_normalized():
    calls = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(dict(request.url.params)["q"])
        return httpx.Response(200, json=[])

    client = _client_with_transport(handler)
    await client.search("nonexistent place")

    # already normalized (no punctuation/extra whitespace) -> normalized == query, no retry
    assert calls == ["nonexistent place"]


@pytest.mark.asyncio
async def test_search_does_not_retry_when_first_call_succeeds():
    calls = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(dict(request.url.params)["q"])
        return httpx.Response(200, json=[_item()])

    client = _client_with_transport(handler)
    await client.search("beijing, china")

    assert calls == ["beijing, china"]
