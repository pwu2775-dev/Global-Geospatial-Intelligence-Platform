"""Local ADS-B/AIS JSON inputs. No USB driver or RF demodulator runs in GGIP."""
from __future__ import annotations

import asyncio
import ipaddress
import json
import logging
import math
import re
import time
import uuid
from typing import Literal
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlsplit

import httpx
from pydantic import BaseModel, Field, field_validator, model_validator
from app.paths import DATA_DIR

logger = logging.getLogger(__name__)

STORE_PATH = DATA_DIR / "local_receivers.json"
MAX_BYTES = 4 * 1024 * 1024
MAX_AGE = 60
_receivers: dict[str, dict] = {}
_results: dict[str, tuple[float, dict]] = {}
_locks: dict[str, asyncio.Lock] = {}
_loaded_path: Path | None = None


def validate_url(value: str) -> str:
    parts = urlsplit(value.strip())
    if parts.scheme not in {"http", "https"} or not parts.hostname or parts.username or parts.password:
        raise ValueError("请输入无账号密码的 HTTP/HTTPS 局域网地址")
    if parts.query or parts.fragment or not parts.path.endswith(("/aircraft.json", "/ships.json")):
        raise ValueError("地址必须指向 aircraft.json 或 ships.json，不能带查询参数或片段")
    if any(c in value for c in "\\\r\n\t") or "/../" in parts.path or "%" in parts.netloc:
        raise ValueError("接收机地址格式无效")
    port = parts.port
    if port is not None and not 1 <= port <= 65535:
        raise ValueError("端口无效")
    if parts.hostname != "localhost":
        try:
            address = ipaddress.ip_address(parts.hostname)
        except ValueError as exc:
            raise ValueError("请使用接收电脑的局域网 IP 或 localhost") from exc
        allowed = ["10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "127.0.0.0/8", "::1/128", "fc00::/7"]
        if not any(address in ipaddress.ip_network(n) for n in allowed):
            raise ValueError("仅允许局域网或回环地址，不支持公网及链路本地地址")
    return value.strip()


class ReceiverInput(BaseModel):
    model_config = {"extra": "forbid"}
    kind: Literal["adsb", "ais"] = "adsb"
    name: str = Field(min_length=1, max_length=64)
    url: str = Field(max_length=512)
    enabled: bool = False
    poll_seconds: int = Field(default=2, ge=2, le=60)
    latitude: float | None = Field(default=None, ge=-90, le=90, allow_inf_nan=False)
    longitude: float | None = Field(default=None, ge=-180, le=180, allow_inf_nan=False)

    @field_validator("url")
    @classmethod
    def endpoint(cls, value: str) -> str:
        return validate_url(value)

    @field_validator("name")
    @classmethod
    def label(cls, value: str) -> str:
        value = value.strip()
        if not value or any(ord(c) < 32 for c in value):
            raise ValueError("请输入有效的接收机名称")
        return value

    @model_validator(mode="after")
    def location_pair(self):
        if (self.latitude is None) != (self.longitude is None):
            raise ValueError("接收机经纬度需同时填写或同时留空")
        filename = "aircraft.json" if self.kind == "adsb" else "ships.json"
        if not urlsplit(self.url).path.endswith("/" + filename):
            raise ValueError(f"{self.kind.upper()} 接收机地址必须指向 {filename}")
        return self


def _load() -> None:
    global _loaded_path
    if _loaded_path == STORE_PATH:
        return
    _receivers.clear()
    if STORE_PATH.exists():
        try:
            raw = json.loads(STORE_PATH.read_text(encoding="utf-8"))
        except (OSError, ValueError) as exc:
            # 存储文件损坏（截断/非 JSON）时按空表处理并记 warning：所有
            # /local-receivers/* 端点都经 _load()，裸抛会让它们全部 500（审查报告 3.3）。
            # 下一次保存会以空表重写该文件，自动修复。
            logger.warning("接收机存储文件解析失败，按空表处理（%s）: %s", STORE_PATH, exc)
            raw = []
        for item in raw[:8]:
            if not isinstance(item, dict) or not re.fullmatch(r"[0-9a-f]{32}", item.get("id", "")):
                continue
            config = ReceiverInput.model_validate({k: v for k, v in item.items() if k != "id"}).model_dump()
            _receivers[item["id"]] = {"id": item["id"], **config}
    _loaded_path = STORE_PATH


def _write() -> None:
    STORE_PATH.parent.mkdir(parents=True, exist_ok=True)
    temporary = STORE_PATH.with_suffix(".tmp")
    temporary.write_text(json.dumps(list(_receivers.values()), ensure_ascii=False, indent=2), encoding="utf-8")
    temporary.replace(STORE_PATH)


def list_receivers() -> list[dict]:
    _load()
    return [dict(v) for v in _receivers.values()]


def save_receiver(config: ReceiverInput, receiver_id: str | None = None) -> dict:
    _load()
    if receiver_id is not None and receiver_id not in _receivers:
        raise KeyError(receiver_id)
    if receiver_id is None and len(_receivers) >= 8:
        raise ValueError("最多配置 8 台接收机")
    receiver_id = receiver_id or uuid.uuid4().hex
    saved = {"id": receiver_id, **config.model_dump()}
    previous = _receivers.get(receiver_id)
    _receivers[receiver_id] = saved
    try:
        _write()
    except OSError:
        if previous is None:
            _receivers.pop(receiver_id)
        else:
            _receivers[receiver_id] = previous
        raise
    _results.pop(receiver_id, None)
    return dict(saved)


def delete_receiver(receiver_id: str) -> None:
    _load()
    previous = _receivers.pop(receiver_id)
    try:
        _write()
    except OSError:
        _receivers[receiver_id] = previous
        raise
    _results.pop(receiver_id, None)


def number(value) -> float | None:
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value):
        return None
    return float(value)


