"""全球历史航天发射档案 —— 本地静态快照，按发射场/年份/结果/关键词检索。

数据源：mcval.org / Zenodo《Launches and the satellites they carried》
（LL2 The Space Devs + CelesTrak SATCAT + Jonathan McDowell GCAT + Wikidata
整合，CC BY 4.0）。快照覆盖 1957-10-04 起的所有轨道发射与载人亚轨道发射，
一行一次发射，自带发射场/工位、火箭、运营方、结果、任务、轨道、COSPAR
编号、维基条目与直播链接。

为什么用静态快照而不是继续打 LL2：
- LL2 匿名层只有 15 次/小时，按发射场逐页翻全库会瞬间打满；lldev 虽不限速
  但数据陈旧且受限。历史数据不追求实时，一次落地成 1.8 MB CSV 更可靠；
- 「近期/未来发射」仍走 /space/launches（LL2 实时链路），两者互不干扰；
- 文件按 mtime 指纹热加载，运行 `python -m app.scripts.update_launch_archive`
  覆盖本地 CSV 后无需重启即可读到新版。

署名（CC BY 4.0 要求）：McVal (2026), Launches and the satellites they carried,
https://mcval.org/launches/data；Built from Launch Library 2 (The Space Devs),
CelesTrak, and GCAT by Jonathan McDowell (CC-BY)。
"""

from __future__ import annotations

import csv
import threading
from pathlib import Path
from urllib.parse import unquote

from app.services import local_data

# 「本地数据」页面登记的数据集 id；用户下载/更新后优先读那份副本
LOCAL_DATASET_ID = "space-launch-archive"
# 随仓库落地的出厂快照（未下载本地副本、或用户删除本地副本时的兜底）
DATA_PATH = Path(__file__).resolve().parents[1] / "data" / "space" / "launch_archive.csv"
# 图片索引由 build_launch_media.py 一次性批量预取（运行时不访问维基，见该脚本头注）
MEDIA_PATH = Path(__file__).resolve().parents[1] / "data" / "space" / "launch_media.json"

ATTRIBUTION = (
    "McVal / Zenodo《Launches and the satellites they carried》(CC BY 4.0)，"
    "整合 Launch Library 2 (The Space Devs)、CelesTrak SATCAT 与 "
    "Jonathan McDowell GCAT；任务图片与摘要来自 Wikipedia/Wikimedia Commons。"
)
SOURCE_URL = "https://mcval.org/launches/data"

# 与前端 LAUNCH_SITES 卡片 nameEn 的别名（卡片名带工位，档案按整场归类）
SITE_ALIASES: dict[str, str] = {
    "kennedy space center lc-39a": "Kennedy Space Center",
    "cape canaveral slc-40": "Cape Canaveral Space Force Station",
    "vandenberg sfb slc-4e": "Vandenberg Space Force Base",
    "rocket lab launch complex 1": "Rocket Lab Launch Complex 1, Mahia",
}

