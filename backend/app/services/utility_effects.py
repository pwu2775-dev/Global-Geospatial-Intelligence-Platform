"""供水供电异常推演——纯计算层（无 I/O、无框架依赖，可完整单测）。

模型定位：在用户选定的分析范围（bbox）内，假设**供给侧设施（发电站/变电站/
水厂/污水厂/泵站/水塔）整体停运**，再依据 OSM / WRI 电厂清单取回的需求侧
设施（医院/学校/工业/机场/充电站/住宅区/聚落人口）与其对电力、供水的依赖
关系，给出分设施的受影响等级与说明。

**这是量级推演，不是工程仿真。** 未建模真实电网拓扑（潮流/联络线转供）、
管网连通性与阀门分区、备用电源的实际配置——依赖表里的备用时长是公开应急
管理实践中的常见量级参考（如医院柴油发电机通常保障 24–72 小时），不是对
具体设施的实测。管线/电力线只是"选区内有这些廊道"，不代表它们必然停运。
对外展示必须保留 DISCLAIMER。

模块内量纲：容量 MW、时长 h、距离 km、人口 人。缺失就是缺失，绝不写 0。
"""

from __future__ import annotations

import math
from typing import Any

from app.services.nuclear_effects import haversine_km

DISCLAIMER = (
    "本推演假设选区内供给侧设施整体停运，按公开应急管理实践中的依赖关系与备用"
    "时长量级做分级估算；未建模真实电网拓扑与转供、管网连通性分区、备用电源的"
    "实际配置，结果是量级参考，不是工程仿真或官方评估。"
)

IMPACT_LEVEL_LABEL: dict[int, str] = {
    0: "无直接影响",
    1: "轻微",
    2: "受影响（有备用缓冲）",
    3: "严重",
}


# ══ 供给侧设施分类 ═══════════════════════════════════════════════════════════

# (tag key, tag value, utility, 中文类别)——供水供电两类供给侧基础设施。
# wastewater_plant 是旧标签、wastewater_facility 是现行标签，两者都收。
SUPPLY_RULES: tuple[tuple[str, str, str, str], ...] = (
    ("power", "plant", "power", "发电站"),
    ("power", "substation", "power", "变电站"),
    ("man_made", "water_works", "water", "自来水厂"),
    ("man_made", "wastewater_plant", "water", "污水处理厂"),
    ("man_made", "wastewater_facility", "water", "污水处理厂"),
    ("man_made", "water_tower", "water", "水塔"),
    ("man_made", "pumping_station", "water", "泵站"),
)


def classify_supply(tags: dict[str, str]) -> dict[str, str] | None:
    """OSM 标签 → 供给侧设施分类；不属于任何类别返回 None。

    供给侧允许未命名要素（一座无名变电站同样是电网节点），由调用方决定收录。
    """
    for key, value, utility, label in SUPPLY_RULES:
        if tags.get(key) == value:
            return {"utility": utility, "category": label, "kind": f"{key}={value}"}
    return None


def osm_plant_capacity_mw(tags: dict[str, str]) -> float | None:
    """从 ``plant:output:electricity`` 标签解析装机容量（MW）。

    OSM 常见写法 "50 MW"、"50MW"、"5 MW;20 MW"（多机组取求和）；
    解析不出或为 0 视为缺失，绝不写 0。
    """
    raw = tags.get("plant:output:electricity")
    if not raw:
        return None
    total = 0.0
    found = False
    for part in str(raw).replace("；", ";").split(";"):
        part = part.strip().lower()
        if not part:
            continue
        digits = ""
        for ch in part:
            if ch.isdigit() or ch == ".":
                digits += ch
            elif digits:
                break
        try:
            value = float(digits)
        except ValueError:
            continue
        if value <= 0:
            continue
        if "kw" in part and "mw" not in part:
            value /= 1000.0
        total += value
        found = True
    return total if found else None


# ══ 需求侧设施分类与依赖关系 ════════════════════════════════════════════════

