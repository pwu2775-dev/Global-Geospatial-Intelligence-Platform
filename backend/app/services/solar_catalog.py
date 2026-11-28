"""太阳系目标目录、详情与预计算轨迹缓存。

设计原则（对齐 NASA Eyes 的「静态资产 + 本地缓存」架构，但只用可核实的数据）：
- 目录/物理参数是随代码发布的静态事实表，断网也可用；下载到「本地数据」面板的
  副本只是让用户可以检查/重新生成，不伪装成从 NASA 抓取。
- 行星/月球轨迹由本地 DE440 现算并写盘缓存（零网络）；
- 航天器轨迹只有在 JPL Horizons 实际取到并缓存后才标记 available=True，
  绝不编造位置。缺失时前端退回暂停时刻的标记或隐藏，不补 0。
"""
from __future__ import annotations

import json
import threading
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

from fastapi import HTTPException
from app.paths import DATA_DIR as _DATA_ROOT

DATA_DIR = _DATA_ROOT / "local"
CATALOG_FILE = DATA_DIR / "solar_catalog.json"
TRAJECTORY_FILE = DATA_DIR / "solar_trajectories.json"

# ── 物理参数（NASA Planetary Fact Sheet / JPL SSD 公开常量，四舍五入展示）──────
PLANETS: list[dict[str, Any]] = [
    {"id": 199, "name": "水星", "en": "Mercury", "type": "planet", "radius_km": 2439.7, "day_hours": 1407.6, "year_days": 87.97, "moons": 0, "note": "最靠近太阳、轨道偏心率最大的行星；昼夜温差极大。"},
    {"id": 299, "name": "金星", "en": "Venus", "type": "planet", "radius_km": 6051.8, "day_hours": 5832.5, "year_days": 224.70, "moons": 0, "note": "浓密二氧化碳大气与硫酸云，表面温室效应最强。"},
    {"id": 399, "name": "地球", "en": "Earth", "type": "planet", "radius_km": 6371.0, "day_hours": 23.93, "year_days": 365.26, "moons": 1, "note": "目前已知唯一存在液态水海洋与生命的行星。"},
    {"id": 301, "name": "月球", "en": "Moon", "type": "moon", "parent": "地球", "radius_km": 1737.4, "day_hours": 655.7, "year_days": 27.32, "moons": 0, "note": "地球唯一天然卫星，潮汐锁定；LRO WAC 影像可在本工作区查看。"},
    {"id": 499, "name": "火星", "en": "Mars", "type": "planet", "radius_km": 3389.5, "day_hours": 24.62, "year_days": 686.98, "moons": 2, "note": "氧化铁使表面呈红色；拥有太阳系最高的火山 Olympus Mons。"},
    {"id": 599, "name": "木星", "en": "Jupiter", "type": "planet", "radius_km": 69911, "day_hours": 9.93, "year_days": 4332.59, "moons": 95, "note": "质量最大的气态巨行星，大红斑是持续数百年的风暴。"},
    {"id": 699, "name": "土星", "en": "Saturn", "type": "planet", "radius_km": 58232, "day_hours": 10.66, "year_days": 10759.22, "moons": 146, "note": "以冰粒与岩屑组成的宽阔环系著称，本工作区带简化环模型。"},
    {"id": 799, "name": "天王星", "en": "Uranus", "type": "planet", "radius_km": 25362, "day_hours": 17.24, "year_days": 30688.5, "moons": 28, "note": "自转轴几乎躺在轨道面上，甲烷使星体呈青蓝色。"},
    {"id": 899, "name": "海王星", "en": "Neptune", "type": "planet", "radius_km": 24622, "day_hours": 16.11, "year_days": 60182, "moons": 16, "note": "最远的行星，风速可超过 2000 km/h。"},
]

ELEMENTS_FILE = Path(__file__).with_name("solar_elements.json")


def _load_elements() -> dict[str, dict]:
    """轨道根数快照（scripts/build_solar_elements.py 从 JPL SBDB / Horizons 生成）。缺失时目录仍可浏览，只是不可定位。"""
    try:
        return json.loads(ELEMENTS_FILE.read_text(encoding="utf-8")).get("elements", {})
    except (OSError, ValueError):
        return {}