# 常用发射场中文名；未列出的保留 CSV 原名（英文），避免臆造译名
SITE_ZH: dict[str, str] = {
    "Baikonur Cosmodrome": "拜科努尔航天发射场",
    "Plesetsk Cosmodrome": "普列谢茨克航天发射场",
    "Vostochny Cosmodrome": "东方航天发射场",
    "Svobodny Cosmodrome": "斯沃博德内航天发射场",
    "Kapustin Yar": "卡普斯京亚尔发射场",
    "Yasny / Dombarovsky": "亚斯内/多姆巴罗夫斯基发射场",
    "Barents Sea submarine launches": "巴伦支海潜艇发射",
    "Cape Canaveral Space Force Station": "卡纳维拉尔角太空军基地",
    "Kennedy Space Center": "肯尼迪航天中心",
    "Vandenberg Space Force Base": "范登堡太空军基地",
    "Wallops Flight Facility / MARS": "沃洛普斯飞行中心 / 中大西洋区域航天港",
    "SpaceX Starbase": "SpaceX 星舰基地（星港）",
    "Spaceport America": "美国航天港",
    "Mojave Air and Space Port": "莫哈韦航空航天港",
    "Pacific Spaceport Complex, Kodiak": "科迪亚克太平洋航天港",
    "Pacific Missile Range Facility": "太平洋导弹靶场",
    "Reagan Test Site, Kwajalein": "里根试验场（夸贾林）",
    "Sea Launch, Odyssey platform": "海上发射（奥德赛平台）",
    "Blue Origin Launch Site One": "蓝色起源一号发射场",
    "Spaceport Cornwall": "康沃尔航天港",
    "Guiana Space Centre": "圭亚那太空中心（库鲁）",
    "Wenchang Space Launch Site": "文昌航天发射场",
    "Jiuquan Satellite Launch Center": "酒泉卫星发射中心",
    "Xichang Satellite Launch Center": "西昌卫星发射中心",
    "Taiyuan Satellite Launch Center": "太原卫星发射中心",
    "Oriental Spaceport, Yellow Sea": "东方航天港（黄海海上发射）",
    "South China Sea sea launches": "南海海上发射",
    "Jeju offshore platform": "济州海上平台",
    "Tanegashima Space Center": "种子岛宇宙中心",
    "Uchinoura Space Center": "内之浦宇宙空间观测所",
    "Spaceport Kii": "纪伊航天港",
    "Hokkaido Spaceport": "北海道航天港",
    "Satish Dhawan Space Centre": "萨迪什·达万航天中心",
    "Naro Space Center": "罗老宇宙中心",
    "Sohae Satellite Launching Station": "西海卫星发射场",
    "Tonghae Satellite Launching Ground": "东海卫星发射场",
    "Semnan Space Center": "塞姆南航天中心",
    "Shahrud Space Center": "沙赫鲁德航天中心",
    "Palmachim Airbase": "帕尔马希姆空军基地",
    "Broglio Space Centre (San Marco)": "布罗利奥航天中心（圣马可）",
    "Alcântara Launch Center": "阿尔坎塔拉发射中心",
    "Woomera Range": "伍默拉试验场",
    "Rocket Lab Launch Complex 1, Mahia": "玛希亚火箭实验室 1 号发射场",
    "Andøya Spaceport": "安岛航天港",
    "Hammaguir": "哈马基尔发射场",
    "El Arenosillo Test Centre": "阿雷诺西略试验中心",
}

# 主要发射场坐标（lat, lon）：用于「在地图上定位」，未收录的不显示定位按钮
SITE_COORDS: dict[str, tuple[float, float]] = {
    "Baikonur Cosmodrome": (45.965, 63.305),
    "Plesetsk Cosmodrome": (62.927, 40.578),
    "Vostochny Cosmodrome": (51.884, 128.334),
    "Svobodny Cosmodrome": (51.821, 128.298),
    "Kapustin Yar": (48.565, 45.748),
    "Yasny / Dombarovsky": (50.783, 59.451),
    "Cape Canaveral Space Force Station": (28.488, -80.578),
    "Kennedy Space Center": (28.573, -80.649),
    "Vandenberg Space Force Base": (34.742, -120.572),
    "Wallops Flight Facility / MARS": (37.837, -75.479),
    "SpaceX Starbase": (25.997, -97.156),
    "Spaceport America": (32.989, -106.975),
    "Mojave Air and Space Port": (35.059, -118.152),
    "Pacific Spaceport Complex, Kodiak": (57.435, -152.337),
    "Reagan Test Site, Kwajalein": (9.048, 167.729),
    "Sea Launch, Odyssey platform": (0.0, -154.0),
    "Blue Origin Launch Site One": (31.423, -104.755),
    "Guiana Space Centre": (5.239, -52.768),
    "Wenchang Space Launch Site": (19.614, 110.951),
    "Jiuquan Satellite Launch Center": (40.961, 100.292),
    "Xichang Satellite Launch Center": (28.246, 102.027),
    "Taiyuan Satellite Launch Center": (38.849, 111.608),
    "Tanegashima Space Center": (30.391, 130.969),
    "Uchinoura Space Center": (31.252, 131.079),
    "Satish Dhawan Space Centre": (13.733, 80.235),
    "Naro Space Center": (34.432, 127.535),
    "Sohae Satellite Launching Station": (39.661, 124.705),
    "Semnan Space Center": (35.234, 53.921),
    "Palmachim Airbase": (31.898, 34.691),
    "Broglio Space Centre (San Marco)": (-2.938, 40.213),
    "Alcântara Launch Center": (-2.373, -44.396),
    "Woomera Range": (-31.198, 136.816),
    "Rocket Lab Launch Complex 1, Mahia": (-39.262, 177.864),
    "Andøya Spaceport": (69.294, 16.021),
    "Hammaguir": (30.896, -3.052),
}

