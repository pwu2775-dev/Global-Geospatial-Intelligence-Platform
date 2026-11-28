"""监控快照归档：查看/下载即留档。

设计见 docs/superpowers/specs/2026-10-04-camera-viewer-design.md。

为什么必须自建归档：本项目接入的 14 个快照源里**只有新加坡 LTA** 提供历史回溯
（实测可回溯 ≥1 年），其余 13 个源的原图会被上游原地覆盖，无从索取过去时刻的画面。
按已确认的方案，这里**不做后台定时轮询**——只在用户实际打开或下载某路画面时存一份，
磁盘增长与实际使用成正比，也不会给上游增加本项目主动发起的负载。

目录布局（`backend/data/` 已被 .gitignore 覆盖）：

    backend/data/cameras/<cam_key>/index.json     # 帧索引，按时间倒序
    backend/data/cameras/<cam_key>/<UTC 时间>.jpg # 帧文件
"""

from __future__ import annotations

import hashlib
import json
import re
import threading
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any
from app.paths import DATA_DIR

CAMERA_DIR = DATA_DIR / "cameras"

# 保留策略：先到先淘汰
MAX_FRAMES_PER_CAM = 200
MAX_AGE_DAYS = 30
MAX_TOTAL_BYTES = 2 * 1024 ** 3

INDEX_NAME = "index.json"

# 相机键由前端 cameraIdFor() 派生：`<kind>:<8 位十六进制 FNV-1a>`。
# 严格校验是**路径穿越防线**——这个键会直接参与拼接目录名。
CAM_KEY_RE = re.compile(r"^(?:snapshot|live):[0-9a-f]{8}$")


def valid_cam_key(cam_key: str) -> bool:
    return bool(CAM_KEY_RE.fullmatch(cam_key or ""))


def _dir_name(cam_key: str) -> str:
    """相机键 → 目录名。

    键里的 ':' 不能直接当目录名——Windows 上 `mkdir("snapshot:0a1b2c3d")` 会
    抛 NotADirectoryError（冒号是 NTFS 的备用数据流/盘符分隔符）。故显式换成 '-'。
    """
    kind, _, digest = cam_key.partition(":")
    return f"{kind}-{digest}"


def _key_from_dir(name: str) -> str | None:
    kind, _, digest = name.partition("-")
    key = f"{kind}:{digest}"
    return key if valid_cam_key(key) else None


def camera_dir(cam_key: str) -> Path:
    """归档目录。键非法直接抛错——绝不让未校验的字符串落进路径。"""
    if not valid_cam_key(cam_key):
        raise ValueError(f"非法的相机键: {cam_key!r}")
    # 每次现读模块级 CAMERA_DIR（测试会 monkeypatch 它），不缓存成常量
    return CAMERA_DIR / _dir_name(cam_key)


def _index_path(cam_key: str) -> Path:
    return camera_dir(cam_key) / INDEX_NAME


