"""实时新闻服务测试（合成 RSS/Atom 夹具，不联网）。

钉住：RSS 2.0 / Atom / 缺字段解析、去重（URL 与标题）、跨源聚类阈值、国家匹配
（含 Georgia、Niger/Nigeria、Guinea 系列等易误判名字）、失败冷却、缓存有界、
XXE/实体膨胀防护、接口参数校验与信源目录契约。
"""

from __future__ import annotations

import asyncio
import time

import httpx
import pytest

from app.services import news as N


@pytest.fixture(autouse=True)
def _clear():
    N.reset_cache()
    yield
    N.reset_cache()


def _install(monkeypatch, handler):
    """把 MockTransport 注入 news 服务创建的所有 AsyncClient。"""
    real = httpx.AsyncClient
    transport = httpx.MockTransport(handler)

    def factory(*args, **kwargs):
        return real(*args, transport=transport, **kwargs)

    monkeypatch.setattr(N.httpx, "AsyncClient", factory)


# ── 解析 ───────────────────────────────────────────────────────────────────────

def test_parse_rss2_and_atom_and_missing_fields():
    rss = """<?xml version="1.0"?><rss version="2.0"><channel>
      <item><title>标题甲</title><link>https://e.org/a</link><pubDate>Mon, 30 Nov 2026 00:00:00 GMT</pubDate></item>
      <item><title>无日期</title><link>https://e.org/b</link></item>
      <item><title></title><link>https://e.org/c</link></item>
    </channel></rss>"""
    entries = N.parse_feed(rss)
    assert len(entries) == 3
    assert entries[0]["title"] == "标题甲"
    assert entries[1]["date"] == ""            # 缺日期 → 空，_epoch 得 None
    assert N._epoch(entries[1]["date"]) is None
    assert entries[2]["title"] == ""

    atom = """<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom">
      <entry><title>Atom 条目</title>
        <link rel="alternate" href="https://e.org/x"/>
        <updated>2026-11-30T01:02:03Z</updated>
        <summary> Atom 摘要 </summary></entry>
    </feed>"""
    entries = N.parse_feed(atom)
    assert len(entries) == 1
    assert entries[0]["link"] == "https://e.org/x"
    assert N._epoch(entries[0]["date"]) == 1796000523.0


def test_make_item_drops_empty_and_bad_url_and_caps_summary():
    src = {"id": "s1", "name": "源一", "tier": 2, "category": "politics",
           "region": "global", "lang": "en", "group": "general"}
    assert N._make_item(src, {"title": "", "link": "https://e.org/a"}) is None
    assert N._make_item(src, {"title": "t", "link": "javascript:alert(1)"}) is None
    long_desc = "<b>加粗</b> " + "长" * 500
    item = N._make_item(src, {"title": "标题", "link": "https://e.org/a",
                              "summary": long_desc, "date": "Mon, 30 Nov 2026 00:00:00 GMT"})
    assert item is not None
    assert "<b>" not in item["summary"] and "加粗" in item["summary"]
    assert len(item["summary"]) <= N.SUMMARY_MAX_CHARS
    assert item["id"].startswith("news:")
    assert item["time"] == "2026-11-30T00:00:00Z"


def test_google_news_title_suffix_removed():
    src_gn = {"id": "gn", "name": "GN", "tier": 1, "group": "google_news",
              "category": "politics", "region": "global", "lang": "en"}
    item = N._make_item(src_gn, {"title": "Headline of the day - Reuters",
                                 "link": "https://news.google.com/rss/articles/x"})
    assert item["title"] == "Headline of the day"
    src_normal = {**src_gn, "group": "general"}
    item2 = N._make_item(src_normal, {"title": "Headline of the day - Reuters",
                                      "link": "https://e.org/a"})
    assert item2["title"] == "Headline of the day - Reuters"   # 非聚合源不去后缀