OUTCOME_ZH = {"success": "成功", "failure": "失败", "partial failure": "部分失败"}

_lock = threading.Lock()
_cache: dict[str, object] = {"fingerprint": None, "rows": None, "sites": None, "meta": None}


def data_path() -> Path:
    """当前生效的 CSV：本地数据页下载的副本优先，否则用仓库内置快照。"""
    return local_data.local_file_or_none(LOCAL_DATASET_ID) or DATA_PATH


def _fingerprint() -> tuple | None:
    try:
        st = data_path().stat()
    except OSError:
        return None
    try:
        ms = MEDIA_PATH.stat()
        media = (ms.st_mtime_ns, ms.st_size)
    except OSError:
        media = None
    return (st.st_mtime_ns, st.st_size, media)


def _load_media() -> dict:
    """图片索引缺失时静默降级（档案仍可用，只是没有图）。"""
    try:
        import json
        data = json.loads(MEDIA_PATH.read_text(encoding="utf-8"))
        if not isinstance(data.get("by_slug"), dict):
            return {"by_slug": {}, "by_rocket": {}, "by_site": {}, "generated": None}
        return data
    except (OSError, ValueError):
        return {"by_slug": {}, "by_rocket": {}, "by_site": {}, "generated": None}


def _wiki_slug(url: str) -> str | None:
    """英文维基条目 URL → REST summary slug。带 / 的条目后端代理不接受，跳过。"""
    marker = "/wiki/"
    if marker not in url:
        return None
    slug = unquote(url.split(marker, 1)[1]).split("#", 1)[0].strip()
    if not slug or "/" in slug or ".." in slug:
        return None
    return slug


def _parse(text: str) -> list[dict]:
    out: list[dict] = []
    for r in csv.DictReader(text.splitlines()):
        site = (r.get("site") or "").strip()
        date = (r.get("date_utc") or "").strip()
        if not site or len(date) < 4:
            continue
        try:
            year = int(date[:4])
        except ValueError:
            continue
        rocket = (r.get("rocket") or "").strip()
        mission = (r.get("mission") or "").strip()
        outcome = (r.get("outcome") or "").strip()
        slug = _wiki_slug((r.get("wikipedia") or "").strip())
        coords = SITE_COORDS.get(site)
        item = {
            "id": (r.get("launch_id") or "").strip(),
            "date_utc": date,
            "year": year,
            "cospar": (r.get("cospar_launch") or "").strip(),
            "rocket": rocket,
            "provider": (r.get("provider") or "").strip(),
            "provider_type": (r.get("provider_type") or "").strip(),
            "site": site,
            "site_zh": SITE_ZH.get(site, site),
            "site_country": (r.get("site_country") or "").strip(),
            "pad": (r.get("pad") or "").strip(),
            "outcome": outcome,
            "outcome_zh": OUTCOME_ZH.get(outcome, outcome),
            "mission": mission,
            "mission_type": (r.get("mission_type") or "").strip(),
            "orbit": (r.get("orbit") or "").strip(),
            "payloads": (r.get("payloads_catalogued") or "").strip(),
            "wikipedia": (r.get("wikipedia") or "").strip(),
            "wiki_slug": slug,
            "webcast": (r.get("webcast") or "").strip(),
            "lat": coords[0] if coords else None,
            "lon": coords[1] if coords else None,
        }
        item["_search"] = " ".join(str(item[k]) for k in (
            "rocket", "mission", "provider", "pad", "cospar", "site", "site_zh",
            "orbit", "mission_type", "date_utc")).lower()
        out.append(item)
    return out


def _public(row: dict) -> dict:
    return {k: v for k, v in row.items() if not k.startswith("_")}


def _build_sites(rows: list[dict]) -> list[dict]:
    acc: dict[str, dict] = {}
    for r in rows:
        s = acc.setdefault(r["site"], {
            "id": r["site"], "name_zh": r["site_zh"], "country": r["site_country"],
            "lat": r["lat"], "lon": r["lon"], "count": 0, "success": 0, "failure": 0,
            "first": r["date_utc"], "last": r["date_utc"],
        })
        s["count"] += 1
        if r["outcome"] == "success":
            s["success"] += 1
        elif r["outcome"] == "failure":
            s["failure"] += 1
        s["first"] = min(s["first"], r["date_utc"])
        s["last"] = max(s["last"], r["date_utc"])
    return sorted(acc.values(), key=lambda x: (-x["count"], x["id"]))