_ELEMENTS = _load_elements()


def _moon(mid: int, name: str, en: str, parent: str, parent_id: int, radius: float, color: str, note: str) -> dict[str, Any]:
    return {"id": mid, "name": name, "en": en, "type": "moon", "parent": parent, "parent_id": parent_id,
            "radius_km": radius, "color": color, "note": note}


MOONS: list[dict[str, Any]] = [
    _moon(401, "火卫一 Phobos", "Phobos", "火星", 499, 11.3, "#9c8f84", "形状不规则，正在缓慢向火星螺旋靠近。"),
    _moon(402, "火卫二 Deimos", "Deimos", "火星", 499, 6.2, "#b3a595", "火星较小、较远的一颗卫星。"),
    _moon(501, "木卫一 Io", "Io", "木星", 599, 1821.6, "#e8d36a", "太阳系火山活动最活跃的天体。"),
    _moon(502, "木卫二 Europa", "Europa", "木星", 599, 1560.8, "#d9cdb8", "冰壳下可能存在全球性液态海洋，Europa Clipper 目标。"),
    _moon(503, "木卫三 Ganymede", "Ganymede", "木星", 599, 2634.1, "#a79c8e", "太阳系最大的卫星，比水星还大。"),
    _moon(504, "木卫四 Callisto", "Callisto", "木星", 599, 2410.3, "#7d7468", "表面撞击坑密度极高，地质活动很弱。"),
    _moon(505, "木卫五 Amalthea", "Amalthea", "木星", 599, 83.5, "#b0705a", "木星内侧的红色不规则小卫星。"),
    _moon(601, "土卫一 Mimas", "Mimas", "土星", 699, 198.2, "#c9c9c9", "巨大的赫歇尔撞击坑使其形似「死星」。"),
    _moon(602, "土卫二 Enceladus", "Enceladus", "土星", 699, 252.1, "#f2f6fa", "南极喷出含水羽流，卡西尼曾穿越取样。"),
    _moon(603, "土卫三 Tethys", "Tethys", "土星", 699, 531.1, "#dcdcdc", "几乎全由水冰构成，有巨大的伊萨卡峡谷。"),
    _moon(604, "土卫四 Dione", "Dione", "土星", 699, 561.4, "#cfcfcf", "后随半球有明亮的冰崖条纹。"),
    _moon(605, "土卫五 Rhea", "Rhea", "土星", 699, 763.8, "#c4c0ba", "土星第二大卫星，冰质表面布满撞击坑。"),
    _moon(606, "土卫六 Titan", "Titan", "土星", 699, 2574.7, "#e0a850", "有浓密氮气大气与甲烷湖，Dragonfly 任务目标。"),
    _moon(607, "土卫七 Hyperion", "Hyperion", "土星", 699, 135.0, "#b8a78f", "海绵状外观，自转混沌；轨道受土卫六强烈摄动，定位误差较大。"),
    _moon(608, "土卫八 Iapetus", "Iapetus", "土星", 699, 734.5, "#a59a88", "一面漆黑一面雪白的双色卫星。"),
    _moon(609, "土卫九 Phoebe", "Phoebe", "土星", 699, 106.5, "#6f675e", "逆行的不规则卫星，可能来自柯伊伯带。"),
    _moon(701, "天卫一 Ariel", "Ariel", "天王星", 799, 578.9, "#cfd4d6", "天王星卫星中表面最年轻、最明亮的一颗。"),
    _moon(702, "天卫二 Umbriel", "Umbriel", "天王星", 799, 584.7, "#7f8387", "天王星大卫星中最暗的一颗。"),
    _moon(703, "天卫三 Titania", "Titania", "天王星", 799, 788.4, "#b9b3aa", "天王星最大的卫星。"),
    _moon(704, "天卫四 Oberon", "Oberon", "天王星", 799, 761.4, "#a39a92", "天王星最外侧的大卫星。"),
    _moon(705, "天卫五 Miranda", "Miranda", "天王星", 799, 235.8, "#c2c2c2", "拼贴状地貌，拥有高达 20 km 的断崖。"),
    _moon(801, "海卫一 Triton", "Triton", "海王星", 899, 1353.4, "#d6c8c0", "逆行轨道，可能是被捕获的柯伊伯带天体。"),
    _moon(802, "海卫二 Nereid", "Nereid", "海王星", 899, 170.0, "#a9a9a9", "轨道偏心率极高的不规则卫星。"),
    _moon(808, "海卫八 Proteus", "Proteus", "海王星", 899, 210.0, "#8d8d8d", "旅行者 2 号发现的不规则暗色卫星。"),
    _moon(901, "冥卫一 Charon", "Charon", "冥王星", 999, 606.0, "#a8a39c", "与冥王星互相潮汐锁定，构成双矮行星系统。"),
]


