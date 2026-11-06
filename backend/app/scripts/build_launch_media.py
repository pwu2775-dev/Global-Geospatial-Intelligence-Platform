"""批量预取历史发射的维基主图 URL，落地为本地映射（一次性 / 低频运行）。

    cd backend
    python -m app.scripts.build_launch_media

背景：运行时逐条请求 Wikipedia REST summary 在本网络环境下会被 403（TLS
指纹拦截），浏览器直连也不稳定。但 en.wikipedia.org/w/api.php 的批量接口
可达，且 thumb.wikimedia.org 的图片 CDN 可达。于是把图片 URL 预先抓下来：

  · 每条发射自带的维基条目 slug（任务/载荷主图，约 3,100 个）；
  · 火箭型号名（作为没有维基条目时的兜底，按全名/去版本/前两词多候选查）；
  · 13 个主要发射场条目（最后一层兜底）。

每批 30 个标题，总共约 120 次请求，几分钟跑完。产物
app/data/space/launch_media.json 随仓库落地，运行时零外部请求。

图片版权归 Wikipedia/Wikimedia Commons 原始权利人（多为 CC / 公有领域），
本平台仅作识别用途；使用档案数据时须保留 CC BY 4.0 署名。
"""

from __future__ import annotations

import json
import time
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

DATA_DIR = Path(__file__).resolve().parents[1] / "data" / "space"
# 与 app/services/launch_archive.py 同一口径：「本地数据」页下载的副本优先
LOCAL_CSV = Path(__file__).resolve().parents[2] / "data" / "local" / "launch_archive.csv"
CSV_PATH = LOCAL_CSV if LOCAL_CSV.exists() else DATA_DIR / "launch_archive.csv"
OUT_PATH = DATA_DIR / "launch_media.json"
API = "https://en.wikipedia.org/w/api.php"
UA = "GGIP/1.0 (launch archive image index; contact: local self-hosted)"
BATCH = 30

# 项目发射场卡片中的英文维基条目 slug（src/utils/launchSites.ts），用于按场兜底
SITE_WIKI: dict[str, str] = {
    "Wenchang Space Launch Site": "Wenchang_Space_Launch_Site",
    "Jiuquan Satellite Launch Center": "Jiuquan_Satellite_Launch_Center",
    "Xichang Satellite Launch Center": "Xichang_Satellite_Launch_Center",
    "Taiyuan Satellite Launch Center": "Taiyuan_Satellite_Launch_Center",
    "Baikonur Cosmodrome": "Baikonur_Cosmodrome",
    "Plesetsk Cosmodrome": "Plesetsk_Cosmodrome",
    "Vostochny Cosmodrome": "Vostochny_Cosmodrome",
    "Kennedy Space Center": "Kennedy_Space_Center",
    "Cape Canaveral Space Force Station": "Cape_Canaveral_Space_Force_Station",
    "Vandenberg Space Force Base": "Vandenberg_Space_Force_Base",
    "Guiana Space Centre": "Guiana_Space_Centre",
    "Tanegashima Space Center": "Tanegashima_Space_Center",
    "Rocket Lab Launch Complex 1, Mahia": "Rocket_Lab_Launch_Complex_1",
}


def wiki_slug(url: str) -> str | None:
    if "/wiki/" not in url:
        return None
    slug = urllib.parse.unquote(url.split("/wiki/", 1)[1]).split("#", 1)[0].strip()
    return slug if slug and "/" not in slug and ".." not in slug else None


def rocket_candidates(name: str) -> list[str]:
    """LL2 火箭型号名 → 可能存在的维基条目标题（按优先级）。"""
    out: list[str] = []
    base = name.split("(")[0].strip()
    toks = base.split()
    trials = [base]
    if len(toks) > 1:
        trials.append(" ".join(toks[:-1]))
    if len(toks) > 2:
        trials.append(" ".join(toks[:-2]))
    if len(toks) >= 2:
        trials.append(" ".join(toks[:2]))
    if len(toks) >= 3:
        trials.append(" ".join(toks[:3]))
    for t in trials:
        t = t.strip(" |/")
        if t and t not in out:
            out.append(t)
    return out


