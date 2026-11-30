"""新闻正文抽取：按新闻条目 id 抓原文网页，抽出正文纯文本，供应用内 AI 阅读。

- 只接受**已在聚合缓存里的条目 id**，网址来自信源目录里的 RSS，不接受任意网址；
- 逐跳手动跟随重定向，每一跳都检查主机不是本机/内网（SSRF 防护）。
  198.18.0.0/15 不拦：本机代理的 fake-ip DNS 会把所有域名解析到这里；
- 抽取顺序：JSON-LD articleBody → <article> → 段落最多的容器；
- 正文截断到 MAX_TEXT_CHARS，只在内存里短期缓存，不落盘。
"""

from __future__ import annotations

import asyncio
import ipaddress
import json
import re
import socket
import time
from urllib.parse import urljoin, urlsplit

import httpx
from lxml import html as lxml_html

from app.core.bounded_cache import BoundedLRUCache
from app.services import news as news_service

MAX_TEXT_CHARS = 8000
MAX_BYTES = 3_000_000
MAX_REDIRECTS = 5
MIN_BODY_CHARS = 200
_TTL_S = 1800.0
_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36"

_cache = BoundedLRUCache(128)
_FAKE_IP_NET = ipaddress.ip_network("198.18.0.0/15")
_DROP_TAGS = ("script", "style", "noscript", "nav", "header", "footer", "aside", "form",
              "figure", "figcaption", "button", "svg", "iframe", "template")
_WS_RE = re.compile(r"[ \t\r\f\v]+")


class ArticleError(Exception):
    def __init__(self, code: str):
        super().__init__(code)
        self.code = code


def _blocked_ip(ip: str) -> bool:
    try:
        a = ipaddress.ip_address(ip)
    except ValueError:
        return True
    if a.version == 4 and a in _FAKE_IP_NET:
        return False
    return a.is_private or a.is_loopback or a.is_link_local or a.is_reserved or a.is_unspecified or a.is_multicast


async def _check_host(url: str) -> None:
    parts = urlsplit(url)
    if parts.scheme not in ("http", "https") or not parts.hostname:
        raise ArticleError("bad_url")
    host = parts.hostname
    if host == "localhost" or host.endswith(".localhost") or host.endswith(".local"):
        raise ArticleError("blocked_host")
    try:
        ipaddress.ip_address(host)
        raise ArticleError("blocked_host")  # 新闻链接不该是裸 IP
    except ValueError:
        pass
    loop = asyncio.get_running_loop()
    try:
        infos = await loop.getaddrinfo(host, parts.port or (443 if parts.scheme == "https" else 80),
                                       type=socket.SOCK_STREAM)
    except OSError:
        raise ArticleError("dns_failed") from None
    if not infos or any(_blocked_ip(info[4][0]) for info in infos):
        raise ArticleError("blocked_host")


async def _fetch_html(url: str) -> tuple[str, str]:
    """返回 (最终网址, HTML 文本)。"""
    async with httpx.AsyncClient(timeout=15, follow_redirects=False,
                                 headers={"User-Agent": _UA, "Accept": "text/html,application/xhtml+xml",
                                          "Accept-Language": "en,zh;q=0.8"}) as client:
        for _ in range(MAX_REDIRECTS + 1):
            await _check_host(url)
            async with client.stream("GET", url) as resp:
                if resp.status_code in (301, 302, 303, 307, 308):
                    loc = resp.headers.get("Location")
                    if not loc:
                        raise ArticleError("upstream_error")
                    url = urljoin(url, loc)
                    continue
                if resp.status_code in (401, 402, 403):
                    raise ArticleError("blocked_by_site")
                if resp.status_code != 200:
                    raise ArticleError("upstream_error")
                ctype = resp.headers.get("Content-Type", "")
                if "html" not in ctype and "xml" not in ctype:
                    raise ArticleError("not_html")
                chunks: list[bytes] = []
                size = 0
                async for chunk in resp.aiter_bytes():
                    size += len(chunk)
                    if size > MAX_BYTES:
                        break
                    chunks.append(chunk)
                raw = b"".join(chunks)
                return url, raw.decode(resp.encoding or "utf-8", "ignore")
    raise ArticleError("too_many_redirects")


def _clean(text: str) -> str:
    lines = [_WS_RE.sub(" ", ln).strip() for ln in text.splitlines()]
    out: list[str] = []
    for ln in lines:
        if ln or (out and out[-1]):
            out.append(ln)
    return "\n".join(out).strip()


def _jsonld_body(doc) -> str | None:
    best = ""
    for node in doc.xpath('//script[@type="application/ld+json"]'):
        try:
            data = json.loads(node.text_content() or "")
        except ValueError:
            continue
        stack = [data]
        while stack:
            cur = stack.pop()
            if isinstance(cur, list):
                stack.extend(cur)
            elif isinstance(cur, dict):
                body = cur.get("articleBody")
                if isinstance(body, str) and len(body) > len(best):
                    best = body
                stack.extend(v for v in cur.values() if isinstance(v, (dict, list)))
    return _clean(best) if len(best) >= MIN_BODY_CHARS else None


