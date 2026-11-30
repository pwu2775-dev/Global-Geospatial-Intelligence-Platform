"""桌面版界面设置备份接口。"""

from __future__ import annotations

import json

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app import paths
from app.api.v1 import desktop_settings


@pytest.fixture
def client():
    app = FastAPI()
    app.include_router(desktop_settings.router, prefix="/api/v1")
    return TestClient(app)


def test_disabled_outside_desktop(client, monkeypatch):
    monkeypatch.setattr(paths, "USER_DIR", None)
    assert client.get("/api/v1/desktop/settings").json() == {"enabled": False, "entries": None, "saved_at": None}
    assert client.put("/api/v1/desktop/settings", json={"entries": {}}).status_code == 404


def test_roundtrip_and_atomic_file(client, monkeypatch, tmp_path):
    monkeypatch.setattr(paths, "USER_DIR", tmp_path)
    assert client.get("/api/v1/desktop/settings").json()["entries"] is None
    entries = {"ggip-appearance": '{"state":{"theme":"dark"}}', "ggip-locale": "zh-CN"}
    r = client.put("/api/v1/desktop/settings", json={"entries": entries})
    assert r.status_code == 200 and r.json()["count"] == 2
    got = client.get("/api/v1/desktop/settings").json()
    assert got["enabled"] is True and got["entries"] == entries and got["saved_at"]
    on_disk = json.loads((tmp_path / "ui-settings.json").read_text(encoding="utf-8"))
    assert on_disk["entries"] == entries
    assert not list(tmp_path.glob(".ui-settings-*.tmp"))


@pytest.mark.parametrize("body", [
    {"entries": {"k": 1}},
    {"entries": ["a"]},
    {"entries": {"": "x"}},
    {"nope": True},
    [1, 2],
])
def test_rejects_bad_entries(client, monkeypatch, tmp_path, body):
    monkeypatch.setattr(paths, "USER_DIR", tmp_path)
    assert client.put("/api/v1/desktop/settings", json=body).status_code == 400
    assert not (tmp_path / "ui-settings.json").exists()


def test_rejects_oversized(client, monkeypatch, tmp_path):
    monkeypatch.setattr(paths, "USER_DIR", tmp_path)
    big = {"k": "x" * (desktop_settings.MAX_BYTES + 10)}
    assert client.put("/api/v1/desktop/settings", json={"entries": big}).status_code == 413


def test_corrupt_file_reads_as_empty(client, monkeypatch, tmp_path):
    monkeypatch.setattr(paths, "USER_DIR", tmp_path)
    (tmp_path / "ui-settings.json").write_text("{not json", encoding="utf-8")
    assert client.get("/api/v1/desktop/settings").json()["entries"] is None
