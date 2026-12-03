from datetime import datetime, timezone

import pytest

from app.api.v1 import macro_risks as api
from app.services import macro, macro_risks as service

NOW = datetime(2026, 10, 13, 12, tzinfo=timezone.utc)


@pytest.fixture(autouse=True)
def clean(monkeypatch):
    service.clear_cache()
    monkeypatch.setattr(service.key_store, "is_configured", lambda source: False)

    async def no_boundaries():
        return []

    monkeypatch.setattr(service, "_boundaries", no_boundaries)


async def test_independent_failure_unknown_not_zero_and_news_not_battles(monkeypatch):
    async def load(source, days):
        if source == "acled":
            return {"enabled": False, "events": [], "note": "not configured"}
        if source == "who":
            raise TimeoutError()
        if source == "gdelt":
            return {"features": [{"geometry": {"type": "Point", "coordinates": [0, 0]},
                                      "properties": {"name": "News of protest"}}]}
        return {"features": []}

    monkeypatch.setattr(service, "_load_source", load)
    data = await service.snapshot("WLD", 7, now=NOW)
    sources = {s["id"]: s for s in data["sources"]}
    categories = {s["id"]: s for s in data["categories"]}
    assert sources["acled"]["status"] == "unconfigured"
    assert sources["who"]["count"] is None
    assert sources["gdacs"]["count"] == 0
    assert categories["war"]["count"] is None
    assert categories["war"]["label_id"] == "risk.category.war"
    assert sources["gdacs"]["period_id"] == "risk.period.gdacs"
    assert sources["who"]["limitations_ids"] == ["risk.period.who", "risk.sourceUnavailable"]
    assert data["analysis"]["note_id"] == "risk.note"
    assert len(data["analysis"]["limitations_ids"]) == len(data["analysis"]["limitations"])
    assert categories["disease"]["count"] is None
    assert data["events"][0]["sourceKind"] == "news"
    assert data["events"][0]["eventDate"] is None
    assert all(b["war"] is None for b in data["analysis"]["timeBins"])


async def test_date_window_explicit_countries_and_unknown_context(monkeypatch):
    monkeypatch.setitem(macro.COUNTRY_MAP, "CHN", {"code": "CHN", "official_name": "China", "iso2": "CN"})
    async def load(source, days):
        if source == "who":
            return {"outbreaks": [
                {"id": "current", "title": "China outbreak", "countries": ["China"], "date": "2026-10-13", "lat": 35, "lon": 104},
                {"id": "old", "title": "Old", "countries": ["China"], "date": "2026-09-01"},
                {"id": "foreign", "title": "US", "countries": ["USA"], "date": "2026-10-13"},
                {"id": "unknown", "title": "Unresolved", "date": "2026-10-12"}]}
        return {"features": []} if source != "acled" else {"enabled": False}

    monkeypatch.setattr(service, "_load_source", load)
    data = await service.snapshot("CHN", 7, now=NOW)
    current = next(e for e in data["events"] if e["id"] == "who:current")
    assert current["scope"] == "country"
    assert current["confidence"] == "country-title"
    assert next(s for s in data["sources"] if s["id"] == "who")["count"] == 1
    assert "who:old" not in [e["id"] for e in data["events"]]
    assert "who:foreign" not in [e["id"] for e in data["events"]]
    unknown = next(e for e in data["events"] if e["id"] == "who:unknown")
    assert unknown["scope"] == "global-context"
    assert unknown["confidence"] == "unknown"


def test_boundary_filter_is_polygon_not_capital_radius():
    polygon = {"properties": {"ISO_A3": "CHN"}, "geometry": {"type": "Polygon",
               "coordinates": [[[100, 20], [110, 20], [110, 30], [100, 30], [100, 20]]]}}
    rows = service._normalise("usgs", {"features": [
        {"id": "inside", "geometry": {"type": "Point", "coordinates": [105, 25]}, "properties": {}},
        {"id": "outside", "geometry": {"type": "Point", "coordinates": [104, 35]}, "properties": {}}]})
    assert service._scope(rows[0], "CHN", [polygon]) is True
    assert rows[0]["confidence"] == "boundary"
    assert service._scope(rows[1], "CHN", [polygon]) is False


async def test_country_without_boundaries_never_claims_local_zero(monkeypatch):
    async def load(source, days):
        if source == "usgs":
            return {"features": [{"id": "q", "geometry": {"type": "Point", "coordinates": [105, 25]},
                     "properties": {"time": int(NOW.timestamp() * 1000), "mag": 4.2}}]}
        return {"enabled": False} if source == "acled" else {"features": [], "outbreaks": []}

    monkeypatch.setattr(service, "_load_source", load)
    data = await service.snapshot("CHN", 1, now=NOW)
    event = next(e for e in data["events"] if e["source"] == "usgs")
    assert event["scope"] == "global-context"
    assert next(s for s in data["sources"] if s["id"] == "usgs")["count"] is None


