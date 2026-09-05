"""地震烈度推演——纯计算层（无 I/O、无框架依赖，可完整单测）。

**模型来源**：全部采用公开出版的地震学经验关系——
- 震中烈度-震级关系 I0 ≈ 1.5·M - 1.0：中文地震工程手册与地震学教材中被广泛引用的
  量级关系（不是任何国家官方发布的精确公式）；
- 距离衰减 I(R) = I0 - b·ln(1 + R/R0)：标准地震烈度衰减关系的通用对数形式，与
  中国工程界常用的地震动/烈度衰减关系（如俞言祥等按震级分段拟合的关系式）同型，
  本模块按任务规格取固定常数 b=3.0、R0=10.0；
- 烈度定性描述：GB/T 17742《中国地震烈度表》公开表格的简化转述；
- 建筑破坏比例：按上述烈度表定性描述与公开震后调查给出的破坏量级校准的分段表，
  **不是任何一套精确易损性曲线**（真实比例强烈依赖结构类型、设防水平与年代）；
- 伤亡率：参考历史地震公开伤亡统计的量级校准经验值。

**这是量级估算，不是地震预测，也不是精确工程计算。** 真实烈度衰减强烈依赖区域
地质构造与传播路径，不同地震目录给出的烈度可以相差 ±1 度；场地条件（Vs30）、
方向性效应、建筑抗震性能、发震时刻等因素本模块均未建模或仅粗略近似；
对外展示时必须保留 DISCLAIMER 免责说明。

模块内量纲约定：震级 M（矩震级量级，无量纲）、深度/距离 km、
烈度按中国 I~XII 标度（内部浮点，展示四舍五入到整数）、高程 m。
"""

from __future__ import annotations

import math
from typing import Any

DISCLAIMER = (
    "本推演基于公开出版的地震学经验关系（震中烈度-震级经验式、对数距离衰减关系、"
    "GB/T 17742《中国地震烈度表》定性描述），用于后果评估与防灾研究的量级估算，"
    "不是地震预测，也不是精确工程计算。真实烈度与破坏强烈依赖场地条件(Vs30)、"
    "传播路径与方向性效应、建筑抗震性能、发震时刻等本模型未建模或仅粗略近似的因素。"
)

def _clamp(v: float, lo: float, hi: float) -> float:
    return lo if v < lo else hi if v > hi else v


# ══ 烈度衰减 ═════════════════════════════════════════════════════════════════

# I0 = 1.5·M - 1.0：震中烈度的震级经验关系。**量级近似，不是某国官方精确公式**——
# 真实衰减强烈依赖区域地质构造与传播路径，不同地震目录给出的系数差异可达 ±1 度。
# 锚点：M5→6.5、M6→8.0、M7→9.5、M8→11.0（单测按 ±0.5 区间校验）。
_I0_SLOPE = 1.5
_I0_INTERCEPT = -1.0

# 对数衰减常数：I(R) = I0 - b·ln(1 + R/R0)。b 取公开衰减关系中常见斜率（约 2~4）
# 的中值；R0=10km 与浅源地震的典型震源深度同量级，控制近场衰减曲率。
_ATTENUATION_B = 3.0
_ATTENUATION_R0 = 10.0

_INTENSITY_MIN = 0.0    # 烈度下限钳制：模型远场外推到负值无物理意义
_INTENSITY_MAX = 12.0   # 中国地震烈度表最高 XII 度


def _validate_inputs(magnitude: float, depth_km: float, epicentral_distance_km: float) -> None:
    if not math.isfinite(magnitude) or magnitude <= 0:
        raise ValueError(f"震级必须是正有限数，收到 {magnitude}")
    if not math.isfinite(depth_km) or depth_km < 0:
        raise ValueError(f"震源深度(km)必须是非负有限数，收到 {depth_km}")
    if not math.isfinite(epicentral_distance_km) or epicentral_distance_km < 0:
        raise ValueError(f"震中距(km)必须是非负有限数，收到 {epicentral_distance_km}")


def _raw_intensity(magnitude: float, depth_km: float, epicentral_distance_km: float) -> float:
    """未钳制的原始烈度：震源距离用斜距 sqrt(震中距² + 深度²)。"""
    i0 = _I0_SLOPE * magnitude + _I0_INTERCEPT
    hypocentral = math.sqrt(epicentral_distance_km ** 2 + depth_km ** 2)
    return i0 - _ATTENUATION_B * math.log(1.0 + hypocentral / _ATTENUATION_R0)


