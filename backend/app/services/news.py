"""实时新闻服务：出版方官方 RSS/Atom 目录的抓取、去重、跨源聚类与国家落点。

与 `macro_live_feed.py` 的关系：抓取骨架（单源时间预算 + 失败冷却 + 后台完成 +
「最近一次成功」回退）**复用同一套写法**（`_guarded` / `_settle`），但实现为独立
服务——新闻源目录约百个、条目结构不同（多 tier / 国家 / 聚类），不塞进警铃流。

信源目录：`backend/app/data/news_sources.json`（出版方官方 RSS，逐源实测）。
World Monitor（AGPL-3.0）只被参考了「信源分级 + 服务端代理」的思路，未复制任何
代码或数据文件。

诚实口径（原样传给界面，`note_id` 由前端查三语目录）：

- 只抓取**标题、链接、发布时间、来源与 ≤280 字摘要**；不抓正文、不缓存全文。
- 「另有 N 家报道」的聚类按标题相似度启发式合并，可能漏合或误合。
- 国家落点按标题/摘要里的国家名匹配，是检索辅助而非事实断言（多命中全记录）。
- 单源失败/限流如实标 `failed` / `throttled`，绝不用空列表冒充「没有新闻」。
"""

from __future__ import annotations

import asyncio
import hashlib
import html
import json
import logging
import re
import time
import unicodedata
from functools import lru_cache
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from pathlib import Path
from urllib.parse import urlsplit, urlunsplit

import httpx
from defusedxml import ElementTree as SafeET

from app.core.bounded_cache import BoundedLRUCache

logger = logging.getLogger(__name__)

CATALOG_PATH = Path(__file__).resolve().parents[1] / "data" / "news_sources.json"

_UA = "Mozilla/5.0 (compatible; GGIP-News/1.0)"

# ── 上限与阈值（写在使用处；缓存一律有界，见 app/core/bounded_cache.py） ────────
SOURCE_BUDGET_S = 10.0            # 单源时间预算（同 macro_live_feed）
FAIL_COOLDOWN_S = 300.0           # 失败冷却
_TTL_S = 300.0                    # 每源结果缓存 TTL
_STALE_MAX_S = 6 * 3600.0         # 「最近一次成功」最长回退时效
MAX_RESPONSE_BYTES = 2_000_000    # 响应体上限
SUMMARY_MAX_CHARS = 280           # 摘要上限（任务口径「最多约 280 字」）
CLUSTER_JACCARD = 0.5             # 跨源聚类阈值（token Jaccard，去虚词后）
CLUSTER_MIN_SHARE = 2             # 至少共享 2 个 token 才比较（降噪）
CLUSTER_OVERLAP = 0.55            # 第二条规则：共享词占较短标题的比例（用真实标题调过，0.5 会误合并）
CLUSTER_MIN_LATIN = 4             # 第二条规则至少共享的拉丁实义词数
MAX_ITEMS_IN_MEMORY = 1500        # 聚合后的总条目上限
MAX_HTTP_CONCURRENCY = 8          # 同时在飞的 HTTP 请求数

_ATOM = "{http://www.w3.org/2005/Atom}"

# 条目/元数据缓存（有界）：item 缓存单源一个条目列表，256 条源足够
_item_cache = BoundedLRUCache(256, max_age=_STALE_MAX_S)
_stale_cache = BoundedLRUCache(256, max_age=_STALE_MAX_S)
# 条件请求元数据（etag / last-modified）：512 条远超目录规模
_cond_cache = BoundedLRUCache(512)
_failed_at: dict[str, float] = {}
_inflight: dict[str, "asyncio.Task"] = {}
_http_semaphore: asyncio.Semaphore | None = None
# 每源健康状态（供 /news/sources 展示）：512 条远超目录规模
_health = BoundedLRUCache(512)


def last_health(source_id: str) -> dict | None:
    hit = _health.get(source_id)
    return hit[1] if hit else None


