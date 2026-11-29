"""信源目录探测脚本：逐个请求 news_sources.json 里的 RSS/Atom 源，验证可达性与内容。

用法（在仓库根目录或 backend/ 下均可）：
    python -I backend/scripts/probe_news_sources.py                # 探测默认目录
    python -I backend/scripts/probe_news_sources.py --proxy http://127.0.0.1:7897
    python -I backend/scripts/probe_news_sources.py --only bbc-world,un-en

对每个源先直连、失败再走代理（--proxy，默认尝试本机 Clash 混合端口 7897），
记录：HTTP 状态、条目数、最新一条的发布时间与标题、是否需要代理、解析出的格式。
结果写入 output/news-feeds/probe-report.md（人类可读）与 probe-result.json（机器可读）。
该报告不提交 git。

判定「可用」：HTTP 200 + XML 可解析 + 至少 1 条含标题与链接的条目。
判定「失效/不可达」的源不应保留在默认启用（enabled_default=false 或从目录移除）。
"""

from __future__ import annotations

import argparse
import asyncio
import json
import sys
import time
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from pathlib import Path
from urllib.parse import urlsplit

import httpx
from defusedxml import ElementTree as SafeET

REPO_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_INPUT = REPO_ROOT / "backend" / "app" / "data" / "news_sources.json"
DEFAULT_OUTPUT_DIR = REPO_ROOT / "output" / "news-feeds"
DEFAULT_PROXY = "http://127.0.0.1:7897"

# 响应体上限：RSS 通常 < 1 MB，2 MB 足够；超限视为异常源
MAX_RESPONSE_BYTES = 2_000_000
UA = "Mozilla/5.0 (compatible; GGIP-FeedProbe/1.0)"

ATOM_NS = "{http://www.w3.org/2005/Atom}"
RDF_ITEM_TAGS = ("item", f"{ATOM_NS}entry")
LINK_TEXT_TAGS = ("link", f"{ATOM_NS}link")


def _epoch(value: str) -> float | None:
    text = (value or "").strip()
    if not text:
        return None
    try:
        return parsedate_to_datetime(text).timestamp()
    except (TypeError, ValueError):
        pass
    for fmt in ("%Y-%m-%dT%H:%M:%SZ", "%Y-%m-%dT%H:%M:%S%z", "%Y-%m-%dT%H:%M:%S",
                "%Y-%m-%d %H:%M:%S", "%Y-%m-%d"):
        try:
            return datetime.strptime(text, fmt).replace(tzinfo=timezone.utc).timestamp()
        except ValueError:
            continue
    try:
        return datetime.fromisoformat(text.replace("Z", "+00:00")).timestamp()
    except ValueError:
        return None


def _iso(ts: float | None) -> str | None:
    if ts is None:
        return None
    return datetime.fromtimestamp(ts, tz=timezone.utc).strftime("%Y-%m-%d %H:%M UTC")


def parse_feed(xml_text: str) -> dict:
    """从 XML 文本解析条目（RSS 2.0 / RDF / Atom）。失败抛 ET.ParseError。"""
    root = SafeET.fromstring(xml_text.encode("utf-8", "ignore"))
    entries: list[dict] = []
    for node in root.iter("item"):
        entries.append(_entry_from_rss(node))
    for node in root.iter(f"{ATOM_NS}entry"):
        entries.append(_entry_from_atom(node))
    kind = "atom" if root.tag == f"{ATOM_NS}feed" else "rss"
    return {"kind": kind, "entries": entries}


def _entry_from_rss(node) -> dict:
    title = (node.findtext("title") or "").strip()
    link = ""
    # RSS 2.0 的 link 是元素文本；部分源把链接放在 guid permalink
    link = (node.findtext("link") or "").strip()
    if not link:
        link = (node.findtext("guid") or "").strip()
    pub = (node.findtext("pubDate")
           or node.findtext("{http://purl.org/dc/elements/1.1/}date")
           or node.findtext(f"{ATOM_NS}updated")
           or node.findtext(f"{ATOM_NS}published")
           or "").strip()
    desc = (node.findtext("description")
            or node.findtext(f"{ATOM_NS}summary")
            or node.findtext(f"{ATOM_NS}content") or "").strip()
    return {"title": title, "link": link, "date": pub, "summary": desc}


def _entry_from_atom(node) -> dict:
    title = (node.findtext(f"{ATOM_NS}title") or "").strip()
    link = ""
    for el in node.findall(f"{ATOM_NS}link"):
        href = el.get("href") or ""
        rel = el.get("rel") or "alternate"
        if href and (rel == "alternate" or not link):
            link = href
    pub = (node.findtext(f"{ATOM_NS}updated") or node.findtext(f"{ATOM_NS}published") or "").strip()
    desc = (node.findtext(f"{ATOM_NS}summary") or node.findtext(f"{ATOM_NS}content") or "").strip()
    return {"title": title, "link": link, "date": pub, "summary": desc}