def intensity_at_distance(magnitude: float, depth_km: float, epicentral_distance_km: float) -> float:
    """震中距 epicentral_distance_km(km) 处的地震烈度（中国 I~XII 标度，浮点）。

    内部计算保留浮点，展示端再四舍五入到整数；结果钳制在 [0, 12]。
    局限性：单一各向同性对数衰减，不区分区域路径效应、方向性效应与场地分类，
    与任何一次真实地震的实测烈度分布都可能相差 ±1 度甚至更多。
    """
    _validate_inputs(magnitude, depth_km, epicentral_distance_km)
    return _clamp(_raw_intensity(magnitude, depth_km, epicentral_distance_km),
                  _INTENSITY_MIN, _INTENSITY_MAX)


#: 烈度圈分级阈值（VI~XI，中国烈度表整数度）。API 层据此生成等震圈。
INTENSITY_LEVELS: tuple[float, ...] = (6.0, 7.0, 8.0, 9.0, 10.0, 11.0)

#: 各整数烈度的定性描述——GB/T 17742《中国地震烈度表》公开表格的简化转述，
#: 只保留房屋破坏主特征，省略了该表中仪器观测、人的感觉、地表现象等完整分栏。
INTENSITY_LABEL: dict[int, str] = {
    6: "VI度 — 少数房屋轻微损坏，人有感觉，家具晃动",
    7: "VII度 — 房屋轻微破坏，部分墙体开裂",
    8: "VIII度 — 房屋中等破坏，多数建筑不同程度受损",
    9: "IX度 — 房屋严重破坏，部分倒塌",
    10: "X度 — 大多数房屋倒塌",
    11: "XI度 — 建筑普遍毁坏，地表大规模变形",
}


def intensity_radius_km(magnitude: float, depth_km: float, intensity_threshold: float) -> float:
    """给定烈度阈值的等震圈半径(km，**震中距**)——对对数衰减公式的解析反解：

        I0 - b·ln(1 + R_h/R0) = threshold
      → R_h = R0·(e^((I0-threshold)/b) - 1)          （斜距）
      → R_e = sqrt(R_h² - depth²)                     （震中距，勾股换算）

    threshold ≥ I0（震中烈度都达不到）或 R_h ≤ depth（深震使该烈度到不了地表）
    时返回 0.0，与正向公式的钳制行为严格自洽（intensity_at_distance(R_e) 精确
    还原 threshold，见单测往返断言）。
    """
    _validate_inputs(magnitude, depth_km, 0.0)
    i0 = _I0_SLOPE * magnitude + _I0_INTERCEPT
    if intensity_threshold >= i0:
        return 0.0
    hypocentral_r = _ATTENUATION_R0 * (
        math.exp((i0 - intensity_threshold) / _ATTENUATION_B) - 1.0
    )
    if hypocentral_r <= depth_km:
        return 0.0
    return math.sqrt(hypocentral_r ** 2 - depth_km ** 2)


# ══ 建筑易损性（简化经验模型）══════════════════════════════════════════════════

# 各整数烈度锚点上的五档破坏比例。按 GB/T 17742 烈度表的定性描述与公开震后
# 调查给出的破坏量级校准（VI≈少数轻微损坏、VIII≈中等破坏、XI≈普遍毁坏），
# **是自洽的量级校准表，不是编自某套精确易损性曲线**：真实比例强烈依赖结构
# 类型（砌体/框架/木构）、设防年代与施工质量，本表未区分结构类型。
# 锚点间按烈度线性插值；<5 与 >12 分别钳到端点锚。每行合计恒为 1.0。
_DAMAGE_ANCHORS: tuple[tuple[float, dict[str, float]], ...] = (
    (5.0,  {"none": 1.00, "slight": 0.00, "moderate": 0.00, "severe": 0.00, "collapse": 0.00}),
    (6.0,  {"none": 0.90, "slight": 0.09, "moderate": 0.01, "severe": 0.00, "collapse": 0.00}),
    (7.0,  {"none": 0.70, "slight": 0.22, "moderate": 0.07, "severe": 0.01, "collapse": 0.00}),
    (8.0,  {"none": 0.40, "slight": 0.35, "moderate": 0.17, "severe": 0.06, "collapse": 0.02}),
    (9.0,  {"none": 0.15, "slight": 0.30, "moderate": 0.30, "severe": 0.17, "collapse": 0.08}),
    (10.0, {"none": 0.04, "slight": 0.12, "moderate": 0.24, "severe": 0.32, "collapse": 0.28}),
    (11.0, {"none": 0.02, "slight": 0.06, "moderate": 0.14, "severe": 0.33, "collapse": 0.45}),
    (12.0, {"none": 0.01, "slight": 0.03, "moderate": 0.08, "severe": 0.28, "collapse": 0.60}),
)
_DAMAGE_KEYS: tuple[str, ...] = ("none", "slight", "moderate", "severe", "collapse")


