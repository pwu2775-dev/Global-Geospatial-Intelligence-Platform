"""航天发射统计聚合 —— 基于本地历史发射档案（1957 至今）生成逐年多维序列。

设计要点：
- 一次算出全部维度（年份 × 国家/组织/任务类型/轨道/结果/专题），前端按需组装
  多序列对比图，切换专题不重复请求；
- 「国家」用运营方所属国/集团（PROVIDER_NATION 规则），另给「发射场所在国」
  口径（site_country）作为可叠加的第二口径，便于同图对比而不混淆定义；
- 载人/探月/探火/行星科学是按 mission_type + orbit + 任务名关键词识别的
  派生专题，专题之间允许重叠（如 Apollo 11 同时属载人、探月），不等于官方分类；
- 数据全部来自 launch_archive，不含任何外部请求；文件更新后按指纹重算。
"""

from __future__ import annotations

import re
from collections import defaultdict

from app.services import launch_archive as archive

# ── 运营方 → 所属国家/集团（按规则从上到下匹配，先具体后泛化）────────────────
PROVIDER_NATION: list[tuple[str, str]] = [
    (r"Soviet|Roscosmos|Russian|Russia|Khrunichev|Polyot|NPO|Energia|VKS|RVSN|"
     r"TsSKB|Yuzhnoye|Yuzhmash|Kosmotras|Eurockot|International Launch Services|"
     r"Sea Launch|Lavochkin|OKB|MVS|GNPRKZ|TsUP|Progress Rocket|Strategic Rocket|"
     r"Ministry of Space|Starsem|Rocket Space Center|Vostochny|Glavkosmos", "俄罗斯/苏联"),
    (r"United States|U\.S\.|NASA|National Aeronautics|SpaceX|United Launch Alliance|"
     r"United Space Alliance|Lockheed|Boeing|Northrop|Orbital|Rocket Lab|Blue Origin|"
     r"Virgin|Firefly|Relativity|Astra|US Air Force|US Navy|NRL|DARPA|Army|"
     r"Ball Aerospace|Sierra|Vector|Generation Orbit|Mojave|Space Dynamics|"
     r"General Dynamics|McDonnell|Grumman|Thiokol|ATK|Rockwell|Terran|Stoke|"
     r"ABL|Phantom|Corn Ranch|Air Force|Department of Defense", "美国"),
    (r"China|Chinese|CASC|CNSA|CAS Space|Expace|i[- ]?Space|LandSpace|Galactic Energy|"
     r"Space Pioneer|Orienspace|Deep Blue|Jiuzhou|Chang Guang|CGSTL|"
     r"Ministry of Aerospace|Seventh Ministry|Ministry of Machine|"
     r"Shanghai Academy|China Aerospace|Hong Kong", "中国"),
    (r"Arianespace|ESA|European|EUMETSAT|CNES|OHB|Avio|ELV|Euro|MTG|Eutelsat|"
     r"SES|Inmarsat|Ariane|National Center of Space|Science and Engineering Research|"
     r"Rocket Factory|Isar Aerospace|OHB|DLR", "欧洲"),
    (r"Indian|ISRO|Antrix|Skyroot|Agnikul", "印度"),
    (r"Japan|JAXA|Mitsubishi|NASDA|ISAS|Institute of Space|IHI|NEC|Toshiba|"
     r"Interstellar Technologies|Space One", "日本"),
    (r"Korea Aerospace|KARI|South Korea|Korean Aerospace", "韩国"),
    (r"North Korea|DPRK|NADA", "朝鲜"),
    (r"Israel|IAI", "以色列"),
    (r"Iran|ISA|Islamic Revolutionary", "伊朗"),
    (r"Brazil|AEB", "巴西"),
    (r"Australia|WRE|RAE", "澳大利亚/英国"),
]
_NATION_RX = [(re.compile(p, re.I), name) for p, name in PROVIDER_NATION]