# (tag key, tag value, 中文类别)——需求侧设施。landuse 类（工业区/住宅区）通常
# 未命名，由调用方对这两类放开无名收录；其余类别无名不收录（清单里只会淹没
# 真正有价值的条目，与 parse_facility 同一取舍）。
DEMAND_RULES: tuple[tuple[str, str, str], ...] = (
    ("amenity", "hospital", "医疗"),
    ("amenity", "clinic", "医疗"),
    ("amenity", "school", "学校"),
    ("amenity", "university", "学校"),
    ("amenity", "college", "学校"),
    ("amenity", "kindergarten", "学校"),
    ("amenity", "charging_station", "充电站"),
    ("aeroway", "aerodrome", "机场"),
    ("landuse", "industrial", "工业区"),
    ("landuse", "residential", "住宅区"),
    # 交通设施——全部依赖电力（牵引供电/装卸机械/信号调度），断电即中断
    ("station", "subway", "地铁"),          # railway=station + station=subway
    ("railway", "station", "铁路"),          # 城际/普速铁路车站（含高铁站）
    ("railway", "halt", "铁路"),
    ("landuse", "harbour", "港口"),
    ("amenity", "ferry_terminal", "港口"),
)

#: 允许未命名的需求侧类别——面状 landuse 要素几乎都不带 name。
DEMAND_ALLOW_UNNAMED = ("工业区", "住宅区", "港口")


# 依赖表：需求侧类别 × (电力|供水) → (影响等级 1~3, 备用缓冲时长 h 或 None,
# 停运说明)。备用时长取公开应急管理实践的常见量级：
#   - 医院柴油备用发电机通常按维持 24~72 小时设计（取保守下限 48 的量级档）；
#   - 机场塔台/跑道照明属一级负荷，通常有 UPS + 发电机双保障（取 24 量级档）；
#   - 学校/住宅/一般商业通常没有自备发电，靠市政电源。
# 这是"常见量级参考"而非对具体设施的实测，meta 与 DISCLAIMER 均已声明。
DEPENDENCY: dict[str, dict[str, tuple[int, float | None, str]]] = {
    "医疗": {
        "power": (2, 48.0, "停电：启用备用发电维持重症监护/手术/疫苗冷链，超出备用时长须转移病人"),
        "water": (3, None, "停水：手术、透析、消毒与洗涤依赖持续供水，须应急送水车保障"),
    },
    "学校": {
        "power": (2, None, "停电：照明/广播/实验与信息化设备中断，通常停课或提前放学"),
        "water": (2, 4.0, "停水：饮水与食堂供水有限缓冲，长时间停水须提前放学"),
    },
    "充电站": {
        "power": (3, None, "停电：充电桩完全停运，电动车补能中断"),
    },
    "机场": {
        "power": (2, 24.0, "停电：塔台/跑道照明/加油系统切换备用电源，起降能力下降"),
        "water": (1, 12.0, "停水：航站楼卫生与餐饮受限，飞行运行影响有限"),
    },
    "工业区": {
        "power": (3, None, "停电：生产线全面停运，流程型行业（冶金/化工）重启代价高"),
        "water": (3, None, "停水：冷却/清洗/工艺用水中断，多数流程被迫停止"),
    },
    "住宅区": {
        "power": (2, None, "停电：电梯/二次供水加压/取暖制冷设备停运，高层住户影响尤甚"),
        "water": (3, None, "停水：生活用水直接中断，依赖应急送水"),
    },
    "地铁": {
        "power": (3, None, "停电：牵引供电中断全线停运，隧道通风/排水/信号同时失电，乘客疏散困难"),
        "water": (1, 8.0, "停水：车站卫生与消防用水受限，运行影响以停电为主"),
    },
    "铁路": {
        "power": (3, None, "停电：电气化接触网失电，电力机车停运；调度/CTC/信号系统降级，跨线大面积晚点"),
    },
    "港口": {
        "power": (3, None, "停电：岸桥/场桥停机装卸中断，冷藏集装箱断电风险，船舶靠离泊作业受限"),
        "water": (1, 12.0, "停水：船舶补给与港区卫生受限，装卸以停电影响为主"),
    },
}