async def _fetch(client: httpx.AsyncClient, url: str) -> dict:
    """单次请求：返回 {"ok", "status", "error", "xml"}。限制响应体大小。"""
    started = time.monotonic()
    try:
        async with client.stream("GET", url, headers={"User-Agent": UA}) as resp:
            status = resp.status_code
            if status != 200:
                return {"ok": False, "status": status, "error": f"HTTP {status}", "xml": None,
                        "elapsed": time.monotonic() - started}
            chunks: list[bytes] = []
            size = 0
            async for chunk in resp.aiter_bytes():
                size += len(chunk)
                if size > MAX_RESPONSE_BYTES:
                    return {"ok": False, "status": status, "error": "响应超过 2MB 上限", "xml": None,
                            "elapsed": time.monotonic() - started}
                chunks.append(chunk)
            return {"ok": True, "status": status, "error": None,
                    "xml": b"".join(chunks).decode("utf-8", "ignore"),
                    "elapsed": time.monotonic() - started}
    except httpx.HTTPError as exc:
        return {"ok": False, "status": None, "error": type(exc).__name__, "xml": None,
                "elapsed": time.monotonic() - started}


def evaluate(xml_text: str | None) -> dict:
    """解析并判定内容质量。"""
    if not xml_text:
        return {"kind": None, "entries": [], "valid": False, "reason": "无响应体"}
    try:
        parsed = parse_feed(xml_text)
    except Exception as exc:  # noqa: BLE001 - 探测脚本对任何解析错误都只记录原因
        head = xml_text[:120].replace("\n", " ")
        return {"kind": None, "entries": [], "valid": False, "reason": f"XML 解析失败: {type(exc).__name__}（开头: {head}）"}
    entries = [e for e in parsed["entries"] if e["title"]]
    with_link = [e for e in entries if e["link"].startswith(("http://", "https://"))]
    dated = [(e["title"], _epoch(e["date"])) for e in with_link]
    dated = [(t, ts) for t, ts in dated if ts is not None]
    latest = max(dated, key=lambda x: x[1]) if dated else None
    age_days = None
    if latest:
        age_days = round((time.time() - latest[1]) / 86400, 1)
    valid = len(with_link) > 0
    return {
        "kind": parsed["kind"],
        "entries": entries[:5],
        "valid": valid,
        "reason": None if valid else "无可解析条目（或条目缺标题/链接）",
        "item_count": len(with_link),
        "latest_title": latest[0][:100] if latest else None,
        "latest_ts": latest[1] if latest else None,
        "latest_age_days": age_days,
    }


async def probe_source(client_factory, src: dict, proxy: str | None, timeout: float) -> dict:
    """先直连，失败再用代理重试。返回合并结果。"""
    result: dict = {
        "id": src["id"], "name": src["name"], "url": src["url"], "group": src.get("group"),
        "category": src.get("category"), "lang": src.get("lang"), "tier": src.get("tier"),
        "enabled_default": src.get("enabled_default"),
    }
    async with client_factory(proxy=None) as client:
        attempt = await _fetch(client, src["url"])
    result["direct"] = {"status": attempt["status"], "error": attempt["error"],
                        "elapsed_s": round(attempt["elapsed"], 2)}
    if attempt["ok"]:
        result["needs_proxy"] = False
        via = attempt
    elif proxy:
        async with client_factory(proxy=proxy) as client:
            attempt2 = await _fetch(client, src["url"])
        result["proxy"] = {"status": attempt2["status"], "error": attempt2["error"],
                           "elapsed_s": round(attempt2["elapsed"], 2)}
        result["needs_proxy"] = bool(attempt2["ok"])
        via = attempt2 if attempt2["ok"] else attempt
    else:
        result["proxy"] = None
        result["needs_proxy"] = False
        via = attempt
    content = evaluate(via["xml"])
    result.update({k: content.get(k) for k in
                   ("kind", "valid", "reason", "item_count", "latest_title", "latest_ts", "latest_age_days")})
    result["final_status"] = (via["status"] if via["ok"] else None)
    result["ok"] = bool(via["ok"] and content["valid"])
    return result


