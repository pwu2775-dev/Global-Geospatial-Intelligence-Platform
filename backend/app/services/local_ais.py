"""Normalized local AIS bridge JSON. NMEA demodulation/assembly stays on the receiver host."""
from __future__ import annotations
import re
import time
from app.services.local_receivers import number


def type_name(code: int | None) -> str:
    if code is None:
        return "未知"
    if 70 <= code < 80:
        return "货船"
    if 80 <= code < 90:
        return "油轮"
    if 60 <= code < 70:
        return "客船"
    if 40 <= code < 50:
        return "高速船"
    return {30: "渔船", 36: "帆船/游艇", 37: "帆船/游艇", 35: "军用", 31: "公务/特种", 32: "公务/特种"}.get(code, "其他")


def normalize_ais(payload: dict, receiver: dict, now: float | None = None) -> dict:
    now = time.time() if now is None else now
    stamp = number(payload.get("now"))
    records = payload.get("ships")
    if stamp is None or not isinstance(records, list) or len(records) > 20000:
        raise ValueError("不是支持的 ships.json 数据")
    stale = stamp > now + 10 or now - stamp > 300
    demo = payload.get("_ggip_demo") is True
    result = {"aircraft": [], "ships": [], "total_seen": len(records), "without_position": 0,
              "expired": 0, "invalid": 0, "stale": stale, "demo": demo,
              "snapshot_time": stamp, "messages": number(payload.get("messages"))}
    unique = {}
    for raw in records:
        if not isinstance(raw, dict):
            result["invalid"] += 1
            continue
        identifier = raw.get("mmsi")
        if isinstance(identifier, int) and not isinstance(identifier, bool) and 0 < identifier < 10**9:
            identifier = f"{identifier:09d}"
        if not isinstance(identifier, str) or not re.fullmatch(r"\d{9}", identifier) or int(identifier) == 0:
            result["invalid"] += 1
            continue
        lat, lon, seen = number(raw.get("lat")), number(raw.get("lon")), number(raw.get("seen_pos"))
        if raw.get("lat") is None or raw.get("lon") is None or seen is None:
            result["without_position"] += 1
            continue
        if lat is None or lon is None or not -90 <= lat <= 90 or not -180 <= lon <= 180 or seen < 0:
            result["invalid"] += 1
            continue
        age = max(0, now - stamp) + seen
        if stale or age > 300:
            result["expired"] += 1
            continue
        sog, cog, heading = number(raw.get("sog")), number(raw.get("cog")), number(raw.get("heading"))
        ship_type = number(raw.get("ship_type"))
        ship_type = int(ship_type) if ship_type is not None and ship_type.is_integer() and 0 <= ship_type <= 99 else None
        item = {
            "mmsi": int(identifier), "name": str(raw.get("name") or "").strip()[:80],
            "latitude": lat, "longitude": lon, "ts": stamp - seen,
            "sog": sog if sog is not None and 0 <= sog < 102.3 else None,
            "cog": cog if cog is not None and 0 <= cog < 360 else None,
            "heading": heading if heading is not None and 0 <= heading < 360 else None,
            "ship_type": ship_type, "type_name": type_name(ship_type),
            "imo": number(raw.get("imo")), "callsign": str(raw.get("callsign") or "").strip()[:16] or None,
            "destination": str(raw.get("destination") or "").strip()[:80] or None,
            "draught": number(raw.get("draught")), "length": number(raw.get("length")), "width": number(raw.get("width")),
            "nav_status": number(raw.get("nav_status")), "eta": None,
            "source": f"local-ais{'-demo' if demo else ''}: {receiver['name']}",
            "receiver_id": receiver["id"], "receiver_name": receiver["name"], "position_age": age, "local_demo": demo,
        }
        previous = unique.get(item["mmsi"])
        if previous is None or item["ts"] > previous["ts"]:
            unique[item["mmsi"]] = item
    result["ships"] = list(unique.values())
    return result