def _frame_name(taken_at: str) -> str:
    """帧文件名：统一成 UTC 的紧凑可排序形式；解析不了就用当前时刻。"""
    try:
        dt = datetime.fromisoformat(taken_at.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
    except (TypeError, ValueError):
        dt = datetime.now(timezone.utc)
    return dt.astimezone(timezone.utc).strftime("%Y%m%dT%H%M%SZ.jpg")


# ── 进程内锁：同相机并发保存（两用户同时看同一路画面）会互相覆盖 index.json ──
# save_frame/enforce_retention 可能经 asyncio.to_thread 在线程池里跑，用 threading.Lock。
# 键空间是前端派生的相机键（增长慢），条目不淘汰——每台相机一把轻量锁可接受。
_CAM_LOCKS_GUARD = threading.Lock()
_CAM_LOCKS: dict[str, threading.Lock] = {}
_RETENTION_LOCK = threading.Lock()   # 全盘淘汰串行化，避免两轮 retention 互相覆盖


def _cam_lock(cam_key: str) -> threading.Lock:
    with _CAM_LOCKS_GUARD:
        lock = _CAM_LOCKS.get(cam_key)
        if lock is None:
            lock = threading.Lock()
            _CAM_LOCKS[cam_key] = lock
        return lock


def read_index(cam_key: str) -> list[dict[str, Any]]:
    path = _index_path(cam_key)
    if not path.exists():
        return []
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []
    frames = data.get("frames") if isinstance(data, dict) else data
    return frames if isinstance(frames, list) else []


def _write_index(cam_key: str, frames: list[dict[str, Any]]) -> None:
    """原子写索引：先写 .tmp 再 os.replace（local_receivers._write 同款写法）。

    索引与帧文件一起构成归档事实——进程中途被杀时原地 write_text 会留下截断的
    index.json，read_index 按 [] 处理会让该相机历史全部失联（审查报告 2.7）。"""
    directory = camera_dir(cam_key)
    directory.mkdir(parents=True, exist_ok=True)
    temporary = directory / (INDEX_NAME + ".tmp")
    temporary.write_text(
        json.dumps({"frames": frames}, ensure_ascii=False, indent=2), encoding="utf-8")
    temporary.replace(_index_path(cam_key))


def list_cameras() -> list[str]:
    if not CAMERA_DIR.exists():
        return []
    keys = []
    for path in CAMERA_DIR.iterdir():
        if path.is_dir():
            key = _key_from_dir(path.name)
            if key:
                keys.append(key)
    return sorted(keys)


def list_frames(cam_key: str) -> list[dict[str, Any]]:
    """索引里仍然真实存在于磁盘上的帧（索引与磁盘不一致时以磁盘为准，并标注缺失）。"""
    out = []
    directory = camera_dir(cam_key)
    for frame in read_index(cam_key):
        name = frame.get("file")
        path = directory / name if isinstance(name, str) else None
        present = bool(path and path.exists())
        out.append({**frame, "present": present})
    return out


def save_frame(cam_key: str, data: bytes, taken_at: str, origin: str = "archive") -> dict[str, Any] | None:
    """存一帧。**画面与上一帧完全相同则不再重复存**，返回 None。

    去重语义刻意只跟"最近一帧"比：画面没变就没必要再占一份空间；而一帧画面在更早
    出现过并不代表现在不值得留档。

    读索引→写帧→写索引整段持相机锁（审查报告 2.7：并发保存的后写会覆盖前写，
    孤儿帧永远清不掉但计入配额）。保留淘汰在锁外做——它自己会取各相机的锁。
    """
    if not data:
        raise ValueError("空图片")
    directory = camera_dir(cam_key)
    with _cam_lock(cam_key):
        frames = read_index(cam_key)
        digest = hashlib.sha1(data).hexdigest()

        if frames and frames[0].get("sha1") == digest:
            return None

        directory.mkdir(parents=True, exist_ok=True)
        name = _frame_name(taken_at)
        # 同一秒内重复抓取会撞名，加短哈希后缀避免覆盖
        if (directory / name).exists():
            stem = f"{name.removesuffix('.jpg')}-{digest[:6]}"
            name = f"{stem}.jpg"
            suffix = 2
            while (directory / name).exists():
                name = f"{stem}-{suffix}.jpg"
                suffix += 1
        (directory / name).write_bytes(data)

        frame = {"t": taken_at, "file": name, "bytes": len(data), "sha1": digest, "origin": origin}
        frames.insert(0, frame)
        _write_index(cam_key, frames)
    enforce_retention()
    return frame


def _drop_frames(cam_key: str, frames: list[dict[str, Any]], keep: list[dict[str, Any]]) -> int:
    """按文件名（唯一）判定要删除的帧。不用 `frame in keep` 做相等比较——
    内容完全相同的两帧会互相匹配，导致该删的没删掉。"""
    keep_files = {str(f.get("file")) for f in keep}
    dropped = 0
    for frame in frames:
        if str(frame.get("file")) in keep_files:
            continue
        try:
            (camera_dir(cam_key) / str(frame.get("file"))).unlink(missing_ok=True)
            dropped += 1
        except OSError:
            continue
    _write_index(cam_key, keep)
    return dropped


def enforce_retention(now: datetime | None = None) -> dict[str, Any]:
    """按「每相机帧数 / 每相机天数 / 全局字节」三道上限淘汰最旧的帧。

    每相机部分每次都跑（代价与该相机帧数成正比）；全局部分需要遍历所有相机，
    只在总量确实超限时执行。全盘扫描由调用方（osint 的快照端点）经
    asyncio.to_thread 触发，不占事件循环（审查报告 2.7）。
    """
    with _RETENTION_LOCK:
        now = now or datetime.now(timezone.utc)
        cutoff = now - timedelta(days=MAX_AGE_DAYS)
        dropped_age = dropped_count = 0

        for cam_key in list_cameras():
            with _cam_lock(cam_key):
                frames = read_index(cam_key)
                if not frames:
                    continue
                keep: list[dict[str, Any]] = []
                for index, frame in enumerate(frames):
                    too_many = index >= MAX_FRAMES_PER_CAM
                    too_old = False
                    try:
                        dt = datetime.fromisoformat(str(frame.get("t", "")).replace("Z", "+00:00"))
                        # 无时区标签的帧按 UTC 补齐：naive 时间直接跳过淘汰会变成「永不过期」
                        #（审查报告 3.5，与 _frame_name 的口径一致）
                        if dt.tzinfo is None:
                            dt = dt.replace(tzinfo=timezone.utc)
                        too_old = dt < cutoff
                    except (TypeError, ValueError):
                        too_old = False
                    if too_many or too_old:
                        if too_old:
                            dropped_age += 1
                        else:
                            dropped_count += 1
                        continue
                    keep.append(frame)
                if len(keep) != len(frames):
                    _drop_frames(cam_key, frames, keep)

        total = _total_bytes()
        dropped_bytes = _enforce_total_bytes(total) if total > MAX_TOTAL_BYTES else 0

        return {"dropped_age": dropped_age, "dropped_count": dropped_count,
                "dropped_bytes": dropped_bytes, "total_bytes": total - dropped_bytes}


def _total_bytes() -> int:
    """归档占用的**帧图片**字节数。

    刻意不含 index.json：全局容量上限管的是图片，把每个目录的索引文件也算进去会让
    上限永远无法满足（索引自身就占几百字节），从而把帧删光也降不下来。
    """
    if not CAMERA_DIR.exists():
        return 0
    total = 0
    for path in CAMERA_DIR.rglob("*"):
        try:
            if path.is_file() and path.name != INDEX_NAME:
                total += path.stat().st_size
        except OSError:
            continue
    return total


def _enforce_total_bytes(total: int) -> int:
    """全局超限时按"最旧优先"整体淘汰，直到降回上限以下。

    读与改写索引都持各相机的锁：并发 save_frame 期间删文件与索引改写互不踩踏
    （改写前重读索引，期间新增的帧不会被误删）。
    """
    frames_by_camera: dict[str, list[dict[str, Any]]] = {}
    for cam_key in list_cameras():
        with _cam_lock(cam_key):
            frames_by_camera[cam_key] = read_index(cam_key)
    entries = [(cam_key, frame) for cam_key, frames in frames_by_camera.items() for frame in frames]
    # ISO 时间字符串可直接按字典序排序；解析不了的排最前（最先被淘汰）
    entries.sort(key=lambda kv: str(kv[1].get("t", "")))

    dropped = 0
    removed_by_camera: dict[str, set[str]] = {}
    for cam_key, frame in entries:
        if total - dropped <= MAX_TOTAL_BYTES:
            break
        name = str(frame.get("file"))
        path = camera_dir(cam_key) / name
        try:
            size = path.stat().st_size
            path.unlink()
        except FileNotFoundError:
            size = 0
        except OSError:
            continue
        removed_by_camera.setdefault(cam_key, set()).add(name)
        dropped += size

    for cam_key, removed in removed_by_camera.items():
        with _cam_lock(cam_key):
            current = read_index(cam_key)
            _write_index(cam_key, [
                frame for frame in current if str(frame.get("file")) not in removed
            ])
    return dropped


def clear_camera(cam_key: str) -> int:
    """清空某相机的全部归档，返回删除的帧数。"""
    frames = read_index(cam_key)
    directory = camera_dir(cam_key)
    removed = 0
    for frame in frames:
        try:
            (directory / str(frame.get("file"))).unlink(missing_ok=True)
            removed += 1
        except OSError:
            continue
    try:
        _index_path(cam_key).unlink(missing_ok=True)
        directory.rmdir()
    except OSError:
        pass
    return removed


def stats() -> dict[str, Any]:
    cameras = list_cameras()
    frames = sum(len(read_index(k)) for k in cameras)
    return {"cameras": len(cameras), "frames": frames, "bytes": _total_bytes(),
            "max_frames_per_cam": MAX_FRAMES_PER_CAM, "max_age_days": MAX_AGE_DAYS,
            "max_total_bytes": MAX_TOTAL_BYTES}