MISSION_TYPE_ZH = {
    "Government/Top Secret": "政府/机密", "Communications": "通信", "Earth Science": "对地观测",
    "Navigation": "导航", "Test Flight": "试验飞行", "Human Exploration": "载人航天",
    "Test Target": "靶标/试验", "Astrophysics": "天体物理", "Resupply": "货运补给",
    "Robotic Exploration": "机器人探测", "Lunar Exploration": "探月", "Dedicated Rideshare": "拼车发射",
    "Planetary Science": "行星科学", "Technology": "技术验证", "Heliophysics": "日球物理",
    "Tourism": "太空旅游", "Materials Science": "材料科学", "Education": "教育",
    "Earth Observation": "对地观测", "Space Science": "空间科学", "Unknown": "未标注",
    "": "未标注",
}
ORBIT_ZH = {
    "LEO": "近地轨道 LEO", "Direct-GEO": "直接地球同步", "SSO": "太阳同步轨道",
    "Unknown": "未标注/未知", "Elliptical": "大椭圆轨道", "GTO": "地球同步转移",
    "Sub": "亚轨道", "MEO": "中地球轨道", "PO": "极地轨道", "LO": "月球轨道",
    "Helio-N/A": "日心/深空", "GSO": "地球同步轨道", "Lunar Impactor": "月球撞击",
    "GSTO": "超同步转移", "Venus": "金星", "Mars": "火星", "Venus flyby": "金星飞掠",
    "Mars flyby": "火星飞掠", "Heliocentric": "日心轨道", "Lunar": "月球转移",
    "TLI": "月球转移", "Suborbital": "亚轨道",
}
SITE_COUNTRY_ZH = {
    "USA": "美国", "Russia": "俄罗斯", "Kazakhstan": "哈萨克斯坦（拜科努尔）",
    "China": "中国", "French Guiana": "法属圭亚那（库鲁）", "Japan": "日本",
    "India": "印度", "New Zealand": "新西兰", "Pacific Ocean": "太平洋海上平台",
    "Iran": "伊朗", "Israel": "以色列", "Australia": "澳大利亚",
    "Marshall Islands": "马绍尔群岛", "South Korea": "韩国", "Kenya": "肯尼亚",
    "North Korea": "朝鲜", "Algeria": "阿尔及利亚", "Brazil": "巴西",
    "Norway": "挪威", "Spain": "西班牙", "Sweden": "瑞典",
}

TOPICS = {
    "crewed": "载人航天",
    "lunar": "探月",
    "mars": "探火",
    "planetary": "行星与深空",
}

_CREWED_RX = re.compile(
    r"Crew Dragon|Crew-|Soyuz MS|Soyuz T|Soyuz TM|Soyuz-|Shenzhou|Apollo|Mercury|"
    r"Gemini|Vostok|Voskhod|STS[- ]|Space Shuttle|New Shepard|Blue Origin NS|"
    r"Axiom|Inspiration4|Polaris Dawn|SpaceShipOne|VSS|Starliner|CST-100|"
    r"Tiangong|Mir EO|Skylab|Salyut|SpaceX Crew|Dragon 2", re.I)
_LUNAR_RX = re.compile(
    r"Lunar|Luna[- ]|\bChang'?e[ -]?\d*\b|Chandrayaan|Queqiao|SLIM|Beresheet|Peregrine|"
    r"Artemis|LRO|Danuri|CAPSTONE|Nova-C|IM-[0-9]|Hakuto|Apollo|Zond|"
    r"Lunar Reconnaissance|Intuitive Machines|Astrobotic|\bispace\b|VIPER", re.I)