def _small(sid: int, name: str, en: str, kind: str, radius: float | None, note: str, color: str = "#b9b2a6") -> dict[str, Any]:
    return {"id": sid, "name": name, "en": en, "type": kind, "radius_km": radius, "color": color, "note": note}


SMALL_BODIES: list[dict[str, Any]] = [
    _small(999, "冥王星 Pluto", "Pluto", "dwarf", 1188.3, "新视野号 2015 年飞掠，揭示氮冰平原 Sputnik Planitia。", "#d9b99a"),
    _small(2000001, "谷神星 Ceres", "Ceres", "dwarf", 469.7, "小行星带中唯一的矮行星，黎明号曾环绕探测。", "#a9a49c"),
    _small(2136199, "阋神星 Eris", "Eris", "dwarf", 1163, "质量略大于冥王星，发现后引发行星定义之争。", "#e6e2dc"),
    _small(2136108, "妊神星 Haumea", "Haumea", "dwarf", 780, "自转极快，呈明显椭球状并有环。", "#e0dcd6"),
    _small(2136472, "鸟神星 Makemake", "Makemake", "dwarf", 715, "柯伊伯带经典天体，表面有甲烷冰。", "#d8a688"),
    _small(2225088, "共工星 Gonggong", "Gonggong", "dwarf", 615, "离散盘天体，以中国神话水神命名。", "#c98f7a"),
    _small(2050000, "创神星 Quaoar", "Quaoar", "dwarf", 545, "柯伊伯带天体，2023 年发现其洛希极限外的环。", "#c9a48f"),
    _small(2090377, "塞德娜 Sedna", "Sedna", "dwarf", 500, "轨道极扁、周期上万年的遥远天体。", "#c76f5a"),
    _small(2090482, "亡神星 Orcus", "Orcus", "dwarf", 455, "与海王星 2:3 共振的冥族小天体。", "#b9b9b9"),
    _small(2000004, "灶神星 Vesta", "Vesta", "asteroid", 262.7, "小行星带第二大天体，黎明号曾环绕。", "#c2b8a8"),
    _small(2000002, "智神星 Pallas", "Pallas", "asteroid", 256, "轨道倾角很大的大型小行星。"),
    _small(2000010, "健神星 Hygiea", "Hygiea", "asteroid", 217, "小行星带第四大天体，近球形。"),
    _small(2000003, "婚神星 Juno", "Juno", "asteroid", 123, "最早发现的四颗小行星之一。"),
    _small(2000016, "灵神星 16 Psyche", "Psyche", "asteroid", 111, "金属质小行星，Psyche 探测器目标。", "#b0b4b8"),
    _small(2000433, "爱神星 433 Eros", "Eros", "asteroid", 8.4, "NEAR Shoemaker 曾着陆。"),
    _small(2101955, "贝努 101955 Bennu", "Bennu", "asteroid", 0.245, "OSIRIS-REx 采样返回目标，含碳质物质。", "#7d7870"),
    _small(2162173, "龙宫 162173 Ryugu", "Ryugu", "asteroid", 0.448, "隼鸟 2 号采样返回目标。", "#7a756e"),
    _small(2025143, "丝川 25143 Itokawa", "Itokawa", "asteroid", 0.165, "隼鸟号首个采样返回的小行星。"),
    _small(2065803, "双生星 65803 Didymos", "Didymos", "asteroid", 0.39, "DART 撞击试验的双小行星系统主星，卫星 Dimorphos 轨道周期被缩短。"),
    _small(2099942, "阿波菲斯 99942 Apophis", "Apophis", "asteroid", 0.17, "2029 年将极近距离掠过地球，不构成撞击威胁。"),
    _small(2486958, "天涯海角 486958 Arrokoth", "Arrokoth", "asteroid", 17.5, "新视野号飞掠的最遥远柯伊伯带天体。", "#b0705a"),
    _small(2000951, "加斯普拉 951 Gaspra", "Gaspra", "asteroid", 6.1, "伽利略号顺路飞掠的第一颗小行星。"),
    _small(2000243, "艾达 243 Ida", "Ida", "asteroid", 15.7, "伽利略号发现其拥有卫星 Dactyl。"),
    _small(2000253, "玛蒂尔德 253 Mathilde", "Mathilde", "asteroid", 26.4, "NEAR 飞掠的碳质小行星。"),
    _small(2000021, "鲁泰西亚 21 Lutetia", "Lutetia", "asteroid", 49, "罗塞塔号 2010 年飞掠。"),
    _small(2002867, "斯坦斯 2867 Steins", "Steins", "asteroid", 2.6, "罗塞塔号 2008 年飞掠，钻石形外观。"),
    _small(2004179, "图塔蒂斯 4179 Toutatis", "Toutatis", "asteroid", 1.2, "嫦娥二号 2012 年飞掠。"),
    _small(2152830, "丁基内什 152830 Dinkinesh", "Dinkinesh", "asteroid", 0.36, "露西号 2023 年飞掠，发现接触双星卫星。"),
    _small(2052246, "唐纳德约翰逊 52246", "Donaldjohanson", "asteroid", 2.0, "露西号 2025 年飞掠的主带小行星。"),
    _small(2003548, "欧律巴忒斯 3548 Eurybates", "Eurybates", "asteroid", 32, "露西号首个木星特洛伊目标。"),
    _small(2002060, "喀戎 2060 Chiron", "Chiron", "asteroid", 108, "土星与天王星之间的半人马型天体，带环。"),
    _small(2469219, "卡莫奥阿莱瓦 469219", "Kamooalewa", "asteroid", 0.03, "地球准卫星，天问二号采样目标。"),
]


