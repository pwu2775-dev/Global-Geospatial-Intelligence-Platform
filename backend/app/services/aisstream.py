"""AISStream.io real-time ship AIS ingestion service.

Maintains a persistent WebSocket connection to AISStream, keeps the latest
position per vessel (MMSI) in memory, and exposes simple bbox/stats queries.
Started as a background task from the app lifespan when an API key is set.
"""

from __future__ import annotations

import asyncio
import json
import logging
import time
from typing import Any

import websockets

from app.services.key_store import key_store

logger = logging.getLogger(__name__)

AIS_WS_URL = "wss://stream.aisstream.io/v0/stream"
_STALE_SECONDS = 1200      # drop vessels not heard from in 20 min
_MAX_VESSELS = 30000       # cap memory (denser global coverage)

# 历史轨迹回放用的采样节流：AIS 推送到达频率远高于「每 15 秒记一笔」的需求
# （繁忙海域同一船可能几秒一条），且移动阈值触发的 trail 对锚泊船完全不会
# 再追加第二个点——回放需要的是"时间轴"，不是"移动轨迹"，故独立于 trail 维护。
_HISTORY_MIN_INTERVAL = 15   # seconds between recorded history points
_HISTORY_MAXLEN = 240        # ~1 小时窗口（15s 间隔），与航班录制器同数量级


# ── AIS ship-type code → category (中文) ──────────────────────────────────────

def ship_category(code: int | None) -> str:
    if code is None:
        return "未知"
    if 70 <= code <= 79:  return "货船"
    if 80 <= code <= 89:  return "油轮"
    if 60 <= code <= 69:  return "客船"
    if code == 30:        return "渔船"
    if code in (36, 37):  return "帆船/游艇"
    if code == 35:        return "军用"
    if code in (50, 51, 52, 53, 54, 55): return "公务/特种"
    if 40 <= code <= 49:  return "高速船"
    return "其他"