def normalize_adsb(payload: dict, receiver: dict, now: float | None = None) -> dict:
    now = time.time() if now is None else now
    stamp = number(payload.get("now"))
    records = payload.get("aircraft")
    if stamp is None or not isinstance(records, list) or len(records) > 20000:
        raise ValueError("不是支持的 readsb/dump1090 aircraft.json 数据")
    stale = stamp > now + 10 or now - stamp > MAX_AGE
    demo = payload.get("_ggip_demo") is True
    result = {"aircraft": [], "total_seen": len(records), "without_position": 0, "expired": 0,
              "invalid": 0, "stale": stale, "demo": demo, "snapshot_time": stamp,
              "messages": number(payload.get("messages"))}
    unique: dict[str, dict] = {}
    for a in records:
        if not isinstance(a, dict) or not re.fullmatch(r"~?[0-9a-fA-F]{6}", str(a.get("hex", ""))):
            result["invalid"] += 1
            continue
        lat, lon, seen_pos = number(a.get("lat")), number(a.get("lon")), number(a.get("seen_pos"))
        if a.get("lat") is None or a.get("lon") is None or seen_pos is None:
            result["without_position"] += 1
            continue
        if lat is None or lon is None or not -90 <= lat <= 90 or not -180 <= lon <= 180 or seen_pos < 0:
            result["invalid"] += 1
            continue
        age = max(0, now - stamp) + seen_pos
        if stale or age > MAX_AGE:
            result["expired"] += 1
            continue
        alt = a.get("alt_baro", a.get("altitude"))
        ground = alt == "ground"
        baro, geom = number(alt), number(a.get("alt_geom"))
        speed = number(a.get("gs", a.get("speed")))
        rate = number(a.get("baro_rate", a.get("vert_rate", a.get("geom_rate"))))
        heading = number(a.get("track", a.get("true_heading")))
        seen = number(a.get("seen"))
        last_contact = stamp - max(0, seen if seen is not None else seen_pos)
        item = {
            "icao24": a["hex"].lower(), "callsign": str(a.get("flight") or "").strip()[:32] or None,
            "origin_country": None, "longitude": lon, "latitude": lat,
            "altitude": 0 if ground else ((baro if baro is not None else geom) * .3048 if baro is not None or geom is not None else None),
            "geometric_altitude": geom * .3048 if geom is not None else None,
            "altitude_reference": "barometric" if ground or baro is not None else "ellipsoid" if geom is not None else "unknown",
            "velocity": speed * .514444 if speed is not None and speed >= 0 else None,
            "vertical_rate": rate * .00508 if rate is not None else None,
            "heading": heading % 360 if heading is not None else None,
            "on_ground": ground, "squawk": str(a.get("squawk") or "")[:4] or None,
            "time_position": int(stamp - seen_pos), "last_contact": datetime.fromtimestamp(last_contact, timezone.utc).isoformat(),
            "source": f"local-sdr{'-demo' if demo else ''}: {receiver['name']}",
            "receiver_id": receiver["id"], "receiver_name": receiver["name"], "rssi": number(a.get("rssi")),
            "position_age": age, "message_age": max(0, now - last_contact), "message_type": str(a.get("type") or "unknown")[:32],
            "messages": number(a.get("messages")), "local_demo": demo,
        }
        old = unique.get(item["icao24"])
        if old is None or item["time_position"] > old["time_position"]:
            unique[item["icao24"]] = item
    result["aircraft"] = list(unique.values())
    return result


