"""PLATEAU 3D Tiles catalog proxy tests (network mocked)."""

from __future__ import annotations

import httpx
import pytest

from app.api.v1 import models3d


def _response(payload: object) -> httpx.Response:
    return httpx.Response(
        200,
        json=payload,
        request=httpx.Request("GET", "https://api.plateauview.mlit.go.jp/test"),
    )


@pytest.fixture(autouse=True)
def clear_catalog_cache():
    models3d._cache.clear()
    yield
    models3d._cache.clear()


async def test_plateau_catalog_filters_and_compacts_upstream_tilesets(monkeypatch):
    payload = {
        "composite_tilesets": [
            {
                "id": "13-bldg-lod1-2020",
                "url": "https://example.test/13.json",
                "pref": "東京都",
                "pref_code": "13",
                "type_en": "bldg",
                "lod": 1,
                "year": "2020",
                "city": "千代田区",
                "file_size": 999,
            },
            {
                "id": "13-fld-lod1-2020",
                "url": "https://example.test/fld.json",
                "pref": "東京都",
                "pref_code": "13",
                "type_en": "fld",
                "lod": 1,
                "year": "2020",
            },
        ]
    }

    async def fake_get(self, url):
        assert url == models3d._PLATEAU_CATALOG_URL
        return _response(payload)

    monkeypatch.setattr(httpx.AsyncClient, "get", fake_get)
    result = await models3d.plateau_catalog(type_en="bldg")

    assert result == {
        "tilesets": [
            {
                "id": "13-bldg-lod1-2020",
                "url": "https://example.test/13.json",
                "pref": "東京都",
                "pref_code": "13",
                "type_en": "bldg",
                "lod": 1,
                "year": "2020",
                "area": None,
                "texture": None,
            }
        ],
        "meta": {
            "count": 1,
            "type_en": "bldg",
            "source": "PLATEAU / 国土交通省",
            "cached": False,
        },
    }


async def test_plateau_catalog_honors_type_en(monkeypatch):
    async def fake_get(self, url):
        return _response({
            "composite_tilesets": [
                {"id": "bldg", "type_en": "bldg"},
                {"id": "fld", "type_en": "fld"},
            ]
        })

    monkeypatch.setattr(httpx.AsyncClient, "get", fake_get)
    result = await models3d.plateau_catalog(type_en="fld")

    assert result["tilesets"] == [{
        "id": "fld", "url": None, "pref": None, "pref_code": None,
        "type_en": "fld", "lod": None, "year": None,
        "area": None, "texture": None,
    }]
    assert result["meta"]["type_en"] == "fld"


async def test_plateau_catalog_reports_upstream_failure(monkeypatch):
    async def fake_get(self, url):
        raise httpx.ConnectError("PLATEAU unavailable")

    monkeypatch.setattr(httpx.AsyncClient, "get", fake_get)
    result = await models3d.plateau_catalog(type_en="bldg")

    assert result.status_code == 502
    assert result.body
    assert b'"tilesets":[]' in result.body
    assert b'"error"' in result.body


async def test_plateau_catalog_uses_cached_upstream_document(monkeypatch):
    calls = 0

    async def fake_get(self, url):
        nonlocal calls
        calls += 1
        return _response({"composite_tilesets": [{"id": "bldg", "type_en": "bldg"}]})

    monkeypatch.setattr(httpx.AsyncClient, "get", fake_get)
    first = await models3d.plateau_catalog(type_en="bldg")
    second = await models3d.plateau_catalog(type_en="bldg")

    assert calls == 1
    assert first["meta"]["cached"] is False
    assert second["meta"]["cached"] is True