def test_parse_rejects_xxe_and_entity_expansion():
    xxe = """<?xml version="1.0"?><!DOCTYPE rss [<!ENTITY xxe SYSTEM "file:///etc/passwd">]>
    <rss version="2.0"><channel><item><title>&xxe;</title>
    <link>https://e.org/a</link></item></channel></rss>"""
    with pytest.raises(Exception):
        N.parse_feed(xxe)

    laughs = """<?xml version="1.0"?><!DOCTYPE rss [
      <!ENTITY a "AAAA"><!ENTITY b "&a;&a;&a;&a;&a;&a;&a;&a;&a;&a;">
      <!ENTITY c "&b;&b;&b;&b;&b;&b;&b;&b;&b;&b;">
      <!ENTITY d "&c;&c;&c;&c;&c;&c;&c;&c;&c;&c;">
    ]><rss version="2.0"><channel><item><title>&d;&d;&d;</title>
    <link>https://e.org/a</link></item></channel></rss>"""
    with pytest.raises(Exception):
        N.parse_feed(laughs)


# ── 去重 ───────────────────────────────────────────────────────────────────────

def test_normalize_url_strips_tracking_and_www():
    assert N.normalize_url("HTTPS://WWW.Example.com/path/?utm_source=x&id=1&fbclid=y") == \
        "https://example.com/path?id=1"
    assert N.normalize_url("https://example.com/a/") == "https://example.com/a"
    assert N.normalize_url("https://example.com/a#section") == "https://example.com/a"


def test_title_tokens_include_cjk_bigrams():
    toks = N.title_tokens("乌克兰边境局势紧张")
    assert "乌克" in toks and "克兰" in toks      # 中日韩按 2-gram 切
    toks2 = N.title_tokens("Russia border tensions")
    assert "russia" in toks2 and "tension" in toks2   # 粗略去复数
    assert N.jaccard(toks, toks2) == 0.0


def test_cluster_threshold_constant_and_cluster_size():
    assert 0.4 <= N.CLUSTER_JACCARD <= 0.8  # 阈值是有意选择，防误改
    src_a = {"id": "a", "name": "A", "tier": 1, "category": "politics", "region": "global",
             "lang": "en", "group": "general"}
    src_b = {**src_a, "id": "b", "tier": 2}
    items = [
        N._make_item(src_a, {"title": "Russia launches missile attack on Kyiv",
                             "link": "https://a.org/1", "date": "Mon, 30 Nov 2026 00:00:00 GMT"}),
        N._make_item(src_b, {"title": "Russia launches missile attack on Kyiv suburbs",
                             "link": "https://b.org/1", "date": "Mon, 30 Nov 2026 00:05:00 GMT"}),
        N._make_item(src_a, {"title": "Totally different story about whales",
                             "link": "https://a.org/2", "date": "Mon, 30 Nov 2026 00:06:00 GMT"}),
    ]
    N.cluster_items(items)
    sizes = {it["url"]: it["cluster_size"] for it in items}
    assert sizes["https://a.org/1"] == 2 and sizes["https://b.org/1"] == 2  # 相近标题聚到一起
    assert items[2]["cluster_size"] == 1                 # 无关标题不聚类
    assert items[0]["cluster_best_tier"] == 1            # 聚类记录最高可信等级


def test_cluster_cjk_titles_across_sources():
    src_a = {"id": "a", "name": "A", "tier": 2, "category": "politics", "region": "global",
             "lang": "zh", "group": "chinese"}
    items = [
        N._make_item(src_a, {"title": "联合国安理会召开紧急会议讨论加沙局势",
                             "link": "https://a.org/1", "date": "Mon, 30 Nov 2026 00:00:00 GMT"}),
        N._make_item(src_a, {"title": "联合国安理会就加沙局势召开紧急会议",
                             "link": "https://a.org/2", "date": "Mon, 30 Nov 2026 00:02:00 GMT"}),
    ]
    N.cluster_items(items)
    assert all(it["cluster_size"] == 1 for it in items) or all(it["cluster_size"] == 2 for it in items)
    # 两个标题 2-gram 重叠度应触发或接近阈值——至少不应崩溃
    assert N.jaccard(N.title_tokens(items[0]["title"]), N.title_tokens(items[1]["title"])) > 0.3


# ── 国家匹配 ───────────────────────────────────────────────────────────────────

def test_country_matching_zh_ja_and_capitals():
    from app.services import news_countries as C

    assert C.match_countries("俄罗斯在乌克兰边境集结部队") == ["RU", "UA"]
    assert C.match_countries("ウクライナ大統領が日本を訪問") == ["JP", "UA"]  # 输出按目录顺序
    assert C.match_countries("Seoul officials met Beijing envoys") == ["CN", "KR"]
    assert C.match_countries("Washington imposed new sanctions on Tehran") == ["US", "IR"]


