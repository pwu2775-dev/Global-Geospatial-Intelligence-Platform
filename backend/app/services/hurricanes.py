"""活跃热带气旋：ArcGIS「Active Hurricanes」公开要素服务(含官方式预报锥/观测与预报路径；具体上游机构未在服务元数据中声明)
→ 项目既有 /osint/cyclones 的输出结构。

为什么用它：GDACS 只收录达到告警阈值的气旋，同一时刻只有 1 个风暴，而该服务
覆盖全球所有活跃气旋，并带官方预报锥、观测路径、预报路径。

纯转换函数，无网络；抓取在 osint.py 里走既有的缓存。风速原始单位为节(kt)，
输出统一为 km/h 以兼容既有前端/GDACS 结构。
"""

from __future__ import annotations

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
    return _STATUS_ZH.get(t, t or None)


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
        if name not in current or (p.get("DTG") or 0) > current[name]["dtg"]:
            current[name] = {"dtg": p.get("DTG") or 0, "coords": g["coordinates"], "p": p}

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
        if not name or g.get("type") != "Point":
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
        if not name or g.get("type") != "Point":
            continue
        ws = _kmh(p.get("MAXWIND"))
        cat, cn, col = categorize(ws)
        if ws:
            profiles.setdefault(name, []).append(ws)
        add(g, kind="point", name=name, windspeed=ws, category=cat, catname=cn, color=col,
            time=_label_from_valid(p.get("VALIDTIME"), p.get("ADVDATE")), forecast=1)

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
        })
    storms.sort(key=lambda s: s["maxwind"] or 0, reverse=True)
    return {"type": "FeatureCollection", "features": out, "count": len(storms)}, storms
