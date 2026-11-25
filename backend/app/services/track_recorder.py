"""Server-side aircraft track recorder.

Continuously samples current aircraft positions from the DB (which Celery keeps
fresh from OpenSky) and keeps a rolling per-aircraft track in memory, so the full
recent flight path is available immediately on click — like Flightradar/VariFlight.
"""

from __future__ import annotations

import asyncio
import logging
import time
from collections import deque
from datetime import datetime, timedelta, timezone

from geoalchemy2.shape import to_shape
from sqlalchemy import select

from app.core.database import async_session_factory
from app.models.aircraft import AircraftPosition

logger = logging.getLogger(__name__)

_MAXLEN = 180          # points kept per aircraft (~45 min at 15s)
_STALE = 3600          # drop tracks not seen for 1h
_MIN_MOVE = 0.0015     # deg; ignore jitter
_STATIONARY_SAMPLE_INTERVAL = 15  # seconds between replay samples without horizontal movement


class AircraftTrackRecorder:
    def __init__(self) -> None:
        self._tracks: dict[str, deque] = {}
        self._task: asyncio.Task | None = None
        self._running = False
        self._interval = 15
        self._watermark: datetime | None = None

    def start(self) -> None:
        if self._task:
            return
        self._running = True
        self._task = asyncio.create_task(self._run(), name="track-recorder")
        logger.info("Aircraft track recorder started")

    async def stop(self) -> None:
        self._running = False
        if self._task:
            self._task.cancel()
            try:
                await self._task
            except (asyncio.CancelledError, Exception):
                pass
            self._task = None

    def get_track(self, icao24: str) -> list[list[float]]:
        dq = self._tracks.get(icao24.lower())
        return [list(p) for p in dq] if dq else []

    def get_time_bounds(self) -> tuple[float, float] | None:
        """(earliest first-point ts, latest last-point ts) across all tracked
        aircraft — tells the replay timeline what range is actually scrubbable."""
        starts = [dq[0][3] for dq in self._tracks.values() if dq]
        ends = [dq[-1][3] for dq in self._tracks.values() if dq]
        if not starts or not ends:
            return None
        return min(starts), max(ends)

    def snapshot_at(self, at: float, tolerance: float = 30.0) -> list[dict]:
        """Reconstruct "where was everyone" at a past instant, for历史轨迹回放.

        For each aircraft, take the most recent recorded point at or before
        `at`. Skip aircraft with no such point, or whose nearest point is more
        than `tolerance` seconds stale — otherwise an aircraft last seen long
        before/after the requested time would render as a permanently frozen
        "ghost" at the edge of its recorded window.
        """
        out: list[dict] = []
        for icao24, dq in self._tracks.items():
            best = None
            for p in dq:
                if p[3] <= at:
                    best = p
                else:
                    break
            if best is None or at - best[3] > tolerance:
                continue
            out.append({
                "icao24": icao24, "lon": best[0], "lat": best[1], "altitude": best[2],
                "heading": best[4], "callsign": best[5], "velocity": best[6],
                "ts": best[3],
            })
        return out

    async def _run(self) -> None:
        while self._running:
            try:
                await self._sample()
            except asyncio.CancelledError:
                break
            except Exception as exc:  # noqa: BLE001
                logger.warning("track recorder: %s", exc)
            await asyncio.sleep(self._interval)

    async def _sample(self) -> None:
        now = time.time()
        cutoff = self._watermark or datetime.now(timezone.utc) - timedelta(hours=1)
        # Keep a small overlap so rows sharing a boundary timestamp cannot be missed;
        # the per-track timestamp guard below removes duplicates.
        query_from = cutoff - timedelta(seconds=1)
        stmt = (
            select(AircraftPosition)
            .where(AircraftPosition.last_contact > query_from)
            .order_by(AircraftPosition.last_contact.asc(), AircraftPosition.id.asc())
        )
        async with async_session_factory() as db:
            rows = (await db.execute(stmt)).scalars().all()

        newest = self._watermark
        for p in rows:
            if p.location is None or not p.icao24:
                continue
            observed = p.last_contact or datetime.now(timezone.utc)
            if observed.tzinfo is None:
                observed = observed.replace(tzinfo=timezone.utc)
            if newest is None or observed > newest:
                newest = observed
            try:
                pt = to_shape(p.location)
                lon, lat = pt.x, pt.y
            except Exception:
                continue
            key = p.icao24.lower()
            dq = self._tracks.get(key)
            if dq is None:
                dq = deque(maxlen=_MAXLEN)
                self._tracks[key] = dq
            observed_ts = observed.timestamp()
            last = dq[-1] if dq else None
            if last is not None:
                elapsed = observed_ts - last[3]
                if elapsed <= 0:
                    continue
                movement = abs(last[0] - lon) + abs(last[1] - lat)
                if elapsed < _STATIONARY_SAMPLE_INTERVAL and movement <= _MIN_MOVE:
                    continue
            callsign = (p.callsign or "").strip() or None
            dq.append([lon, lat, p.altitude or 0, observed_ts, p.heading, callsign, p.velocity])
        if newest is not None:
            self._watermark = newest
        # prune stale
        stale = [k for k, dq in self._tracks.items() if dq and now - dq[-1][3] > _STALE]
        for k in stale:
            del self._tracks[k]


track_recorder = AircraftTrackRecorder()