def test_country_easy_confusions():
    from app.services import news_countries as C

    assert C.match_countries("Niger reports border clashes") == ["NE"]
    assert C.match_countries("Nigeria announces election results") == ["NG"]
    assert C.match_countries("Nigerian troops in Niger border area") == ["NE", "NG"]  # 目录顺序 NE 在前
    assert C.match_countries("Papua New Guinea quake") == ["PG"]
    assert C.match_countries("Guinea-Bissau coup attempt") == ["GW"]
    assert C.match_countries("Equatorial Guinea oil output") == ["GQ"]
    assert C.match_countries("Guinea manganese exports") == ["GN"]
    assert C.match_countries("Georgia parliamentary vote") == ["GE"]


def test_multiple_countries_all_recorded():
    from app.services import news_countries as C

    hits = C.match_countries("France and Germany agreed with Poland; Turkey objected")
    assert set(hits) >= {"FR", "DE", "PL", "TR"}


def test_representative_point_and_iso3():
    from app.services import news_countries as C

    lat, lon = C.representative_point("JP")
    assert 30 < lat < 46 and 129 < lon < 146
    assert C.iso3_of("DE") == "DEU"


def test_by_country_features_shape():
    items = [
        {"countries": ["UA"], "tier": 1, "time_ts": 1000.0, "source_id": "a"},
        {"countries": ["UA"], "tier": 2, "time_ts": 2000.0, "source_id": "b"},
        {"countries": ["RU", "UA"], "tier": 1, "time_ts": 3000.0, "source_id": "a"},
    ]
    feats = N.by_country_features(items)
    ua = next(f for f in feats if f["properties"]["iso2"] == "UA")
    assert ua["properties"]["count"] == 3
    assert ua["properties"]["best_tier"] == 1
    assert ua["properties"]["source_count"] == 2
    assert ua["geometry"]["type"] == "Point"
    lon, lat = ua["geometry"]["coordinates"]
    assert -180 <= lon <= 180 and -90 <= lat <= 90


# ── 抓取：条件请求、失败冷却 ─────────────────────────────────────────────────────

SRC = {"id": "t1", "name": "测试源", "url": "https://up.example/rss.xml", "tier": 2,
       "category": "politics", "region": "global", "lang": "en", "group": "general",
       "state_affiliated": False}

RSS_OK = """<?xml version="1.0"?><rss version="2.0"><channel>
  <item><title>Item one</title><link>https://up.example/1</link>
  <pubDate>Mon, 30 Nov 2026 00:00:00 GMT</pubDate></item>
</channel></rss>"""


def test_conditional_requests_send_etag_and_handle_304(monkeypatch):
    calls: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(request)
        if request.headers.get("If-None-Match") == '"v1"':
            return httpx.Response(304)
        return httpx.Response(200, text=RSS_OK, headers={"ETag": '"v1"'})

    _install(monkeypatch, handler)

    async def run():
        items, status = await N._guarded(SRC)
        assert status == "ok" and len(items) == 1
        assert N._cond_cache.get(SRC["id"]) == {"etag": '"v1"', "last_modified": None}
        N._item_cache.pop(SRC["id"], None)          # 清掉新鲜缓存，强制真正再抓（304 场景）
        items2, status2 = await N._guarded(SRC)
        assert status2 == "ok" and len(items2) == 1  # 304 → 沿用最近一次成功结果
        assert calls[1].headers.get("If-None-Match") == '"v1"'

    asyncio.run(run())


def test_response_size_limit_marks_source_failed(monkeypatch):
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, content=b"x" * (N.MAX_RESPONSE_BYTES + 1))

    _install(monkeypatch, handler)

    async def run():
        # 与 macro_live_feed 相同的语义：单源异常向聚合层传播（gather return_exceptions 吸收），
        # 健康状态与失败冷却由 _settle 记录
        with pytest.raises(ValueError):
            await N._guarded(SRC)
        assert N.last_health(SRC["id"])["status"] == "failed"

    asyncio.run(run())