def fetch_batch(titles: list[str]) -> dict[str, dict]:
    params = {
        "action": "query", "format": "json", "prop": "pageimages",
        "piprop": "thumbnail", "pithumbsize": "640", "redirects": "1",
        "titles": "|".join(titles),
    }
    url = f"{API}?{urllib.parse.urlencode(params)}"
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    for attempt in range(2):
        try:
            with urllib.request.urlopen(req, timeout=45) as resp:  # noqa: S310 - 固定 HTTPS 源
                data = json.loads(resp.read().decode("utf-8"))
            break
        except Exception:
            if attempt == 1:
                return {}
            time.sleep(1.5)
    q = data.get("query") or {}
    alias: dict[str, str] = {}
    for n in q.get("normalized", []):
        alias[n["from"]] = n["to"]
    for r in q.get("redirects", []):
        alias[r["from"]] = r["to"]

    def resolve(t: str) -> str:
        seen = set()
        while t in alias and t not in seen:
            seen.add(t)
            t = alias[t]
        return t

    pages = {}
    for p in (q.get("pages") or {}).values():
        th = p.get("thumbnail")
        if th and th.get("source"):
            pages[p.get("title", "")] = {
                "url": th["source"].split("?utm_")[0],
                "title": p.get("title", ""),
            }
    result: dict[str, dict] = {}
    for t in titles:
        hit = pages.get(resolve(t)) or pages.get(t.replace("_", " "))
        if hit:
            result[t.replace("_", " ")] = hit
    return result


def main() -> int:
    import csv

    rows = list(csv.DictReader(CSV_PATH.read_text(encoding="utf-8").splitlines()))
    slugs = sorted({s for r in rows if (s := wiki_slug(r.get("wikipedia") or ""))})
    rockets = sorted({r["rocket"].strip() for r in rows if r.get("rocket", "").strip()})
    candidates = sorted({c for name in rockets for c in rocket_candidates(name)} | set(SITE_WIKI.values()))
    titles = sorted(set(slugs) | set(candidates))
    print(f"基于 {CSV_PATH.name}（{'本地数据页副本' if CSV_PATH == LOCAL_CSV else '仓库内置快照'}）")
    print(f"条目 {len(slugs)} 个、火箭 {len(rockets)} 种、待查标题 {len(titles)} 个（{len(SITE_WIKI)} 个发射场）")

    by_title: dict[str, dict] = {}
    for i in range(0, len(titles), BATCH):
        batch = titles[i: i + BATCH]
        by_title.update(fetch_batch(batch))
        if (i // BATCH) % 10 == 0:
            print(f"  {i + len(batch)}/{len(titles)}，命中 {len(by_title)}")
        time.sleep(0.12)

    def lookup(name: str) -> dict | None:
        return by_title.get(name.replace("_", " "))

    by_slug = {s: hit for s in slugs if (hit := lookup(s))}
    by_rocket: dict[str, dict] = {}
    for rocket in rockets:
        for cand in rocket_candidates(rocket):
            hit = lookup(cand)
            if hit:
                by_rocket[rocket] = hit
                break
    by_site = {site: hit for site, slug in SITE_WIKI.items() if (hit := lookup(slug))}

    payload = {
        "generated": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "source": "en.wikipedia.org/w/api.php (prop=pageimages); images on thumb.wikimedia.org",
        "by_slug": by_slug, "by_rocket": by_rocket, "by_site": by_site,
    }
    OUT_PATH.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"已写入 {OUT_PATH} ({OUT_PATH.stat().st_size / 1024:.0f} KB)")
    print(f"  任务/载荷主图 {len(by_slug)}/{len(slugs)}，火箭图 {len(by_rocket)}/{len(rockets)}，发射场图 {len(by_site)}/{len(SITE_WIKI)}")
    covered = sum(1 for r in rows
                  if (wiki_slug(r.get("wikipedia") or "") in by_slug)
                  or (r.get("rocket", "").strip() in by_rocket)
                  or (r.get("site", "").strip() in by_site))
    print(f"  全部 {len(rows)} 次发射中 {covered} 次至少有一张可用图片（{covered / len(rows) * 100:.1f}%）")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