def _comet(cid: int, name: str, en: str, note: str) -> dict[str, Any]:
    return {"id": cid, "name": name, "en": en, "type": "comet", "color": "#9fd8ff", "note": note}


COMETS: list[dict[str, Any]] = [
    _comet(1000001, "哈雷彗星 1P/Halley", "Halley", "最著名的短周期彗星，1986 年回归时被多艘探测器观测。"),
    _comet(1000002, "67P/丘留莫夫–格拉西缅科", "Churyumov-Gerasimenko", "罗塞塔号环绕并释放菲莱着陆器。"),
    _comet(1000003, "坦普尔 1 号 9P/Tempel", "Tempel 1", "深度撞击号释放撞击器研究彗核内部。"),
    _comet(1000004, "哈特利 2 号 103P/Hartley", "Hartley 2", "EPOXI 任务飞掠，发现花生状双瓣彗核。"),
    _comet(1000005, "博雷利 19P/Borrelly", "Borrelly", "深空 1 号拍摄到最清晰的早期彗核影像之一。"),
    _comet(1000006, "维尔特 2 号 81P/Wild", "Wild 2", "星尘号采集彗发尘埃并返回地球。"),
    _comet(1000007, "恩克彗星 2P/Encke", "Encke", "已知周期最短的彗星之一，约 3.3 年。"),
    _comet(1000008, "维尔塔宁 46P/Wirtanen", "Wirtanen", "2018 年近距离掠过地球的小型活跃彗星。"),
    _comet(1000009, "贾科比尼–津纳 21P", "Giacobini-Zinner", "天龙座流星雨母体，ICE 探测器 1985 年穿越彗尾。"),
    _comet(1000010, "斯威夫特–塔特尔 109P", "Swift-Tuttle", "英仙座流星雨的母体彗星。"),
    _comet(1000011, "坦普尔–塔特尔 55P", "Tempel-Tuttle", "狮子座流星雨的母体彗星。"),
    _comet(1000012, "海尔–波普 C/1995 O1", "Hale-Bopp", "1997 年肉眼可见长达 18 个月的大彗星。"),
    _comet(1000013, "新智彗星 C/2020 F3", "NEOWISE", "2020 年夏季北半球肉眼可见的亮彗星。"),
    _comet(1000014, "紫金山–阿特拉斯 C/2023 A3", "Tsuchinshan-ATLAS", "2024 年 10 月的明亮彗星。"),
    _comet(1000101, "1I/Oumuamua 奥陌陌", "Oumuamua", "首个确认的星际天体，双曲线轨道。"),
    _comet(1000102, "2I/Borisov", "Borisov", "首个确认的星际彗星，具有明显彗发。"),
    _comet(1000103, "3I/ATLAS (C/2025 N1)", "ATLAS", "2025 年发现的第三颗星际天体，不构成撞击风险。"),
]