def test_failed_source_cooldowns(monkeypatch):
    calls = {"n": 0}

    def handler(request: httpx.Request) -> httpx.Response:
        calls["n"] += 1
        return httpx.Response(503)

    _install(monkeypatch, handler)

    async def run():
        with pytest.raises(ValueError):
            await N._guarded(SRC)                    # 503 → 源异常上抛
        assert calls["n"] == 1
        assert N.last_health(SRC["id"])["status"] == "failed"
        # 冷却期内第二次调用不再发请求，直接回退最近一次成功（无 → 空 failed）
        items2, status2 = await N._guarded(SRC)
        assert status2 == "failed" and items2 == []
        assert calls["n"] == 1
        # 冷却过期后重试
        N._failed_at[SRC["id"]] = time.time() - N.FAIL_COOLDOWN_S - 1
        with pytest.raises(ValueError):
            await N._guarded(SRC)
        assert calls["n"] == 2

    asyncio.run(run())


def test_cached_result_within_ttl_skips_fetch(monkeypatch):
    calls = {"n": 0}

    def handler(request: httpx.Request) -> httpx.Response:
        calls["n"] += 1
        return httpx.Response(200, text=RSS_OK)

    _install(monkeypatch, handler)

    async def run():
        await N._guarded(SRC)
        assert calls["n"] == 1
        items, status = await N._guarded(SRC)     # TTL 内直接命中缓存
        assert status == "ok" and len(items) == 1
        assert calls["n"] == 1

    asyncio.run(run())


def test_caches_are_bounded():
    assert N._item_cache._cap == 256 and N._cond_cache._cap == 512 and N._health._cap == 512
    for i in range(N._item_cache._cap + 20):
        N._item_cache[f"k{i}"] = (time.time(), [])
    for i in range(N._cond_cache._cap + 20):
        N._cond_cache[f"c{i}"] = {"etag": "e"}
    for i in range(N._health._cap + 20):
        N._health[f"h{i}"] = (time.time(), {"status": "ok", "count": 0, "ts": time.time()})
    assert len(N._item_cache) <= N._item_cache._cap
    assert len(N._cond_cache) <= N._cond_cache._cap
    assert len(N._health) <= N._health._cap


# ── 聚合管道 ───────────────────────────────────────────────────────────────────

def _fake_source(sid: str, tier: int, group: str = "general", lang: str = "en",
                 category: str = "politics", region: str = "global") -> dict:
    return {"id": sid, "name": sid.upper(), "url": f"https://{sid}.example/rss", "tier": tier,
            "category": category, "region": region, "lang": lang, "group": group,
            "state_affiliated": False, "enabled_default": True}


def _patch_guarded(monkeypatch, sources: list[dict], items_by_id: dict[str, list[dict]]):
    async def guarded(src: dict):
        return list(items_by_id.get(src["id"], [])), "ok" if src["id"] in items_by_id else "empty"

    monkeypatch.setattr(N, "_guarded", guarded)
    monkeypatch.setattr(N, "select_sources", lambda groups=None: list(sources))


async def test_aggregate_dedups_url_and_title_across_sources(monkeypatch):
    a = _fake_source("a", 1)
    b = _fake_source("b", 2)
    t = time.time()
    items = {
        "a": [
            {"id": "n:1", "source_id": "a", "source_name": "A", "tier": 1, "state_affiliated": False,
             "category": "politics", "region": "global", "lang": "en", "group": "general",
             "title": "Same headline one", "url": "https://a.org/x?utm=z",
             "summary": None, "time": None, "time_ts": t, "countries": [], "cluster_size": 1},
            {"id": "n:2", "source_id": "a", "source_name": "A", "tier": 1, "state_affiliated": False,
             "category": "politics", "region": "global", "lang": "en", "group": "general",
             "title": "Unique item from A", "url": "https://a.org/y",
             "summary": None, "time": None, "time_ts": t - 60, "countries": [], "cluster_size": 1},
        ],
        "b": [
            {"id": "n:3", "source_id": "b", "source_name": "B", "tier": 2, "state_affiliated": False,
             "category": "politics", "region": "global", "lang": "en", "group": "general",
             "title": "Same headline one", "url": "https://b.org/x",
             "summary": None, "time": None, "time_ts": t, "countries": [], "cluster_size": 1},
            {"id": "n:4", "source_id": "b", "source_name": "B", "tier": 2, "state_affiliated": False,
             "category": "politics", "region": "global", "lang": "en", "group": "general",
             "title": "same headline one", "url": "https://b.org/other",  # 标题相同不同链接
             "summary": None, "time": None, "time_ts": t - 30, "countries": [], "cluster_size": 1},
        ],
    }
    _patch_guarded(monkeypatch, [a, b], items)
    data = await N.aggregate(hours=24, limit=50)
    titles = [it["title"] for it in data["items"]]
    assert titles.count("Same headline one") == 1       # 跨源同标题只留一条
    assert data["total"] == 2
    statuses = {s["id"]: s for s in data["sources"]}
    assert statuses["a"]["status"] == "ok" and statuses["a"]["count"] == 2
    assert data["note_id"] == "newsNote"