def _record_health(source_id: str, status: str, count: int) -> None:
    _health[source_id] = (time.time(), {"status": status, "count": count, "ts": time.time()})


def reset_cache() -> None:
    """清空内存缓存与在飞任务（测试用）。"""
    _item_cache.clear()
    _stale_cache.clear()
    _cond_cache.clear()
    _failed_at.clear()
    for t in _inflight.values():
        t.cancel()
    _inflight.clear()
    load_catalog.cache_clear()


# ── 信源目录 ───────────────────────────────────────────────────────────────────

def _catalog_reader() -> dict:
    try:
        return json.loads(CATALOG_PATH.read_text(encoding="utf-8"))
    except (OSError, ValueError) as e:
        # 目录缺失（例如打包漏带）时新闻整体为空，必须在日志里留痕，不能静默
        logger.warning("新闻信源目录读取失败 %s: %s", CATALOG_PATH, e)
        return {"_meta": {}, "sources": []}


@lru_cache(maxsize=1)
def load_catalog() -> dict:
    """读取信源目录（进程内缓存一份；测试用 reset_cache 清）。"""
    return _catalog_reader()


def catalog_sources() -> list[dict]:
    return load_catalog().get("sources") or []


def select_sources(groups: list[str] | None) -> list[dict]:
    """按组挑源：groups=None → 只取 enabled_default；给了组 → 组内全部（Google News
    搜索组默认不在 enabled_default，只有显式点名才抓）。"""
    if groups is None:
        return [s for s in catalog_sources() if s.get("enabled_default")]
    wanted = {g for g in groups if g}
    return [s for s in catalog_sources() if s.get("group") in wanted]


def source_public_view(src: dict) -> dict:
    """给界面的目录条目：只含稳定 id 与结构化字段（显示名是出版方专有名词，非界面文案）。"""
    return {
        "id": src.get("id"),
        "name": src.get("name"),
        "name_zh": src.get("name_zh"),
        "name_ja": src.get("name_ja"),
        "url": src.get("url"),
        "homepage": src.get("homepage"),
        "lang": src.get("lang"),
        "category": src.get("category"),
        "region": src.get("region"),
        "tier": src.get("tier"),
        "state_affiliated": bool(src.get("state_affiliated")),
        "group": src.get("group"),
        "terms_note_id": src.get("terms_note_id"),
        "enabled_default": bool(src.get("enabled_default")),
        "verified_at": src.get("verified_at"),
    }


# ── 解析（RSS 2.0 / RDF / Atom；defusedxml 防外部实体与实体膨胀） ────────────────

_TAG_RE = re.compile(r"<[^>]+>")
_WS_RE = re.compile(r"\s+")


def strip_html(text: str) -> str:
    """去掉内联 HTML 标签与实体（摘要只留纯文本）。"""
    if not text:
        return ""
    return _WS_RE.sub(" ", html.unescape(_TAG_RE.sub(" ", text))).strip()


# 发布时间比现在晚超过这么多就当作「现在」：个别源时区写错，未来时间会一直排在最前且不衰减
_FUTURE_TOLERANCE_S = 3600


def _epoch(value: object) -> float | None:
    ts = _parse_epoch(value)
    if ts is not None and ts > time.time() + _FUTURE_TOLERANCE_S:
        return time.time()
    return ts


def _parse_epoch(value: object) -> float | None:
    text = str(value or "").strip()
    if not text:
        return None
    try:
        return parsedate_to_datetime(text).timestamp()
    except (TypeError, ValueError):
        pass
    for fmt in ("%Y-%m-%dT%H:%M:%SZ", "%Y-%m-%dT%H:%M:%S%z", "%Y-%m-%dT%H:%M:%S",
                "%Y-%m-%d %H:%M:%S", "%Y-%m-%d"):
        try:
            dt = datetime.strptime(text, fmt)
        except ValueError:
            continue
        # 只给没写时区的补 UTC；带 +05:30 之类偏移的必须保留（曾被覆盖成 UTC，印度源快了 5.5 小时）
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.timestamp()
    try:
        dt = datetime.fromisoformat(text.replace("Z", "+00:00"))
    except ValueError:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.timestamp()