class AISService:
    """Holds latest vessel state and runs the AISStream WebSocket loop."""

    def __init__(self) -> None:
        self._ships: dict[int, dict[str, Any]] = {}
        self._task: asyncio.Task | None = None
        self._running = False
        self._connected = False
        self._last_msg_ts: float = 0.0

    # ── Public query API ──────────────────────────────────────────────────────

    @property
    def connected(self) -> bool:
        return self._connected

    _SLIM_KEYS = (
        "mmsi", "name", "latitude", "longitude", "sog", "cog", "heading",
        "ship_type", "type_name", "ts",
    )

    def get_ships_in_bbox(
        self, min_lon: float, min_lat: float, max_lon: float, max_lat: float,
        limit: int = 3000,
    ) -> tuple[list[dict], int]:
        """Returns (ships capped at `limit`, total matches before capping).

        The second value lets the caller tell the client a dense strait/port
        was silently truncated apart from "this genuinely is everything" —
        without it a packed bbox looks complete when it isn't.
        """
        now = time.time()
        matched: list[dict] = []
        for s in self._ships.values():
            if s["latitude"] is None or now - s["ts"] > _STALE_SECONDS:
                continue
            if min_lat <= s["latitude"] <= max_lat and min_lon <= s["longitude"] <= max_lon:
                matched.append({k: s[k] for k in self._SLIM_KEYS})  # exclude heavy trail
        return matched[:limit], len(matched)

    def get_ship(self, mmsi: int) -> dict | None:
        s = self._ships.get(mmsi)
        if s is None:
            return None
        return {k: v for k, v in s.items() if k != "trail"}

    def get_track(self, mmsi: int) -> list[list[float]]:
        s = self._ships.get(mmsi)
        return list(s["trail"]) if s else []

    def get_time_bounds(self) -> tuple[float, float] | None:
        """(earliest first-point ts, latest last-point ts) across all recorded
        ship histories — tells the replay timeline what range is scrubbable."""
        starts = [s["history"][0][2] for s in self._ships.values() if s.get("history")]
        ends = [s["history"][-1][2] for s in self._ships.values() if s.get("history")]
        if not starts or not ends:
            return None
        return min(starts), max(ends)

    def snapshot_at(self, at: float, tolerance: float = 60.0) -> list[dict]:
        """Reconstruct "where was every vessel" at a past instant, for历史轨迹回放.

        Same nearest-before-with-tolerance rule as the aircraft track recorder:
        skip vessels with no recorded point before `at`, or whose nearest point
        is more than `tolerance` seconds stale, so a vessel last seen long
        before/after the requested time doesn't render as a frozen "ghost".
        """
        out: list[dict] = []
        for mmsi, s in self._ships.items():
            hist = s.get("history") or []
            best = None
            for p in hist:
                if p[2] <= at:
                    best = p
                else:
                    break
            if best is None or at - best[2] > tolerance:
                continue
            out.append({
                "mmsi": mmsi, "lon": best[0], "lat": best[1], "ts": best[2],
                "heading": best[3], "cog": best[4], "sog": best[5],
                "name": s.get("name") or "", "type_name": s.get("type_name") or "未知",
            })
        return out

    def stats(self) -> dict:
        now = time.time()
        live = [s for s in self._ships.values() if now - s["ts"] <= _STALE_SECONDS]
        by_type: dict[str, int] = {}
        for s in live:
            by_type[s["type_name"]] = by_type.get(s["type_name"], 0) + 1
        return {
            "total": len(live),
            "by_type": by_type,
            "connected": self._connected,
            "updated_at": now,
        }

    # ── Lifecycle ─────────────────────────────────────────────────────────────

    def start(self) -> None:
        if self._task or not key_store.is_configured("aisstream"):
            return
        self._running = True
        self._task = asyncio.create_task(self._run(), name="aisstream")
        logger.info("AISStream service started")

    async def stop(self) -> None:
        self._running = False
        if self._task:
            self._task.cancel()
            try:
                await self._task
            except (asyncio.CancelledError, Exception):
                pass
            self._task = None

    # ── Internal loop ─────────────────────────────────────────────────────────

    async def _run(self) -> None:
        backoff = 2
        while self._running:
            api_key = key_store.active_value("aisstream")
            if not api_key:
                await asyncio.sleep(backoff)
                continue
            got_message = False
            try:
                async with websockets.connect(
                    AIS_WS_URL, ping_interval=20, ping_timeout=20, max_size=2**22,
                ) as ws:
                    sub = {
                        "APIKey": api_key,
                        # Whole world; AISStream requires at least one bounding box.
                        "BoundingBoxes": [[[-90, -180], [90, 180]]],
                        "FilterMessageTypes": ["PositionReport", "ShipStaticData"],
                    }
                    await ws.send(json.dumps(sub))
                    self._connected = True
                    backoff = 2
                    logger.info("AISStream connected")

                    async for raw in ws:
                        if not self._running:
                            break
                        got_message = True
                        self._handle(raw)
                        # Periodic prune
                        if len(self._ships) > _MAX_VESSELS:
                            self._prune()
            except asyncio.CancelledError:
                break
            except Exception as exc:  # noqa: BLE001
                self._connected = False
                # 连一条消息都没收到就断了，疑似密钥失效——有备用密钥就立即换下一个重试，
                # 不走 backoff 等待（真正的网络抖动通常会在收到过消息后才断开）。
                if not got_message and key_store.report_failure("aisstream", str(exc)[:160]):
                    logger.warning("AISStream 疑似密钥失效，已轮换到下一个密钥重试: %s", exc)
                    continue
                logger.warning("AISStream disconnected: %s (retry in %ss)", exc, backoff)
                await asyncio.sleep(backoff)
                backoff = min(backoff * 2, 60)
        self._connected = False

    def _handle(self, raw: str | bytes) -> None:
        try:
            msg = json.loads(raw)
        except (ValueError, TypeError):
            return
        mtype = msg.get("MessageType")
        meta = msg.get("MetaData", {}) or {}
        mmsi = meta.get("MMSI") or meta.get("mmsi")
        if mmsi is None:
            return
        self._last_msg_ts = time.time()

        rec = self._ships.get(mmsi)
        if rec is None:
            rec = {
                "mmsi": mmsi, "name": "", "latitude": None, "longitude": None,
                "sog": None, "cog": None, "heading": None,
                "ship_type": None, "type_name": "未知", "ts": 0.0,
                # static data
                "imo": None, "callsign": None, "destination": None,
                "length": None, "width": None, "draught": None, "eta": None,
                "nav_status": None,
                # trail of recent [lon, lat]（既有功能：移动触发，用于画最近航迹线）
                "trail": [],
                # 回放用的时间轴采样：[lon, lat, ts, heading, cog, sog]，节流到
                # 至多每 _HISTORY_MIN_INTERVAL 秒一条，与是否移动无关
                "history": [],
            }
            self._ships[mmsi] = rec

        name = (meta.get("ShipName") or "").strip()
        if name:
            rec["name"] = name

        if mtype == "PositionReport":
            pr = (msg.get("Message", {}) or {}).get("PositionReport", {}) or {}
            lat = pr.get("Latitude", meta.get("latitude"))
            lon = pr.get("Longitude", meta.get("longitude"))
            if lat is None or lon is None or abs(lat) > 90 or abs(lon) > 180:
                return
            rec["latitude"] = lat
            rec["longitude"] = lon
            rec["sog"] = pr.get("Sog")            # speed over ground (knots)
            rec["cog"] = pr.get("Cog")            # course over ground (deg)
            hdg = pr.get("TrueHeading")
            rec["heading"] = None if hdg in (None, 511) else hdg
            rec["nav_status"] = pr.get("NavigationalStatus")
            rec["ts"] = time.time()
            # Append to trail when moved enough (keeps memory + line clean)
            trail = rec["trail"]
            if not trail or abs(trail[-1][0] - lon) + abs(trail[-1][1] - lat) > 0.002:
                trail.append([lon, lat])
                if len(trail) > 40:
                    del trail[0: len(trail) - 40]

            # 独立于 trail 的时间节流采样，供历史轨迹回放使用——即便锚泊船
            # 完全不移动（trail 永远不会追加第二个点），仍按时间定期记录一笔
            now = time.time()
            hist = rec["history"]
            if not hist or now - hist[-1][2] >= _HISTORY_MIN_INTERVAL:
                hist.append([lon, lat, now, rec["heading"], rec["cog"], rec["sog"]])
                if len(hist) > _HISTORY_MAXLEN:
                    del hist[0: len(hist) - _HISTORY_MAXLEN]

        elif mtype == "ShipStaticData":
            sd = (msg.get("Message", {}) or {}).get("ShipStaticData", {}) or {}
            stype = sd.get("Type")
            if stype is not None:
                rec["ship_type"] = stype
                rec["type_name"] = ship_category(stype)
            rec["imo"] = sd.get("ImoNumber") or rec["imo"]
            rec["callsign"] = (sd.get("CallSign") or rec["callsign"] or "").strip() or rec["callsign"]
            dest = (sd.get("Destination") or "").strip()
            if dest:
                rec["destination"] = dest
            dim = sd.get("Dimension") or {}
            if dim:
                a, b = dim.get("A"), dim.get("B")
                c, d = dim.get("C"), dim.get("D")
                if a is not None and b is not None:
                    rec["length"] = a + b
                if c is not None and d is not None:
                    rec["width"] = c + d
            if sd.get("MaximumStaticDraught") is not None:
                rec["draught"] = sd.get("MaximumStaticDraught")
            eta = sd.get("Eta") or {}
            if eta:
                mo, day = eta.get("Month"), eta.get("Day")
                hr, mn = eta.get("Hour"), eta.get("Minute")
                if mo and day:
                    rec["eta"] = f"{mo:02d}-{day:02d} {hr or 0:02d}:{mn or 0:02d}"

    def _prune(self) -> None:
        now = time.time()
        stale = [m for m, s in self._ships.items() if now - s["ts"] > _STALE_SECONDS]
        for m in stale:
            del self._ships[m]
        # If still too big, drop the oldest
        if len(self._ships) > _MAX_VESSELS:
            for m in sorted(self._ships, key=lambda k: self._ships[k]["ts"])[: len(self._ships) - _MAX_VESSELS]:
                del self._ships[m]


# Singleton
ais_service = AISService()