async def test_aggregate_filters(monkeypatch):
    econ = _fake_source("e", 2, group="economy", category="economy")
    t = time.time()
    items = {
        "e": [
            {"id": "n:1", "source_id": "e", "source_name": "E", "tier": 2, "state_affiliated": False,
             "category": "economy", "region": "global", "lang": "en", "group": "economy",
             "title": "Oil prices surge as Saudi Arabia cuts output", "url": "https://e.org/1",
             "summary": "Energy", "time": None, "time_ts": t, "countries": [], "cluster_size": 1},
        ],
    }
    _patch_guarded(monkeypatch, [econ], items)
    r1 = await N.aggregate(categories="economy", hours=24)
    assert r1["total"] == 1
    r2 = await N.aggregate(categories="politics", hours=24)
    assert r2["total"] == 0
    r3 = await N.aggregate(country="SA", hours=24)
    assert r3["total"] == 1
    r4 = await N.aggregate(country="CN", hours=24)
    assert r4["total"] == 0
    r5 = await N.aggregate(q="oil", hours=24)
    assert r5["total"] == 1
    r6 = await N.aggregate(tier_max=1, hours=24)
    assert r6["total"] == 0                              # tier 2 > 1
    r7 = await N.aggregate(hours=1, limit=200)
    assert r7["window_hours"] == 1


async def test_aggregate_rejects_unknown_group_and_country(monkeypatch):
    with pytest.raises(ValueError):
        await N.aggregate(groups="not_a_group")
    with pytest.raises(ValueError):
        await N.aggregate(country="CHINA")
    with pytest.raises(ValueError):
        await N.aggregate(q="<script>")


async def test_alert_items_filters_tier_and_urgent_keywords(monkeypatch):
    t = time.time()

    def mk(sid, tier, title, url="https://x.org/1"):
        return {"id": f"n:{sid}", "source_id": sid, "source_name": sid.upper(), "tier": tier,
                "state_affiliated": False, "category": "politics", "region": "global",
                "lang": "en", "group": "general", "title": title, "url": url,
                "summary": "s", "time": None, "time_ts": t, "countries": [], "cluster_size": 1}

    items = {"wire": [mk("wire", 1, "Breaking: missile strikes hit port city"),
                      mk("wire", 1, "Parliament debates budget quietly")],
             "blog": [mk("blog", 3, "Breaking: missile strikes hit port city again")]}
    _patch_guarded(monkeypatch, [_fake_source("wire", 1), _fake_source("blog", 3)], items)
    rows = await N.alert_items(hours=6, limit=10)
    assert len(rows) == 1
    assert rows[0]["source"] == "news_t1"
    assert rows[0]["category"] == "news"
    assert rows[0]["source_name"] == "WIRE"
    assert rows[0]["id"].startswith("n:wire")


# ── 目录契约 ───────────────────────────────────────────────────────────────────

def test_news_sources_catalog_contract():
    data = N.load_catalog()
    sources = data["sources"]
    assert 80 <= len(sources) <= 130
    ids = [s["id"] for s in sources]
    assert len(ids) == len(set(ids))
    required = {"id", "name", "url", "homepage", "lang", "category", "region",
                "tier", "state_affiliated", "group", "terms_note_id", "terms_note",
                "enabled_default", "verified_at"}
    for s in sources:
        assert required <= set(s), f"缺字段: {s['id']}"
        assert s["url"].startswith("https://") or s["url"].startswith("http://")
        assert s["tier"] in (1, 2, 3, 4)
        assert s["category"] in ("politics", "economy", "conflict", "think_tank", "official")
        assert s["group"] in (data["_meta"]["groups"])
    # Google News 搜索组：条款说明 + 默认关闭是硬性要求
    gn = [s for s in sources if s["group"] == "google_news"]
    assert gn and all(not s["enabled_default"] for s in gn)
    assert all(s["terms_note_id"] == "rss-personal" for s in gn)


# ── 接口 ───────────────────────────────────────────────────────────────────────