def building_damage_ratio(intensity: float) -> dict[str, float]:
    """烈度 → 五档建筑破坏比例 {"none","slight","moderate","severe","collapse"}。

    在整数烈度锚点表上做分段线性插值，合计恒为 1.0；severe+collapse 占比随烈度
    单调不减。烈度 <5 或 >12 钳到端点锚（VI 度以下 collapse 恒为 0，与烈度表
    "无房屋倒塌"的定性描述一致）。
    """
    if not math.isfinite(intensity):
        raise ValueError(f"烈度必须是有限数，收到 {intensity}")
    lo_i, _ = _DAMAGE_ANCHORS[0]
    hi_i, _ = _DAMAGE_ANCHORS[-1]
    x = _clamp(intensity, lo_i, hi_i)
    for (a_i, a_d), (b_i, b_d) in zip(_DAMAGE_ANCHORS, _DAMAGE_ANCHORS[1:], strict=True):
        if x <= b_i:
            t = (x - a_i) / (b_i - a_i)
            return {k: a_d[k] + (b_d[k] - a_d[k]) * t for k in _DAMAGE_KEYS}
    return dict(_DAMAGE_ANCHORS[-1][1])   # x == 12 时上一循环已覆盖，理论上不可达


# ══ 场地条件说明（仅文字标注，不做数值修正）════════════════════════════════════

def site_condition_note(elevation_m: float) -> str:
    """按震中高程给一句场地条件说明——**不修改烈度数值**，只提示模型局限性：
    本模块没有 Vs30 场地分类数据，松软沉积层的放大效应、山地的次生地质灾害
    都无法定量建模，只能用文字如实告知用户。"""
    if elevation_m < 50:
        return ("震中位于低洼平原，若为松软沉积层可能存在场地放大效应"
                "（本模型未纳入 Vs30 场地分类修正）")
    if elevation_m < 500:
        return "震中地形起伏适中"
    return "震中位于山地/高原地形，可能伴随滑坡/崩塌次生灾害（本模型未建模）"


# ══ 人员伤亡估算 ═════════════════════════════════════════════════════════════

# 各破坏档位的死亡率/受伤率（占该档位涉及人口的比例）。参考历史地震公开伤亡
# 统计的量级校准：倒塌建筑内死亡率约一成、受伤率约三成；严重破坏以受伤为主。
# **实际强烈依赖建筑抗震标准、人口密度、发震时刻（昼/夜室内人数）、救援时效
# 等因素**，这里只求量级正确，不声称精确。
_FATALITY_RATE: dict[str, float] = {
    "collapse": 0.10, "severe": 0.01, "moderate": 0.001, "slight": 0.0, "none": 0.0,
}
_INJURY_RATE: dict[str, float] = {
    "collapse": 0.30, "severe": 0.15, "moderate": 0.03, "slight": 0.005, "none": 0.0,
}


def estimate_earthquake_casualties(places: list[dict[str, Any]],
                                   magnitude: float, depth_km: float) -> dict[str, Any]:
    """按聚落点位估算暴露人口与伤亡量级。

    places: parse_place 输出结构 [{"name","population","distance_km","kind",...}]，
            distance_km 为聚落到震中的距离。每个聚落整点取用（不做核爆推演那种
            圆盘-环带面积分摊——烈度衰减本身远比超压环带平缓，点近似够用）。
    返回:
      exposed_population —— 有感（烈度>0）聚落的人口合计；
      fatalities/injuries —— 按五档破坏比例 × 档位伤亡率加总后取整；
      by_place —— 每个聚落一条（按 distance_km 升序），intensity 保留 1 位小数。
    """
    _validate_inputs(magnitude, depth_km, 0.0)
    ordered = sorted(places, key=lambda p: float(p.get("distance_km") or 0.0))
    exposed = 0.0
    fatalities = 0.0
    injuries = 0.0
    by_place: list[dict[str, Any]] = []
    for place in ordered:
        pop = float(place.get("population") or 0)
        dist = float(place.get("distance_km") or 0.0)
        i = intensity_at_distance(magnitude, depth_km, dist)
        damage = building_damage_ratio(i)
        f = pop * sum(damage[k] * _FATALITY_RATE[k] for k in _DAMAGE_KEYS)
        inj = pop * sum(damage[k] * _INJURY_RATE[k] for k in _DAMAGE_KEYS)
        if i > 0.0 and pop > 0:
            exposed += pop
        fatalities += f
        injuries += inj
        by_place.append({
            "name": str(place.get("name") or "（未命名聚落）"),
            "intensity": round(i, 1),
            "damage": damage,
            "fatalities": round(f),
            "injuries": round(inj),
        })
    return {
        "exposed_population": round(exposed),
        "fatalities": round(fatalities),
        "injuries": round(injuries),
        "by_place": by_place,
    }


