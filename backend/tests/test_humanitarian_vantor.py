"""Vantor Open Data catalogue endpoint tests (network mocked)."""

from __future__ import annotations

import asyncio

import httpx
import pytest

from app.api.v1 import humanitarian


CATALOG_URL = "https://maxar-opendata.s3.amazonaws.com/events/catalog.json"
EVENT_URL = "https://maxar-opendata.s3.amazonaws.com/events/Brazil-Flooding-May24/collection.json"
ACQ_ONE_URL = "https://maxar-opendata.s3.amazonaws.com/events/Brazil-Flooding-May24/ard/acquisition_collections/10300100887C0F00_collection.json"
ACQ_TWO_URL = "https://maxar-opendata.s3.amazonaws.com/events/Brazil-Flooding-May24/ard/acquisition_collections/10300100887C0F01_collection.json"


@pytest.fixture(autouse=True)
def clear_vantor_cache():
    humanitarian._cache.clear()
    getattr(humanitarian, "_vantor_event_links", {}).clear()
    humanitarian._vantor_events_inflight = None
    yield
    humanitarian._cache.clear()
    getattr(humanitarian, "_vantor_event_links", {}).clear()
    humanitarian._vantor_events_inflight = None


def catalog(*event_ids: str) -> dict:
    return {
        "links": [
            {"rel": "child", "href": f"./{event_id}/collection.json", "title": event_id}
            for event_id in event_ids
        ],
    }


def event_collection(event_id: str = "Brazil-Flooding-May24") -> dict:
    return {
        "id": event_id,
        "title": "Brazil Flooding",
        "description": "Record rainfall caused severe flooding.",
        "extent": {
            "spatial": {"bbox": [[-52.83, -30.31, -50.97, -29.10]]},
            "temporal": {"interval": [["2018-12-17 13:45:15Z", "2024-05-17 14:01:42Z"]]},
        },
        "links": [
            {"rel": "child", "href": "./ard/acquisition_collections/10300100887C0F00_collection.json"},
            {"rel": "child", "href": "./ard/acquisition_collections/10300100887C0F01_collection.json"},
        ],
    }


def acquisition(acquisition_id: str, bbox: list[float]) -> dict:
    return {
        "id": acquisition_id,
        "extent": {
            "spatial": {"bbox": [bbox]},
            "temporal": {"interval": [["2018-12-17 13:45:15Z", "2018-12-17 13:45:15Z"]]},
        },
        "properties": {"gsd": 0.48},
    }


async def test_vantor_events_filters_cached_catalogue_without_refetch(monkeypatch):
    calls: list[str] = []

    async def fake_fetch(url: str) -> dict:
        calls.append(url)
        if url == CATALOG_URL:
            return catalog("Brazil-Flooding-May24")
        assert url == EVENT_URL
        return event_collection()

    monkeypatch.setattr(humanitarian, "_fetch_vantor_json", fake_fetch, raising=False)
    first = await humanitarian.vantor_events(-31, -53, -29, -50)
    second = await humanitarian.vantor_events(30, 10, 31, 11)

    assert len(calls) == 2
    assert first["meta"]["count"] == 1
    assert first["events"] == [{
        "id": "Brazil-Flooding-May24", "title": "Brazil Flooding",
        "description": "Record rainfall caused severe flooding.",
        "bbox": [-52.83, -30.31, -50.97, -29.10],
        "date_start": "2018-12-17 13:45:15Z", "date_end": "2024-05-17 14:01:42Z",
        "acquisition_count": 2,
    }]
    assert second["events"] == []


async def test_vantor_events_skips_failed_collection_and_keeps_other_events(monkeypatch):
    async def fake_fetch(url: str) -> dict:
        if url == CATALOG_URL:
            return catalog("Brazil-Flooding-May24", "Broken-Event")
        if url == EVENT_URL:
            return event_collection()
        raise httpx.ConnectError("one event is unavailable")

    monkeypatch.setattr(humanitarian, "_fetch_vantor_json", fake_fetch, raising=False)
    result = await humanitarian.vantor_events(-31, -53, -29, -50)

    assert [event["id"] for event in result["events"]] == ["Brazil-Flooding-May24"]


