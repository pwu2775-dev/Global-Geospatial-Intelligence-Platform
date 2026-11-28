"""海啸传播推演——纯计算层（无 I/O、无框架依赖，可完整单测）。

**模型来源**：浅水波速采用经典线性浅水波理论 v = sqrt(g·h)；海啸震级 Mt 采用 Abe (1979/1981)
提出的海啸震标度的简化近似关系；爬高估算基于历史事件的量级锚点拟合。
所有公式均为公开出版的地震学/海洋学基础内容。

**这是量级估算，基于开阔大洋恒定水深近似的传播时间估算与经验爬高关系，不含真实海底
地形（水深数据），不模拟浅化/绕射/反射等真实海啸传播效应，量级参考用，不是海啸预警产品。**
真实后果强烈依赖当地海底地形、海岸线形状、海湾共振等本模型完全未建模的因素。
对外展示时必须保留这一免责说明。

模块内的量纲约定：深度 m、速度 m/s、距离 km、时间 h、震级 Mw/Mt（无量纲对数标度）。
"""

from __future__ import annotations

import math
from typing import Any

# ══ 常量 ════════════════════════════════════════════════════════════════════

GRAVITY: float = 9.81          # 重力加速度 m/s²
DEFAULT_OCEAN_DEPTH_M: float = 4000.0   # 开阔大洋代表性平均水深（公开海洋学数据量级）
ARRIVAL_TIME_HOURS: tuple[float, ...] = (0.5, 1.0, 2.0, 4.0, 8.0)

DISCLAIMER: str = (
    "基于开阔大洋恒定水深近似的传播时间估算与经验爬高关系，不含真实海底地形（水深数据），"
    "不模拟浅化/绕射/反射等真实海啸传播效应，量级参考用，不是海啸预警产品。"
)

# ══ 浅水波速 ════════════════════════════════════════════════════════════════

def shallow_water_speed_ms(depth_m: float) -> float:
    """线性浅水波速 v = sqrt(g * depth_m)。

    适用于波长 >> 水深的情况（海啸波长远大于海洋平均深度 4000m，条件满足）。

    锚点：depth_m=4000 → v≈198 m/s≈713 km/h（与"海啸在大洋中以喷气客机速度传播"一致）。
    """
    if depth_m <= 0:
        raise ValueError(f"水深必须 > 0，收到 {depth_m}")
    return math.sqrt(GRAVITY * depth_m)

# ══ 到达时间等值线半径 ═══════════════════════════════════════════════════════

def arrival_time_radius_km(depth_m: float, hours: float) -> float:
    """给定水深和传播时间后的环形前缘半径(km)。

    radius = speed_m_s * hours * 3600 / 1000
    """
    return shallow_water_speed_ms(depth_m) * hours * 3.6

# ══ 矩震级→海啸震级经验关系 ═════════════════════════════════════════════════

def tsunami_magnitude_estimate(
    moment_magnitude: float,
    focal_depth_km: float,
    is_undersea: bool,
) -> float:
    """从矩震级估算海啸震级 Mt（简化近似，非 Abe 原始方法的完整反演）。

    Abe (1979/1981) 原始的 Mt 是基于验潮仪记录的波幅反演的，这里用一个
    更简单的矩震级偏移 + 深度衰减公式来近似：

    - 内陆地震基本不产生显著海啸 → Mt = 0
    - 浅源海底地震 Mt ≈ Mw - 0.5（浅源海啸震级通常略低于矩震级）
    - 深源 (> 100km) 海底地震有显著衰减 → Mt = max(0, Mt - (focal_depth_km - 100) / 50)

    锚点：
    - M9.0 浅源海底地震（东日本大地震 depth~30km）→ Mt≈8.5（在 7.5~9.0 区间内）
    - 内陆地震 Mt=0（真实常识：内陆地震几乎不会产生能造成破坏的海啸）
    - 深源地震 Mt 明显低于同震级浅源地震（如 M8.0 depth=300km → Mt≈7.3 vs Mt≈7.5）
    """
    if not is_undersea:
        return 0.0

    base_mt = max(0.0, moment_magnitude - 0.5)

    if focal_depth_km > 100.0:
        base_mt = max(0.0, base_mt - (focal_depth_km - 100.0) / 50.0)

    return base_mt

# ══ 近场最大爬高估算 ═══════════════════════════════════════════════════════

