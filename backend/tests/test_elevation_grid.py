"""区域高程网格导出端点测试（/osint/elevation-grid）：高程取数全部 mock。

另含 _fetch_elevation_batch 本身的回归测试——2026-09-08 实测发现 Open-Meteo
免费额度按分钟滑动窗口限流，超过约 5~6 个 100 点分块就会持续 429，而修复前
的短退避（1.2/2.4/3.6s）不足以等到窗口重置，导致大网格请求整体失败。"""

from __future__ import annotations

import asyncio

import httpx
import pytest

from app.api.v1 import osint
from app.api.v1.osint import _fetch_elevation_batch, elevation_grid


async def test_elevation_grid_returns_rows_matching_requested_shape(monkeypatch):
    async def fake_batch(lats: list[float], lons: list[float]):
        return [round(la + lo, 3) for la, lo in zip(lats, lons)]

    monkeypatch.setattr(osint, "_fetch_elevation_batch", fake_batch)
    result = await elevation_grid(bbox="100,20,101,21", cols=5, rows=4)

    assert len(result["rows"]) == 4
    assert all(len(row) == 5 for row in result["rows"])
    assert result["bbox"] == [100.0, 20.0, 101.0, 21.0]
    assert result["cols"] == 5
    assert result["rows_n"] == 4


async def test_elevation_grid_row_zero_is_southernmost(monkeypatch):
    """out_rows[0] 对应选区最南一行——与 lats 生成顺序（从 s 到 n）一致，
    ASCII Grid 文件的"从北到南"反转由前端负责，这里只验证原始语义没有意外颠倒。"""
    async def fake_batch(lats: list[float], lons: list[float]):
        return list(lats)  # 让返回值直接等于纬度，方便断言行内容

    monkeypatch.setattr(osint, "_fetch_elevation_batch", fake_batch)
    result = await elevation_grid(bbox="0,0,1,1", cols=3, rows=3)

    assert result["rows"][0][0] == 0.0   # 最南一行纬度 = s = 0
    assert result["rows"][-1][0] == 1.0  # 最北一行纬度 = n = 1


async def test_elevation_grid_rejects_span_over_3_degrees():
    result = await elevation_grid(bbox="0,0,4,4", cols=10, rows=10)
    assert result.status_code == 400


async def test_elevation_grid_rejects_malformed_bbox():
    result = await elevation_grid(bbox="not-a-bbox", cols=10, rows=10)
    assert result.status_code == 400


async def test_elevation_grid_returns_502_when_elevation_unavailable(monkeypatch):
    async def fail(lats, lons):
        return None

    monkeypatch.setattr(osint, "_fetch_elevation_batch", fail)
    result = await elevation_grid(bbox="0,0,1,1", cols=5, rows=5)
    assert result.status_code == 502


async def test_fetch_elevation_batch_backs_off_much_longer_on_429_than_other_errors(monkeypatch):
    """2026-09-08 修复的回归测试：429（滑动窗口限流）必须走远长于普通瞬时错误
    的退避，否则重试 3 次都还在同一个限流窗口内，整体必然失败——之前的实测
    正是踩中了这一点（旧版 1.2/2.4/3.6s 退避对分钟级限流窗口完全不够）。"""
    sleep_calls: list[float] = []

    async def fake_sleep(seconds):
        sleep_calls.append(seconds)

    monkeypatch.setattr(asyncio, "sleep", fake_sleep)

    call_count = {"n": 0}

    async def fake_get(self, url, params=None):
        call_count["n"] += 1
        if call_count["n"] == 1:
            return httpx.Response(429, request=httpx.Request("GET", url))
        return httpx.Response(200, json={"elevation": [10.0]}, request=httpx.Request("GET", url))

    monkeypatch.setattr(httpx.AsyncClient, "get", fake_get)
    result = await _fetch_elevation_batch([1.0], [2.0])

    assert result == [10.0]
    assert sleep_calls[0] == pytest.approx(15.0)


async def test_fetch_elevation_batch_uses_short_backoff_for_non_429_errors(monkeypatch):
    """非 429 的瞬时错误（如 503）沿用短退避——不应该被 429 的修复连带拖慢。"""
    sleep_calls: list[float] = []

    async def fake_sleep(seconds):
        sleep_calls.append(seconds)

    monkeypatch.setattr(asyncio, "sleep", fake_sleep)

    call_count = {"n": 0}

    async def fake_get(self, url, params=None):
        call_count["n"] += 1
        if call_count["n"] == 1:
            return httpx.Response(503, request=httpx.Request("GET", url))
        return httpx.Response(200, json={"elevation": [20.0]}, request=httpx.Request("GET", url))

    monkeypatch.setattr(httpx.AsyncClient, "get", fake_get)
    result = await _fetch_elevation_batch([1.0], [2.0])

    assert result == [20.0]
    assert sleep_calls[0] == pytest.approx(1.2)


async def test_fetch_elevation_batch_gives_up_after_three_429s(monkeypatch):
    async def fake_sleep(seconds):
        pass

    monkeypatch.setattr(asyncio, "sleep", fake_sleep)

    async def always_429(self, url, params=None):
        return httpx.Response(429, request=httpx.Request("GET", url))

    monkeypatch.setattr(httpx.AsyncClient, "get", always_429)
    result = await _fetch_elevation_batch([1.0], [2.0])

    assert result is None
