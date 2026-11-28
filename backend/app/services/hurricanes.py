"""活跃热带气旋：ArcGIS「Active Hurricanes」公开要素服务(含官方式预报锥/观测与预报路径；具体上游机构未在服务元数据中声明)
→ 项目既有 /osint/cyclones 的输出结构。

为什么用它：GDACS 只收录达到告警阈值的气旋，同一时刻只有 1 个风暴，而该服务
覆盖全球所有活跃气旋，并带官方预报锥、观测路径、预报路径。

纯转换函数，无网络；抓取在 osint.py 里走既有的缓存。风速原始单位为节(kt)，
输出统一为 km/h 以兼容既有前端/GDACS 结构。
"""

from __future__ import annotations

import math
from datetime import datetime, timezone

BASE = "https://services9.arcgis.com/RHVPKKiFTONKtxq3/arcgis/rest/services/Active_Hurricanes_v1/FeatureServer"
KT_TO_KMH = 1.852


def query_url(layer: int, fields: str = "*") -> str:
    return f"{BASE}/{layer}/query?where=1%3D1&outFields={fields}&outSR=4326&f=geojson"


_STATUS_ZH = {
    # 观测点用英文全称，预报点用缩写(MH=强飓风 Major Hurricane, STD=副热带低压)
    "Disturbance": "扰动", "Low": "低压区", "Tropical Depression": "热带低压",
    "Tropical Storm": "热带风暴", "Hurricane": "飓风",
    "TD": "热带低压", "TS": "热带风暴", "HU": "飓风", "MH": "强飓风", "TY": "台风",
    "STY": "超强台风", "SS": "副热带风暴", "STD": "副热带低压", "SD": "副热带低压",
    "EX": "温带气旋", "PT": "后热带气旋",
}


_BASIN_ZH = {
    "WP": "西北太平洋", "EP": "东北太平洋", "CP": "中太平洋", "NA": "北大西洋", "AL": "北大西洋",
    "NI": "北印度洋", "IO": "北印度洋", "SI": "南印度洋", "SP": "南太平洋", "SA": "南大西洋",
}
_COMPASS16 = ["北", "北北东", "东北", "东北东", "东", "东南东", "东南", "南南东",
              "南", "南南西", "西南", "西南西", "西", "西北西", "西北", "北北西"]
RI_KMH_24H = 55        # 快速增强：24 小时内风速增加 ≥ 30 kt(≈55 km/h)


def _dist_km(lon1: float, lat1: float, lon2: float, lat2: float) -> float:
    r = math.pi / 180
    dx = (lon2 - lon1) * r * math.cos((lat1 + lat2) / 2 * r)
    return math.hypot(dx, (lat2 - lat1) * r) * 6371.0088


def _bearing(lon1: float, lat1: float, lon2: float, lat2: float) -> float:
    r = math.pi / 180
    dl = (lon2 - lon1) * r
    y = math.sin(dl) * math.cos(lat2 * r)
    x = math.cos(lat1 * r) * math.sin(lat2 * r) - math.sin(lat1 * r) * math.cos(lat2 * r) * math.cos(dl)
    return (math.atan2(y, x) / r + 360) % 360


