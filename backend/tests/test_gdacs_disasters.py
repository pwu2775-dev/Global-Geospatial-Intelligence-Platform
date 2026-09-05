"""GDACS 全球灾害警报：/osint/disasters 路由。

GDACS 已下线旧版 geteventlist/MAP（不带 eventtype 参数直接 400 "Eventtype is
required."），实测确认 geteventlist/SEARCH 返回结构一致且无需额外参数——这条
测试锁定住新 URL，防止日后不小心改回旧的、已经打不通的端点。
"""

from __future__ import annotations

from app.api.v1 import osint


async def test_disasters_route_uses_search_endpoint_not_deprecated_map(monkeypatch):
    seen = {}

    async def fake_cached_get(key, url, ttl):
        seen["key"], seen["url"], seen["ttl"] = key, url, ttl
        return {"type": "FeatureCollection", "features": []}

    monkeypatch.setattr(osint, "_cached_get", fake_cached_get)

    result = await osint.disasters()

    assert seen["url"] == "https://www.gdacs.org/gdacsapi/api/events/geteventlist/SEARCH"
    assert "MAP" not in seen["url"]
    assert result == {"type": "FeatureCollection", "features": []}
