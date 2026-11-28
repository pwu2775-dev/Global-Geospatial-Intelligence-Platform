"""并发 rain-path 追踪回归（审查报告 2.3）。

钉住：每次追踪持有独立的 RiverNet，并发请求互不复位/互不踩踏；
Overpass 装载按请求各自的网进行，不共享。
"""

from __future__ import annotations

import asyncio

import numpy as np
import pytest

from app.api.v1 import rainpath as api
from app.services import dem_source
from app.services import rainpath as rp

Z = 12


def _tile(tx, ty):
    gx, _ = np.meshgrid(np.arange(256) + tx * 256, np.arange(256) + ty * 256)
    return np.maximum(2400 - gx, 0).astype(np.float32) * 1.0  # 向东下降，x≥2400 为海平面


@pytest.fixture(autouse=True)
def _clean_tiles():
    api._TILES.clear()
    yield
    api._TILES.clear()


def _install(monkeypatch):
    async def fake_tile(_c, z, x, y, src=None):
        return _tile(x, y)

    async def pick(prefer, lon, lat):
        return dem_source.AWS

    async def fake_coast(_lon, _lat):
        return True

    async def fake_ctx(coords, emit=None, sea=False):
        return {"rivers": [], "waters": [], "admin": [], "notes": []}

    monkeypatch.setattr(api, "_get_tile", fake_tile)
    monkeypatch.setattr(api, "_pick_source", pick)
    monkeypatch.setattr(api, "_coast_near", fake_coast)
    monkeypatch.setattr(api, "_run_context", fake_ctx)
    return api


async def test_concurrent_traces_use_independent_nets(monkeypatch):
    """两个并发追踪：各自拿到独立的 RiverNet 实例，都能完整走到入海口。

    旧实现共享模块级 _NET，一格加载超上限就原地复位整网——并发下另一请求的
    walker 会 KeyError 裸 500。"""
    api = _install(monkeypatch)
    nets: list[object] = []

    async def fake_load(net, cell):
        nets.append(net)
        net.add_ways([], cell)

    monkeypatch.setattr(api, "_load_cell", fake_load)
    lon, lat = rp.pixel_to_lonlat(700.5, 500000.5, Z)
    lon2, lat2 = rp.pixel_to_lonlat(600.5, 400000.5, Z)
    results = await asyncio.gather(
        api._run_trace(lon, lat),
        api._run_trace(lon2, lat2),
    )
    assert all(r["stop"] == "sea" for r in results)
    assert all(r["length_km"] > 0 for r in results)
    # 两个追踪用不同的网实例（并发隔离的核心断言）
    if nets:
        assert len({id(n) for n in nets}) >= 2
