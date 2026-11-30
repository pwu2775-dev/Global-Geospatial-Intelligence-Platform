"""新闻 MCP 供给面测试：/news/headlines 的过滤与排序、/news/mcp-sources 与 /news/story。

全部用 monkeypatch 替换服务层（aggregate / catalog_sources / last_health），不联网。
硬性口径：任何 MCP 新闻接口都不得返回 summary / description / content。
"""

from __future__ import annotations

from httpx import ASGITransport, AsyncClient

from app.api.v1.mcp_catalog import LAYERS
from app.main import app
from app.services import news as news_service

FORBIDDEN = {"summary", "description", "content"}


class _FakeCatalog:
    def __init__(self, sources: list[dict]):
        self._sources = sources

    def __call__(self) -> list[dict]:
        return list(self._sources)


def _source(sid: str, *, group: str = "general", lang: str = "en",
            tier: int = 2, enabled_default: bool = True) -> dict:
    return {
        "id": sid, "name": sid.upper(), "group": group, "lang": lang, "tier": tier,
        "state_affiliated": False, "category": "politics", "region": "global",
        "enabled_default": enabled_default,
    }


def _item(sid: str, *, tier: int = 2, ts: float = 1000.0, title: str | None = None,
          cluster_id: str | None = None, cluster_size: int = 1, url: str | None = None) -> dict:
    cid = cluster_id if cluster_id is not None else f"{sid}-cluster"
    return {
        "id": f"news:{sid}:{ts}", "source_id": sid, "source_name": sid.upper(),
        "tier": tier, "state_affiliated": False, "category": "politics",
        "region": "global", "lang": "en", "group": "general",
        "title": title or f"{sid} headline {ts}",
        "url": url or f"https://{sid}.example/{ts}",
        "summary": "敏感摘要，绝不应出现在 MCP 供给面",
        "time": "2026-11-30T00:00:00Z", "time_ts": ts,
        "countries": [], "cluster_size": cluster_size,
        "cluster_best_tier": tier, "cluster_id": cid,
    }


def _install(monkeypatch, items: list[dict], sources: list[dict],
             health: dict[str, dict] | None = None) -> None:
    async def fake_aggregate(**_kwargs):
        return {
            "generated_at": 1.0, "window_hours": 24, "items": list(items),
            "total": len(items), "sources": [], "note_id": "newsNote",
        }

    monkeypatch.setattr(news_service, "aggregate", fake_aggregate)
    monkeypatch.setattr(news_service, "catalog_sources", _FakeCatalog(sources))
    hits = health or {}
    monkeypatch.setattr(news_service, "last_health", lambda sid: hits.get(sid))


async def _get(path: str, **params):
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://t") as c:
        return await c.get(path, params=params)


# ── /news/headlines ────────────────────────────────────────────────────────────

async def test_headlines_source_filter(monkeypatch):
    items = [_item("a", ts=10.0), _item("b", ts=20.0)]
    _install(monkeypatch, items, [_source("a"), _source("b")])
    r = await _get("/api/v1/news/headlines", source="a", hours=24)
    assert r.status_code == 200
    body = r.json()
    assert {it["source_id"] for it in body["items"]} == {"a"}
    assert body["note_id"] == "newsHeadlinesNote"


async def test_headlines_unknown_source_is_400(monkeypatch):
    _install(monkeypatch, [_item("a")], [_source("a")])
    r = await _get("/api/v1/news/headlines", source="nope", hours=24)
    assert r.status_code == 400


async def test_headlines_source_limit_20(monkeypatch):
    sources = [_source(f"s{i}") for i in range(21)]
    _install(monkeypatch, [], sources)
    r = await _get("/api/v1/news/headlines", source=",".join(s["id"] for s in sources), hours=24)
    assert r.status_code == 400


async def test_headlines_invalid_sort_is_400(monkeypatch):
    _install(monkeypatch, [_item("a")], [_source("a")])
    r = await _get("/api/v1/news/headlines", sort="bogus", hours=24)
    assert r.status_code == 400


async def test_headlines_sort_corroboration_order(monkeypatch):
    items = [
        _item("a", ts=10.0, cluster_size=1),
        _item("b", ts=20.0, cluster_size=3),
        _item("c", ts=30.0, cluster_size=3),
        _item("d", ts=40.0, cluster_size=2),
    ]
    _install(monkeypatch, items, [_source("a"), _source("b"), _source("c"), _source("d")])
    r = await _get("/api/v1/news/headlines", sort="corroboration", hours=24, limit=50)
    assert r.status_code == 200
    order = [(it["cluster_size"], it["time_ts"]) for it in r.json()["items"]]
    # cluster_size 降序；同 size 内 time_ts 降序
    assert order == [(3, 30.0), (3, 20.0), (2, 40.0), (1, 10.0)]


async def test_headlines_dedupe_stories_one_per_cluster(monkeypatch):
    items = [
        _item("a", tier=2, ts=10.0, cluster_id="c1"),
        _item("b", tier=1, ts=20.0, cluster_id="c1"),   # 同 cluster，tier 更小 → 保留
        _item("c", tier=1, ts=30.0, cluster_id="c1"),   # 同 tier，time 更大 → 保留
        _item("d", tier=3, ts=40.0, cluster_id="c2"),
    ]
    _install(monkeypatch, items, [_source(s) for s in ("a", "b", "c", "d")])
    r = await _get("/api/v1/news/headlines", dedupe_stories="true", hours=24, limit=50)
    assert r.status_code == 200
    rows = r.json()["items"]
    by_cluster = {}
    for it in rows:
        by_cluster.setdefault(it["cluster_id"], []).append(it)
    assert all(len(v) == 1 for v in by_cluster.values())
    c1 = by_cluster["c1"][0]
    assert c1["source_id"] == "c"          # tier 1 且时间最大
    assert c1["tier"] == 1