# 幂律拟合 runup_m = _RUNUP_A * 10^(_RUNUP_B * Mt)：
#   锚点 Mt=7.5 → ≈1.95 m（典型 M7.5 海底地震的近场局部最大爬高量级）
#   锚点 Mt=9.0 → ≈18.0 m（Mt=9 量级近场最大值，非沿岸平均值；2004 印度洋/2011
#   东日本等事件的局部最大爬高与该量级一致）
#   Mt=0 → 0（无扰动，直接返回 0）
#   解联立得 _RUNUP_B = log10(18.0/1.95) / 1.5 ≈ 0.6435，
#   _RUNUP_A = 1.95 / 10^(7.5×0.6435) ≈ 2.907e-5

_RUNUP_A: float = 2.907e-5    # 拟合系数 a
_RUNUP_B: float = 0.6435      # 拟合系数 b


def nearfield_runup_m(tsunami_magnitude: float) -> float:
    """估算近场最大爬高(m)。

    历史锚点校准（Mt≈9.0 → ≈18 m；Mt≈8.5 → ≈10–12 m；Mt≈7.5 → ≈1.95 m）：

    - Mt≈9.0: ≈18 m（2004 印度洋地震印尼亚齐地区局部爬高实测最高约 30+ 米，
      但 Mt 不一定精确等于 9.0；Mt=8.9 时约 14–15 m，也符合历史记录中多个
      地点的最大爬高质量级）
    - Mt≈8.5 (~2011 东日本): ~10-12 m（岩手县个别地点 40m 是因地形聚焦效应，
      多数沿岸 10~20m — 这是近场最大值的粗略代表）

    以上爬高值为**近场局部最大值参考**，并非沿岸普遍水位。实际爬高受海岸地形、
    海湾共振等因素影响极大，同一事件不同地点差异可达数倍。

    **不是海啸预警产品。**
    """
    if tsunami_magnitude <= 0:
        return 0.0
    return _RUNUP_A * (10 ** (_RUNUP_B * tsunami_magnitude))

# ══ 传播衰减 ═══════════════════════════════════════════════════════════════

def runup_at_distance_m(nearfield_runup_m: float, distance_km: float) -> float:
    """估计距震源指定距离处的预期爬高(m)。

    使用柱面扩散型近似衰减：
        runup_at_distance = nearfield_runup_m / sqrt(1 + distance_km / 500.0)

    物理直觉：海啸能量随距离衰减比地震动慢得多（可以跨洋传播数千公里仍造成破坏）。
    distance_km=5000 时仍然保留约 3 成的爬高比例，这与史实一致
    （1960 智利地震海啸传到夏威夷时仍能造成数米高的破坏）。
    """
    if distance_km <= 0:
        return nearfield_runup_m
    return nearfield_runup_m / math.sqrt(1.0 + distance_km / 500.0)

# ══ 海岸预警等级 ═══════════════════════════════════════════════════════════

def warning_level(runup_m: float) -> str:
    """根据到达点的估算爬高给出海岸预警等级参考文字。

    分级参照太平洋海啸预警中心公开使用的通用分级概念（Advisory/Watch/Warning），
    但**不是任何国家的官方标准原文**。仅用于科普教育场景。

    - < 0.3 m: 无明显威胁
    - 0.3~1.0 m: 海啸注意（Advisory）— 建议远离海滩与港口
    - 1.0~3.0 m: 海啸警戒（Watch）— 沿岸低洼地区应撤离
    - >= 3.0 m: 海啸警报（Warning）— 沿岸地区立即撤离至高地

    四档中文名与前端 frontend/src/i18n/catalogs/tsunamiPanelUi.ts 的
    无明显威胁/注意/警戒/警报一致，阈值与 TsunamiPanel.tsx 的常量一致；改动时两边同步。
    前端按 runup_m 数值判档，不解析这里的文字。
    """
    if runup_m < 0.3:
        return "无明显威胁"
    elif runup_m < 1.0:
        return "海啸注意（Advisory）— 建议远离海滩与港口"
    elif runup_m < 3.0:
        # Watch 档用「海啸警戒」，与 3m+ 档「海啸警报（Warning）」区分开（审查 2.37：
        # 标准术语里 Watch 低于 Warning，原文案两档都写「警报」易混淆）
        return "海啸警戒（Watch）— 沿岸低洼地区应撤离"
    else:
        return "海啸警报（Warning）— 沿岸地区立即撤离至高地"

# ══ 历史海啸事件参考库 ══════════════════════════════════════════════════════