def assess_demand_impact(sector: str, kind: str, duration_hours: float) -> dict[str, Any]:
    """给定需求侧类别、故障类型与假设持续时长，给出该设施的影响评估。

    kind 取 "power" / "water" / "both"。返回：
    ``{"impact_level": 0~3, "power_note": str|None, "water_note": str|None,
       "power_buffer_exceeded": bool, "water_buffer_exceeded": bool}``

    假设持续时长超过该类设施的备用缓冲时（如停电 72h > 医院备用 48h），
    说明追加"备用缓冲已不足"的提示，等级不变（等级是类别属性，不是时长函数）。
    """
    deps = DEPENDENCY.get(sector, {})
    power = deps.get("power")
    water = deps.get("water")
    power_note = None
    water_note = None
    power_exceeded = False
    water_exceeded = False
    level = 0
    if kind in ("power", "both") and power is not None:
        lvl, buffer_h, note = power
        power_note = note
        level = max(level, lvl)
        if buffer_h is not None and duration_hours > buffer_h:
            power_exceeded = True
            power_note = f"{note}；假设持续 {duration_hours:g} 小时，已超出常见备用缓冲（约 {buffer_h:g} 小时）"
    if kind in ("water", "both") and water is not None:
        lvl, buffer_h, note = water
        water_note = note
        level = max(level, lvl)
        if buffer_h is not None and duration_hours > buffer_h:
            water_exceeded = True
            water_note = f"{note}；假设持续 {duration_hours:g} 小时，已超出常见缓冲（约 {buffer_h:g} 小时）"
    return {
        "impact_level": level,
        "power_note": power_note,
        "water_note": water_note,
        "power_buffer_exceeded": power_exceeded,
        "water_buffer_exceeded": water_exceeded,
    }


def classify_demand(tags: dict[str, str]) -> str | None:
    """OSM 标签 → 需求侧类别；不属于任何类别返回 None。"""
    for key, value, sector in DEMAND_RULES:
        if tags.get(key) == value:
            return sector
    return None


# ══ 聚落人口 ═════════════════════════════════════════════════════════════════

# 与 simulation.DEFAULT_POPULATION 同一口径，另补 neighbourhood/quarter 两个
# 更小的城市内聚落档位（simulation 里没有，因为核推演的暴露评估不细到街区）。
PLACE_POPULATION: dict[str, int] = {
    "city": 150_000,
    "town": 15_000,
    "suburb": 20_000,
    "village": 1_500,
    "neighbourhood": 5_000,
    "quarter": 5_000,
}


def parse_place_population(tags: dict[str, str]) -> tuple[str, int, bool] | None:
    """place 聚落标签 → (类别, 人口, 是否估算)。无坐标的判定由调用方完成。"""
    kind = tags.get("place")
    if kind not in PLACE_POPULATION:
        return None
    raw = tags.get("population")
    try:
        pop = int(float(str(raw).replace(",", "").strip()))
        estimated = False
        if pop <= 0:
            raise ValueError
    except (TypeError, ValueError):
        pop = PLACE_POPULATION[kind]
        estimated = True
    return kind, pop, estimated


# ══ 几何与网络统计 ═══════════════════════════════════════════════════════════

def line_length_km(coords: list[tuple[float, float]]) -> float:
    """折线大地长（km）。coords 为 (lat, lon) 序列，少于两点返回 0。"""
    total = 0.0
    for i in range(1, len(coords)):
        total += haversine_km(coords[i - 1][0], coords[i - 1][1], coords[i][0], coords[i][1])
    return total