async def main() -> int:
    ap = argparse.ArgumentParser(description="探测新闻信源目录")
    ap.add_argument("--input", type=Path, default=DEFAULT_INPUT, help="信源目录 JSON")
    ap.add_argument("--output-dir", type=Path, default=DEFAULT_OUTPUT_DIR, help="报告输出目录")
    ap.add_argument("--proxy", default=DEFAULT_PROXY, help="失败时使用的 HTTP 代理（空字符串禁用）")
    ap.add_argument("--timeout", type=float, default=15.0, help="单源直连超时秒数")
    ap.add_argument("--proxy-timeout", type=float, default=25.0, help="走代理时的超时秒数")
    ap.add_argument("--only", default="", help="只探测这些 id（逗号分隔）")
    ap.add_argument("--concurrency", type=int, default=6, help="并发请求数")
    args = ap.parse_args()

    data = json.loads(args.input.read_text(encoding="utf-8"))
    sources = data["sources"]
    if args.only:
        wanted = {x.strip() for x in args.only.split(",") if x.strip()}
        sources = [s for s in sources if s["id"] in wanted]

    proxy = args.proxy or None
    semaphore = asyncio.Semaphore(max(1, args.concurrency))
    client_factory = lambda **kw: httpx.AsyncClient(  # noqa: E731
        timeout=httpx.Timeout(args.timeout), follow_redirects=True, **kw)

    async def run_one(src: dict) -> dict:
        async with semaphore:
            return await probe_source(client_factory, src, proxy, args.timeout)

    started = time.monotonic()
    results = await asyncio.gather(*[run_one(s) for s in sources])
    elapsed = time.monotonic() - started

    ok_list = [r for r in results if r["ok"]]
    fail_list = [r for r in results if not r["ok"]]
    proxy_needed = [r for r in ok_list if r.get("needs_proxy")]

    args.output_dir.mkdir(parents=True, exist_ok=True)
    report = render_report(results, ok_list, fail_list, proxy_needed, elapsed, proxy)
    (args.output_dir / "probe-report.md").write_text(report, encoding="utf-8")
    (args.output_dir / "probe-result.json").write_text(
        json.dumps({"probed_at": datetime.now(timezone.utc).isoformat(),
                    "proxy": proxy, "results": results}, ensure_ascii=False, indent=2),
        encoding="utf-8")

    print(f"探测完成：{len(ok_list)}/{len(results)} 可用（其中 {len(proxy_needed)} 个需代理），"
          f"耗时 {elapsed:.0f}s；报告见 {args.output_dir / 'probe-report.md'}")
    for r in fail_list:
        print(f"  ✗ {r['id']}: {r['direct'].get('error') or r['direct'].get('status')}"
              f" / proxy={r.get('proxy') and (r['proxy'].get('error') or r['proxy'].get('status'))}"
              f" / {r.get('reason')}")
    return 0


def render_report(results, ok_list, fail_list, proxy_needed, elapsed, proxy) -> str:
    now = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    lines = [
        "# 新闻信源探测报告",
        "",
        f"- 探测时间：{now}",
        f"- 总计 {len(results)} 个源：**可用 {len(ok_list)}**，不可用 {len(fail_list)}，"
        f"其中 {len(proxy_needed)} 个可用源需要代理",
        f"- 代理：{proxy or '未使用'}（直连失败才重试代理）",
        f"- 判定标准：HTTP 200 + XML 可解析 + 至少 1 条带链接的条目；耗时 {elapsed:.0f}s",
        "",
    ]
    by_group: dict[str, list] = {}
    for r in results:
        by_group.setdefault(r.get("group") or "—", []).append(r)
    group_names = {"general": "国际/大区媒体", "economy": "经济金融", "conflict": "冲突与防务",
                   "think_tank": "智库", "official": "官方机构", "chinese": "中文",
                   "japanese": "日文", "google_news": "Google News 搜索（默认关闭）", "—": "未分组"}
    for group in group_names:
        rows = by_group.get(group, [])
        if not rows:
            continue
        lines.append(f"## {group_names[group]}（{group}）")
        lines.append("")
        lines.append("| id | 名称 | 状态 | 直连 | 代理 | 条目数 | 最新发布 | 需代理 | 默认启用 |")
        lines.append("| --- | --- | --- | --- | --- | --- | --- | --- | --- |")
        for r in sorted(rows, key=lambda x: (not x["ok"], str(x["id"]))):
            direct = r["direct"]
            direct_txt = f"HTTP {direct['status']}" if direct.get("status") else (direct.get("error") or "—")
            px = r.get("proxy")
            px_txt = "—" if px is None else (f"HTTP {px['status']}" if px.get("status") else (px.get("error") or "—"))
            latest = _iso(r.get("latest_ts")) or "—"
            age = r.get("latest_age_days")
            if age is not None:
                latest += f"（{age} 天前）"
            lines.append(
                f"| `{r['id']}` | {r['name']} | {'✅ 可用' if r['ok'] else '❌ ' + (r.get('reason') or '不可达')} "
                f"| {direct_txt} | {px_txt} | {r.get('item_count', '—')} | {latest} "
                f"| {'是' if r.get('needs_proxy') else '否'} | {'✅' if r.get('enabled_default') else '—'} |")
        lines.append("")
    if fail_list:
        lines.append("## 不可用源明细")
        lines.append("")
        for r in fail_list:
            lines.append(f"- `{r['id']}`（{r['name']}）：直连 {r['direct'].get('status') or r['direct'].get('error')}"
                         + (f"，代理 {r['proxy'].get('status') or r['proxy'].get('error')}" if r.get("proxy") else "，无代理重试")
                         + f"。原因：{r.get('reason') or '上游不可达'}")
        lines.append("")
    lines.append("## 说明")
    lines.append("")
    lines.append("- 「需代理」只表示**本机网络**直连失败：不代表源在其它网络不可用，接入后端后按服务端网络情况表现。")
    lines.append("- 状态码 403/404 常见原因：上游对非浏览器 UA 限流（403）或路径失效（404）。")
    lines.append("- `latest_age_days` 很大（>14 天）的源虽可达但更新停滞，不宜默认启用。")
    return "\n".join(lines) + "\n"


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