async def test_invalid_window_does_not_invoke_providers():
    from fastapi import HTTPException
    with pytest.raises(HTTPException) as exc:
        await api.risks(country="WLD", days=2)
    assert exc.value.status_code == 422


@pytest.mark.parametrize("payload", [{}, {"features": "bad"}, {"outbreaks": "bad"}, {"events": "bad"}])
async def test_malformed_collections_are_unknown_not_empty(monkeypatch, payload):
    async def load(source, days):
        return payload

    monkeypatch.setattr(service, "_load_source", load)
    data = await service.snapshot("WLD", 7, now=NOW)
    assert all(s["status"] == "unavailable" and s["count"] is None for s in data["sources"])
    assert all(c["count"] is None for c in data["categories"])


async def test_same_source_duplicate_ids_choose_latest_once(monkeypatch):
    async def load(source, days):
        if source == "who":
            return {"outbreaks": [{"id": "don", "title": "Old revision", "date": "2026-10-10"},
                                   {"id": "don", "title": "Latest revision", "date": "2026-10-12"}]}
        if source == "gdacs":
            return {"features": [{"properties": {"eventid": 42, "name": "Alert", "fromdate": date}}
                                 for date in ("2026-10-11", "2026-10-12", "2026-10-12")]}
        return {"enabled": False} if source == "acled" else {"features": []}

    monkeypatch.setattr(service, "_load_source", load)
    data = await service.snapshot("WLD", 7, now=NOW)
    assert len(data["events"]) == 2
    assert all(e["eventDate"].startswith("2026-10-12") for e in data["events"])
    assert next(e for e in data["events"] if e["source"] == "who")["title"] == "Latest revision"
    assert next(s for s in data["sources"] if s["id"] == "gdacs")["count"] == 1
    reversed_rows = {"outbreaks": list(reversed((await load("who", 7))["outbreaks"]))}
    assert service._normalise("who", reversed_rows) == service._normalise("who", await load("who", 7))


async def test_stale_gdelt_excluded_from_current_snapshot(monkeypatch):
    async def load(source, days):
        if source == "gdelt":
            return {"features": [{"properties": {"name": "Old news"}}],
                    "meta": {"stale": True, "upstream_status": "request failed", "source_updated_at": 100}}
        if source == "acled":
            return {"enabled": False}
        return {"outbreaks": []} if source == "who" else {"features": []}

    monkeypatch.setattr(service, "_load_source", load)
    data = await service.snapshot("WLD", 7, now=NOW)
    news = next(s for s in data["sources"] if s["id"] == "gdelt")
    assert news["status"] == "unavailable" and news["count"] is None
    assert news["stale"] is True and news["sourceUpdatedAt"] == 100
    assert not any(e["source"] == "gdelt" for e in data["events"])


async def test_gdelt_fallback_preserves_cache_and_features(monkeypatch):
    import httpx
    from app.api.v1 import osint

    old = {"type": "FeatureCollection", "features": [{"properties": {"name": "Old"}}],
           "meta": {"source": "GDELT", "stale": False, "source_updated_at": 1}}
    monkeypatch.setattr(osint, "_cache", {"gdelt": (1, old)})

    class Client:
        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            pass

        async def get(self, url, **kwargs):
            return httpx.Response(429, text="limit", request=httpx.Request("GET", url))

    monkeypatch.setattr(osint.httpx, "AsyncClient", lambda **kwargs: Client())
    response = await osint.gdelt_news()
    assert response["features"] == old["features"]
    assert response["meta"]["stale"] is True
    assert old["meta"]["stale"] is False
    assert osint._cache["gdelt"][1] is old


async def test_gdelt_success_has_fresh_metadata_and_cached_reuse(monkeypatch):
    import httpx
    from app.api.v1 import osint

    monkeypatch.setattr(osint, "_cache", {})
    monkeypatch.setattr(osint, "_parse_gdelt_pointdata", lambda text: [{"properties": {"name": "New"}}])
    calls = []

    class Client:
        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            pass

        async def get(self, url, **kwargs):
            calls.append(url)
            return httpx.Response(200, text="valid CSV", request=httpx.Request("GET", url))

    monkeypatch.setattr(osint.httpx, "AsyncClient", lambda **kwargs: Client())
    fresh = await osint.gdelt_news()
    assert fresh["meta"]["stale"] is False
    assert fresh["meta"]["upstream_status"] == "ok"
    assert fresh["meta"]["cached_at"] == fresh["meta"]["source_updated_at"]
    assert await osint.gdelt_news() is fresh
    assert len(calls) == 1