# ══ 历史地震参考库 ═══════════════════════════════════════════════════════════

# 均为公开发表的真实历史地震目录数据（震级/深度以各国官方目录与 USGS 为准），
# 仅用于给推演选取一组震级+深度数值。同一次地震不同机构给出的震级常有 0.1~0.3
# 的差异（震级标度不同：Ms/Mw/Mj），条目 note 里已注明，选取值在 source 里说明出处。
EARTHQUAKE_CATALOG: list[dict[str, Any]] = [
    {"id": "tangshan-1976", "name": "1976 唐山大地震", "country": "中国", "year": 1976,
     "magnitude": 7.8, "depth_km": 11.0,
     "note": "中国官方震级 M7.8（USGS 等国际目录给 M7.5~7.6），人口稠密区浅源地震，伤亡极重",
     "source": "中国地震局（公开发布）；深度取公开目录 ~11 km"},
    {"id": "wenchuan-2008", "name": "2008 汶川大地震", "country": "中国", "year": 2008,
     "magnitude": 8.0, "depth_km": 14.0,
     "note": "中国官方 Ms8.0、震源深度 14 km（USGS 给 Mw7.9、深度约 19 km），龙门山断裂逆冲",
     "source": "中国地震局（公开发布）"},
    {"id": "tohoku-2011", "name": "2011 东日本大地震", "country": "日本", "year": 2011,
     "magnitude": 9.0, "depth_km": 30.0,
     "note": "日本气象厅 Mj9.0（USGS 给 Mw9.1），引发巨大海啸；此处只建模震动效应",
     "source": "USGS Earthquake Catalog（公开）；日本气象厅（公开）"},
    {"id": "northridge-1994", "name": "1994 北岭地震", "country": "美国", "year": 1994,
     "magnitude": 6.7, "depth_km": 18.0,
     "note": "城市正下方盲断层逆冲，中等震级造成重大损失的代表性案例",
     "source": "USGS Earthquake Catalog（公开）"},
    {"id": "haiti-2010", "name": "2010 海地地震", "country": "海地", "year": 2010,
     "magnitude": 7.0, "depth_km": 13.0,
     "note": "紧邻太子港的浅源地震，低设防建筑存量导致伤亡极其惨重",
     "source": "USGS Earthquake Catalog（公开）"},
    {"id": "gorkha-2015", "name": "2015 尼泊尔廓尔喀地震", "country": "尼泊尔", "year": 2015,
     "magnitude": 7.8, "depth_km": 8.0,
     "note": "喜马拉雅主前缘逆冲带浅源地震，引发大规模雪崩与滑坡",
     "source": "USGS Earthquake Catalog（公开）"},
    {"id": "kobe-1995", "name": "1995 阪神（神户）大地震", "country": "日本", "year": 1995,
     "magnitude": 6.9, "depth_km": 16.0,
     "note": "USGS 给 Mw6.9（日本气象厅给 M7.3），直击神户密集建成区",
     "source": "USGS Earthquake Catalog（公开）；日本气象厅（公开）"},
    {"id": "turkiye-syria-2023", "name": "2023 土耳其-叙利亚地震", "country": "土耳其/叙利亚", "year": 2023,
     "magnitude": 7.8, "depth_km": 17.9,
     "note": "东安纳托利亚断裂双震序列的首次主震（同日另有 M7.5 第二次主震）",
     "source": "USGS Earthquake Catalog（公开）"},
    {"id": "sumatra-2004", "name": "2004 印度洋（苏门答腊）大地震", "country": "印度尼西亚", "year": 2004,
     "magnitude": 9.1, "depth_km": 30.0,
     "note": "有仪器记录以来最大地震之一，引发印度洋大海啸；此处只建模震动效应",
     "source": "USGS Earthquake Catalog（公开）"},
]