def _iso(ts: float | None) -> str | None:
    if ts is None:
        return None
    try:
        return datetime.fromtimestamp(ts, tz=timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    except (ValueError, TypeError, OverflowError, OSError):
        return None


def _entry_from_rss(node) -> dict:
    link = (node.findtext("link") or "").strip()
    if not link:
        guid = (node.findtext("guid") or "").strip()
        if guid.startswith(("http://", "https://")):
            link = guid
    return {
        "title": (node.findtext("title") or "").strip(),
        "link": link,
        "date": (node.findtext("pubDate")
                 or node.findtext("{http://purl.org/dc/elements/1.1/}date")
                 or node.findtext(f"{_ATOM}updated")
                 or node.findtext(f"{_ATOM}published") or "").strip(),
        "summary": (node.findtext("description")
                    or node.findtext(f"{_ATOM}summary")
                    or node.findtext(f"{_ATOM}content") or "").strip(),
    }


def _entry_from_atom(node) -> dict:
    link = ""
    for el in node.findall(f"{_ATOM}link"):
        href = el.get("href") or ""
        rel = el.get("rel") or "alternate"
        if href and (rel == "alternate" or not link):
            link = href
    return {
        "title": (node.findtext(f"{_ATOM}title") or "").strip(),
        "link": link,
        "date": (node.findtext(f"{_ATOM}updated") or node.findtext(f"{_ATOM}published") or "").strip(),
        "summary": (node.findtext(f"{_ATOM}summary") or node.findtext(f"{_ATOM}content") or "").strip(),
    }


def parse_feed(xml_text: str) -> list[dict]:
    """解析 RSS 2.0 / RDF / Atom，返回原始条目（解析失败抛 ParseError，由上层标 failed）。"""
    root = SafeET.fromstring(xml_text.encode("utf-8", "ignore"))
    entries: list[dict] = []
    if root.tag == f"{_ATOM}feed":
        for node in root.findall(f"{_ATOM}entry"):
            entries.append(_entry_from_atom(node))
        return entries
    for node in root.iter("item"):
        entries.append(_entry_from_rss(node))
    return entries


# Google News 搜索 RSS 的标题带「 - 出版方」后缀，去掉它才能与其它源正确聚类
_GOOGLE_NEWS_SUFFIX_RE = re.compile(r" [-–—] [^-–—]+$")


def _clean_title(title: str, is_google_news: bool) -> str:
    title = strip_html(title).strip()
    if is_google_news:
        title = _GOOGLE_NEWS_SUFFIX_RE.sub("", title, count=1)
    return title


def _make_item(src: dict, raw: dict) -> dict | None:
    """原始条目 → 统一结构；标题或链接为空直接丢弃。"""
    title = _clean_title(raw.get("title") or "", src.get("group") == "google_news")
    # 部分源（如 BBC）把链接放在 CDATA 里，实体不会被 XML 解析器解码，字面的 &amp; 会让链接参数错位
    url = html.unescape((raw.get("link") or "").strip())
    if not title or not url.startswith(("http://", "https://")):
        return None
    summary = strip_html(raw.get("summary") or "")[:SUMMARY_MAX_CHARS]
    ts = _epoch(raw.get("date"))
    digest = hashlib.sha1(f"{src['id']}|{url}".encode("utf-8", "ignore")).hexdigest()[:16]
    return {
        "id": f"news:{digest}",
        "source_id": src["id"],
        "source_name": src.get("name") or src["id"],
        "tier": int(src.get("tier") or 3),
        "state_affiliated": bool(src.get("state_affiliated")),
        "category": src.get("category"),
        "region": src.get("region"),
        "lang": src.get("lang"),
        "group": src.get("group"),
        "title": title,
        "url": url,
        "summary": summary or None,
        "time": _iso(ts),
        "time_ts": ts,
        "countries": [],
        "cluster_size": 1,
    }


# ── 抓取（ETag / If-Modified-Since 条件请求 + 大小限制） ────────────────────────

async def _stream_get(client: httpx.AsyncClient, url: str, headers: dict) -> tuple[int | None, str | None, dict]:
    """GET 并限制响应体大小。返回 (status, xml_text, 条件请求元数据)。"""
    async with _semaphore():
        async with client.stream("GET", url, headers=headers) as resp:
            if resp.status_code == 304:
                return 304, None, {}
            if resp.status_code != 200:
                return resp.status_code, None, {}
            chunks: list[bytes] = []
            size = 0
            async for chunk in resp.aiter_bytes():
                size += len(chunk)
                if size > MAX_RESPONSE_BYTES:
                    raise ValueError("response too large")
                chunks.append(chunk)
            meta = {
                "etag": resp.headers.get("ETag") or None,
                "last_modified": resp.headers.get("Last-Modified") or None,
            }
            return 200, b"".join(chunks).decode("utf-8", "ignore"), meta


def _semaphore() -> asyncio.Semaphore:
    global _http_semaphore
    if _http_semaphore is None:
        _http_semaphore = asyncio.Semaphore(MAX_HTTP_CONCURRENCY)
    return _http_semaphore


def _cond_headers(source_id: str) -> dict:
    headers = {"User-Agent": _UA}
    cond = _cond_cache.get(source_id) or {}
    if cond.get("etag"):
        headers["If-None-Match"] = cond["etag"]
    if cond.get("last_modified"):
        headers["If-Modified-Since"] = cond["last_modified"]
    return headers


async def _fetch_source(src: dict) -> tuple[list[dict], str]:
    """抓单个源并解析。返回 (items, status)；304 沿用缓存，失败标 failed。"""
    async with httpx.AsyncClient(timeout=30, follow_redirects=True) as client:
        status, xml_text, meta = await _stream_get(client, src["url"], _cond_headers(src["id"]))
    if status == 304:
        hit = _item_cache.get(src["id"])
        if hit and time.time() - hit[0] < _STALE_MAX_S:
            _item_cache[src["id"]] = hit  # touch
            return hit[1], "ok"
        stale = _stale_cache.get(src["id"])
        if stale and time.time() - stale[0] < _STALE_MAX_S:
            return stale[1], "ok"
        return [], "empty"
    if status != 200:
        # 不构造 httpx 异常对象：错误文案只在本服务内流转，绝不进对外响应（对外只有状态码 failed）
        raise ValueError(f"HTTP {status}")
    entries = parse_feed(xml_text)
    is_gn = src.get("group") == "google_news"
    items: list[dict] = []
    for raw in entries:
        item = _make_item(src, raw)
        if item is not None:
            items.append(item)
    items.sort(key=lambda x: x.get("time_ts") or 0, reverse=True)
    if len(meta):
        _cond_cache[src["id"]] = meta
    return items, ("ok" if items else "empty")


def find_cached_item(item_id: str) -> dict | None:
    """在各源条目缓存里按 id 找条目（不触发抓取）。"""
    for cache in (_item_cache, _stale_cache):
        for val in cache.values():
            for it in val[1]:
                if it.get("id") == item_id:
                    return it
    return None


# ── _guarded / _settle：与 macro_live_feed 同一套骨架 ───────────────────────────

def _settle(key: str, task: "asyncio.Task") -> None:
    """后台请求结束：真失败（异常或 status=failed）才进入冷却。"""
    if _inflight.get(key) is task:
        _inflight.pop(key, None)
    if task.cancelled():
        return
    exc = task.exception()
    if exc is not None:
        _failed_at[key] = time.time()
        _record_health(key, "failed", 0)
    else:
        rows, status = task.result()
        if status == "failed":
            _failed_at[key] = time.time()
        else:
            _failed_at.pop(key, None)
        _record_health(key, status, len(rows))


async def _guarded(src: dict) -> tuple[list[dict], str]:
    """单源调用：缓存新鲜直接返回；冷却期内跳过；上一轮还在后台跑就不再等；
    本轮最多等 SOURCE_BUDGET_S，没等到时给最近一次成功结果（没有则空），状态如实标 failed。"""
    key = src["id"]
    fallback = lambda: (list(_stale_cache.get(key, (0, []))[1]), "failed")  # noqa: E731
    hit = _item_cache.get(key)
    if hit and time.time() - hit[0] < _TTL_S:
        return hit[1], "ok"
    failed_at = _failed_at.get(key)
    if failed_at is not None and time.time() - failed_at < FAIL_COOLDOWN_S:
        return fallback()
    running = _inflight.get(key)
    if running is not None and not running.done():
        return fallback()
    task = asyncio.create_task(_fetch_source(src))
    _inflight[key] = task
    task.add_done_callback(lambda t, k=key: _settle(k, t))
    try:
        items, status = await asyncio.wait_for(asyncio.shield(task), timeout=SOURCE_BUDGET_S)
        _item_cache[key] = (time.time(), items)
        _stale_cache[key] = (time.time(), items)
        _record_health(key, status, len(items))
        return items, status
    except asyncio.TimeoutError:
        _record_health(key, "failed", 0)
        return fallback()


# ── 去重与聚类 ─────────────────────────────────────────────────────────────────

_TRACKING_PARAMS = ("utm_", "fbclid", "gclid", "mc_cid", "mc_eid", "ref", "referrer", "at_medium", "cmpid")


def normalize_url(url: str) -> str:
    """URL 规范化：小写 host、去 www、去片段与常见跟踪参数、去结尾斜杠。"""
    try:
        parts = urlsplit(url.strip())
    except ValueError:
        return url
    host = parts.netloc.lower().removeprefix("www.")
    path = parts.path.rstrip("/")
    kept: list[str] = []
    for piece in parts.query.split("&"):
        name = piece.split("=", 1)[0].lower()
        if any(name.startswith(p) or name == p for p in _TRACKING_PARAMS):
            continue
        kept.append(piece)
    query = "&".join(kept)
    return urlunsplit((parts.scheme.lower(), host, path, query, ""))


_CJK_RE = re.compile(r"[\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff]")
_WORD_RE = re.compile(r"[a-z0-9]+")


def normalize_title(title: str) -> str:
    """标题规范化（去重键）：小写、只留字母数字与中日韩字符。"""
    return re.sub(r"[^a-z0-9\u3040-\u30ff\u3400-\u9fff]+", "", (title or "").lower())


# 聚类时丢掉的英文虚词与通用报道词：它们只会拉大并集、压低相似度
_STOPWORDS = frozenset("""
a an the of to in on at for and or but as by with from is are was were be been being has have had its it this
that these those after before over into about amid says said say new will would could can than more up out not
no his her their he she they we you us vs via why how what who when where which while amid
""".split())


def _fold(text: str) -> str:
    """去重音（Sánchez → sanchez）并小写，让同名不同写法能对上。"""
    decomposed = unicodedata.normalize("NFKD", text or "")
    return "".join(ch for ch in decomposed if not unicodedata.combining(ch)).lower()


def title_tokens(title: str) -> frozenset[str]:
    """聚类 token：拉丁实义词（去虚词、去 ≤2 字母词、粗略去复数）+ 中日韩字符 2-gram。"""
    tokens: set[str] = set()
    for word in _WORD_RE.findall(_fold(title)):
        if len(word) <= 2 or word in _STOPWORDS:
            continue
        if len(word) > 4 and word.endswith("s") and not word.endswith("ss"):
            word = word[:-1]
        tokens.add(word)
    compact = re.sub(r"[^぀-ヿ㐀-鿿]+", "", title or "")
    for i in range(len(compact) - 1):
        tokens.add(compact[i:i + 2])
    return frozenset(tokens)


def jaccard(a: frozenset[str], b: frozenset[str]) -> float:
    if not a or not b:
        return 0.0
    return len(a & b) / len(a | b)


def same_story(a: frozenset[str], b: frozenset[str], threshold: float = CLUSTER_JACCARD) -> float:
    """两个标题是否在报同一件事，返回相似度（0 表示不算）。

    不同媒体的措辞差别大（"Ex-Philippine leader Duterte goes on trial" 与 "Duterte pleads not guilty at ICC"），
    只用 Jaccard 会把同一事件拆散。所以另加一条：至少共享 CLUSTER_MIN_LATIN 个拉丁实义词、且共享词占较短标题的
    比例 ≥ CLUSTER_OVERLAP。这条只数拉丁词：中日文 2-gram 很多是「外交部」「发言人」这类通用片段，容易误合并。
    """
    shared = a & b
    if len(shared) < CLUSTER_MIN_SHARE:
        return 0.0
    j = jaccard(a, b)
    if j >= threshold:
        return j
    latin = [t for t in shared if not _CJK_RE.search(t)]
    if len(latin) >= CLUSTER_MIN_LATIN:
        overlap = len(shared) / min(len(a), len(b))
        if overlap >= CLUSTER_OVERLAP:
            return overlap
    return 0.0


def cluster_items(items: list[dict], threshold: float = CLUSTER_JACCARD) -> None:
    """就地跨源聚类：给每条 item 写 cluster_size（聚到的不同来源数）与 cluster_best_tier。

    贪心算法：按时间倒序遍历，item 与已有聚类的每个成员比较（取最高相似度，见 same_story）；
    倒排索引把比较限制在至少共享一个 token 的聚类上。
    """
    clusters: list[dict] = []   # {"members": [tokens...], "member_ids", "source_ids", "best_tier"}
    token_index: dict[str, set[int]] = {}
    for item in items:
        tokens = title_tokens(item.get("title") or "")
        best = None
        candidates: set[int] = set()
        for tok in tokens:
            candidates.update(token_index.get(tok, ()))
        for ci in candidates:
            sim = max(same_story(tokens, m, threshold) for m in clusters[ci]["members"])
            if sim > 0 and (best is None or sim > best[1]):
                best = (ci, sim)
        if best is not None:
            ci = best[0]
            c = clusters[ci]
            c["members"].append(tokens)
            c["member_ids"].append(item["id"])
            c["source_ids"].add(item.get("source_id"))
            c["best_tier"] = min(c["best_tier"], int(item.get("tier") or 3))
        else:
            ci = len(clusters)
            clusters.append({"members": [tokens], "member_ids": [item["id"]],
                             "source_ids": {item.get("source_id")},
                             "best_tier": int(item.get("tier") or 3)})
        for tok in tokens:
            token_index.setdefault(tok, set()).add(ci)
    id_to_cluster: dict[str, dict] = {}
    for c in clusters:
        for member_id in c["member_ids"]:
            id_to_cluster[member_id] = c
    for item in items:
        c = id_to_cluster.get(item["id"])
        if c is not None:
            item["cluster_size"] = len(c["source_ids"])
            item["cluster_best_tier"] = c["best_tier"]
            item["cluster_id"] = c["member_ids"][0]


# ── 国家落点 ───────────────────────────────────────────────────────────────────

def apply_countries(items: list[dict]) -> None:
    from app.services import news_countries

    for item in items:
        text = f"{item.get('title') or ''} {item.get('summary') or ''}"
        item["countries"] = news_countries.match_countries(text)


# ── 聚合入口 ───────────────────────────────────────────────────────────────────

_WINDOW_RE = re.compile(r"^[a-z0-9\u3040-\u30ff\u3400-\u9fff _-]{1,80}$", re.IGNORECASE)


def _clamp(value: int, lo: int, hi: int, default: int) -> int:
    try:
        v = int(value)
    except (TypeError, ValueError):
        return default
    return max(lo, min(hi, v))


def _filter_terms(value: str | None) -> list[str] | None:
    if not value:
        return None
    terms = [t.strip().lower() for t in value.split(",") if t.strip()]
    valid = [t for t in terms if _WINDOW_RE.match(t)]
    return valid or None


async def aggregate(*, categories: str | None = None, regions: str | None = None,
                    langs: str | None = None, tier_max: int | None = None,
                    country: str | None = None, q: str | None = None,
                    hours: int = 24, limit: int = 100, per_source: int = 25,
                    groups: str | None = None) -> dict:
    """抓取全部启用源 → 去重 → 聚类 → 过滤 → 倒序截断。"""
    hours = _clamp(hours, 1, 72, 24)
    limit = _clamp(limit, 1, 200, 100)
    per_source = _clamp(per_source, 1, 50, 25)
    tier_max = _clamp(tier_max, 1, 4, 4) if tier_max else 4

    group_list = None
    if groups:
        parsed = [g.strip().lower() for g in groups.split(",") if g.strip()]
        valid_groups = set(load_catalog().get("_meta", {}).get("groups") or [])
        unknown = [g for g in parsed if g not in valid_groups]
        if unknown:
            raise ValueError(f"unknown groups: {','.join(unknown)}")
        group_list = parsed

    sources = select_sources(group_list)[:120]  # 目录上限内一次聚合，防御目录膨胀
    results = await asyncio.gather(*[_guarded(s) for s in sources], return_exceptions=True)

    items: list[dict] = []
    source_status: list[dict] = []
    for src, res in zip(sources, results, strict=True):
        if isinstance(res, BaseException):
            source_status.append({"id": src["id"], "name": src.get("name"), "status": "failed", "count": 0})
            continue
        rows, status = res
        source_status.append({"id": src["id"], "name": src.get("name"), "status": status,
                              "count": len(rows), "tier": src.get("tier"),
                              "lang": src.get("lang"), "group": src.get("group"),
                              "state_affiliated": bool(src.get("state_affiliated"))})
        items.extend(rows[:per_source])

    now = time.time()
    items = items[:MAX_ITEMS_IN_MEMORY]
    # 时间窗过滤 → 去重（先 URL 后标题）→ 聚类 → 条件过滤
    items = [it for it in items if it.get("time_ts") and (now - it["time_ts"]) <= hours * 3600]
    seen_urls: set[str] = set()
    seen_titles: set[str] = set()
    deduped: list[dict] = []
    for it in sorted(items, key=lambda x: x.get("time_ts") or 0, reverse=True):
        nurl = normalize_url(it.get("url") or "")
        ntitle = normalize_title(it.get("title") or "")[:120]
        if nurl and nurl in seen_urls:
            continue
        if ntitle and ntitle in seen_titles:
            continue
        seen_urls.add(nurl)
        seen_titles.add(ntitle)
        deduped.append(it)
    items = deduped

    cluster_items(items)
    apply_countries(items)

    wanted_categories = _filter_terms(categories)
    wanted_regions = _filter_terms(regions)
    wanted_langs = _filter_terms(langs)
    wanted_countries = {c.upper() for c in (country.split(",") if country else []) if c.strip()}
    if wanted_countries and not all(re.fullmatch(r"[A-Z]{2}", c) for c in wanted_countries):
        raise ValueError("country must be ISO2 codes")
    query = (q or "").strip().lower()
    if query:
        if len(query) > 80 or not _WINDOW_RE.match(query):
            raise ValueError("invalid q")

    selected: list[dict] = []
    for it in items:
        if wanted_categories and it.get("category") not in wanted_categories:
            continue
        if wanted_regions and it.get("region") not in wanted_regions:
            continue
        if wanted_langs and it.get("lang") not in wanted_langs:
            continue
        if int(it.get("tier") or 3) > tier_max:
            continue
        if wanted_countries and not (set(it.get("countries") or []) & wanted_countries):
            continue
        if query and query not in f"{it.get('title') or ''} {it.get('summary') or ''}".lower():
            continue
        selected.append(it)

    selected.sort(key=lambda x: (x.get("time_ts") or 0, -(x.get("cluster_size") or 1)), reverse=True)
    return {
        "generated_at": now,
        "window_hours": hours,
        "items": selected[:limit],
        "total": len(selected),
        "sources": source_status,
        "note_id": "newsNote",
    }


# ── 警铃接入：紧急关键词（三语） + tier ≤ 2 才进 macro_live 警铃流 ────────────────

_URGENT_RE = re.compile(
    r"突发|快讯|紧急|地震|海啸|爆炸|袭击|空袭|导弹|政变|撤离|遇难|坠毁|戒严|停火|核试验|"
    r"breaking|urgent|earthquake|tsunami|explosion|blast|attack|airstrike|missile|"
    r"coup|evacuat|killed|dead|crash|state of emergency|martial law|nuclear test|"
    r"速報|緊急|地震|津波|爆発|襲撃|空爆|ミサイル|クーデター|避難|死者|戒厳",
    re.IGNORECASE,
)


async def alert_items(hours: int = 6, limit: int = 60) -> list[dict]:
    """给 /macro/live/alerts 用的新闻条目：只保留 tier ≤ 2 且标题命中紧急关键词的。

    同一事件被多家报道时只出一条（同聚类取可信等级最高、其次最新的那条），并带上 cluster_size
    让 alert_priority 按多源佐证加分。
    """
    data = await aggregate(hours=hours, limit=200, per_source=20)
    picked: dict[str, dict] = {}
    for it in data.get("items") or []:
        tier = int(it.get("tier") or 3)
        if tier > 2:
            continue
        if not _URGENT_RE.search(it.get("title") or ""):
            continue
        key = it.get("cluster_id") or it["id"]
        prev = picked.get(key)
        if prev is not None and (int(prev.get("tier") or 3), -(prev.get("time_ts") or 0)) <= (tier, -(it.get("time_ts") or 0)):
            continue
        picked[key] = it
    out: list[dict] = []
    for it in picked.values():
        tier = int(it.get("tier") or 3)
        out.append({
            "id": it["id"],
            "category": "news",
            "source": f"news_t{tier}",
            "source_name": it.get("source_name"),
            "title": it.get("title"),
            "url": it.get("url"),
            "time": it.get("time"),
            "time_ts": it.get("time_ts"),
            "detail": it.get("summary"),
            "cluster_size": int(it.get("cluster_size") or 1),
            "lat": None,
            "lon": None,
            "severity": None,
        })
    out.sort(key=lambda x: x.get("time_ts") or 0, reverse=True)
    return out[:limit]


# ── 按国家聚合（GeoJSON） ──────────────────────────────────────────────────────

def by_country_features(items: list[dict]) -> list[dict]:
    """把条目按国家聚成 GeoJSON 要素：点放国家代表点，属性带条数与最高可信等级。"""
    from app.services import news_countries

    agg: dict[str, dict] = {}
    for it in items:
        for iso2 in it.get("countries") or []:
            cell = agg.setdefault(iso2, {"count": 0, "best_tier": 4, "latest_ts": 0.0,
                                         "sources": set()})
            cell["count"] += 1
            cell["best_tier"] = min(cell["best_tier"], int(it.get("tier") or 3))
            cell["latest_ts"] = max(cell["latest_ts"], it.get("time_ts") or 0.0)
            cell["sources"].add(it.get("source_id"))
    feats: list[dict] = []
    for iso2, cell in sorted(agg.items()):
        point = news_countries.representative_point(iso2)
        if point is None:
            continue
        feats.append({
            "type": "Feature",
            "geometry": {"type": "Point", "coordinates": [point[1], point[0]]},
            "properties": {
                "iso2": iso2,
                "iso3": news_countries.iso3_of(iso2),
                "count": cell["count"],
                "best_tier": cell["best_tier"],
                "latest_ts": cell["latest_ts"] or None,
                "source_count": len(cell["sources"]),
            },
        })
    return feats