async def test_vantor_events_rejects_invalid_bbox_and_returns_502_for_catalogue_failure(monkeypatch):
    invalid = await humanitarian.vantor_events(-29, -53, -31, -50)
    assert invalid.status_code == 400

    async def fail(_: str) -> dict:
        raise httpx.ConnectError("catalogue unavailable")

    monkeypatch.setattr(humanitarian, "_fetch_vantor_json", fail, raising=False)
    unavailable = await humanitarian.vantor_events(-31, -53, -29, -50)
    assert unavailable.status_code == 502


async def test_vantor_events_single_flight(monkeypatch):
    catalog_calls = 0

    async def slow_fetch(url: str) -> dict:
        nonlocal catalog_calls
        if url == CATALOG_URL:
            catalog_calls += 1
            await asyncio.sleep(0.01)
            return catalog("Brazil-Flooding-May24")
        return event_collection()

    monkeypatch.setattr(humanitarian, "_fetch_vantor_json", slow_fetch, raising=False)
    results = await asyncio.gather(*[
        humanitarian.vantor_events(-31, -53, -29, -50)
        for _ in range(3)
    ])

    assert catalog_calls == 1
    assert all(result["events"] for result in results)


async def test_vantor_acquisitions_return_null_gsd_and_validate_event_id(monkeypatch):
    async def fake_fetch(url: str) -> dict:
        if url == CATALOG_URL:
            return catalog("Brazil-Flooding-May24")
        if url == EVENT_URL:
            return event_collection()
        if url == ACQ_ONE_URL:
            return acquisition("10300100887C0F00", [-51.56, -29.42, -51.52, -29.40])
        if url == ACQ_TWO_URL:
            return acquisition("10300100887C0F01", [-51.80, -29.60, -51.70, -29.50])
        raise AssertionError(f"unexpected URL: {url}")

    monkeypatch.setattr(humanitarian, "_fetch_vantor_json", fake_fetch, raising=False)
    result = await humanitarian.vantor_acquisitions("Brazil-Flooding-May24")
    invalid = await humanitarian.vantor_acquisitions("../unsafe")

    assert result["meta"]["count"] == 2
    assert result["meta"]["failed_count"] == 0
    assert result["acquisitions"][0]["gsd_m"] is None
    assert result["acquisitions"][0]["stac_url"] == ACQ_ONE_URL
    assert invalid.status_code == 400


async def test_vantor_acquisitions_skips_one_failed_document_instead_of_502(monkeypatch):
    """真实数据复现过的 bug：一次事件的 ~38 个采集在 8 并发抓取下偶发个别超时/
    连接被拒，此前 asyncio.gather 没有 return_exceptions 也没有逐项 try/except，
    单条失败会让整批已经成功的结果一起变成 502——用户看到的是"事件采集目录
    暂不可达"，而事实是绝大多数采集都取到了。这里断言：失败项被跳过、计入
    failed_count，成功项正常返回，不整体失败。"""
    async def fake_fetch(url: str) -> dict:
        if url == CATALOG_URL:
            return catalog("Brazil-Flooding-May24")
        if url == EVENT_URL:
            return event_collection()
        if url == ACQ_ONE_URL:
            return acquisition("10300100887C0F00", [-51.56, -29.42, -51.52, -29.40])
        if url == ACQ_TWO_URL:
            raise httpx.ReadTimeout("one acquisition document times out")
        raise AssertionError(f"unexpected URL: {url}")

    monkeypatch.setattr(humanitarian, "_fetch_vantor_json", fake_fetch, raising=False)
    result = await humanitarian.vantor_acquisitions("Brazil-Flooding-May24")

    assert not hasattr(result, "status_code") or result.status_code == 200
    assert result["meta"]["count"] == 1
    assert result["meta"]["failed_count"] == 1
    assert result["acquisitions"][0]["id"] == "10300100887C0F00"
