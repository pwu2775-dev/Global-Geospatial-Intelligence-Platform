"""有界缓存与锁池：取代"只写不清"的模块级 dict（内存 DoS 防护）。

背景（审查报告 1.2/2.9/2.20/2.27/2.36）：大量端点把用户参数直接拼进模块级
缓存键（bbox / icao24 / 查询词 / 坐标 / slug…），TTL 只在读取时检查、过期条目
永不删除、条数无上限——脚本化扫不同参数即可让进程内存无界增长。
仓库此前已有局部正确范式（recon.py 的 _cache_put、geonames/photon 的
OrderedDict+popitem、weather.py 的 _grid_cache），本模块把它收敛成通用工具。

上限口径（写在使用处，理由必须注明）：
- 普通 JSON 结果 256 条；
- 单条可能很大的（建筑要素、推演 FeatureCollection、航班列表、图片字节）32-64 条。
"""

from __future__ import annotations

import asyncio
import time
from collections import OrderedDict

_MISSING = object()


class BoundedLRUCache:
    """条数封顶的 OrderedDict LRU。

    值沿用仓库既有两种形态之一，本类对值形状**不做假设**：
    - (写入时刻, 内容)：读取由调用方按自己的 TTL 判断（`now - hit[0] < ttl`）；
    - (到期时刻, 内容)：调用方按 `hit[0] > now` 判断。
    因此读取语义与普通 dict 完全一致；条数封顶是唯一的强约束。

    可选 `max_age`（秒）：写入时顺带清掉 `[0]` 距今超过 max_age 的条目
    （配合"写入时刻"形态吸收"过期条目永不删除"的问题；"到期时刻"形态不要传，
    过期条目反正读不出来，交给 LRU 淘汰即可）。传 max_age 时取该缓存所有
    读取 TTL 的最大值，确保绝不会删掉调用方仍认为新鲜的条目。
    """

    def __init__(self, cap: int, *, max_age: float | None = None) -> None:
        if cap < 1:
            raise ValueError("cap 必须 ≥ 1")
        self._cap = cap
        self._max_age = max_age
        self._data: "OrderedDict[object, object]" = OrderedDict()

    def __len__(self) -> int:
        return len(self._data)

    def __contains__(self, key: object) -> bool:
        if key not in self._data:
            return False
        self._data.move_to_end(key)
        return True

    def get(self, key: object, default: object = None) -> object:
        hit = self._data.get(key, _MISSING)
        if hit is _MISSING:
            return default
        self._data.move_to_end(key)
        return hit

    def __getitem__(self, key: object) -> object:
        hit = self.get(key, _MISSING)
        if hit is _MISSING:
            raise KeyError(key)
        return hit

    def __setitem__(self, key: object, value: object) -> None:
        self._data[key] = value
        self._data.move_to_end(key)
        self._trim(time.time())

    def pop(self, key: object, *default: object) -> object:
        return self._data.pop(key, *default)

    def clear(self) -> None:
        self._data.clear()

    def values(self) -> list:
        """当前全部值的快照（不改变 LRU 顺序）。"""
        return list(self._data.values())

    def _trim(self, now: float) -> None:
        if self._max_age is not None:
            # 从最旧端顺带清过期；条数有界，代价可忽略。停在前第一个未过期条目，
            # 中间的过期条目交给下次写入继续清（条数封顶兜底，不影响正确性）。
            while self._data:
                oldest = next(iter(self._data.values()))
                ts = oldest[0] if isinstance(oldest, tuple) and oldest else None
                if ts is None or now - ts < self._max_age:
                    break
                self._data.popitem(last=False)
        while len(self._data) > self._cap:
            self._data.popitem(last=False)


class BoundedLockPool:
    """按键创建 asyncio.Lock 的有界池（per-key 锁 + 双检的单飞场景用）。

    超过 cap 淘汰最久未使用的锁。非严格单飞：被淘汰的锁若恰好仍被持有或等待，
    最坏退化成"对同一 key 重复请求一次上游"，不破坏正确性——字典可回收优先。
    """

    def __init__(self, cap: int = 256) -> None:
        self._cap = cap
        self._locks: "OrderedDict[object, asyncio.Lock]" = OrderedDict()

    def get(self, key: object) -> asyncio.Lock:
        lock = self._locks.get(key)
        if lock is None:
            lock = asyncio.Lock()
            self._locks[key] = lock
        else:
            self._locks.move_to_end(key)
        while len(self._locks) > self._cap:
            self._locks.popitem(last=False)
        return lock

    def clear(self) -> None:
        self._locks.clear()

    def __len__(self) -> int:
        return len(self._locks)