def _paragraph_text(el) -> str:
    parts = []
    for p in el.iter("p", "h2", "h3", "li", "blockquote"):
        t = _WS_RE.sub(" ", p.text_content()).strip()
        if len(t) >= 25 or (p.tag in ("h2", "h3") and t):
            parts.append(t)
    # 去掉嵌套重复（li 里套 p 之类）
    seen: set[str] = set()
    uniq = [t for t in parts if not (t in seen or seen.add(t))]
    return "\n\n".join(uniq)


def extract_text(html_text: str) -> tuple[str, str | None]:
    """返回 (正文, 页面标题)。抽不到时正文为空串。"""
    try:
        doc = lxml_html.fromstring(html_text)
    except (ValueError, lxml_html.etree.ParserError):
        return "", None
    title_nodes = doc.xpath("//meta[@property='og:title']/@content") or doc.xpath("//title/text()")
    page_title = _WS_RE.sub(" ", title_nodes[0]).strip() if title_nodes else None
    body = _jsonld_body(doc)
    if body:
        return body, page_title
    for bad in doc.xpath("|".join(f"//{t}" for t in _DROP_TAGS)):
        bad.drop_tree()
    candidates = doc.xpath("//article") or []
    best = max((_paragraph_text(c) for c in candidates), key=len, default="")
    if len(best) < MIN_BODY_CHARS:
        # 退而求其次：段落文本最多的容器
        scores: dict = {}
        for p in doc.iter("p"):
            parent = p.getparent()
            if parent is not None:
                scores[parent] = scores.get(parent, 0) + len(p.text_content().strip())
        if scores:
            top = max(scores, key=scores.get)
            alt = _paragraph_text(top)
            if len(alt) > len(best):
                best = alt
    return _clean(best), page_title


async def find_item(item_id: str) -> dict | None:
    item = news_service.find_cached_item(item_id)
    if item is None:
        await news_service.aggregate(hours=72, limit=200, per_source=50)
        item = news_service.find_cached_item(item_id)
    return item


async def _alternatives(item_id: str, limit: int = 4) -> list[dict]:
    """同一事件聚类里的其他来源，供正文取不到时换源。"""
    try:
        data = await news_service.aggregate(hours=72, limit=200, per_source=15)
    except Exception:  # noqa: BLE001
        return []
    rows = data.get("items") or []
    me = next((it for it in rows if it.get("id") == item_id), None)
    if me is None or not me.get("cluster_id"):
        return []
    return [{"id": it["id"], "source_name": it.get("source_name"), "title": it.get("title")}
            for it in rows if it.get("cluster_id") == me["cluster_id"] and it.get("id") != item_id][:limit]


async def get_article(item_id: str) -> dict:
    hit = _cache.get(item_id)
    if hit and time.time() - hit[0] < _TTL_S:
        return hit[1]
    item = await find_item(item_id)
    if item is None:
        raise ArticleError("not_found")
    base = {
        "id": item_id, "title": item.get("title"), "url": item.get("url"),
        "source_name": item.get("source_name"), "time": item.get("time"),
        "state_affiliated": bool(item.get("state_affiliated")),
        "rss_summary": item.get("summary"),
    }
    if item.get("group") == "google_news":
        # Google News 链接靠前端脚本跳转，取不到原文
        out = {**base, "text": "", "truncated": False, "note_id": "articleGoogleNews",
               "alternatives": await _alternatives(item_id)}
        _cache[item_id] = (time.time(), out)
        return out
    try:
        final_url, page = await _fetch_html(item["url"])
    except (httpx.HTTPError, ArticleError) as exc:
        code = exc.code if isinstance(exc, ArticleError) else "upstream_error"
        if code in ("bad_url", "blocked_host", "dns_failed"):
            raise ArticleError(code) from None
        # 站点拦截/超时：如实标出，并给同一事件的其他来源
        return {**base, "text": "", "truncated": False, "note_id": "articleBodyUnavailable",
                "error": code, "alternatives": await _alternatives(item_id)}
    text, _ = extract_text(page)
    truncated = len(text) > MAX_TEXT_CHARS
    out = {**base, "final_url": final_url, "text": text[:MAX_TEXT_CHARS], "truncated": truncated,
           "chars": len(text)}
    if len(text) < MIN_BODY_CHARS:
        out["note_id"] = "articleBodyUnavailable"  # 付费墙、纯脚本渲染或抽取失败
        out["alternatives"] = await _alternatives(item_id)
    _cache[item_id] = (time.time(), out)
    return out
