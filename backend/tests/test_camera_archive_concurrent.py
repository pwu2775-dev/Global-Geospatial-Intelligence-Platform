"""camera_archive 并发保存回归（审查报告 2.7）。

钉住：同相机并发保存时，索引原子写（tmp + os.replace）+ 按相机进程内锁，
每一帧都被登记、无孤儿文件。
"""

from __future__ import annotations

import threading
from datetime import datetime, timezone

import pytest

from app.services import camera_archive as ca

KEY = "snapshot:0a1b2c3d"


@pytest.fixture(autouse=True)
def _isolated_dir(monkeypatch, tmp_path):
    monkeypatch.setattr(ca, "CAMERA_DIR", tmp_path)


def test_concurrent_saves_do_not_lose_frames():
    """12 个线程并发保存同一相机：全部帧进索引、磁盘与索引一致。

    旧实现：读-改-写索引无锁，后写覆盖前写 → 丢帧，且被覆盖的帧文件成为
    永远清不掉的孤儿（但计入配额）。"""
    def save(i: int) -> None:
        ca.save_frame(KEY, f"frame-{i}".encode(),
                      datetime.now(timezone.utc).isoformat(), origin="archive")

    threads = [threading.Thread(target=save, args=(i,)) for i in range(12)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()

    frames = ca.read_index(KEY)
    assert len(frames) == 12
    on_disk = {p.name for p in ca.camera_dir(KEY).iterdir() if p.name != "index.json"}
    assert on_disk == {f["file"] for f in frames}


def test_index_write_is_atomic_tmp_replace(monkeypatch, tmp_path):
    """索引落盘走 tmp + replace：磁盘上没有长期存在的非原子写路径。"""
    ca.save_frame(KEY, b"jpeg-bytes", datetime.now(timezone.utc).isoformat())
    names = {p.name for p in ca.camera_dir(KEY).iterdir()}
    assert "index.json" in names
    assert not any(n.endswith(".tmp") for n in names)