def bbox_area_km2(south: float, west: float, north: float, east: float) -> float:
    """bbox 球面近似面积（km²），纬向取中点纬线的宽度。"""
    mid_lat = math.radians((south + north) / 2.0)
    width_km = math.cos(mid_lat) * 111.32 * (east - west)
    height_km = 111.32 * (north - south)
    return abs(width_km * height_km)


def dedupe_by_distance(items: list[dict], keep_keys: tuple[str, ...],
                       min_distance_km: float) -> list[dict]:
    """按 (lat, lon) 做贪心去重：先到的保留，后到的与任一已保留项距离过近则丢弃。

    用于 OSM 电厂与 WRI 电厂清单的去重——两库对同一座电厂的坐标相差常在
    数百米内，WRI 条目带真实装机容量，优先保留先放入的（调用方先放 WRI）。
    items 须含 lat/lon 键；缺坐标的条目直接保留（无处可重）。
    """
    kept: list[dict] = []
    kept_coords: list[tuple[float, float]] = []
    for item in items:
        lat, lon = item.get("lat"), item.get("lon")
        if lat is None or lon is None:
            kept.append(item)
            continue
        dup = False
        for klat, klon in kept_coords:
            if haversine_km(lat, lon, klat, klon) < min_distance_km:
                dup = True
                break
        if dup:
            continue
        kept.append(item)
        kept_coords.append((lat, lon))
    return kept


# ══ 灾害来源联动（与其他推演联动时的损毁假设）═══════════════════════════════

# 独立推演时假设选区内供给侧设施"整体停运"（上界假设）；当本推演由其他灾害
# 推演联动触发时（source_kind 非空），假设改为"选区位于该灾害影响范围内，
# 供给侧设施按经验损毁比例区间部分停运"。比例区间取公开灾后评估报告里的
# 常见量级（如台风过后区域电网约两至五成容量受损、海啸淹没区沿海设施近乎
# 全毁），是量级参考而非任何具体事件的统计。
HAZARD_DAMAGE: dict[str, dict[str, Any]] = {
    "storm": {
        "label": "台风/风暴",
        "damage_ratio": (0.3, 0.6),
        "note": "台风大风导致架空线路倒杆断线、变电站设备受损，随后是分片轮复的过程",
    },
    "flood": {
        "label": "洪水/山洪",
        "damage_ratio": (0.4, 0.8),
        "note": "低洼变电站/泵房被淹，水浸设备须干燥检测后才能复电，恢复期长于风暴",
    },
    "tsunami": {
        "label": "海啸",
        "damage_ratio": (0.6, 0.9),
        "note": "沿海低地设施直接冲毁，海啸后的断电断水集中在沿海岸线分布",
    },
    "wildfire": {
        "label": "野火",
        "damage_ratio": (0.2, 0.5),
        "note": "线路烧损与预防性主动停电并存，实际停运范围常由电力公司主动扩大以防引燃",
    },
    "earthquake": {
        "label": "地震",
        "damage_ratio": (0.5, 0.9),
        "note": "设备倾倒、母线拉断、管网多处破裂，余震还会造成二次损毁，恢复最慢",
    },
    "asteroid": {
        "label": "小行星撞击",
        "damage_ratio": (0.6, 0.9),
        "note": "撞击区直接摧毁，冲击波/火暴/地震与喷出物叠加，区域性断电断水以全面瘫痪为主",
    },
}


def hazard_outage(source_kind: str, wri_capacity_mw: float | None) -> dict[str, Any] | None:
    """给定灾害来源与选区内 WRI 装机容量，返回灾害损毁假设下的停运口径。

    返回 ``{"source_kind", "label", "damage_ratio_low/high",
    "affected_capacity_mw_low/high"(容量缺失时为 None), "note"}``；
    未知 source_kind 返回 None（调用方按参数校验拦截）。
    """
    spec = HAZARD_DAMAGE.get(source_kind)
    if spec is None:
        return None
    low, high = spec["damage_ratio"]
    cap_low = cap_high = None
    if wri_capacity_mw is not None:
        cap_low = round(wri_capacity_mw * low, 1)
        cap_high = round(wri_capacity_mw * high, 1)
    return {
        "source_kind": source_kind,
        "label": spec["label"],
        "damage_ratio_low": low,
        "damage_ratio_high": high,
        "affected_capacity_mw_low": cap_low,
        "affected_capacity_mw_high": cap_high,
        "note": spec["note"],
    }