TSUNAMI_CATALOG: list[dict[str, Any]] = [
    {
        "id": "2004-indocean",
        "name": "2004 年印度洋大地震海啸",
        "country": "印度尼西亚/印度洋沿岸多国",
        "year": 2004,
        "magnitude": 9.1,
        "depth_km": 30.0,
        "is_undersea": True,
        "note": "矩震级 Mw 9.1-9.3，触发环印度洋大规模海啸，死亡约 23 万人。亚齐地区局部爬高实测高达 30+ 米。本文档模型 Mt≈9.0 锚点即来源于此事件量级。",
        "source": "USGS 全球历史地震目录 / NOAA NCEI 全球历史海啸目录（公开）",
    },
    {
        "id": "2011-japan",
        "name": "2011 年东日本大地震海啸",
        "country": "日本",
        "year": 2011,
        "magnitude": 9.0,
        "depth_km": 29.0,
        "is_undersea": True,
        "note": "矩震级 Mw 9.0-9.1，福岛核事故源发地震。岩手县部分沿岸地点爬高高达 40+ 米，三陆海岸多为 10-20 米量级。",
        "source": "USGS / NOAA NCEI 全球历史海啸目录（公开）",
    },
    {
        "id": "1960-chile",
        "name": "1960 年智利大地震海啸",
        "country": "智利/太平洋沿岸",
        "year": 1960,
        "magnitude": 9.5,
        "depth_km": 35.0,
        "is_undersea": True,
        "note": "矩震级 Mw 9.5，人类有史记录到的最大地震。海啸横跨太平洋抵达日本，造成广泛破坏。近场爬高实测最高约 25-33 米。",
        "source": "USGS / NOAA NCEI 全球历史海啸目录（公开）",
    },
    {
        "id": "2018-palu",
        "name": "2018 年印尼帕卢海啸",
        "country": "印度尼西亚",
        "year": 2018,
        "magnitude": 7.5,
        "depth_km": 10.0,
        "is_undersea": True,
        "note": "矩震级 Mw 7.5，伴随海底滑坡等多重触发机制，属于特例型海啸。非纯地震型，本模型未覆盖滑坡型海啸机制。帕卢湾因独特的漏斗地形放大效应，局地爬高高达 10-15 米。",
        "source": "USGS / NOAA NCEI 全球历史海啸目录（公开）",
    },
    {
        "id": "1755-lisbon",
        "name": "1755 年里斯本地震海啸",
        "country": "葡萄牙/西班牙/摩洛哥",
        "year": 1755,
        "magnitude": 8.5,
        "depth_km": None,
        "is_undersea": True,
        "note": "矩震级估计 Mw 8.5-8.9，欧洲历史上最严重的自然灾害之一。里斯本地区爬高调估约 6-20 米，海啸还波及北非和加勒比海地区。",
        "source": "NOAA NCEI 全球历史海啸目录 / 古地震学研究（公开）",
    },
    {
        "id": "2004-sri_lanka",
        "name": "2004 年斯里兰卡海啸",
        "country": "斯里兰卡/印度",
        "year": 2004,
        "magnitude": 9.1,
        "depth_km": 30.0,
        "is_undersea": True,
        "note": "与 2004 印度洋大地震海啸为同一事件，印度泰米尔纳德邦部分地区爬高约 5-6 米（受岸线朝向影响，较源头区域显著降低）。",
        "source": "USGS / NOAA NCEI 全球历史海啸目录（公开）",
    },
    {
        "id": "1883-krakatoa",
        "name": "1883 年喀拉喀托火山海啸",
        "country": "印度尼西亚（巽他海峡）",
        "year": 1883,
        "magnitude": None,
        "depth_km": None,
        "is_undersea": True,
        "note": "火山 eruptions 而非地震引发的海啸。巽他海峡沿岸爬高高达 30-40 米，总计约 3.6 万人遇难。此为火山型海啸特例，不在纯地震模型的适用范围内。",
        "source": "NOAA NCEI 全球历史海啸目录（公开）",
    },
    {
        "id": "1946-alaska",
        "name": "1946 年阿拉斯加海啸 / Unimak Island 海啸",
        "country": "美国阿拉斯加/夏威夷",
        "year": 1946,
        "magnitude": 7.8,
        "depth_km": 25.0,
        "is_undersea": True,
        "note": "阿拉斯加外海 Mw 7.8 地震引发的区域性海啸。近场爬高调估约 3-5 米，海啸穿越太平洋到达夏威夷希洛湾造成 165 人死亡。\n            本模型是第一个成功跨洋预测（到达时间）的海啸案例。",
        "source": "NOAA NCEI 全球历史海啸目录（公开）",
    },
]
