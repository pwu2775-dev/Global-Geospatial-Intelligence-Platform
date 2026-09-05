"""核爆效应推演——纯计算层（无 I/O、无框架依赖，可完整单测）。

**模型来源**：全部采用公开出版的武器**效应**标度律，主要依据美国国防部/能源部
公开出版物 Glasstone & Dolan《The Effects of Nuclear Weapons》(1977) 第 3/7/8/9 章
的标度曲线，以及美国国会技术评估局《The Effects of Nuclear War》(OTA, 1979)
的伤亡率经验表。这些是几十年来公开发行的**后果评估**资料，公开教育工具
(如 NUKEMAP) 使用的也是同一批曲线。本模块不包含、也不需要任何武器设计信息。

**这是量级估算，不是精确预测。** 各系数在下方按效应逐项标注了拟合锚点和
适用范围。真实后果强烈依赖起爆高度、地形遮蔽、建筑形式、气象垂直廓线等
本模块未建模或只做粗略近似的因素；对外展示时必须保留这一免责说明。

模块内的量纲约定：当量 kt、距离 km、角度 degree(方位角 0=正北顺时针)、
风速 km/h、剂量率 rad/h(H+1 参考时间)。
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Any, Literal

BurstType = Literal["air", "surface"]

_EARTH_R_KM = 6371.0


# ══ 通用几何 ═════════════════════════════════════════════════════════════════

def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """两点大圆距离(km)。"""
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = p2 - p1
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * _EARTH_R_KM * math.asin(min(1.0, math.sqrt(a)))


def destination_point(lat: float, lon: float, bearing_deg: float, distance_km: float) -> tuple[float, float]:
    """从 (lat,lon) 沿方位角走 distance_km 后的坐标（球面大圆标准公式）。返回 (lat, lon)。"""
    br = math.radians(bearing_deg)
    p1 = math.radians(lat)
    l1 = math.radians(lon)
    ang = distance_km / _EARTH_R_KM
    p2 = math.asin(math.sin(p1) * math.cos(ang) + math.cos(p1) * math.sin(ang) * math.cos(br))
    l2 = l1 + math.atan2(math.sin(br) * math.sin(ang) * math.cos(p1),
                         math.cos(ang) - math.sin(p1) * math.sin(p2))
    return math.degrees(p2), math.degrees(l2)


def _norm_lon(lon: float) -> float:
    return ((lon + 180.0) % 360.0) - 180.0


def circle_polygon(lat: float, lon: float, radius_km: float, steps: int = 96) -> list[list[float]]:
    """以 (lat,lon) 为心、radius_km 为半径的球面圆，返回闭合的 [lon,lat] 环。

    用方位角扫描 + destination_point 生成，而不是"经纬度加减固定量"——后者在高纬度
    会把圆压成椭圆，在跨 180° 经线时还会撕裂（这一教训见项目 memory 中的
    map-overlay-geo-anchoring-lesson）。
    """
    ring: list[list[float]] = []
    for i in range(steps):
        plat, plon = destination_point(lat, lon, 360.0 * i / steps, radius_km)
        ring.append([_norm_lon(plon), plat])
    ring.append(ring[0][:])
    return ring


def plume_polygon(lat: float, lon: float, bearing_deg: float,
                  length_km: float, width_km: float, steps: int = 60) -> list[list[float]]:
    """沿下风方位角展开的雪茄形沉降羽流轮廓，返回闭合的 [lon,lat] 环。

    半宽廓线 h(u) = (W/2)·sin(π·u^0.8)，u 为顺风归一化距离——最大宽度出现在
    约 42% 顺风处，与 G&D 理想化沉降等值线"近爆心窄、中段最宽、远端收尖"的
    形态一致；起止两端半宽为 0，自然收成尖角。
    """
    right: list[list[float]] = []
    left: list[list[float]] = []
    for i in range(steps + 1):
        u = i / steps
        half = (width_km / 2.0) * math.sin(math.pi * (u ** 0.8))
        alat, alon = destination_point(lat, lon, bearing_deg, length_km * u)
        rlat, rlon = destination_point(alat, alon, bearing_deg + 90.0, half)
        llat, llon = destination_point(alat, alon, bearing_deg - 90.0, half)
        right.append([_norm_lon(rlon), rlat])
        left.append([_norm_lon(llon), llat])
    ring = right + left[::-1]
    ring.append(ring[0][:])
    return ring


def circle_intersection_area_km2(d_km: float, r1_km: float, r2_km: float) -> float:
    """两圆相交面积(km²)——人口暴露估算的核心：把聚落建模成一个均匀密度圆盘，
    与各毁伤环求交，按面积比例分摊人口，而不是"城市中心点落在哪个环里就算哪个环"
    （后者会把整座千万人口城市一次性算进最内环，量级完全失真）。"""
    d, r1, r2 = abs(d_km), abs(r1_km), abs(r2_km)
    if r1 <= 0 or r2 <= 0:
        return 0.0
    if d >= r1 + r2:
        return 0.0
    if d <= abs(r1 - r2):
        return math.pi * min(r1, r2) ** 2
    a1 = math.acos(max(-1.0, min(1.0, (d * d + r1 * r1 - r2 * r2) / (2 * d * r1))))
    a2 = math.acos(max(-1.0, min(1.0, (d * d + r2 * r2 - r1 * r1) / (2 * d * r2))))
    return r1 * r1 * (a1 - math.sin(2 * a1) / 2) + r2 * r2 * (a2 - math.sin(2 * a2) / 2)


def _clamp(v: float, lo: float, hi: float) -> float:
    return lo if v < lo else hi if v > hi else v


# ══ 火球 ═════════════════════════════════════════════════════════════════════

# R = C·W^0.4（G&D 第 2 章）。C 由广岛(15kt≈170m)与 1Mt(≈0.92km)两点拟合。
_FIREBALL_C = 0.0577
# 接触地爆的火球因地面反射与尘土卷入明显偏大，G&D 给出约 1.26 倍。
_FIREBALL_SURFACE_FACTOR = 1.26


def fireball_radius_km(yield_kt: float, burst: BurstType) -> float:
    """最大火球半径(km)。火球范围内一切物质汽化。"""
    r = _FIREBALL_C * (max(yield_kt, 1e-6) ** 0.4)
    return r * _FIREBALL_SURFACE_FACTOR if burst == "surface" else r


# ══ 冲击波超压 ═══════════════════════════════════════════════════════════════

# R = C·W^(1/3)（立方根标度律）。系数以 100kt 最优起爆高度空爆为锚点拟合，
# 在 10kt~5Mt 区间内与 G&D 公开曲线的偏差 <6%；锚在中段而非端点是为了让
# 误差在整个实用当量范围内均摊，而不是在一端很准另一端跑偏。
_OVERPRESSURE_C: dict[int, float] = {
    1: 1.85,    # 玻璃普遍破碎，飞溅致伤
    3: 1.08,    # 多数民用住宅严重受损
    5: 0.70,    # 多数住宅倒塌，重伤/死亡广泛
    10: 0.41,   # 钢筋混凝土建筑严重破坏
    20: 0.28,   # 坚固混凝土建筑被摧毁，接近全毁
}
#: 由内向外（超压由高到低）的标准评估档位。
OVERPRESSURE_LEVELS: tuple[int, ...] = (1, 3, 5, 10, 20)

# 接触地爆有相当一部分能量耦合进地面形成地冲击，同当量下中等超压的作用半径
# 小于"最优起爆高度"的空爆。G&D 对 5psi 量级给出约 0.7~0.8 倍。
_SURFACE_BLAST_FACTOR = 0.78


def overpressure_radius_km(yield_kt: float, psi: int, burst: BurstType) -> float:
    """给定峰值超压(psi)的作用半径(km)。"""
    if psi not in _OVERPRESSURE_C:
        raise ValueError(f"不支持的超压档位 {psi} psi，可用档位：{sorted(_OVERPRESSURE_C)}")
    r = _OVERPRESSURE_C[psi] * (max(yield_kt, 1e-6) ** (1.0 / 3.0))
    return r * _SURFACE_BLAST_FACTOR if burst == "surface" else r


def optimum_burst_height_m(yield_kt: float, psi: int = 5) -> float:
    """针对某超压档位的最优起爆高度(m)——空爆时马赫反射使该超压覆盖面积最大。
    经验式 H ≈ 60·W^(1/3) m（对 5psi 最大化），高超压档位对应更低的起爆高度。"""
    base = 60.0 * (max(yield_kt, 1e-6) ** (1.0 / 3.0))
    scale = {1: 2.2, 3: 1.4, 5: 1.0, 10: 0.7, 20: 0.45}.get(psi, 1.0)
    return base * scale


# ══ 热辐射 ═══════════════════════════════════════════════════════════════════

# R = C·W^0.41，晴朗大气(能见度约 20km)。三度烧伤锚在 1Mt≈11km；
# 二度/一度按热流阈值 r ∝ Q^(-1/2) 从三度外推（8 / 5 / 3 cal·cm⁻²）。
_THERMAL_EXP = 0.41
_THERMAL_C: dict[int, float] = {
    3: 0.648,   # 三度烧伤（全层皮肤烧毁，需植皮）
    2: 0.820,   # 二度烧伤（水疱，剧痛）
    1: 1.058,   # 一度烧伤（红斑，类似晒伤）
}


def thermal_radius_km(yield_kt: float, burn_degree: int, visibility_factor_value: float) -> float:
    """热辐射烧伤半径(km)。visibility_factor_value 为大气衰减因子(0~1)，
    由实时气象反算（见 visibility_factor）——这是本模拟接入真实天气的关键路径：
    同一枚弹在晴空和浓雾/暴雨天的热杀伤范围可以差近一倍。

    注意：热辐射需要**直视**，山体、建筑遮蔽后不会致伤，本模型未做地形遮挡判定。
    """
    c = _THERMAL_C.get(burn_degree)
    if c is None:
        raise ValueError(f"不支持的烧伤等级 {burn_degree}，可用：{sorted(_THERMAL_C)}")
    return c * (max(yield_kt, 1e-6) ** _THERMAL_EXP) * _clamp(visibility_factor_value, 0.0, 1.0)


def visibility_factor(cloud_cover: float, humidity: float, precipitation: float) -> float:
    """由实时气象反算热辐射的大气透过率因子(0.3~1.0)。

    云量散射、高湿度气溶胶吸收、降水粒子散射都会削弱到达地面的热流。
    权重是量级性的经验取值（晴空为 1.0，全阴+高湿+中雨约 0.47），不是辐射传输
    严格解；下限压在 0.3 以免在极端输入下把热杀伤算成 0。
    """
    cc = _clamp(cloud_cover, 0.0, 100.0) / 100.0
    hum = _clamp((_clamp(humidity, 0.0, 100.0) - 60.0) / 40.0, 0.0, 1.0)
    pr = _clamp(precipitation / 5.0, 0.0, 1.0)
    return _clamp(1.0 - (0.22 * cc + 0.13 * hum + 0.20 * pr), 0.3, 1.0)


# ══ 早期核辐射 ═══════════════════════════════════════════════════════════════

# R = C·W^0.205。中子/γ 在空气中按指数衰减，作用半径随当量增长极慢——
# 这正是"低当量武器的辐射杀伤相对更突出、兆吨级几乎被冲击波完全覆盖"的原因。
_PROMPT_EXP = 0.205
_PROMPT_C: dict[int, float] = {
    500: 0.712,   # 约 100% 致死（数日至数周内）
    100: 0.870,   # 明显急性放射病，部分致死
}


def prompt_radiation_radius_km(yield_kt: float, rem: int) -> float:
    """早期核辐射(起爆后 1 分钟内的中子+γ)达到指定剂量的半径(km)。"""
    c = _PROMPT_C.get(rem)
    if c is None:
        raise ValueError(f"不支持的剂量档位 {rem} rem，可用：{sorted(_PROMPT_C)}")
    return c * (max(yield_kt, 1e-6) ** _PROMPT_EXP)


# ══ 弹坑 ═════════════════════════════════════════════════════════════════════

_CRATER_C = 0.0425   # 干燥土壤/岩石，R = C·W^0.3 km
_CRATER_DEPTH_RATIO = 0.33


def crater_radius_km(yield_kt: float, burst: BurstType) -> float:
    """表观弹坑半径(km)。仅接触地爆成坑；空爆火球不触地，返回 0。"""
    if burst != "surface":
        return 0.0
    return _CRATER_C * (max(yield_kt, 1e-6) ** 0.3)


def crater_depth_m(yield_kt: float, burst: BurstType) -> float:
    return crater_radius_km(yield_kt, burst) * 1000.0 * _CRATER_DEPTH_RATIO


# ══ 放射性沉降羽流 ═══════════════════════════════════════════════════════════

@dataclass(frozen=True)
class FalloutContour:
    """一条 H+1 参考剂量率等值线的下风向轮廓参数。"""
    dose_rate: int      # rad/h @ H+1
    length_km: float    # 顺风长度
    width_km: float     # 最大宽度
    bearing_deg: float  # 下风方位角
    label: str          # 中文危害说明


# 锚点：G&D 理想化 1 Mt 接触地爆、50% 裂变当量、24 km/h(15 mph) 有效风速下的
# H+1 剂量率等值线 (dose_rate, 顺风长度 km, 最大宽度 km)。
_FALLOUT_ANCHORS: tuple[tuple[int, float, float, str], ...] = (
    (1000, 32.0, 5.0, "数十分钟内即达致死剂量，无防护无生还可能"),
    (300, 64.0, 10.0, "数小时暴露即致死，必须立即撤离"),
    (100, 116.0, 18.0, "一日内累积剂量致重度急性放射病"),
    (30, 200.0, 30.0, "需在数日内组织撤离，长期居留不可行"),
    (10, 330.0, 46.0, "显著高于本底，需限制户外活动与食品饮水管制"),
)
_FALLOUT_ANCHOR_FISSION_KT = 500.0
_FALLOUT_ANCHOR_WIND_KMH = 24.0
_MIN_EFFECTIVE_WIND_KMH = 3.0   # 静风时羽流退化成近圆形，给个下限避免长度归零


def fallout_contours(yield_kt: float, fission_fraction: float,
                     wind_speed_kmh: float, wind_bearing_deg: float,
                     burst: BurstType) -> list[FalloutContour]:
    """局地放射性沉降等值线。空爆返回空列表。

    **只有接触地爆才有显著局地沉降**：火球必须触地卷起大量土壤，裂变产物
    附着其上形成可沉降的颗粒。空爆火球不触地，裂变产物随平流层扩散成全球本底，
    不形成局地热点——这个区分是核效应评估里最容易被误解的一点，必须体现。

    强度只取决于**裂变当量**(yield × fission_fraction)：热核弹的聚变部分几乎
    不产生裂变产物，所以一枚 50% 裂变的 1Mt 氢弹，沉降规模远小于同当量纯裂变弹。

    风速直接拉长羽流（length ∝ v^0.6），风向决定羽流指向——这是本模拟接入
    实时气象最直观的一环。
    """
    if burst != "surface":
        return []
    fission_kt = max(yield_kt * _clamp(fission_fraction, 0.0, 1.0), 1e-6)
    v = max(wind_speed_kmh, _MIN_EFFECTIVE_WIND_KMH)
    y_scale = (fission_kt / _FALLOUT_ANCHOR_FISSION_KT) ** 0.45
    v_scale = (v / _FALLOUT_ANCHOR_WIND_KMH) ** 0.6
    return [
        FalloutContour(
            dose_rate=dose,
            length_km=length * y_scale * v_scale,
            width_km=width * y_scale,
            bearing_deg=wind_bearing_deg % 360.0,
            label=label,
        )
        for dose, length, width, label in _FALLOUT_ANCHORS
    ]


# ══ 人口暴露与伤亡估算 ═══════════════════════════════════════════════════════

# 各超压带的死亡率/受伤率经验值（OTA 1979《The Effects of Nuclear War》
# 及 G&D 第 12 章）。键为该环带的**内侧**超压档位，即"该带经受不低于此超压"。
_CASUALTY_RATES: dict[int, tuple[float, float]] = {
    20: (0.98, 0.02),
    10: (0.90, 0.10),
    5: (0.50, 0.40),
    3: (0.25, 0.45),
    1: (0.05, 0.25),
}

# 聚落人口密度假设(人/km²)，用于把一个人口点还原成有面积的圆盘。
_PLACE_DENSITY: dict[str, float] = {
    "city": 4000.0,
    "town": 1800.0,
    "village": 600.0,
    "suburb": 3000.0,
}
_DEFAULT_DENSITY = 3000.0


def place_radius_km(population: float, kind: str) -> float:
    """按假设密度把人口点还原成等效圆盘半径(km)。"""
    density = _PLACE_DENSITY.get(kind, _DEFAULT_DENSITY)
    return math.sqrt(max(population, 0.0) / density / math.pi)


def estimate_casualties(places: list[dict[str, Any]],
                        rings: list[tuple[int, float]]) -> dict[str, Any]:
    """按超压环带估算暴露人口与伤亡。

    places: [{"population": int, "distance_km": float, "kind": str}]，distance_km
            为聚落中心到爆心的距离。每个聚落按 place_radius_km 还原成均匀密度
            圆盘，与各环带求交后按面积比例分摊人口。
    rings:  [(psi, radius_km), ...]，顺序不限，内部按半径升序处理。

    返回 zones 按由内向外排列；每个聚落分摊出的人口总量被硬性钳制在其自身
    人口以内（环带外推半径远大于聚落尺寸时，面积比例法会溢出）。
    """
    ordered = sorted(rings, key=lambda r: r[1])
    zones = [{"psi": psi, "radius_km": radius, "population": 0.0,
              "fatalities": 0.0, "injuries": 0.0}
             for psi, radius in ordered]

    for place in places:
        pop = float(place.get("population") or 0)
        if pop <= 0:
            continue
        dist = float(place.get("distance_km") or 0)
        pr = place_radius_km(pop, str(place.get("kind") or ""))
        if pr <= 0:
            continue
        disc_area = math.pi * pr * pr
        density = pop / disc_area
        remaining = pop
        inner_area = 0.0
        for zone in zones:
            overlap = circle_intersection_area_km2(dist, pr, zone["radius_km"])
            band_area = max(overlap - inner_area, 0.0)
            inner_area = overlap
            share = min(band_area * density, remaining)
            if share <= 0:
                continue
            remaining -= share
            fatal_rate, injury_rate = _CASUALTY_RATES.get(zone["psi"], (0.0, 0.0))
            zone["population"] += share
            zone["fatalities"] += share * fatal_rate
            zone["injuries"] += share * injury_rate

    exposed = sum(z["population"] for z in zones)
    return {
        "exposed_population": exposed,
        "fatalities": round(sum(z["fatalities"] for z in zones)),
        "injuries": round(sum(z["injuries"] for z in zones)),
        "zones": [
            {"psi": z["psi"], "radius_km": round(z["radius_km"], 3),
             "population": z["population"],
             "fatalities": round(z["fatalities"]), "injuries": round(z["injuries"])}
            for z in zones
        ],
    }


# ══ 次生火灾风险 ═════════════════════════════════════════════════════════════

_FIRE_LEVELS: tuple[tuple[float, str], ...] = (
    (20, "低"), (40, "较低"), (60, "中等"), (80, "高"), (101, "极高"),
)


def fire_risk_index(temp_c: float, humidity: float,
                    wind_kmh: float, precipitation_mm: float) -> dict[str, Any]:
    """次生火灾蔓延风险指数(0~100)——热辐射点燃可燃物后，火场能否发展成
    自持的大范围火暴，主要由当地气象条件决定（广岛的火暴与长崎地形导致的
    火势受限就是这一差异的历史案例）。

    这是气象权重的经验合成，不是任何一套官方火险等级（如 FWI）的复现；
    近期降水按线性阻尼直接压低总分。
    """
    dryness = _clamp((100.0 - _clamp(humidity, 0.0, 100.0)) / 70.0, 0.0, 1.0)
    heat = _clamp((temp_c - 5.0) / 35.0, 0.0, 1.0)
    wind = _clamp(wind_kmh / 50.0, 0.0, 1.0)
    damping = _clamp(1.0 - max(precipitation_mm, 0.0) / 10.0, 0.2, 1.0)
    score = _clamp((0.30 * heat + 0.40 * dryness + 0.30 * wind) * damping * 100.0, 0.0, 100.0)
    level = next(name for threshold, name in _FIRE_LEVELS if score < threshold)
    return {"score": round(score, 1), "level": level}


# ══ 爆云经验尺寸 ═════════════════════════════════════════════════════════════

# 公开历史核爆影像/观测给出的量级锚点。爆云高度受大气稳定度、对流层顶高度、
# 起爆方式与观测时刻显著影响，因此这里不声称一条“精确公式”，而是在典型量级
# 之间做 log(yield)-log(size) 分段插值。分段比用单一幂律横跨 0.3 kt~50 Mt
# 更诚实：高当量爆云进入平流层后，尺度增长率本来就会变化。
# (yield_kt, cloud_base_m, cloud_top_m, cap_radius_m, stem_radius_m)
_CLOUD_SIZE_ANCHORS: tuple[tuple[float, float, float, float, float], ...] = (
    (0.3,       2_200.0,  7_000.0,   700.0,   140.0),
    (15.0,      6_500.0, 14_000.0, 2_800.0,   500.0),  # 广岛量级
    (300.0,    10_500.0, 18_500.0, 5_200.0, 1_150.0),
    (1_000.0,  12_500.0, 22_000.0, 7_200.0, 1_700.0),
    (50_000.0, 32_000.0, 62_000.0, 25_000.0, 6_500.0), # 沙皇炸弹量级
)
_CLOUD_SOURCE = "公开历史核爆观测的经验量级（对数分段插值）"


def _log_interpolate(yield_kt: float, value_index: int) -> float:
    """在 _CLOUD_SIZE_ANCHORS 上作 log-log 插值；区间外沿端段斜率外推。

    所有锚点在两个轴上都严格递增，所以插值和外推也保持严格单调。
    """
    log_y = math.log(yield_kt)
    anchors = _CLOUD_SIZE_ANCHORS
    if yield_kt <= anchors[0][0]:
        lo, hi = anchors[0], anchors[1]
    elif yield_kt >= anchors[-1][0]:
        lo, hi = anchors[-2], anchors[-1]
    else:
        lo, hi = anchors[0], anchors[1]
        for left, right in zip(anchors, anchors[1:], strict=True):
            if left[0] <= yield_kt <= right[0]:
                lo, hi = left, right
                break
    t = (log_y - math.log(lo[0])) / (math.log(hi[0]) - math.log(lo[0]))
    return math.exp(math.log(lo[value_index]) + t * (math.log(hi[value_index]) - math.log(lo[value_index])))


def mushroom_cloud_dimensions(yield_kt: float) -> dict[str, Any]:
    """返回抽象爆云线框的典型尺寸（相对爆心地面，单位 m）。

    这是公开历史观测量级的可视化估算，不是随时间变化的大气流体模拟；对外展示
    必须保留 ``estimated`` 与 ``source``，不得把它表述成实时观测或精确预测。
    """
    if not math.isfinite(yield_kt) or yield_kt <= 0:
        raise ValueError("核当量必须是有限正数")
    return {
        "cloud_base_m": round(_log_interpolate(yield_kt, 1), 1),
        "cloud_top_m": round(_log_interpolate(yield_kt, 2), 1),
        "cap_radius_m": round(_log_interpolate(yield_kt, 3), 1),
        "stem_radius_m": round(_log_interpolate(yield_kt, 4), 1),
        "estimated": True,
        "source": _CLOUD_SOURCE,
    }


# ══ 地形通视遮蔽 ═════════════════════════════════════════════════════════════

def terrain_visible(observer_elev_m: float, profile: list[tuple[float, float]]) -> bool:
    """爆心到某一目标点是否被沿途地形遮挡（贪心地平线扫描，与 /osint/viewshed 同一
    算法思路——目标被遮挡当且仅当途中存在一点相对观察点的仰角比目标本身更陡）。

    profile 是按距离升序排列的 [(distance_km, elevation_m), ...]，最后一项即目标点本身。
    **刻意不做曲率修正**：viewshed 面向数十公里的地形通视分析，曲率是主要误差项；
    这里只覆盖爆心到人口/设施点的短距离（通常 <50km 且关心的是几十~几百米级的
    真实地形起伏），在这个尺度上曲率修正本身引入的系统性偏差（越远的平地看起来
    越像被"压低"）反而会把平坦地形误判成被遮挡，所以不引入。

    空 profile（高程信源不可用）保守地判定为可见——不能让"没有地形数据"
    被误判成"被地形挡住了"从而悄悄抹掉暴露人口。
    """
    if not profile:
        return True
    max_ratio = float("-inf")
    visible = True
    for d_km, elev_m in profile:
        if d_km <= 0:
            continue
        ratio = (elev_m - observer_elev_m) / d_km
        visible = ratio >= max_ratio - 1e-9
        if visible:
            max_ratio = ratio
    return visible


def airburst_terrain_obstructed(burst_height_m: float, peak_relief_m: float | None) -> bool:
    """空爆高度是否被爆心周边地形挡住（火球实际会先碰到山体/高地才到设定高度）。

    peak_relief_m 是爆心周边取样到的最高点相对爆心地面的相对高度；为 None
    表示地形信源不可用，此时不武断地判定为受阻（缺数据不等于有山）。
    """
    if peak_relief_m is None:
        return False
    return burst_height_m <= peak_relief_m


# ══ 设施/聚落毁伤等级 ════════════════════════════════════════════════════════

_DAMAGE_LABELS: dict[int, str] = {
    20: "全毁", 10: "严重破坏", 5: "中度破坏", 3: "轻度破坏", 1: "玻璃破损",
}
_DAMAGE_TIERS: tuple[str, ...] = ("全毁", "严重破坏", "中度破坏", "轻度破坏", "玻璃破损", "完好")


def classify_damage(distance_km: float, rings: list[tuple[int, float]],
                    terrain_shielded: bool) -> dict[str, Any]:
    """按到爆心的距离落在哪个超压环内，给出中文毁伤等级。

    rings 为 [(psi, radius_km), ...]，取距离落入的**最高超压**档位（环越靠内越严重）。
    地形遮蔽（terrain_visible 判定为不可见）时降一档——山体/建筑能显著削弱直射的
    冲击波峰值与热辐射，但不会让毁伤直接归零（绕射与二次效应仍然存在），
    降半档到一档是量级近似而非精确力学解。
    """
    contained_psi = None
    for psi, radius_km in sorted(rings, key=lambda r: -r[0]):
        if distance_km <= radius_km:
            contained_psi = psi
            break
    severity = _DAMAGE_LABELS.get(contained_psi, "完好") if contained_psi is not None else "完好"
    if terrain_shielded:
        idx = _DAMAGE_TIERS.index(severity)
        severity = _DAMAGE_TIERS[min(idx + 1, len(_DAMAGE_TIERS) - 1)]
    return {"severity": severity, "psi_band": contained_psi}


# ══ 关键基础设施瘫痪面（电力/供水/通信）══════════════════════════════════════

# 与 simulation.py 里 _FACILITY_RULES 产出的中文分类一一对应
_UTILITY_CATEGORIES: tuple[tuple[str, str], ...] = (("电力", "power"), ("供水", "water"), ("通信", "telecom"))
_OUTAGE_STATUS_BY_SEVERITY: dict[str, str] = {
    "全毁": "全面瘫痪", "严重破坏": "大面积中断", "中度破坏": "局部中断",
    "轻度破坏": "轻微影响，短时可恢复", "玻璃破损": "基本正常", "完好": "无影响",
}


def infrastructure_outage_summary(facilities: list[dict[str, Any]]) -> dict[str, Any]:
    """按电力/供水/通信三类关键设施的毁伤情况，估算对应的中断面。

    facilities 需已带 category（中文分类）与 damage_severity（classify_damage 的输出）。
    每一类取范围内**毁伤最严重**的一处设施代表整体状态——现实中电网/供水管网/通信
    基站本就是有冗余的网络，单点损毁未必致命，但这里刻意用"最坏一处"而不是"平均"，
    因为核爆场景下关心的是"最坏情况下这片区域会不会断"，而不是设施的平均健康度；
    这是防灾语境下的保守估计，不是精确的网络拓扑分析（未建模冗余路径/备用电源）。
    destroyed_count 统计"全毁"或"严重破坏"两档，作为该类别里已确认报废的设施数量。
    范围内一处相关设施都没查到时，如实报告"无相关设施数据"，不能默认成"无影响"——
    那会把"没找到"和"找了但没事"混为一谈。
    """
    result: dict[str, Any] = {}
    for zh_category, key in _UTILITY_CATEGORIES:
        items = [f for f in facilities if f.get("category") == zh_category]
        if not items:
            result[key] = {"status": "范围内无相关设施数据", "worst_severity": None,
                           "destroyed_count": 0, "total_count": 0}
            continue
        worst = min(items, key=lambda f: _DAMAGE_TIERS.index(f["damage_severity"]))
        destroyed = sum(1 for f in items if f["damage_severity"] in ("全毁", "严重破坏"))
        result[key] = {
            "status": _OUTAGE_STATUS_BY_SEVERITY.get(worst["damage_severity"], "无影响"),
            "worst_severity": worst["damage_severity"],
            "destroyed_count": destroyed, "total_count": len(items),
        }
    return result


# ══ 武器数据库 ═══════════════════════════════════════════════════════════════

# 均为公开发表的**当量**数据（历史试验记录，及 FAS Nuclear Notebook /
# Bulletin of the Atomic Scientists 的公开估计），仅用于给推演选取一个当量数值。
# 现役型号的当量与裂变份额多为外部估计值，条目内已注明不确定性。
WEAPON_CATALOG: list[dict[str, Any]] = [
    {"id": "little-boy", "name": "Little Boy（小男孩）", "country": "美国", "year": 1945,
     "yield_kt": 15, "fission_fraction": 1.0, "category": "历史试验/实战",
     "note": "广岛，纯铀裂变枪式弹", "source": "美国官方战后评估报告"},
    {"id": "fat-man", "name": "Fat Man（胖子）", "country": "美国", "year": 1945,
     "yield_kt": 21, "fission_fraction": 1.0, "category": "历史试验/实战",
     "note": "长崎，钚内爆弹", "source": "美国官方战后评估报告"},
    {"id": "rds-1", "name": "RDS-1（首次苏联核试）", "country": "苏联", "year": 1949,
     "yield_kt": 22, "fission_fraction": 1.0, "category": "历史试验",
     "note": "苏联第一颗原子弹", "source": "公开试验记录"},
    {"id": "castle-bravo", "name": "Castle Bravo", "country": "美国", "year": 1954,
     "yield_kt": 15000, "fission_fraction": 0.77, "category": "历史试验",
     "note": "美国最大当量试验，裂变份额高、沉降污染极重", "source": "公开试验记录"},
    {"id": "tsar-bomba", "name": "沙皇炸弹 AN602", "country": "苏联", "year": 1961,
     "yield_kt": 50000, "fission_fraction": 0.03, "category": "历史试验",
     "note": "人类引爆过的最大当量装置；铅代替铀作推进层，裂变份额极低",
     "source": "公开试验记录"},
    {"id": "w76-1", "name": "W76-1（三叉戟II主力弹头）", "country": "美国",
     "yield_kt": 100, "fission_fraction": 0.5, "category": "现役型号（估计）",
     "note": "潜射弹道导弹分导弹头，数量最多的美制弹头", "source": "FAS Nuclear Notebook（估计）"},
    {"id": "w87", "name": "W87（民兵III）", "country": "美国",
     "yield_kt": 300, "fission_fraction": 0.5, "category": "现役型号（估计）",
     "note": "陆基洲际导弹弹头", "source": "FAS Nuclear Notebook（估计）"},
    {"id": "w88", "name": "W88（三叉戟II高当量）", "country": "美国",
     "yield_kt": 475, "fission_fraction": 0.5, "category": "现役型号（估计）",
     "note": "美制部署弹头中当量最高者", "source": "FAS Nuclear Notebook（估计）"},
    {"id": "b61-12", "name": "B61-12 可变当量航弹", "country": "美国",
     "yield_kt": 50, "fission_fraction": 0.5, "category": "现役型号（估计）",
     "note": "可选当量 0.3/1.5/10/50 kt，此处取最大档", "source": "FAS Nuclear Notebook（估计）"},
    {"id": "b83", "name": "B83 重型航弹", "country": "美国",
     "yield_kt": 1200, "fission_fraction": 0.5, "category": "现役型号（估计）",
     "note": "美军库存中当量最大的型号", "source": "FAS Nuclear Notebook（估计）"},
    {"id": "r36m-warhead", "name": "R-36M（SS-18）分导弹头", "country": "俄罗斯",
     "yield_kt": 800, "fission_fraction": 0.5, "category": "现役型号（估计）",
     "note": "重型洲际导弹，单枚可携带多个此级弹头", "source": "FAS Nuclear Notebook（估计）"},
    {"id": "topol-m", "name": "RT-2PM2 白杨-M", "country": "俄罗斯",
     "yield_kt": 800, "fission_fraction": 0.5, "category": "现役型号（估计）",
     "note": "公路机动洲际导弹", "source": "FAS Nuclear Notebook（估计）"},
    {"id": "df-41-warhead", "name": "DF-41 分导弹头", "country": "中国",
     "yield_kt": 250, "fission_fraction": 0.5, "category": "现役型号（估计）",
     "note": "外部估计值，官方未公布", "source": "Bulletin of the Atomic Scientists（估计）"},
    {"id": "df-5b-warhead", "name": "DF-5B 弹头", "country": "中国",
     "yield_kt": 4000, "fission_fraction": 0.5, "category": "现役型号（估计）",
     "note": "外部估计值区间 3~5 Mt，取中值", "source": "Bulletin of the Atomic Scientists（估计）"},
    {"id": "tn75", "name": "TN75（M51 潜射弹头）", "country": "法国",
     "yield_kt": 100, "fission_fraction": 0.5, "category": "现役型号（估计）",
     "note": "外部估计值", "source": "FAS Nuclear Notebook（估计）"},
    {"id": "uk-holbrook", "name": "Holbrook（英国三叉戟弹头）", "country": "英国",
     "yield_kt": 100, "fission_fraction": 0.5, "category": "现役型号（估计）",
     "note": "另有约 10kt 的低当量选项", "source": "FAS Nuclear Notebook（估计）"},
    {"id": "shakti-1", "name": "Shakti-I（1998 试验）", "country": "印度", "year": 1998,
     "yield_kt": 45, "fission_fraction": 0.6, "category": "历史试验",
     "note": "印方宣称当量，国际地震学界估计值偏低且有争议", "source": "公开试验记录（有争议）"},
    {"id": "chagai-1", "name": "Chagai-I（1998 试验）", "country": "巴基斯坦", "year": 1998,
     "yield_kt": 12, "fission_fraction": 1.0, "category": "历史试验",
     "note": "巴方宣称当量远高于此，采用国际地震学估计值", "source": "公开试验记录（有争议）"},
    {"id": "dprk-2017", "name": "2017 年朝鲜第六次核试", "country": "朝鲜", "year": 2017,
     "yield_kt": 160, "fission_fraction": 0.5, "category": "历史试验",
     "note": "由地震波反演的估计值，各机构结果 70~250 kt 不等", "source": "地震学公开反演（估计）"},
]
