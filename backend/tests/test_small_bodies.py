import httpx
import numpy as np

from app.services.small_bodies import classify_tno


def test_classify_tno():
    a = np.array([39.59, 67.93, 43.06, 44.05, 543.7, 47.7, 20.0])
    e = np.array([0.252, 0.438, 0.194, 0.036, 0.86, 0.1, 0.3])
    # 冥王星 冥族；阋神星 离散盘；妊神星、阿罗科斯 经典带；赛德娜 独立；2:1；半人马 其他
    assert classify_tno(a, e).tolist() == [0, 3, 2, 2, 4, 1, 5]


# ── 2.30：npz 缓存原子写与损坏自愈 ───────────────────────────────────────────

import os
import time as _time

import pytest

from app.services import small_bodies as SB


@pytest.fixture(autouse=True)
def _isolated_cache(monkeypatch, tmp_path):
    monkeypatch.setattr(SB, "CACHE", tmp_path)
    yield


async def test_corrupt_npz_is_deleted_and_refetched(monkeypatch, tmp_path):
    f = tmp_path / "ast_a.npz"
    f.write_bytes(b"not an npz at all")

    async def fake_fetch(key):
        return {"a": [1.0, 2.0]}
    monkeypatch.setattr(SB, "_fetch", fake_fetch)
    data = await SB.load("ast_a")
    assert list(data["a"]) == [1.0, 2.0]
    assert f.exists()  # 已被重新拉取并原子替换


async def test_load_leaves_no_tmp_garbage(monkeypatch, tmp_path):
    async def fake_fetch(key):
        return {"a": [3.0]}
    monkeypatch.setattr(SB, "_fetch", fake_fetch)
    await SB.load("ast")
    assert list(tmp_path.glob("*.tmp*")) == []
    with np.load(tmp_path / "ast.npz", allow_pickle=False) as z:
        assert list(z["a"]) == [3.0]


async def test_fetch_failure_with_corrupt_expired_cache_raises_belts_error(monkeypatch, tmp_path):
    f = tmp_path / "tno.npz"
    f.write_bytes(b"half written")
    os.utime(f, (_time.time() - SB.TTL - 10, _time.time() - SB.TTL - 10))  # 置为过期

    async def fail(key):
        raise httpx.ConnectError("network down")   # 与生产 _fetch 的异常族一致
    monkeypatch.setattr(SB, "_fetch", fail)
    with pytest.raises(SB.BeltsError):
        await SB.load("tno")
    assert not f.exists()  # 损坏的过期缓存被清掉
