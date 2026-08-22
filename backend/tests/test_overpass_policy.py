"""Tests for the bounded Overpass query proxy."""

from __future__ import annotations

import pytest

from app.api.v1.osint import _validate_overpass_query


def query(body: str, timeout: int = 25) -> str:
    return f"[out:json][timeout:{timeout}];\n({body}\n);\nout geom;"


@pytest.mark.parametrize(
    "body",
    [
        'node["amenity"="hospital"](30.0,120.0,31.0,121.0);',
        'way["landuse"="military"](30,120,30.5,120.5);node["military"](30,120,30.5,120.5);',
        'relation["building"]["type"="multipolygon"](30,120,30.2,120.2);',
        'node["amenity"~"bank|atm"](30,120,30.2,120.2);',
    ],
)
def test_validate_overpass_accepts_tagged_bbox_queries(body: str):
    assert _validate_overpass_query(query(body)) is None


@pytest.mark.parametrize(
    ("raw", "reason"),
    [
        ("node[amenity=hospital];out;", "格式"),
        (query('node["amenity"="hospital"];'), "selector"),
        (query("node(30,120,31,121);"), "selector"),
        (query('node["amenity"="hospital"](-91,120,31,121);'), "bbox"),
        (query('node["amenity"="hospital"](31,120,30,121);'), "bbox"),
        (query('node["amenity"="hospital"](20,100,30,120);'), "范围"),
        (query('node[around:500](30,120,31,121);'), "selector"),
        (query('area["name"="London"]->.a;'), "selector"),
        (query('node["amenity"="hospital"](30,120,31,121);>;'), "selector"),
        (query('node["amenity"="hospital"](30,120,31,121);', timeout=90), "timeout"),
    ],
)
def test_validate_overpass_rejects_expensive_or_unbounded_queries(raw: str, reason: str):
    error = _validate_overpass_query(raw)
    assert error is not None
    assert reason in error


def test_validate_overpass_limits_selector_count():
    body = "".join(
        'node["amenity"="hospital"](30,120,30.1,120.1);' for _ in range(13)
    )
    assert "数量" in (_validate_overpass_query(query(body)) or "")


def test_validate_overpass_limits_query_length():
    raw = query('node["name"="' + "x" * 4100 + '"](30,120,30.1,120.1);')
    assert "过长" in (_validate_overpass_query(raw) or "")