def normalize(payload: dict, receiver: dict, now: float | None = None) -> dict:
    if payload.get("_ggip_receiver_online") is False and payload.get("_ggip_demo") is not True:
        raise ValueError("桥接服务可达，但解码器连接未就绪")
    if receiver.get("kind") == "ais":
        from app.services.local_ais import normalize_ais
        return normalize_ais(payload, receiver, now)
    return normalize_adsb(payload, receiver, now)


def fresh_result(result: dict) -> dict:
    """Cache interval must not extend the actual position/decoder timestamp lifetime."""
    now = time.time()
    ttl = 300 if result.get("kind") == "ais" else MAX_AGE
    stamp = result.get("snapshot_time")
    stale = result.get("state") == "stale" or (stamp is not None and now - stamp > ttl)
    aircraft = [{**a, "position_age": max(0, now - a["time_position"])} for a in result.get("aircraft", []) if not stale and now - a["time_position"] <= MAX_AGE]
    ships = [{**s, "position_age": max(0, now - s["ts"])} for s in result.get("ships", []) if not stale and now - s["ts"] <= 300]
    return {**result, "aircraft": aircraft, "ships": ships,
            "state": "stale" if stale else result["state"],
            "error": "接收机快照时间过旧或时钟异常" if stale else result.get("error")}


async def fetch_json(url: str) -> dict:
    validate_url(url)
    try:
        async with httpx.AsyncClient(timeout=4, follow_redirects=False, trust_env=False) as client:
            async with client.stream("GET", url, headers={"Accept": "application/json"}) as response:
                if response.status_code != 200:
                    raise ValueError(f"解码服务返回 HTTP {response.status_code}")
                chunks = bytearray()
                async for chunk in response.aiter_bytes():
                    chunks.extend(chunk)
                    if len(chunks) > MAX_BYTES:
                        raise ValueError("接收机数据超过 4 MiB 限制")
        payload = json.loads(chunks)
        if not isinstance(payload, dict):
            raise ValueError("接收机没有返回 JSON 对象")
        return payload
    except (httpx.HTTPError, json.JSONDecodeError, UnicodeDecodeError) as exc:
        raise ValueError("无法读取解码服务：请检查服务地址、端口、网络或 JSON 格式") from exc


async def poll(receiver: dict, *, force: bool = False) -> dict:
    if not receiver["enabled"] and not force:
        return {**receiver, "state": "disabled", "aircraft": [], "ships": [], "demo": False}
    lock = _locks.setdefault(receiver["id"], asyncio.Lock())
    async with lock:
        cached = _results.get(receiver["id"])
        if not force and cached and time.time() - cached[0] < receiver["poll_seconds"]:
            return fresh_result(cached[1])
        try:
            result = normalize(await fetch_json(receiver["url"]), receiver)
            state = "stale" if result["stale"] else "connected"
            result = {**receiver, **result, "state": state, "checked_at": time.time(),
                      "error": "接收机快照时间过旧或时钟异常" if result["stale"] else None}
        except ValueError as exc:
            result = {**receiver, "state": "error", "aircraft": [], "ships": [], "error": str(exc), "checked_at": time.time(), "demo": False}
        if receiver["id"] != "probe" and _receivers.get(receiver["id"]) != receiver:
            current = _receivers.get(receiver["id"], {**receiver, "enabled": False})
            return {**current, "state": "disabled" if not current["enabled"] else "error", "error": "配置已更改，请重新读取", "aircraft": [], "ships": [], "demo": False}
        _results[receiver["id"]] = (time.time(), result)
        return fresh_result(result)


async def snapshot() -> dict:
    configs = list_receivers()
    results = await asyncio.gather(*(poll(c) for c in configs))
    unique: dict[str, dict] = {}
    ships: dict[int, dict] = {}
    statuses = []
    for result in results:
        if result["id"] not in _receivers:
            continue
        for a in result["aircraft"]:
            if a["icao24"] not in unique or a["time_position"] > unique[a["icao24"]]["time_position"]:
                unique[a["icao24"]] = a
        for ship in result.get("ships", []):
            if ship["mmsi"] not in ships or ship["ts"] > ships[ship["mmsi"]]["ts"]:
                ships[ship["mmsi"]] = ship
        statuses.append({k: v for k, v in result.items() if k not in {"aircraft", "ships"}} | {"plotted": len(result["aircraft"]) + len(result.get("ships", []))})
    return {"aircraft": list(unique.values()), "ships": list(ships.values()), "receivers": statuses, "updated_at": datetime.now(timezone.utc).isoformat(),
            "demo": any(a["local_demo"] for a in [*unique.values(), *ships.values()])}