def _dir_zh(deg: float) -> str:
    """16 方位中文（"西北西"/"北北东"），写法与气象通报一致。"""
    return _COMPASS16[int(((deg % 360) + 11.25) // 22.5) % 16]


def _iso(ms) -> str | None:
    try:
        return datetime.fromtimestamp(float(ms) / 1000, tz=timezone.utc).strftime("%Y-%m-%dT%H:%MZ")
    except (ValueError, TypeError, OverflowError):
        return None


def _num(v):
    try:
        f = float(v)
    except (TypeError, ValueError):
        return None
    return f if f > 0 else None


def _kmh(kt) -> int | None:
    try:
        v = float(kt)
    except (TypeError, ValueError):
        return None
    return round(v * KT_TO_KMH) if v > 0 else None


def _label_from_valid(valid: str | None, adv_ms) -> str | None:
    """VALIDTIME 'DD/HHMM'(UTC，无月份) → 'MM-DD HH:MM'。月份取自发布时间，
    日号小于发布日则跨月。该字段缺失时返回 None(前端不画时间标签)。"""
    try:
        day_s, hm = str(valid).split("/")
        day, hh, mm = int(day_s), int(hm[:2]), int(hm[2:4])
        adv = datetime.fromtimestamp(float(adv_ms) / 1000, tz=timezone.utc)
    except (ValueError, TypeError, AttributeError):
        return None
    year, month = adv.year, adv.month
    if day < adv.day - 1:
        month += 1
        if month > 12:
            month, year = 1, year + 1
    return f"{month:02d}-{day:02d} {hh:02d}:{mm:02d}"


def _label_from_dtg(dtg_ms) -> str | None:
    try:
        return datetime.fromtimestamp(float(dtg_ms) / 1000, tz=timezone.utc).strftime("%m-%d %H:%M")
    except (ValueError, TypeError, OverflowError):
        return None


def _status(t) -> str | None:
    t = (t or "").strip()
    # 上游偶有 "Hurricane5" 这类带等级数字的写法（实测 Polo）：去掉尾部数字再查表
    return _STATUS_ZH.get(t) or _STATUS_ZH.get(t.rstrip("0123456789")) or t or None


def _point_xy(g: dict) -> list | None:
    """Point 几何的 coordinates（≥2 位）；缺 coordinates 的要素返回 None。

    ArcGIS 图层只保证 features 存在，Point 要素可以没有 coordinates——
    直接 g["coordinates"] 会 KeyError 打穿整条链路（审查报告 2.15）。"""
    coords = g.get("coordinates") if isinstance(g, dict) else None
    if isinstance(coords, (list, tuple)) and len(coords) >= 2:
        return coords
    return None


def build(layers: dict[int, dict], categorize) -> tuple[dict, list[dict]]:
    """layers: {图层号: GeoJSON FeatureCollection}，需要 0/1/2/3/4。
    categorize: 风速(km/h) → (等级, 中文, 颜色)，由调用方传入以复用既有分级。
    返回 (要素集合, 风暴摘要列表)。"""
    def feats(i: int) -> list:
        return (layers.get(i) or {}).get("features") or []

    # 每个风暴的当前状态 = 观测点里时间最新的一个
    current: dict[str, dict] = {}
    for f in feats(1):
        p, g = f.get("properties") or {}, f.get("geometry") or {}
        name = (p.get("STORMNAME") or "").strip()
        if not name or g.get("type") != "Point":
            continue
        xy = _point_xy(g)
        if xy is None:
            continue
        if name not in current or (p.get("DTG") or 0) > current[name]["dtg"]:
            current[name] = {"dtg": p.get("DTG") or 0, "coords": xy, "p": p}

    def storm_color(name: str):
        c = current.get(name)
        return categorize(_kmh(c["p"].get("INTENSITY")) if c else None)

    out: list[dict] = []

    def add(geom, **props):
        out.append({"type": "Feature", "geometry": geom, "properties": props})

    for f in feats(4):
        p, g = f.get("properties") or {}, f.get("geometry")
        name = (p.get("STORMNAME") or "").strip()
        if g and name:
            _, _, col = storm_color(name)
            add(g, kind="cone", name=name, color=col, stormcolor=col)

    for i, is_fc in ((3, 0), (2, 1)):
        for f in feats(i):
            p, g = f.get("properties") or {}, f.get("geometry")
            name = (p.get("STORMNAME") or "").strip()
            if g and name:
                _, _, col = storm_color(name)
                add(g, kind="track", name=name, color=col, stormcolor=col, forecast=is_fc)

    profiles: dict[str, list[int]] = {n: [] for n in current}
    for f in sorted(feats(1), key=lambda x: (x.get("properties") or {}).get("DTG") or 0):
        p, g = f.get("properties") or {}, f.get("geometry") or {}
        name = (p.get("STORMNAME") or "").strip()
        if not name or g.get("type") != "Point" or _point_xy(g) is None:
            continue
        ws = _kmh(p.get("INTENSITY"))
        cat, cn, col = categorize(ws)
        if ws:
            profiles.setdefault(name, []).append(ws)
        add(g, kind="point", name=name, windspeed=ws, category=cat, catname=cn, color=col,
            time=_label_from_dtg(p.get("DTG")), forecast=0)

    for f in feats(0):
        p, g = f.get("properties") or {}, f.get("geometry") or {}
        name = (p.get("STORMNAME") or "").strip()
        if not name or g.get("type") != "Point" or _point_xy(g) is None:
            continue
        ws = _kmh(p.get("MAXWIND"))
        cat, cn, col = categorize(ws)
        if ws:
            profiles.setdefault(name, []).append(ws)
        add(g, kind="point", name=name, windspeed=ws, category=cat, catname=cn, color=col,
            time=_label_from_valid(p.get("VALIDTIME"), p.get("ADVDATE")), forecast=1)

    # 每个风暴的观测轨迹（按时间升序）与预报点，供详情面板的派生信息使用
    obs_by: dict[str, list[dict]] = {}
    for f in sorted(feats(1), key=lambda x: (x.get("properties") or {}).get("DTG") or 0):
        p, g = f.get("properties") or {}, f.get("geometry") or {}
        n = (p.get("STORMNAME") or "").strip()
        xy = _point_xy(g) if g.get("type") == "Point" else None
        if n and xy and p.get("DTG"):
            obs_by.setdefault(n, []).append({"dtg": p["DTG"], "lon": xy[0], "lat": xy[1],
                                             "kmh": _kmh(p.get("INTENSITY")), "mslp": _num(p.get("MSLP"))})
    fc_by: dict[str, list[dict]] = {}
    fc_meta: dict[str, tuple] = {}
    for f in feats(0):
        p, g = f.get("properties") or {}, f.get("geometry") or {}
        n = (p.get("STORMNAME") or "").strip()
        xy = _point_xy(g) if g.get("type") == "Point" else None
        if not n or xy is None:
            continue
        try:
            tau = int(p.get("TAU") or 0)
        except (TypeError, ValueError):
            tau = 0
        adv = p.get("ADVDATE")
        ws = _kmh(p.get("MAXWIND"))
        cat, cn, _ = categorize(ws)
        fc_by.setdefault(n, []).append({
            "tau": tau, "time": _iso(float(adv) + tau * 3600_000) if adv else None,
            "lat": xy[1], "lon": xy[0], "wind_kmh": ws, "category": cat, "catname": cn,
        })
        fc_meta[n] = (adv, p.get("FCSTPRD"))

    def derive(name: str) -> dict:
        obs = obs_by.get(name, [])
        fc = sorted(fc_by.get(name, []), key=lambda x: x["tau"])
        adv, fprd = fc_meta.get(name, (None, None))
        out: dict = {"forecast": fc, "advisory_time": _iso(adv) if adv else None,
                     "forecast_hours": int(fprd) if fprd not in (None, "", 0) else None, "obs_points": len(obs)}
        winds = [(o["kmh"], o["dtg"]) for o in obs if o["kmh"]]
        out["peak_observed"] = ({"wind_kmh": max(winds)[0], "time": _iso(max(winds)[1])} if winds else None)
        fw = [x for x in fc if x["wind_kmh"]]
        top = max(fw, key=lambda x: x["wind_kmh"]) if fw else None
        out["peak_forecast"] = {"wind_kmh": top["wind_kmh"], "tau": top["tau"], "time": top["time"]} if top else None
        out["first_seen"] = _iso(obs[0]["dtg"]) if obs else None
        out["last_seen"] = _iso(obs[-1]["dtg"]) if obs else None
        out["age_days"] = round((obs[-1]["dtg"] - obs[0]["dtg"]) / 86400000, 1) if len(obs) > 1 else None
        out["distance_km"] = round(sum(_dist_km(a["lon"], a["lat"], b["lon"], b["lat"]) for a, b in zip(obs, obs[1:]))) if len(obs) > 1 else None
        out["pressure_hpa"] = next((round(o["mslp"]) for o in reversed(obs) if o["mslp"]), None)
        # 移动：最后两个观测点（相隔不超过 12 小时才推算，否则不给，避免把长间隔当瞬时速度）
        move = None
        if len(obs) >= 2:
            a, b = obs[-2], obs[-1]
            hours = (b["dtg"] - a["dtg"]) / 3600_000
            if 0 < hours <= 12:
                d = _bearing(a["lon"], a["lat"], b["lon"], b["lat"])
                move = {"dir_deg": round(d), "dir_zh": _dir_zh(d), "speed_kmh": round(_dist_km(a["lon"], a["lat"], b["lon"], b["lat"]) / hours, 1),
                        "source": "derived"}
        out["move"] = move
        # 24 小时强度变化：与约 24 小时前(±3h 内最近)的观测点比较
        change = None
        if obs and obs[-1]["kmh"]:
            target = obs[-1]["dtg"] - 24 * 3600_000
            prev = min((o for o in obs if o["kmh"]), key=lambda o: abs(o["dtg"] - target), default=None)
            if prev and abs(prev["dtg"] - target) <= 3 * 3600_000 and prev is not obs[-1]:
                change = obs[-1]["kmh"] - prev["kmh"]
        out["change_24h_kmh"] = change
        out["rapid_intensification"] = bool(change is not None and change >= RI_KMH_24H)
        return out

    storms: list[dict] = []
    for name, c in current.items():
        p = c["p"]
        ws = _kmh(p.get("INTENSITY"))
        cat, cn, col = categorize(ws)
        status = _status(p.get("STORMTYPE"))
        add({"type": "Point", "coordinates": c["coords"]}, kind="center", name=name,
            alert=None, windspeed=ws, category=cat, catname=cn, color=col, stormcolor=col,
            stormstatus=status, time=_label_from_dtg(c["dtg"]), forecast=0)
        prof = profiles.get(name) or []
        storms.append({
            "id": str(p.get("STORMID") or name), "name": name, "alert": None, "status": status,
            "lat": c["coords"][1], "lon": c["coords"][0], "windspeed": ws,
            "maxwind": max(prof) if prof else (ws or 0),
            "category": cat, "catname": cn, "color": col, "profile": prof[:40],
            # 观测层的 BASIN 有小写（"ep"）、预报层是大写，统一大写
            "basin": (p.get("BASIN") or "").strip().upper() or None,
            "basin_zh": _BASIN_ZH.get((p.get("BASIN") or "").strip().upper()),
            "storm_num": p.get("STORMNUM"),
            **derive(name),
        })
    storms.sort(key=lambda s: s["maxwind"] or 0, reverse=True)
    return {"type": "FeatureCollection", "features": out, "count": len(storms)}, storms
