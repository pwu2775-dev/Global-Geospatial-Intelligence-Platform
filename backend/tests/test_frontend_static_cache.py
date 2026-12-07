"""桌面版由后端提供前端：入口页必须每次向后端确认，否则 WebView2 升级后仍显示缓存的旧界面。"""

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.main import _mount_frontend


@pytest.fixture
def client(tmp_path, monkeypatch):
    (tmp_path / "index.html").write_text("<!doctype html><title>x</title>", encoding="utf-8")
    (tmp_path / "assets").mkdir()
    (tmp_path / "assets" / "index-abc123.js").write_text("1", encoding="utf-8")
    monkeypatch.setenv("GGIP_FRONTEND_DIST", str(tmp_path))
    app = FastAPI()
    _mount_frontend(app)
    return TestClient(app)


@pytest.mark.parametrize("path", ["/", "/index.html", "/some/spa/route"])
def test_entry_page_is_always_revalidated(client, path):
    response = client.get(path)
    assert response.status_code == 200
    assert response.headers["cache-control"] == "no-cache"


def test_hashed_assets_keep_default_caching(client):
    assert "cache-control" not in client.get("/assets/index-abc123.js").headers
