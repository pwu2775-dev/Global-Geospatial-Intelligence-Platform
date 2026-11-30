"""有界缓存与锁池（审查报告 1.2 等内存 DoS 项的通用工具）。

钉住：条数上限、LRU 淘汰顺序、max_age 过期清理、dict 兼容读法（两种值形态）；
BoundedLockPool 的取锁与上限回收；osint 与 aircraft 的模块级缓存写入超上限后
条数不再增长。
"""

from __future__ import annotations

import asyncio
import time

from app.core.bounded_cache import BoundedLockPool, BoundedLRUCache
from app.api.v1 import aircraft as aircraft_api
from app.api.v1 import osint


# ── BoundedLRUCache ──────────────────────────────────────────────────────────

def test_cap_evicts_oldest():
    c = BoundedLRUCache(3)
    for i in range(5):
        c[f"k{i}"] = (time.time(), i)
    assert len(c) == 3
    assert "k0" not in c and "k1" not in c       # 最旧的被挤出
    assert "k2" in c and "k3" in c and "k4" in c


def test_lru_order_refreshes_on_read():
    c = BoundedLRUCache(3)
    for i in range(4):
        c[f"k{i}"] = (time.time(), i)
    _ = c["k2"]                                   # 读命中把它挪到最新端
    c["k4"] = (time.time(), 4)                    # 挤掉最久未用的 k0
    assert "k0" not in c and "k1" not in c
    assert "k2" in c and "k3" in c and "k4" in c


def test_max_age_purges_expired_entries_on_write():
    c = BoundedLRUCache(100, max_age=10)
    c["old"] = (time.time() - 20, "x")            # 已过期
    c["fresh"] = (time.time(), "y")
    c["another"] = (time.time(), "z")             # 写入触发顺带清理
    assert "old" not in c
    assert "fresh" in c and "another" in c


def test_max_age_never_removes_fresh_entries():
    c = BoundedLRUCache(100, max_age=300)
    for i in range(50):
        c[f"k{i}"] = (time.time(), i)
    assert len(c) == 50


def test_dict_compatible_both_value_conventions():
    c = BoundedLRUCache(10)
    c["a"] = (time.time(), {"v": 1})              # (写入时刻, 内容)
    exp = time.time() + 60
    c["b"] = (exp, [1, 2])                        # (到期时刻, 内容)
    assert "a" in c
    assert c["a"][1] == {"v": 1}
    assert c.get("b") == (exp, [1, 2])
    assert c.get("missing") is None
    assert c.get("missing", "dft") == "dft"
    import pytest
    with pytest.raises(KeyError):
        _ = c["missing"]
    c.pop("a")
    assert "a" not in c
    c.clear()
    assert len(c) == 0


def test_rejects_zero_cap():
    import pytest
    with pytest.raises(ValueError):
        BoundedLRUCache(0)


# ── BoundedLockPool ──────────────────────────────────────────────────────────

def test_lock_pool_same_key_same_lock():
    pool = BoundedLockPool(8)
    lock = pool.get("k")
    assert pool.get("k") is lock
    assert isinstance(lock, asyncio.Lock)


def test_lock_pool_evicts_beyond_cap():
    pool = BoundedLockPool(4)
    locks = [pool.get(f"k{i}") for i in range(6)]
    assert len(pool) == 4
    assert locks[0] not in [pool.get(f"k{i}") for i in range(2, 6)]


async def test_lock_pool_lock_actually_excludes():
    pool = BoundedLockPool(8)
    lock = pool.get("k")
    got = []
    async with lock:
        async def worker():
            async with pool.get("k"):     # 同一 key 取回同一把锁 → 被挡住
                got.append("in")
        t = asyncio.ensure_future(worker())
        await asyncio.sleep(0.01)
        assert got == []                  # 仍被互斥
    await t
    assert got == ["in"]


# ── 端到端：osint / aircraft 缓存写入超上限后不再增长 ────────────────────────

def test_osint_cache_is_bounded():
    now = time.time()
    for i in range(osint._cache._cap + 10):
        osint._store(f"bounded-test:{i}", now, {"i": i})
    assert len(osint._cache) <= osint._cache._cap          # 写入超上限后条数不再增长
    assert "bounded-test:0" not in osint._cache            # 最旧的被挤出
    assert "bounded-test:10" in osint._cache
    osint._cache.clear()
    assert len(osint._cache) == 0


def test_osint_big_entries_route_to_big_cache():
    now = time.time()
    osint._store("bld:0,0,1,1", now, {"big": True})
    assert "bld:0,0,1,1" in osint._big_cache
    assert "bld:0,0,1,1" not in osint._cache
    out = osint._store("relief:1,2:12:70", now, {"rows": []})
    assert out == {"rows": []}
    assert "relief:1,2:12:70" in osint._big_cache
    osint._big_cache.clear()


def test_aircraft_adsbdb_cache_is_bounded():
    now = time.time()
    cap = aircraft_api._adsbdb_cache._cap
    for i in range(cap + 10):
        aircraft_api._adsbdb_cache[f"abc{i:02x}"] = (now, {"icao24": f"abc{i:02x}"})
    assert len(aircraft_api._adsbdb_cache) <= cap
    aircraft_api._adsbdb_cache.clear()