for _item in MOONS + SMALL_BODIES + COMETS:
    _el = _ELEMENTS.get(str(_item["id"]))
    if _el:
        _item["elements"] = _el
        if _el.get("period_days") and _item["type"] != "moon":
            _item["period_years"] = round(_el["period_days"] / 365.25, 2)
        elif _el.get("period_days"):
            _item["year_days"] = round(_el["period_days"], 3)


def _craft(cid: int, name: str, en: str, status: str, note: str) -> dict[str, Any]:
    return {"id": cid, "name": name, "en": en, "type": "spacecraft", "status": status, "horizons_id": cid, "note": note}


# 带 Horizons 命令号的任务可按星历定位（实测可用）；其余仅登记目录，不伪造位置。
SPACECRAFT: list[dict[str, Any]] = [
    _craft(-31, "旅行者 1 号", "Voyager 1", "星际空间", "1977 发射，目前离太阳最远的人造物体。"),
    _craft(-32, "旅行者 2 号", "Voyager 2", "星际空间", "唯一造访过天王星与海王星的探测器。"),
    _craft(-98, "新视野号", "New Horizons", "柯伊伯带", "2015 飞掠冥王星，2019 飞掠 Arrokoth。"),
    _craft(-23, "先驱者 10 号", "Pioneer 10", "已失联 · 飞离太阳系", "首个穿越小行星带并飞掠木星的探测器。"),
    _craft(-24, "先驱者 11 号", "Pioneer 11", "已失联 · 飞离太阳系", "首个飞掠土星的探测器。"),
    _craft(-61, "朱诺号", "Juno", "木星轨道", "极轨探测木星内部结构与磁场。"),
    _craft(-96, "帕克太阳探测器", "Parker Solar Probe", "近日轨道", "多次穿越日冕，测量太阳风源头。"),
    _craft(-255, "Psyche 探测器", "Psyche", "巡航中", "前往金属质小行星 16 Psyche。"),
    _craft(-49, "露西号", "Lucy", "巡航中", "将依次飞掠多颗木星特洛伊小行星。"),
    _craft(-28, "JUICE", "Jupiter Icy Moons Explorer", "巡航中", "ESA 木星冰卫星探测器。"),
    _craft(-159, "欧罗巴快船", "Europa Clipper", "巡航中", "将多次飞掠木卫二，评估冰壳与海洋。"),
    _craft(-64, "OSIRIS-APEX", "OSIRIS-APEX", "巡航中", "OSIRIS-REx 采样返回后的延寿任务，目标阿波菲斯。"),
    _craft(-170, "詹姆斯·韦布望远镜", "JWST", "日地 L2", "红外空间望远镜，位于日地第二拉格朗日点附近。"),
    _craft(-121, "贝皮可伦坡号", "BepiColombo", "前往水星", "ESA/JAXA 水星探测任务。"),
    _craft(-144, "太阳轨道器", "Solar Orbiter", "日心轨道", "ESA 近距离拍摄太阳极区的探测器。"),
    _craft(-211, "南希·格雷丝·罗曼太空望远镜", "Nancy Grace Roman Space Telescope", "日地 L2", "2026-08-30 发射的广角红外巡天望远镜，研究暗能量与系外行星。"),
    _craft(-21, "太阳和日球层探测器 SOHO", "SOHO", "日地 L1", "ESA / NASA 1995 年发射的太阳观测台，常年监视太阳与日冕物质抛射。"),
    _craft(-78, "深空气候观测台 DSCOVR", "DSCOVR", "日地 L1", "NOAA / NASA 的太阳风监测与地球全盘成像卫星。"),
    _craft(-8, "风号 Wind", "Wind", "日地 L1", "NASA 1994 年发射的太阳风与磁层研究卫星。"),
    _craft(-92, "先进成分探测器 ACE", "ACE", "日地 L1", "NASA 1997 年发射，实时监测太阳风与高能粒子。"),
    _craft(-43, "星际测绘与加速探测器 IMAP", "IMAP", "日地 L1", "NASA 2025 年发射，绘制日球层边界并研究太阳风加速。"),
    _craft(-680, "欧几里得空间望远镜", "Euclid", "日地 L2", "ESA 2023 年发射，测绘暗物质与暗能量的宇宙大尺度结构。"),
    {"id": "cassini", "name": "卡西尼号", "en": "Cassini", "type": "spacecraft", "status": "任务结束 2017", "horizons_id": None, "note": "土星轨道器，终章坠入土星大气。"},
    {"id": "iss", "name": "国际空间站", "en": "ISS", "type": "spacecraft", "status": "近地轨道", "horizons_id": None, "note": "载人近地轨道平台，位置由项目 TLE 图层提供。"},
    {"id": "dart", "name": "DART 撞击器", "en": "DART", "type": "spacecraft", "status": "任务结束 2022", "horizons_id": None, "note": "成功改变 Dimorphos 轨道周期。"},
]

