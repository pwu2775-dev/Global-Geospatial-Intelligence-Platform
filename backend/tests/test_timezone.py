"""经纬度 -> 时区/当地时间(借用 Open-Meteo timezone=auto 解析能力)。"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

from app.api.v1 import osint


async def test_timezone_lookup_returns_tz_and_local_time(monkeypatch):
    async def fake_cached_get(key: str, url: str, ttl: float):
        assert "timezone=auto" in url
        return {"latitude": 39.89, "longitude": 116.36, "utc_offset_seconds": 28800,
                "timezone": "Asia/Shanghai", "timezone_abbreviation": "GMT+8", "elevation": 49.0}

    monkeypatch.setattr(osint, "_cached_get", fake_cached_get)

    before = (datetime.now(timezone.utc) + timedelta(seconds=28800)).replace(tzinfo=None) - timedelta(seconds=1)
    result = await osint.timezone_lookup(lat=39.9, lon=116.4)
    after = (datetime.now(timezone.utc) + timedelta(seconds=28800)).replace(tzinfo=None) + timedelta(seconds=1)

    assert result["timezone"] == "Asia/Shanghai"
    assert result["abbreviation"] == "GMT+8"
    assert result["utc_offset_seconds"] == 28800
    local_time = datetime.fromisoformat(result["local_time"]).replace(tzinfo=None)
    # local_time 是"现算"的，不是缓存的陈旧时间戳——必须落在调用前后区间内
    # (±1s 容差吸收 isoformat(timespec="seconds") 的截断)
    assert before <= local_time <= after


async def test_timezone_lookup_returns_502_on_upstream_failure(monkeypatch):
    async def fail(key: str, url: str, ttl: float):
        raise RuntimeError("open-meteo unavailable")

    monkeypatch.setattr(osint, "_cached_get", fail)

    result = await osint.timezone_lookup(lat=0, lon=0)
    assert result.status_code == 502


async def test_timezone_lookup_returns_502_when_timezone_field_missing(monkeypatch):
    async def fake_cached_get(key: str, url: str, ttl: float):
        return {"latitude": 0, "longitude": 0}  # 没有 timezone/utc_offset_seconds

    monkeypatch.setattr(osint, "_cached_get", fake_cached_get)

    result = await osint.timezone_lookup(lat=0, lon=0)
    assert result.status_code == 502
