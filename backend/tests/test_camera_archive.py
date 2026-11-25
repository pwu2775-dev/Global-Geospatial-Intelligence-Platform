"""监控快照归档：路径安全、写入与去重、保留淘汰、索引与磁盘不一致时的行为。"""

import json
from datetime import datetime, timedelta, timezone

import pytest

from app.services import camera_archive as ca

KEY = "snapshot:0a1b2c3d"


@pytest.fixture(autouse=True)
def _isolated_dir(monkeypatch, tmp_path):
    monkeypatch.setattr(ca, "CAMERA_DIR", tmp_path)


def _at(days_ago: float = 0) -> str:
    return (datetime.now(timezone.utc) - timedelta(days=days_ago)).isoformat().replace("+00:00", "Z")


# ── 路径安全：相机键会拼进目录名 ─────────────────────────────────────────────

def test_valid_cam_key_accepts_frontend_shape_only():
    assert ca.valid_cam_key("snapshot:0a1b2c3d")
    assert ca.valid_cam_key("live:deadbeef")
    for bad in ("", "snapshot:", "snapshot:0A1B2C3D", "snapshot:0a1b2c3",
                "snapshot:0a1b2c3de", "../../etc/passwd", "snapshot:0a1b2c3d/../x",
                "events:0a1b2c3d", None):
        assert not ca.valid_cam_key(bad), bad


def test_camera_dir_refuses_path_traversal(monkeypatch, tmp_path):
    with pytest.raises(ValueError):
        ca.camera_dir("../../etc")
    with pytest.raises(ValueError):
        ca.save_frame("../../etc", b"x", _at())


# ── 写入 / 列出 / 去重 ───────────────────────────────────────────────────────

def test_save_then_list_round_trip():
    frame = ca.save_frame(KEY, b"jpeg-bytes", _at(), origin="archive")
    assert frame and frame["bytes"] == len(b"jpeg-bytes") and frame["origin"] == "archive"

    frames = ca.list_frames(KEY)
    assert len(frames) == 1 and frames[0]["present"] is True
    assert (ca.camera_dir(KEY) / frames[0]["file"]).read_bytes() == b"jpeg-bytes"


def test_same_frame_twice_is_not_stored_again():
    """画面没变就不必再占一份空间——但那只跟"最近一帧"比。"""
    assert ca.save_frame(KEY, b"same", _at(0.2)) is not None
    assert ca.save_frame(KEY, b"same", _at(0.1)) is None
    assert len(ca.list_frames(KEY)) == 1

    assert ca.save_frame(KEY, b"changed", _at(0.05)) is not None
    # 与上一帧不同就存；即使内容在更早出现过，也是新一轮变化
    assert ca.save_frame(KEY, b"same", _at(0.01)) is not None
    assert len(ca.list_frames(KEY)) == 3


def test_frames_are_newest_first_and_survive_same_second():
    same_second = datetime.now(timezone.utc).isoformat(timespec="seconds")
    ca.save_frame(KEY, b"a", same_second)
    ca.save_frame(KEY, b"b", same_second)
    ca.save_frame(KEY, b"a", same_second)
    ca.save_frame(KEY, b"b", same_second)
    files = [f["file"] for f in ca.list_frames(KEY)]
    assert len(files) == len(set(files)) == 4
    assert [(ca.camera_dir(KEY) / filename).read_bytes() for filename in files] == [
        b"b", b"a", b"b", b"a",
    ]


def test_list_frames_flags_missing_file_instead_of_crashing():
    ca.save_frame(KEY, b"data", _at())
    (ca.camera_dir(KEY) / ca.list_frames(KEY)[0]["file"]).unlink()
    frames = ca.list_frames(KEY)
    assert len(frames) == 1 and frames[0]["present"] is False


def test_corrupt_index_is_treated_as_empty():
    directory = ca.camera_dir(KEY)
    directory.mkdir(parents=True, exist_ok=True)
    (directory / ca.INDEX_NAME).write_text("{ 不是 json", encoding="utf-8")
    assert ca.read_index(KEY) == []
    assert ca.save_frame(KEY, b"x", _at()) is not None