CATEGORIES = [
    {"key": "planets", "label": "行星与月球", "items": PLANETS + MOONS},
    {"key": "small", "label": "矮行星与小行星", "items": SMALL_BODIES},
    {"key": "comets", "label": "彗星", "items": COMETS},
    {"key": "spacecraft", "label": "航天器", "items": SPACECRAFT},
]


def build_catalog() -> dict:
    """生成本地目录快照。纯本地、无网络，重复生成结果稳定（除 generated_at）。"""
    return {
        "source": "GGIP 内置事实表（NASA Planetary Fact Sheet / JPL SSD 公开常量）",
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "categories": [
            {"key": c["key"], "label": c["label"], "count": len(c["items"]), "items": c["items"]}
            for c in CATEGORIES
        ],
    }


def read_catalog() -> dict:
    """优先读「本地数据」面板管理的副本，缺失时用内置快照（断网可用）。"""
    if CATALOG_FILE.exists():
        try:
            data = json.loads(CATALOG_FILE.read_text(encoding="utf-8"))
            if data.get("categories"):
                return data
        except (OSError, ValueError):
            pass
    return build_catalog()


def write_catalog() -> dict:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    data = build_catalog()
    CATALOG_FILE.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    return data


def all_bodies() -> list[dict[str, Any]]:
    return [item for c in read_catalog()["categories"] for item in c["items"]]


def body_detail(body_id: str) -> dict:
    for item in all_bodies():
        if str(item["id"]) == str(body_id):
            detail = dict(item)
            has_elements = bool(detail.get("elements"))
            de440 = detail.get("type") == "planet" or detail["id"] == 301
            detail["available"] = detail.get("horizons_id") is not None or has_elements or de440
            detail["position_source"] = (
                "JPL Horizons（在线星历/预测）" if detail.get("horizons_id") is not None
                else "本地 DE440 星历" if de440
                else f"{detail['elements'].get('source', 'JPL')} 轨道根数 · 二体传播（近似）" if has_elements
                else "目录条目，暂无实时位置"
            )
            return detail
    raise HTTPException(404, "未知目标")