async def test_api_news_param_validation():
    from httpx import ASGITransport, AsyncClient
    from app.main import app

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://t") as c:
        r = await c.get("/api/v1/news", params={"hours": 999})
        assert r.status_code == 422
        r = await c.get("/api/v1/news", params={"groups": "not_a_group"})
        assert r.status_code == 400
        r = await c.get("/api/v1/news", params={"country": "CHINA"})
        assert r.status_code == 400
        r = await c.get("/api/v1/news", params={"q": "<script>"})
        assert r.status_code == 400
        r = await c.get("/api/v1/news", params={"tier_max": 9})
        assert r.status_code == 422


async def test_api_sources_endpoint_shape():
    from httpx import ASGITransport, AsyncClient
    from app.main import app

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://t") as c:
        r = await c.get("/api/v1/news/sources")
        assert r.status_code == 200
        j = r.json()
        assert j["note_id"] == "newsSourcesNote"
        assert len(j["sources"]) >= 80
        first = j["sources"][0]
        assert "terms_note_id" in first and "terms_note" not in first  # 中文句子不出接口
        assert first["health"] is None or {"status", "count", "ts"} <= set(first["health"])
        gn = [s for s in j["sources"] if s["group"] == "google_news"]
        assert gn and all(not s["enabled_default"] for s in gn)


async def test_api_by_country_endpoint(monkeypatch):
    t = time.time()
    items = {"a": [{"id": "n:1", "source_id": "a", "source_name": "A", "tier": 1,
                    "state_affiliated": False, "category": "politics", "region": "global",
                    "lang": "en", "group": "general", "title": "Ukraine war update",
                    "url": "https://a.org/1", "summary": "s", "time": None, "time_ts": t,
                    "countries": ["UA", "RU"], "cluster_size": 2}]}
    _patch_guarded(monkeypatch, [_fake_source("a", 1)], items)
    from httpx import ASGITransport, AsyncClient
    from app.main import app

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://t") as c:
        r = await c.get("/api/v1/news/by-country", params={"hours": 24})
        assert r.status_code == 200
        j = r.json()
        assert j["type"] == "FeatureCollection"
        props = {f["properties"]["iso2"]: f["properties"] for f in j["features"]}
        assert props["UA"]["count"] == 1 and props["UA"]["best_tier"] == 1
        assert props["UA"]["iso3"] == "UKR"
        assert j["meta"]["note_id"] == "newsByCountryNote"


async def test_api_headlines_endpoint_excludes_summary(monkeypatch):
    """MCP 供给面：/news/headlines 在契约层就不含摘要与 detail 类字段。"""
    t = time.time()
    items = {"a": [{"id": "n:1", "source_id": "a", "source_name": "A", "tier": 1,
                    "state_affiliated": False, "category": "politics", "region": "global",
                    "lang": "en", "group": "general", "title": "Ceasefire talks resume in Cairo",
                    "url": "https://a.org/1", "summary": "敏感摘要文本", "time": None,
                    "time_ts": t, "countries": ["EG"], "cluster_size": 1}]}
    _patch_guarded(monkeypatch, [_fake_source("a", 1)], items)
    from httpx import ASGITransport, AsyncClient
    from app.main import app

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://t") as c:
        r = await c.get("/api/v1/news/headlines", params={"hours": 24, "limit": 10})
        assert r.status_code == 200
        j = r.json()
        assert j["note_id"] == "newsHeadlinesNote" and len(j["items"]) == 1
        for it in j["items"]:
            assert "summary" not in it and "detail" not in it
            assert {"title", "url", "source_id", "source_name", "tier", "countries",
                    "time_ts"} <= set(it)
        assert j["items"][0]["countries"] == ["EG"]


def test_mcp_catalog_registers_news_headlines():
    from app.api.v1.mcp_catalog import LAYERS

    layer = next(l for l in LAYERS if l.id == "news.headlines")
    assert layer.endpoint == "/news/headlines" and layer.tool == "ggip_get_stats"
    assert layer.domain == "news"   # 新闻单列领域，与 macro.live_feed 分开
    assert any("不含摘要" in note for note in layer.notes)


def test_epoch_keeps_iso_offset():
    from app.services import news as n
    # Times of India 的写法：ISO 8601 + 非 UTC 偏移
    assert n._parse_epoch("2026-11-30T17:18:15+05:30") == n._parse_epoch("2026-11-30T11:48:15Z")
    assert n._parse_epoch("2026-11-30T11:48:15") == n._parse_epoch("2026-11-30T11:48:15Z")


