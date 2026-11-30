"""顶栏警铃的信源权重与打分。"""

from __future__ import annotations

from app.services import alert_priority as ap

NOW = 1_800_000_000.0


def item(source, title="x", category="news", severity=None, age_h=1.0, **kw):
    return {"source": source, "title": title, "category": category, "severity": severity,
            "time_ts": NOW - age_h * 3600, **kw}


def test_every_feed_source_has_a_tier():
    from app.services.macro_live_feed import _FETCHERS
    for key in _FETCHERS:
        assert key in ap.SOURCE_TIERS, key


def test_gdacs_red_and_big_quake_are_critical():
    assert ap.score_item(item("gdacs", category="disaster", severity="Red"), NOW)["level"] == "critical"
    assert ap.score_item(item("usgs", category="quake", severity="M7.2"), NOW)["level"] == "critical"
    assert ap.score_item(item("usgs", category="quake", severity="M4.6"), NOW)["level"] in ("low", "medium")


def test_plain_gdelt_news_is_low_but_breaking_keywords_raise_it():
    plain = ap.score_item(item("gdelt", title="Markets close higher"), NOW)
    hot = ap.score_item(item("gdelt", title="Breaking: missile attack hits port"), NOW)
    assert plain["level"] == "low"
    assert hot["priority"] > plain["priority"]
    assert any("突发关键词" in r for r in hot["reasons"])
    # 关键词加分有上限，标题党堆关键词也顶不到 critical
    spam = ap.score_item(item("gdelt", title="breaking urgent explosion attack missile coup killed crash"), NOW)
    assert spam["level"] != "critical"


def test_recency_decay_and_reasons():
    fresh = ap.score_item(item("who", category="health", age_h=1), NOW)
    old = ap.score_item(item("who", category="health", age_h=200), NOW)
    assert old["priority"] < fresh["priority"]
    assert any("时效衰减" in r for r in old["reasons"])
    assert fresh["reasons"][0].startswith("A 级信源")


def test_rank_filters_by_level_and_sorts():
    rows = [item("gdelt", title="Local fair opens"), item("gdacs", category="disaster", severity="Red"),
            item("nws", category="weather", severity="Severe", urgency="Immediate")]
    ranked = ap.rank_alerts(rows, min_level="high", now=NOW)
    assert [r["source"] for r in ranked] == ["gdacs", "nws"]
    assert all(r["level"] in ("critical", "high") for r in ranked)


def test_nws_items_shape():
    fc = {"features": [{"properties": {"id": "a1", "headline": "Tornado Warning issued", "severity": "Extreme",
                                         "urgency": "Immediate", "sent": "2026-11-26T10:00:00Z", "areaDesc": "X County"},
                        "geometry": {"type": "Polygon", "coordinates": [[[-90, 30], [-89, 30], [-89, 31], [-90, 30]]]}}]}
    rows = ap.nws_items(fc)
    assert rows[0]["source"] == "nws" and rows[0]["lat"] is not None
    assert ap.score_item(rows[0], rows[0]["time_ts"])["level"] == "critical"


def test_alerts_route_merges_nws_and_filters(monkeypatch):
    import asyncio

    from httpx import ASGITransport, AsyncClient

    from app.api.v1 import osint
    from app.main import app
    from app.services import macro_live_feed
    from app.services import news as news_service

    async def fake_feed(**_kw):
        return {"generated_at": NOW, "items": [item("gdacs", category="disaster", severity="Red", age_h=0),
                                                item("gdelt", title="Local fair opens", age_h=0)],
                "sources": [{"id": "gdacs", "status": "ok", "count": 1}]}

    async def fake_nws():
        return {"features": []}

    async def fake_news_items(**_kw):
        return []

    monkeypatch.setattr(macro_live_feed, "feed", fake_feed)
    monkeypatch.setattr(osint, "weather_alerts", fake_nws)
    monkeypatch.setattr(news_service, "alert_items", fake_news_items)

    async def go():
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://t") as c:
            return await c.get("/api/v1/macro/live/alerts")

    r = asyncio.run(go())
    assert r.status_code == 200
    body = r.json()
    assert [i["source"] for i in body["items"]] == ["gdacs"]
    assert any(s["id"] == "nws" for s in body["sources"])
    assert any(t["id"] == "gdelt" and t["tier"] == "C" for t in body["tiers"])


def test_kinds_for_colour_and_sound():
    assert ap.score_item(item("gdelt", title="Airstrike kills dozens in city"), NOW)["kind"] == "conflict"
    assert ap.score_item(item("unnews", title="Famine looms as refugees flee"), NOW)["kind"] == "humanitarian"
    assert ap.score_item(item("gdelt", title="Tsunami warning after quake"), NOW)["kind"] == "disaster"
    assert ap.score_item(item("gdelt", title="Breaking: blast at station"), NOW)["kind"] == "breaking"
    assert ap.score_item(item("nws", category="weather", severity="Severe"), NOW)["kind"] == "weather"
    from datetime import datetime, timezone
    today = datetime.fromtimestamp(NOW, timezone.utc).date().isoformat()
    rows = ap.acled_items([{"id": 1, "date": today, "type": "Battles", "sub_type": "Armed clash",
                            "country": "X", "location": "Y", "fatalities": 60, "lat": 1, "lon": 2}])
    scored = ap.score_item(rows[0], rows[0]["time_ts"])
    assert scored["kind"] == "conflict" and scored["level"] == "critical"
    rw = ap.reliefweb_items([{"id": 5, "name": "Country: Complex Emergency", "status": "alert",
                              "types": ["Complex Emergency"], "date": "2026-11-26T00:00:00+00:00", "lat": 1, "lon": 2}])
    assert ap.score_item(rw[0], NOW)["kind"] == "humanitarian"


def test_real_world_headlines_reach_high():
    """实测中被低估的标题：有冲突/伤亡/爆炸的主流媒体新闻应达到高优先级。"""
    for title in ("Ukraine drone attack kills five in Russian-occupied Zaporizhia",
                  "Israeli attacks on Gaza kill senior education official, seven other people",
                  "At least 13 dead in Indonesia gold mine flood as rescue efforts intensify"):
        s = ap.score_item(item("aljazeera", title=title, age_h=1), NOW)
        assert s["level"] in ("high", "critical"), (title, s["priority"], s["reasons"])
    assert ap.score_item(item("aljazeera", title="Drone attack kills five", age_h=1), NOW)["kind"] == "conflict"
    # 卫生通报以天计衰减：两天前的 WHO 通报不应被压到低优先级
    assert ap.score_item(item("who", category="health", age_h=48), NOW)["level"] == "high"


def test_news_corroboration_lifts_multi_outlet_stories_to_high():
    title = "24 dead after school bus plunges off mountain road"
    single = ap.score_item(item("news_t2", title=title, cluster_size=1), NOW)
    three = ap.score_item(item("news_t2", title=title, cluster_size=3), NOW)
    many = ap.score_item(item("news_t2", title=title, cluster_size=12), NOW)
    assert single["level"] == "medium"                       # 单家媒体进不了警铃（门槛 high）
    assert three["level"] in ("high", "critical")
    assert three["priority"] - single["priority"] == 2 * ap.CORROBORATION_PER_OUTLET
    assert many["priority"] - single["priority"] == ap.CORROBORATION_CAP   # 封顶
    assert any("多源佐证 3 家" in r for r in three["reasons"])