def _load() -> tuple[list[dict], list[dict], dict]:
    fp = _fingerprint()
    with _lock:
        if _cache["fingerprint"] == fp and _cache["rows"] is not None:
            return _cache["rows"], _cache["sites"], _cache["meta"]  # type: ignore
        if fp is None:
            raise FileNotFoundError(f"历史发射快照缺失: {data_path()}")
        active = data_path()
        rows = _parse(active.read_text(encoding="utf-8"))
        if not rows:
            raise ValueError("历史发射快照为空或格式不符")
        # 图片 URL 已在构建期批量解析并落地，运行时零外部请求：
        # 任务/载荷主图 → 火箭型号图 → 发射场图，逐级兜底
        media = _load_media()
        for r in rows:
            hit = (media["by_slug"].get(r["wiki_slug"] or "")
                   or media["by_rocket"].get(r["rocket"])
                   or media["by_site"].get(r["site"]))
            r["image"] = hit.get("url") if hit else None
            r["image_title"] = hit.get("title") if hit else None
        sites = _build_sites(rows)
        meta = {
            "source": "mcval.org / Zenodo — Launches and the satellites they carried",
            "source_url": SOURCE_URL,
            "license": "CC BY 4.0",
            "attribution": ATTRIBUTION,
            "rows": len(rows),
            "sites": len(sites),
            "first": rows[0]["date_utc"],
            "last": max(r["date_utc"] for r in rows),
            "year_min": min(r["year"] for r in rows),
            "year_max": max(r["year"] for r in rows),
            "snapshot_date": max(r["date_utc"] for r in rows)[:10],
            "images": sum(1 for r in rows if r["image"]),
            "media_generated": media.get("generated"),
            "dataset_id": LOCAL_DATASET_ID,
            "data_source": "local-data" if active != DATA_PATH else "builtin",
            "update_command": "python -m app.scripts.update_launch_archive",
            "media_command": "python -m app.scripts.build_launch_media",
        }
        _cache.update({"fingerprint": fp, "rows": rows, "sites": sites, "meta": meta})
        return rows, sites, meta


def normalize_site(site: str | None) -> str | None:
    """前端发射场卡片 nameEn（带工位）→ 档案 site 名；已是档案名则原样返回。"""
    if not site:
        return None
    key = site.strip()
    return SITE_ALIASES.get(key.lower(), key)


def meta() -> dict:
    return dict(_load()[2])


def sites() -> list[dict]:
    return [dict(s) for s in _load()[1]]


def query(
    site: str | None = None,
    year_from: int | None = None,
    year_to: int | None = None,
    outcome: str | None = None,
    q: str | None = None,
    limit: int = 30,
    offset: int = 0,
    order: str = "desc",
) -> dict:
    """内存筛选 + 分页；返回当前筛选下的全量统计（不受分页影响）。"""
    rows = _load()[0]
    site_norm = normalize_site(site)
    needle = (q or "").strip().lower()
    matched = [
        r for r in rows
        if (site_norm is None or r["site"] == site_norm)
        and (year_from is None or r["year"] >= year_from)
        and (year_to is None or r["year"] <= year_to)
        and (not outcome or r["outcome"] == outcome)
        and (not needle or needle in r["_search"])
    ]
    total = len(matched)
    success = sum(1 for r in matched if r["outcome"] == "success")
    failure = sum(1 for r in matched if r["outcome"] == "failure")
    partial = sum(1 for r in matched if r["outcome"] == "partial failure")
    years = [r["year"] for r in matched]
    distinct_sites = len({r["site"] for r in matched})
    # 同一分钟多次发射时保持 CSV 原序，只按日期字符串排序
    matched.sort(key=lambda r: r["date_utc"], reverse=(order != "asc"))
    page = matched[offset: offset + limit]
    return {
        "items": [_public(r) for r in page],
        "total": total,
        "offset": offset,
        "limit": limit,
        "stats": {
            "total": total,
            "success": success,
            "failure": failure,
            "partial": partial,
            "success_rate": round(success / total * 100, 1) if total else None,
            "first_year": min(years) if years else None,
            "last_year": max(years) if years else None,
            "sites": distinct_sites,
        },
    }