def test_epoch_clamps_far_future(monkeypatch):
    from app.services import news as n
    monkeypatch.setattr(n.time, "time", lambda: 1_000_000.0)
    assert n._epoch("1970-01-12T15:46:40Z") == 1_000_000.0          # 晚 2 小时 → 当作现在
    assert n._epoch("1970-01-12T14:16:40Z") == 1_001_800.0          # 晚半小时在容差内，不动
    assert n._epoch("1970-01-12T13:40:00Z") == 1_000_000.0 - 400    # 过去时间不动


def test_cluster_real_world_paraphrases_across_outlets():
    """不同媒体对同一事件的改写要聚到一起；话题相近但不是同一件事的不能合并。"""
    def mk(i, sid, title):
        src = {"id": sid, "name": sid, "tier": 2, "category": "politics", "region": "global",
               "lang": "en", "group": "general"}
        return N._make_item(src, {"title": title, "link": f"https://{sid}.org/{i}",
                                   "date": "Mon, 30 Nov 2026 00:00:00 GMT"})
    items = [
        mk(1, "toi", "Duterte pleads not guilty at ICC as crimes against humanity trial opens"),
        mk(2, "dm", "Ex-Philippine leader Duterte goes on trial at ICC for alleged crimes against humanity"),
        mk(3, "cbc", "Former Philippines president Rodrigo Duterte pleads not guilty to crimes against humanity"),
        mk(4, "aje", "Ex-Philippine leader Duterte pleads not guilty at ICC trial"),
        mk(5, "politico", "Spain’s Sánchez quits as Socialist leader after election defeat"),
        mk(6, "euronews", "Spain's Pedro Sanchez quits as Socialist leader after bruising election loss"),
        mk(7, "aa", "Foreign journalists in West Bank caught between Israeli restrictions, occupier attacks"),
        mk(8, "toi2", "Sa'ar moves to revoke Israeli passport of West Bank activist-journalist"),
    ]
    N.cluster_items(items)
    size = {it["url"].split("//")[1].split(".")[0]: it["cluster_size"] for it in items}
    assert size["toi"] == size["dm"] == size["cbc"] == size["aje"] == 4
    assert size["politico"] == size["euronews"] == 2      # 去重音后 Sánchez == Sanchez
    assert size["aa"] == 1 and size["toi2"] == 1          # 同在西岸但不是同一件事
    assert len({it["cluster_id"] for it in items[:4]}) == 1


async def test_alert_items_one_row_per_story_with_cluster_size(monkeypatch):
    t = time.time()

    def mk(sid, tier, title, ts):
        return {"id": f"n:{sid}", "source_id": sid, "source_name": sid.upper(), "tier": tier,
                "state_affiliated": False, "category": "politics", "region": "global",
                "lang": "en", "group": "general", "title": title, "url": f"https://{sid}.org/1",
                "summary": "s", "time": None, "time_ts": ts, "countries": [], "cluster_size": 1}

    items = {"a": [mk("a", 2, "Missile attack kills 12 in port city of Odesa", t)],
             "b": [mk("b", 1, "Russian missile attack kills 12 in Odesa port city", t - 600)],
             "c": [mk("c", 2, "Odesa port city hit by missile attack, 12 killed", t - 300)]}
    _patch_guarded(monkeypatch, [_fake_source("a", 2), _fake_source("b", 1), _fake_source("c", 2)], items)
    rows = await N.alert_items(hours=6, limit=10)
    assert len(rows) == 1                       # 三家同报只出一条
    assert rows[0]["source"] == "news_t1"       # 取可信等级最高的那家
    assert rows[0]["cluster_size"] == 3


def test_link_entities_are_unescaped():
    src = {"id": "bbc", "name": "BBC", "tier": 2, "category": "politics", "region": "global", "lang": "en", "group": "general"}
    item = N._make_item(src, {"title": "T", "link": "https://www.bbc.co.uk/news/a?at_medium=RSS&amp;at_campaign=rss",
                              "date": "Mon, 30 Nov 2026 00:00:00 GMT"})
    assert item["url"] == "https://www.bbc.co.uk/news/a?at_medium=RSS&at_campaign=rss"