# ══ 汇总 ═════════════════════════════════════════════════════════════════════

def power_fuel_facets(plants: list[dict]) -> list[dict]:
    """按 primary_fuel 聚合电厂（只统计有容量值的电厂的容量，缺失不写 0）。"""
    counts: dict[str, int] = {}
    caps: dict[str, list[float]] = {}
    for p in plants:
        fuel = p.get("primary_fuel") or "Other"
        counts[fuel] = counts.get(fuel, 0) + 1
        cap = p.get("capacity_mw")
        if cap is not None:
            caps.setdefault(fuel, []).append(float(cap))
    facets = [
        {"fuel": fuel, "plants": counts[fuel],
         "capacity_mw": round(sum(caps[fuel]), 1) if fuel in caps else None}
        for fuel in counts
    ]
    facets.sort(key=lambda f: -(f["capacity_mw"] if f["capacity_mw"] is not None else -1.0))
    return facets


def build_supply_summary(supply_points: list[dict], wri_capacity_mw: float | None,
                         wri_fuel_mix: list[dict]) -> dict[str, Any]:
    """供给侧汇总：分类计数 + WRI 装机容量（快照口径）+ OSM 电厂自报容量。"""
    power_counts: dict[str, int] = {}
    water_counts: dict[str, int] = {}
    osm_capacity = 0.0
    osm_capacity_known = False
    for f in supply_points:
        utility, category = f["utility"], f["category"]
        bucket = power_counts if utility == "power" else water_counts
        bucket[category] = bucket.get(category, 0) + 1
        cap = f.get("osm_capacity_mw")
        if utility == "power" and cap is not None:
            osm_capacity += cap
            osm_capacity_known = True
    return {
        "power": {
            "counts": power_counts,
            "wri_capacity_mw": round(wri_capacity_mw, 1) if wri_capacity_mw is not None else None,
            "wri_fuel_mix": wri_fuel_mix,
            "osm_capacity_mw": round(osm_capacity, 1) if osm_capacity_known else None,
        },
        "water": {"counts": water_counts},
    }


def build_demand_notes(kind: str, duration_hours: float,
                       affected_population: int | None,
                       source_kind: str | None = None) -> list[str]:
    """应急恢复要点：按故障类型（及灾害来源，如有）给出通用量级提示。"""
    notes: list[str] = []
    if source_kind is not None:
        spec = HAZARD_DAMAGE.get(source_kind)
        if spec is not None:
            notes.append(
                f"灾害来源为{spec['label']}：{spec['note']}；"
                f"本推演按 {spec['damage_ratio'][0]:.0%}~{spec['damage_ratio'][1]:.0%} "
                "的供给侧损毁比例区间估算，而非整体停运假设。"
            )
    if kind in ("power", "both"):
        notes.append(
            "电力恢复要点：医院/机场等一级负荷依赖备用发电，备用时长有限；"
            "实际电网具备联络线转供与黑启动预案，真实停电范围通常小于全设施停运假设。"
        )
    if kind in ("water", "both"):
        notes.append(
            "供水恢复要点：管网压力丧失后存在二次污染风险，恢复供水前通常须排污冲洗；"
            "医院与高程较高区域依赖二次加压，停水影响先于低压区显现。"
        )
    if affected_population is not None and affected_population > 0:
        notes.append(
            f"受影响人口按选区内 OSM 聚落标签推算（约 {affected_population:,} 人），"
            "缺人口标签的聚落按类别缺省值估算，非普查口径。"
        )
    return notes