def test_index_is_written_as_frames_object():
    ca.save_frame(KEY, b"x", _at())
    raw = json.loads((ca.camera_dir(KEY) / ca.INDEX_NAME).read_text(encoding="utf-8"))
    assert isinstance(raw["frames"], list)


def test_empty_payload_rejected():
    with pytest.raises(ValueError):
        ca.save_frame(KEY, b"", _at())


# ── 保留淘汰 ─────────────────────────────────────────────────────────────────

def test_retention_drops_oldest_beyond_frame_cap(monkeypatch, tmp_path):
    monkeypatch.setattr(ca, "MAX_FRAMES_PER_CAM", 3)
    for i in range(5):
        ca.save_frame(KEY, f"frame-{i}".encode(), _at(days_ago=5 - i))

    frames = ca.list_frames(KEY)
    assert len(frames) == 3
    # 留下的必须是最新的三帧
    assert [f["file"] for f in frames] == sorted(
        [f["file"] for f in frames], reverse=True)
    remaining_files = list(ca.camera_dir(KEY).glob("*.jpg"))
    assert len(remaining_files) == 3, "被淘汰的帧文件必须一并从磁盘删除"


def test_retention_drops_frames_older_than_max_age(monkeypatch):
    # 先用很宽的年龄上限存进去，确保这一帧真的落在磁盘上
    monkeypatch.setattr(ca, "MAX_AGE_DAYS", 999)
    ca.save_frame(KEY, b"old", _at(days_ago=30))
    ca.save_frame(KEY, b"fresh", _at(days_ago=1))
    assert len(ca.list_frames(KEY)) == 2

    monkeypatch.setattr(ca, "MAX_AGE_DAYS", 7)
    stats = ca.enforce_retention()
    assert stats["dropped_age"] == 1
    assert [f["bytes"] for f in ca.list_frames(KEY)] == [5]   # 只剩 fresh


def test_save_frame_itself_enforces_retention(monkeypatch):
    """保留淘汰是**保存时**就生效的，不是只能靠显式调用——否则没人调用它时限额就形同虚设。"""
    monkeypatch.setattr(ca, "MAX_FRAMES_PER_CAM", 1)
    ca.save_frame(KEY, b"first", _at(days_ago=1))
    ca.save_frame(KEY, b"second", _at())
    frames = ca.list_frames(KEY)
    assert len(frames) == 1 and frames[0]["bytes"] == len(b"second")
    assert len(list(ca.camera_dir(KEY).glob("*.jpg"))) == 1


def test_global_byte_cap_evicts_oldest_first(monkeypatch):
    monkeypatch.setattr(ca, "MAX_TOTAL_BYTES", 12)
    monkeypatch.setattr(ca, "MAX_FRAMES_PER_CAM", 999)
    ca.save_frame(KEY, b"12345678", _at(days_ago=3))
    ca.save_frame(KEY, b"87654321", _at(days_ago=2))
    ca.save_frame(KEY, b"abcdefgh", _at(days_ago=1))

    ca.enforce_retention()
    frames = ca.list_frames(KEY)
    assert len(frames) == 1, "12 字节上限下只能留下最新的 8 字节那一帧"
    assert frames[0]["present"] is True
    assert (ca.camera_dir(KEY) / frames[0]["file"]).read_bytes() == b"abcdefgh"
    assert ca.stats()["bytes"] == 8


def test_clear_camera_removes_frames_and_index():
    ca.save_frame(KEY, b"a", _at(days_ago=1))
    ca.save_frame(KEY, b"b", _at())
    removed = ca.clear_camera(KEY)
    assert removed == 2
    assert ca.read_index(KEY) == []
    assert ca.list_cameras() == []


def test_stats_reports_totals():
    ca.save_frame(KEY, b"abcd", _at())
    s = ca.stats()
    assert s["cameras"] == 1 and s["frames"] == 1 and s["bytes"] > 0