async def test_headlines_returns_cluster_id_and_hides_summary(monkeypatch):
    _install(monkeypatch, [_item("a", cluster_id="news:abc")], [_source("a")])
    r = await _get("/api/v1/news/headlines", hours=24)
    assert r.status_code == 200
    items = r.json()["items"]
    assert items and items[0]["cluster_id"] == "news:abc"
    for it in items:
        assert FORBIDDEN.isdisjoint(it), it
        assert {"title", "url", "source_id", "source_name", "tier", "time_ts"} <= set(it)


# ── /news/mcp-sources ──────────────────────────────────────────────────────────

async def test_mcp_sources_field_whitelist(monkeypatch):
    _install(monkeypatch, [], [_source("a")])
    r = await _get("/api/v1/news/mcp-sources")
    assert r.status_code == 200
    first = r.json()["sources"][0]
    assert set(first) == {
        "id", "name", "group", "tier", "state_affiliated", "lang", "category",
        "region", "enabled_default", "status", "last_ok_at",
    }
    for banned in ("url", "terms_note", "homepage", "name_zh", "verified_at"):
        assert banned not in first


async def test_mcp_sources_status_and_last_ok_at(monkeypatch):
    health = {
        "ok": {"status": "ok", "count": 12, "ts": 1_700_000_000.0},
        "bad": {"status": "failed", "count": 0, "ts": 1_700_000_100.0},
    }
    _install(monkeypatch, [], [_source("ok"), _source("bad"), _source("none")], health)
    r = await _get("/api/v1/news/mcp-sources")
    rows = {s["id"]: s for s in r.json()["sources"]}
    assert rows["ok"]["status"] == "ok"
    assert rows["ok"]["last_ok_at"] == "2023-11-14T22:13:20Z"
    assert rows["bad"]["status"] == "failed"
    assert rows["bad"]["last_ok_at"] is None
    assert rows["none"]["status"] == "unknown"
    assert rows["none"]["last_ok_at"] is None


async def test_mcp_sources_group_and_lang_filter(monkeypatch):
    sources = [
        _source("a", group="general", lang="en"),
        _source("b", group="chinese", lang="zh"),
        _source("c", group="chinese", lang="en"),
    ]
    _install(monkeypatch, [], sources)
    r = await _get("/api/v1/news/mcp-sources", group="chinese")
    assert {s["id"] for s in r.json()["sources"]} == {"b", "c"}
    r = await _get("/api/v1/news/mcp-sources", group="chinese", lang="en")
    assert {s["id"] for s in r.json()["sources"]} == {"c"}


# ── /news/story ────────────────────────────────────────────────────────────────

async def test_story_returns_matching_cluster_time_ascending(monkeypatch):
    items = [
        _item("a", ts=30.0, cluster_id="news:story"),
        _item("b", ts=10.0, cluster_id="news:story"),
        _item("z", ts=20.0, cluster_id="news:other"),
    ]
    _install(monkeypatch, items, [_source("a"), _source("b"), _source("z")])
    r = await _get("/api/v1/news/story", cluster_id="news:story", hours=72)
    assert r.status_code == 200
    body = r.json()
    # 只允许的字段，且按时间升序（b 早于 a）
    assert [it["source_id"] for it in body["items"]] == ["b", "a"]
    for it in body["items"]:
        assert set(it) == {"id", "source_id", "source_name", "tier", "state_affiliated",
                           "lang", "title", "url", "time"}
        assert FORBIDDEN.isdisjoint(it), it


async def test_story_invalid_cluster_id_is_400(monkeypatch):
    _install(monkeypatch, [], [_source("a")])
    for bad in ("has space", "a/b", "x" * 65):
        r = await _get("/api/v1/news/story", cluster_id=bad)
        assert r.status_code == 400, bad


async def test_story_not_found_returns_empty_note(monkeypatch):
    _install(monkeypatch, [_item("a", cluster_id="news:other")], [_source("a")])
    r = await _get("/api/v1/news/story", cluster_id="news:missing")
    assert r.status_code == 200
    body = r.json()
    assert body == {"cluster_id": "news:missing", "items": [], "note_id": "newsStoryNotFound"}


# ── 目录 ──────────────────────────────────────────────────────────────────────

def test_catalog_registers_news_mcp_layers():
    layers = {layer.id: layer for layer in LAYERS}
    expected = {
        "news.sources": "/news/mcp-sources",
        "news.story": "/news/story",
        "news.by_country": "/news/by-country",
    }
    for layer_id, endpoint in expected.items():
        assert layer_id in layers, layer_id
        layer = layers[layer_id]
        assert layer.endpoint == endpoint
        assert layer.tool == "ggip_get_stats"
        assert layer.domain == "news"
        assert "含外部不可信文本" in layer.notes

    story = layers["news.story"]
    cluster_param = next(p for p in story.params if p.name == "cluster_id")
    assert cluster_param.required is True

    headlines = layers["news.headlines"]
    names = {p.name for p in headlines.params}
    assert {"source", "groups", "sort", "dedupe_stories"} <= names
    sort_param = next(p for p in headlines.params if p.name == "sort")
    assert sort_param.enum == ("time", "corroboration")
