"""新闻正文抽取：抽取规则、SSRF 拦截、只认缓存条目 id。不联网。"""

from __future__ import annotations

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api.v1 import news as news_api
from app.services import news_article

BODY = "这是一段足够长的正文内容，用来模拟新闻报道里的一个自然段落，包含地点与人物。" * 3


def test_extract_prefers_jsonld_article_body():
    page = ('<html><head><title>T</title><script type="application/ld+json">'
            '{"@graph":[{"@type":"NewsArticle","articleBody":"' + BODY * 2 + '"}]}</script></head>'
            "<body><p>别的内容</p></body></html>")
    text, title = news_article.extract_text(page)
    assert text.startswith("这是一段") and title == "T"


def test_extract_article_drops_nav_and_scripts():
    page = (f"<html><body><nav><p>{'导航链接很多很多很多很多很多很多很多' * 2}</p></nav>"
            f"<article><h2>小标题</h2><p>{BODY}</p><p>{BODY}</p><script>var x=1;</script>"
            "<p>短</p></article><footer><p>版权所有版权所有版权所有版权所有版权所有版权所有</p></footer></body></html>")
    text, _ = news_article.extract_text(page)
    assert "小标题" in text and BODY in text
    assert "导航" not in text and "版权" not in text and "var x" not in text and "\n短" not in text


def test_extract_falls_back_to_densest_container():
    page = f"<html><body><div id='side'><p>侧栏</p></div><div id='main'><p>{BODY}</p><p>第二段{BODY}</p></div></body></html>"
    text, _ = news_article.extract_text(page)
    assert text.count("这是一段") == 6 and "侧栏" not in text


@pytest.mark.parametrize("ip,blocked", [("127.0.0.1", True), ("10.1.2.3", True), ("192.168.1.1", True),
                                        ("169.254.169.254", True), ("::1", True), ("198.18.0.5", False),
                                        ("93.184.216.34", False)])
def test_blocked_ip(ip, blocked):
    assert news_article._blocked_ip(ip) is blocked


@pytest.mark.parametrize("url", ["http://localhost/x", "http://127.0.0.1/x", "file:///etc/passwd", "http://a.local/"])
async def test_check_host_rejects(url):
    with pytest.raises(news_article.ArticleError):
        await news_article._check_host(url)


@pytest.fixture
def client(monkeypatch):
    news_article._cache.clear()
    item = {"id": "news:abc", "title": "T", "url": "https://example.org/a", "source_name": "S",
            "time": "2026-11-30T00:00:00Z", "summary": "rss", "group": "wire"}

    async def fake_find(item_id):
        return item if item_id == "news:abc" else None

    async def fake_fetch(url):
        assert url == "https://example.org/a"
        return url, f"<article><p>{BODY}</p></article>"

    monkeypatch.setattr(news_article, "find_item", fake_find)
    monkeypatch.setattr(news_article, "_fetch_html", fake_fetch)
    app = FastAPI()
    app.include_router(news_api.router, prefix="/api/v1")
    return TestClient(app)


def test_article_endpoint(client):
    body = client.get("/api/v1/news/article", params={"id": "news:abc"}).json()
    assert body["text"] == BODY and body["truncated"] is False and body["rss_summary"] == "rss"
    missing = client.get("/api/v1/news/article", params={"id": "news:zzz"}).json()
    assert missing["note_id"] == "articleNotFound"
    assert client.get("/api/v1/news/article", params={"id": "https://evil/x"}).status_code == 400


def test_blocked_site_returns_alternatives(client, monkeypatch):
    async def blocked(url):
        raise news_article.ArticleError("blocked_by_site")

    async def alts(item_id, limit=4):
        return [{"id": "news:def", "source_name": "S2", "title": "T"}]

    monkeypatch.setattr(news_article, "_fetch_html", blocked)
    monkeypatch.setattr(news_article, "_alternatives", alts)
    body = client.get("/api/v1/news/article", params={"id": "news:abc"}).json()
    assert body["error"] == "blocked_by_site" and body["alternatives"][0]["id"] == "news:def"