# 火星关键词刻意收紧：「MER」「Mars」裸串会误伤 Mercury-Atlas / INMARSAT /
# Meridian 等大量地球任务，故用全词与具体任务名，并叠加任务类型约束（见 topics_of）
_MARS_RX = re.compile(
    r"\bMars\b|\bTianwen-1\b|\bZhurong\b|\bPerseverance\b|\bCuriosity\b|"
    r"\bMangalyaan\b|\bMars Orbiter Mission\b|\bExoMars\b|\bViking [12]\b|"
    r"\bMariner [346789]\b|\bPhobos\b|\bMAVEN\b|\bTrace Gas Orbiter\b|"
    r"\bTGO\b|\bMars Express\b|\bMSL\b|\bSpirit\b|\bOpportunity\b|"
    r"\bInSight\b|\bHope Mars\b|\bEscaPADE\b|\bMMX\b", re.I)
# 水星(Mercury)既是行星也是美国首个载人计划名，故不列为关键词，只认具体探测器
_PLANETARY_RX = re.compile(
    r"\bBepiColombo\b|\bMESSENGER\b|\bJuno\b|\bCassini\b|\bParker Solar\b|"
    r"\bSolar Orbiter\b|\bVoyager\b|\bNew Horizons\b|\bPsyche\b|\bLucy\b|"
    r"\bEuropa Clipper\b|\bHayabusa\b|\bRyugu\b|\bBennu\b|\bOSIRIS-REx\b|"
    r"\bRosetta\b|\bGiotto\b|\bAkatsuki\b|\bJUICE\b|\bUlysses\b|\bStardust\b|"
    r"\bTianwen-2\b|\bVenus Express\b|\bMagellan\b|\bDawn\b|"
    r"\bHelios\b|\bDeep Space 1\b|\bComet\b|\bAsteroid\b|"
    r"\bGalileo Orbiter\b|\bGalileo Probe\b", re.I)

_LUNAR_ORBITS = {"LO", "Lunar Impactor", "Lunar", "TLI"}

# 巨型星座任务（星链/OneWeb/柯伊伯/千帆/国网/铱星 NEXT）。近年这类发射占总数
# 三分之一上下，会显著抬高总量趋势、SpaceX/美国曲线与「通信」任务类型，
# 统计支持整体剔除后重算（exclude_mega），与全量口径并存对比。
_MEGA_RX = re.compile(
    r"Starlink|OneWeb|Kuiper|Qianfan|千帆|G60|Guowang|国网|Iridium NEXT", re.I)
MEGA_LABEL = "巨型星座"


def is_mega_constellation(row: dict) -> bool:
    return bool(_MEGA_RX.search(row.get("mission") or ""))


def nation_of(provider: str) -> str:
    for rx, name in _NATION_RX:
        if rx.search(provider or ""):
            return name
    return "其他/未归类"


def topics_of(row: dict) -> set[str]:
    mission = row.get("mission") or ""
    mtype = row.get("mission_type") or ""
    orbit = row.get("orbit") or ""
    out: set[str] = set()
    if mtype in ("Human Exploration", "Tourism") or _CREWED_RX.search(mission):
        out.add("crewed")
    if mtype == "Lunar Exploration" or orbit in _LUNAR_ORBITS or _LUNAR_RX.search(mission):
        out.add("lunar")
    planetary_mission = mtype in ("Robotic Exploration", "Planetary Science")
    if orbit.startswith("Mars") or (_MARS_RX.search(mission)
            and (planetary_mission or orbit in ("Helio-N/A", "Unknown", ""))
            and "blacksky" not in mission.lower()):
        out.add("mars")
    if (mtype in ("Planetary Science", "Heliophysics")
            or orbit in ("Venus", "Venus flyby", "Helio-N/A", "Heliocentric", "Jupiter", "Saturn")
            or _PLANETARY_RX.search(mission)):
        out.add("planetary")
    return out


def _bucket() -> dict:
    return {"all": 0, "success": 0, "failure": 0, "partial": 0}


def _add(bucket: dict, outcome: str) -> None:
    bucket["all"] += 1
    if outcome == "success":
        bucket["success"] += 1
    elif outcome == "failure":
        bucket["failure"] += 1
    elif outcome == "partial failure":
        bucket["partial"] += 1


