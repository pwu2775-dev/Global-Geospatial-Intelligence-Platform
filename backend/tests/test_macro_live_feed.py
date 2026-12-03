"""实时情报流聚合测试（合成数据，不联网）。

钉住：条目构造丢弃空标题、时间归一化、RSS 解析、多源聚合去重与类目过滤、
单源失败/限流如实标注（不冒充「没有事件」）、路由类目校验。
"""

from __future__ import annotations

import time

import httpx
import pytest

from app.services import macro_live_feed as F


@pytest.fixture(autouse=True)
def _clear():
    F.reset_cache()
    yield
    F.reset_cache()


def test_item_drops_empty_title_and_validates_url():
    assert F._item("news", "gdelt", "   ", "https://x", time.time()) is None
    assert F._item("news", "gdelt", None, None, None) is None
    item = F._item("news", "gdelt", "标题", "javascript:alert(1)", 1000)
    assert item is not None
    assert item["url"] is None                     # 非 http(s) 链接丢弃
    assert item["id"].startswith("gdelt:")
    assert item["source_name_id"] == "feed.source.gdelt"
    assert item["time"] == "1970-01-01T00:16:40Z"


async def test_generated_earthquake_text_keeps_original_and_exposes_parameters(monkeypatch):
    async def fetch(client, url, params=None, timeout=20):
        return {"features": [{"properties": {"mag": 4.9, "place": "Pacific", "time": int(time.time() * 1000)}}]}
    monkeypatch.setattr(F, "_fetch_json", fetch)
    rows, status = await F._usgs(12, 10)
    assert status == "ok"
    assert rows[0]["title"] == "M4.9 地震 · Pacific"
    assert rows[0]["title_id"] == "feed.title.quake"
    assert rows[0]["title_params"] == {"magnitude": "4.9", "place": "Pacific"}
    assert rows[0]["detail_id"] == "feed.detail.magnitude"


async def test_generated_outage_text_has_structured_duration(monkeypatch):
    async def fetch(client, url, params=None, timeout=20):
        return {"data": [{"location": "country/US", "start": time.time(), "duration": 7200, "datasource": "IODA"}]}
    monkeypatch.setattr(F, "_fetch_json", fetch)
    rows, status = await F._ioda(12, 10)
    assert status == "ok"
    assert rows[0]["title"] == "互联网中断 · US"
    assert rows[0]["title_params"] == {"country": "US"}
    assert rows[0]["detail_id"] == "feed.detail.outageDuration"
    assert rows[0]["detail_params"] == {"source": "IODA", "hours": "2.0"}


def test_epoch_handles_ms_seconds_iso_and_gdelt_compact():
    assert F._epoch(1792805247000) == pytest.approx(1792805247.0)   # 毫秒
    assert F._epoch(1792805247) == pytest.approx(1792805247.0)      # 秒
    assert F._epoch("2026-10-24T16:00:00Z") == pytest.approx(1792857600.0)
    assert F._epoch("20261024T160000Z") == pytest.approx(1792857600.0)
    assert F._epoch("2026-10-24") == pytest.approx(1792800000.0)
    assert F._epoch(None) is None
    assert F._epoch("garbage") is None


async def test_rss_parses_rss2_and_rdf_and_filters_window(monkeypatch):
    now = time.time()
    recent = time.strftime("%a, %d %b %Y %H:%M:%S +0000", time.gmtime(now - 600))
    old = time.strftime("%a, %d %b %Y %H:%M:%S +0000", time.gmtime(now - 10 * 86400))
    xml = f"""<?xml version="1.0"?>
    <rss version="2.0" xmlns:dc="http://purl.org/dc/elements/1.1/">
      <channel>
        <item><title>新条目</title><link>https://example.org/a</link><pubDate>{recent}</pubDate></item>
        <item><title>旧条目</title><link>https://example.org/b</link><pubDate>{old}</pubDate></item>
        <item><title></title><link>https://example.org/c</link><pubDate>{recent}</pubDate></item>
      </channel>
    </rss>"""
    real = httpx.AsyncClient
    transport = httpx.MockTransport(lambda request: httpx.Response(200, text=xml, request=request))

    def factory(*args, **kwargs):
        return real(*args, transport=transport, **kwargs)

    monkeypatch.setattr(F.httpx, "AsyncClient", factory)
    rows, status = await F._rss("unnews", "https://example.org/rss", 12, 10)
    assert status == "ok"
    assert [r["title"] for r in rows] == ["新条目"]          # 旧条目被窗口滤掉、空标题丢弃
    assert rows[0]["source_name"] == "UN News"
    assert rows[0]["detail_id"] == "feed.detail.rss"


async def test_rss_failure_marks_failed_not_empty(monkeypatch):
    def handler(request):
        raise httpx.ConnectError("down")

    real = httpx.AsyncClient
    transport = httpx.MockTransport(handler)

    def factory(*args, **kwargs):
        return real(*args, transport=transport, **kwargs)

    monkeypatch.setattr(F.httpx, "AsyncClient", factory)
    rows, status = await F._rss("aljazeera", "https://example.org/rss", 12, 10)
    assert rows == [] and status == "failed"