# ── 轨迹缓存：只缓存真实计算/真实取回的数据 ──────────────────────────────────
_traj_lock = threading.Lock()
# 进程内持有缓存内容与文件指纹（审查报告 2.34）：/spacecraft 一类调用方会对
# 22 台航天器逐台 cache_trajectory，旧实现每台都全量读盘 + 全量重写数 MB 文件，
# 在事件循环里阻塞数百 ms～秒级。指纹没变就不重读；写盘按 1 秒窗口合并，
# 由调用方在批次结束后调 flush_trajectory 补落盘。
_traj_mem: dict = {}
_traj_fp: tuple | None = None    # None = 尚未读 / 文件不存在
_traj_last_write = 0.0
_traj_dirty = False


def _fingerprint() -> tuple | None:
    try:
        st = TRAJECTORY_FILE.stat()
        return (st.st_mtime_ns, st.st_size)
    except OSError:
        return None


def _read_traj_cache_locked() -> dict:
    """读盘缓存（指纹 memo 化）。必须在 _traj_lock 内调用。

    指纹相等（含「两边都是文件不存在」）时直接用内存态——合并窗口内未落盘的
    条目只存在于内存，不能被"文件不存在"的判定清掉。"""
    global _traj_fp, _traj_mem
    fp = _fingerprint()
    if fp == _traj_fp:
        return _traj_mem
    if fp is None:
        _traj_fp, _traj_mem = None, {}
        return _traj_mem
    try:
        data = json.loads(TRAJECTORY_FILE.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        data = {}
    if not isinstance(data, dict):
        data = {}
    _traj_fp, _traj_mem = fp, data
    return _traj_mem


def _read_traj_cache() -> dict:
    with _traj_lock:
        return dict(_read_traj_cache_locked())


def _flush_traj_locked() -> None:
    """把内存内容写盘（原子替换）。必须在 _traj_lock 内调用。"""
    global _traj_fp, _traj_last_write, _traj_dirty
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    tmp = TRAJECTORY_FILE.with_suffix(".tmp")
    try:
        tmp.write_text(json.dumps(_traj_mem, ensure_ascii=False), encoding="utf-8")
        tmp.replace(TRAJECTORY_FILE)
        _traj_fp = _fingerprint()
        _traj_last_write = time.monotonic()
        _traj_dirty = False
    except OSError:
        tmp.unlink(missing_ok=True)


def flush_trajectory() -> None:
    """把合并窗口内尚未落盘的轨迹写盘。/tracks 等调用方在批次结束后调用。"""
    global _traj_dirty
    with _traj_lock:
        if _traj_dirty:
            _flush_traj_locked()


def cache_trajectory(key: str, payload: dict) -> None:
    """把真实取回的 Horizons 轨迹写盘，供断网回放与播放期间插值。

    内容更新在进程内完成（文件指纹没变不重读）；写盘按 1 秒窗口合并，
    窗口内的后续调用只置脏标记，由下一次调用或 flush_trajectory 落盘。
    进程退出丢失的只是最后 1 秒内的轨迹缓存（可重算，非关键数据）。"""
    global _traj_dirty, _traj_last_write
    with _traj_lock:
        data = _read_traj_cache_locked()
        data[key] = {"cached_at": datetime.now(timezone.utc).isoformat(), "payload": payload}
        if len(data) > 600:
            data.pop(next(iter(data)))
        now = time.monotonic()
        if now - _traj_last_write >= 1.0:
            _flush_traj_locked()
        else:
            _traj_dirty = True


def cached_trajectory(key: str) -> dict | None:
    with _traj_lock:
        entry = _read_traj_cache_locked().get(key)
        return entry["payload"] if entry else None


def trajectory_key(craft_id: int, at: datetime, days: int, step_days: int) -> str:
    """按月分窗：一个月只向下游要一次 61 天窗口，播放到任意日期都在缓存内插值。"""
    return f"{craft_id}:{at.strftime('%Y-%m')}:{days}:{step_days}"


def interpolate_track(points: list[list[float]], start: datetime, step_days: int, at: datetime) -> list[float] | None:
    """按采样时间在已缓存轨迹上线性插值；越界返回 None，绝不外推伪造。"""
    if len(points) < 2:
        return None
    offset = (at - start).total_seconds() / 86400.0
    pos = offset / step_days
    if pos < 0 or pos >= len(points) - 1:
        return None
    i = int(pos)
    t = pos - i
    return [a + (b - a) * t for a, b in zip(points[i], points[i + 1])]


def planet_track(center_id: int, at: datetime, days: int = 30, step_days: int = 1) -> dict | None:
    """用本地 DE440 真实计算一段日心轨迹（零网络）。"""
    from app.api.v1.solar_system import BODIES, _resolve
    from app.services.ephemeris import _get_kernel
    from skyfield.api import load

    entry = next((b for b in BODIES if b[1] == center_id), None)
    if entry is None:
        return None
    bary, center, name = entry
    eph = _get_kernel()
    ts = load.timescale(builtin=True)
    start = at - timedelta(days=days)
    dates = [start + timedelta(days=i * step_days) for i in range(days // step_days + 1)]
    t = ts.from_datetimes([d.astimezone(timezone.utc) for d in dates])
    sun = eph[10]
    body, kind = _resolve(eph, center, bary)
    xyz = (body.at(t).position.au - sun.at(t).position.au).T.tolist()
    return {"id": center_id, "name": name, "center": kind, "start": start.isoformat(),
            "step_days": step_days, "points_au": xyz, "source": "JPL DE440（本地计算）"}


def asset_manifest() -> dict:
    """P4 可选资产清单：真实纹理/glTF 由用户自行放置，缺失时前端用程序化默认。"""
    expected = [
        {"file": "solar/textures/mercury.jpg", "credit": "Solar System Scope CC BY 4.0 / NASA MESSENGER", "purpose": "水星表面贴图"},
        {"file": "solar/textures/venus.jpg", "credit": "Solar System Scope CC BY 4.0", "purpose": "金星云层贴图"},
        {"file": "solar/textures/earth_day.jpg", "credit": "Solar System Scope CC BY 4.0 / NASA Blue Marble", "purpose": "地球昼面贴图"},
        {"file": "solar/textures/earth_night.jpg", "credit": "Solar System Scope CC BY 4.0", "purpose": "地球夜面城市灯光"},
        {"file": "solar/textures/moon.jpg", "credit": "Solar System Scope CC BY 4.0 / NASA LRO", "purpose": "月球贴图（表面级影像请用「月球表面」模式的 NASA Trek WMTS）"},
        {"file": "solar/textures/mars.jpg", "credit": "Solar System Scope CC BY 4.0", "purpose": "火星表面贴图"},
        {"file": "solar/textures/jupiter.jpg", "credit": "Solar System Scope CC BY 4.0", "purpose": "木星云带贴图"},
        {"file": "solar/textures/saturn.jpg", "credit": "Solar System Scope CC BY 4.0", "purpose": "土星本体贴图"},
        {"file": "solar/textures/uranus.jpg", "credit": "Solar System Scope CC BY 4.0", "purpose": "天王星云层贴图"},
        {"file": "solar/textures/neptune.jpg", "credit": "Solar System Scope CC BY 4.0", "purpose": "海王星云层贴图"},
        {"file": "solar/textures/saturn_ring.png", "credit": "Solar System Scope CC BY 4.0", "purpose": "土星环透明贴图"},
        {"file": "solar/models/voyager.glb", "credit": "NASA 3D Resources（公有领域）", "purpose": "旅行者号 glTF 模型"},
    ]
    from app.services.solar_assets import EYES_MAPS, eyes_filename
    expected.extend({"file": f"solar/textures/{eyes_filename(body, size)}",
                     "credit": "Courtesy NASA/JPL-Caltech · NASA Eyes", "purpose": f"{name} · Eyes 同源投影转换"}
                    for body, name, size, _ext in EYES_MAPS)
    expected.append({"file": "solar/textures/nasa_saturn_ring.png", "credit": "Courtesy NASA/JPL-Caltech", "purpose": "NASA Eyes 土星环"})
    return {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "note": "优先 NASA Eyes 同源贴图，其次 Solar System Scope，最后示意纹理；可在本地数据中下载。原图与投影转换来源记录保存在本地。",
        "items": [{**e, "present": (DATA_DIR / e["file"]).exists()} for e in expected],
    }