def _rate(bucket: dict) -> float | None:
    total = bucket["all"]
    return round(bucket["success"] / total * 100, 1) if total else None


def _year_matrix(buckets: dict[str, list[dict]], year_index: dict[int, int], n: int) -> dict:
    """{实体名: {all:[逐年], success:[], failure:[], partial:[], rate:[]}}。"""
    out = {}
    for key, per_year in buckets.items():
        series = {k: [b[k] for b in per_year] for k in ("all", "success", "failure", "partial")}
        series["rate"] = [_rate(b) for b in per_year]
        series["total"] = sum(b["all"] for b in per_year)
        series["success_rate"] = _rate({"all": sum(b["all"] for b in per_year),
                                        "success": sum(b["success"] for b in per_year)})
        out[key] = series
    assert len(year_index) == n
    return out


def _ranking(matrix: dict, zh: dict | None = None, limit: int | None = None) -> list[dict]:
    rows = [{"id": k, "name": (zh or {}).get(k, k), "count": v["total"],
             "success": sum(v["success"]), "rate": v["success_rate"]}
            for k, v in matrix.items()]
    rows.sort(key=lambda r: -r["count"])
    return rows[:limit] if limit else rows


_cache: dict[str, object] = {"key": None, "data": {}}


def build(exclude_mega: bool = False) -> dict:
    """按当前档案文件指纹重算统计；exclude_mega 时剔除星链等巨型星座任务。

    两种口径分别缓存，切换不重算。
    """
    rows_all, _, meta = archive._load()
    key = (archive._fingerprint(), exclude_mega)
    cached = _cache["data"]
    if _cache["key"] == key and isinstance(cached, dict) and exclude_mega in cached:
        return cached[exclude_mega]  # type: ignore[index]

    mega_total = sum(1 for r in rows_all if is_mega_constellation(r))
    rows = [r for r in rows_all if not (exclude_mega and is_mega_constellation(r))]

    years = sorted({r["year"] for r in rows})
    yi = {y: i for i, y in enumerate(years)}
    n = len(years)

    def new_matrix() -> dict[str, list[dict]]:
        return defaultdict(lambda: [_bucket() for _ in range(n)])

    total = [_bucket() for _ in range(n)]
    by_nation = new_matrix()
    by_site_country = new_matrix()
    by_provider = new_matrix()
    by_mission = new_matrix()
    by_orbit = new_matrix()
    by_provider_type = new_matrix()
    topic_year = {t: [_bucket() for _ in range(n)] for t in TOPICS}
    topic_events: dict[str, list[dict]] = defaultdict(list)

    for r in rows:
        i = yi[r["year"]]
        outcome = r["outcome"]
        _add(total[i], outcome)
        nation = nation_of(r["provider"])
        _add(by_nation[nation][i], outcome)
        _add(by_site_country[r["site_country"] or "未标注"][i], outcome)
        _add(by_provider[r["provider"] or "未标注"][i], outcome)
        _add(by_mission[(r["mission_type"] or "未标注")][i], outcome)
        _add(by_orbit[(r["orbit"] or "未标注")][i], outcome)
        _add(by_provider_type[r["provider_type"] or "未标注"][i], outcome)
        for t in topics_of(r):
            _add(topic_year[t][i], outcome)
            topic_events[t].append({
                "date_utc": r["date_utc"], "mission": r["mission"], "provider": r["provider"],
                "rocket": r["rocket"], "site": r["site_zh"], "outcome_zh": r["outcome_zh"],
                "wikipedia": r["wikipedia"],
            })

    total_matrix = {"全部发射": {**{k: [b[k] for b in total] for k in ("all", "success", "failure", "partial")},
                                "rate": [_rate(b) for b in total],
                                "total": sum(b["all"] for b in total),
                                "success_rate": _rate({"all": sum(b["all"] for b in total),
                                                       "success": sum(b["success"] for b in total)})}}
    provider_matrix = _year_matrix(by_provider, yi, n)
    # 组织维度只保留 TOP 30 的逐年序列，其余聚合为「其他组织」，控制响应体积
    top_providers = [x["id"] for x in _ranking(provider_matrix, limit=30)]
    kept = {k: v for k, v in provider_matrix.items() if k in top_providers}
    others = [_bucket() for _ in range(n)]
    for k, v in provider_matrix.items():
        if k not in kept:
            for i in range(n):
                for field in ("all", "success", "failure", "partial"):
                    others[i][field] += v[field][i]
    kept["其他组织"] = {**{f: [b[f] for b in others] for f in ("all", "success", "failure", "partial")},
                    "rate": [_rate(b) for b in others],
                    "total": sum(b["all"] for b in others),
                    "success_rate": _rate({"all": sum(b["all"] for b in others),
                                           "success": sum(b["success"] for b in others)})}

    topics_out = {}
    for t, label in TOPICS.items():
        per_year = topic_year[t]
        topics_out[t] = {
            "label": label,
            "series": {**{f: [b[f] for b in per_year] for f in ("all", "success", "failure", "partial")},
                       "rate": [_rate(b) for b in per_year],
                       "total": sum(b["all"] for b in per_year),
                       "success_rate": _rate({"all": sum(b["all"] for b in per_year),
                                              "success": sum(b["success"] for b in per_year)})},
            "events": sorted(topic_events[t], key=lambda e: e["date_utc"], reverse=True)[:60],
        }

    data = {
        "meta": {
            "rows": meta["rows"], "snapshot_date": meta["snapshot_date"],
            "data_source": meta["data_source"], "dataset_id": meta["dataset_id"],
            "source": meta["source"], "source_url": meta["source_url"],
            "license": meta["license"], "attribution": meta["attribution"],
            "year_min": years[0], "year_max": years[-1],
            "exclude_mega": exclude_mega,
            "mega_total": mega_total,
            "rows_effective": len(rows),
            "note": "「国家」按运营方所属国/集团归类；「发射场所在国」为另一口径，两者不可混用。"
                    "载人/探月/探火/行星专题由任务类型、目标轨道与任务名关键词识别，专题间可重叠，"
                    "不等于官方分类；成功率 = 成功次数 / 全部发射（含失败与部分失败）。"
                    + ("" if exclude_mega else
                       f"含巨型星座（星链/OneWeb/柯伊伯/千帆/国网/铱星 NEXT 等）{mega_total} 次，"
                       "近三年约占总发射 1/3，可用「剔除巨型星座」开关切换口径对比。"),
        },
        "years": [str(y) for y in years],
        "total": total_matrix,
        "by_nation": _year_matrix(by_nation, yi, n),
        "by_site_country": _year_matrix(by_site_country, yi, n),
        "by_provider": kept,
        "by_provider_all": _ranking(provider_matrix),
        "by_mission_type": _year_matrix(by_mission, yi, n),
        "by_orbit": _year_matrix(by_orbit, yi, n),
        "by_provider_type": _year_matrix(by_provider_type, yi, n),
        "topics": topics_out,
        "labels": {"mission_type": MISSION_TYPE_ZH, "orbit": ORBIT_ZH,
                   "site_country": SITE_COUNTRY_ZH},
        "rankings": {
            "nation": _ranking(_year_matrix(by_nation, yi, n)),
            "site_country": _ranking(_year_matrix(by_site_country, yi, n), SITE_COUNTRY_ZH),
            "provider": _ranking(provider_matrix, limit=40),
            "mission_type": _ranking(_year_matrix(by_mission, yi, n), MISSION_TYPE_ZH),
            "orbit": _ranking(_year_matrix(by_orbit, yi, n), ORBIT_ZH),
        },
    }
    if isinstance(cached, dict):
        cached[exclude_mega] = data
        _cache["key"] = key
    return data