async def test_feed_merges_dedupes_filters_and_reports_source_status(monkeypatch):
    now = time.time()

    async def ok_news(hours, cap):
        return ([F._item("news", "gdelt", "重复标题 A", "https://a", now - 60),
                 F._item("news", "gdelt", "重复标题 A", "https://a2", now - 120),
                 F._item("news", "gdelt", "独有标题", "https://b", now - 30)], "ok")

    async def ok_quake(hours, cap):
        return ([F._item("quake", "usgs", "M5.0 地震 · 某地", None, now - 10,
                         lat=1.0, lon=2.0)], "ok")

    async def failed(hours, cap):
        return [], "failed"

    async def throttled(hours, cap):
        return [], "throttled"

    monkeypatch.setattr(F, "_FETCHERS", {
        "gdelt": ok_news, "unnews": failed, "aljazeera": throttled,
        "gdacs": failed, "who": failed, "eonet": failed,
        "usgs": ok_quake, "ioda": failed, "kev": failed, "nvd": failed,
    })

    data = await F.feed(hours=12, limit=50)
    titles = [i["title"] for i in data["items"]]
    assert titles.count("重复标题 A") == 1                     # 跨源/同源归一化去重
    assert "独有标题" in titles and "M5.0 地震 · 某地" in titles
    assert data["total"] == 3                                  # 去重后：重复 A 合并为 1 + 独有 + 地震
    # 时间倒序：quake(-10s) 最新
    assert data["items"][0]["category"] == "quake"

    status = {s["id"]: s["status"] for s in data["sources"]}
    assert status["unnews"] == "failed"
    assert status["aljazeera"] == "throttled"                  # 限流如实标注，不写「无事件」
    assert status["gdelt"] == "ok"

    news = next(c for c in data["categories"] if c["id"] == "news")
    assert news["count"] == 2
    assert news["label_id"] == "feed.category.news"
    assert next(s for s in data["sources"] if s["id"] == "aljazeera")["name_id"] == "feed.source.aljazeera"
    assert data["note_id"] == "feed.note"
    assert "机器筛选" in data["note"]


async def test_feed_category_filter(monkeypatch):
    now = time.time()

    async def ok_news(hours, cap):
        return ([F._item("news", "gdelt", "新闻一", None, now - 10)], "ok")

    async def ok_quake(hours, cap):
        return ([F._item("quake", "usgs", "地震一", None, now - 20)], "ok")

    async def empty(hours, cap):
        return [], "empty"

    monkeypatch.setattr(F, "_FETCHERS", {k: empty for k in F._FETCHERS})
    F._FETCHERS.update({"gdelt": ok_news, "usgs": ok_quake})

    data = await F.feed(hours=12, categories=["quake"])
    assert [i["category"] for i in data["items"]] == ["quake"]
    assert data["total"] == 1

async def test_hung_source_does_not_stall_feed_and_is_skipped_while_cooling_down(monkeypatch):
    """单个上游挂住（例：IODA 连接无响应，每次 20 s 才超时）不能拖慢整条情报流与顶栏警铃。

    超出时间预算即按失败处理；失败后冷却期内不再等它，直接给最近一次成功结果（没有则空）。"""
    import asyncio

    now = time.time()
    calls = {"slow": 0}

    async def slow(hours, cap):
        calls["slow"] += 1
        await asyncio.sleep(30)
        return [], "ok"

    async def ok(hours, cap):
        return ([F._item("news", "gdelt", "正常条目", "https://a", now - 5)], "ok")

    async def empty(hours, cap):
        return [], "empty"

    monkeypatch.setattr(F, "_FETCHERS", {k: empty for k in F._FETCHERS})
    F._FETCHERS.update({"gdelt": ok, "ioda": slow})
    monkeypatch.setattr(F, "_SOURCE_BUDGET_S", 0.2)

    t0 = time.perf_counter()
    data = await F.feed(hours=12, limit=10)
    assert time.perf_counter() - t0 < 2
    status = {s["id"]: s["status"] for s in data["sources"]}
    assert status["ioda"] == "failed" and status["gdelt"] == "ok"
    assert [i["title"] for i in data["items"]] == ["正常条目"]

    t0 = time.perf_counter()
    data = await F.feed(hours=12, limit=10)
    assert time.perf_counter() - t0 < 0.2                       # 冷却期内不再等
    assert calls["slow"] == 1
    assert {s["id"]: s["status"] for s in data["sources"]}["ioda"] == "failed"


async def test_slow_but_working_source_finishes_in_background_and_is_served_next_time(monkeypatch):
    """GDELT 这类慢源（常 20 s+）不能被时间预算永久砍掉：本轮不等它，后台跑完照常入缓存，下一轮直接用。"""
    import asyncio

    now = time.time()

    async def slow_ok(hours, cap):
        hit = F._cached("gdelt")
        if hit is not None:
            return hit, "ok"
        await asyncio.sleep(0.4)
        rows = [F._item("news", "gdelt", "慢源条目", "https://g", now - 5)]
        F._put("gdelt", rows)
        return rows, "ok"

    async def empty(hours, cap):
        return [], "empty"

    monkeypatch.setattr(F, "_FETCHERS", {k: empty for k in F._FETCHERS})
    F._FETCHERS["gdelt"] = slow_ok
    monkeypatch.setattr(F, "_SOURCE_BUDGET_S", 0.1)

    first = await F.feed(hours=12, limit=10)
    assert {s["id"]: s["status"] for s in first["sources"]}["gdelt"] == "failed"
    await asyncio.sleep(0.6)                                    # 后台跑完
    second = await F.feed(hours=12, limit=10)
    assert {s["id"]: s["status"] for s in second["sources"]}["gdelt"] == "ok"
    assert [i["title"] for i in second["items"]] == ["慢源条目"]
