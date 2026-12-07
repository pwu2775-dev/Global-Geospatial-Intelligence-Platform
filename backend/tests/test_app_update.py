"""桌面版检查更新：渠道探测、版本比较、资产匹配、域名白名单与各失败路径。

全程 mock httpx，不真实联网、不真实启动安装包。
"""

from __future__ import annotations

import asyncio
import hashlib
import json
import os
import re
import subprocess
import sys
from contextlib import suppress
from pathlib import Path
from types import SimpleNamespace

import httpx
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app import version
from app.api.v1 import app_update
from app.services import app_update as svc

REPO_ROOT = Path(__file__).resolve().parents[2]


# ---------- 假的 httpx ----------

class FakeResponse:
    def __init__(self, status_code=200, json_data=None, headers=None, chunks=()):
        self.status_code = status_code
        self._json = json_data
        self.headers = headers or {}
        self._chunks = chunks

    def json(self):
        if self._json is None:
            raise ValueError("not json")
        return self._json

    async def aiter_bytes(self, size=65536):
        for c in self._chunks:
            yield c

    async def __aenter__(self):
        return self

    async def __aexit__(self, *exc):
        return False


class FakeClient:
    """按调用顺序吐出预设响应；同时记录每次请求的 URL。"""

    def __init__(self, responses):
        self.responses = list(responses)
        self.urls = []

    async def __aenter__(self):
        return self

    async def __aexit__(self, *exc):
        return False

    def _next(self, url):
        self.urls.append(str(url))
        return self.responses.pop(0)

    async def get(self, url, **kw):
        return self._next(url)

    def stream(self, method, url, **kw):
        return self._next(url)


def use_client(monkeypatch, *responses):
    fake = FakeClient(responses)
    seen = {}

    def factory(**kw):
        seen.update(kw)
        return fake

    monkeypatch.setattr(svc, "_new_client", factory)
    fake.options = seen
    return fake


def release(tag="v0.2.0", digest="sha256:" + "a" * 64, assets=None, **extra):
    body = {
        "tag_name": tag,
        "body": "更新说明",
        "published_at": "2026-12-01T00:00:00Z",
        "assets": assets if assets is not None else [{
            "name": "GGIP_0.2.0_x64-setup.exe", "size": 123456,
            "browser_download_url": svc.asset_url("GGIP_0.2.0_x64-setup.exe"),
            "digest": digest,
        }],
    }
    body.update(extra)
    return body


def _asset_of(body):
    return svc.find_asset(body["assets"], body["tag_name"])


def _sha(data: bytes) -> str:
    return "sha256:" + hashlib.sha256(data).hexdigest()


@pytest.fixture(autouse=True)
def isolated(monkeypatch, tmp_path):
    """每个用例都从干净状态开始，数据目录指到临时目录，渠道固定为安装包。"""
    from app import paths

    monkeypatch.setattr(paths, "USER_DIR", tmp_path)
    monkeypatch.setattr(svc, "detect_channel", lambda: "installer")
    svc.reset()
    yield
    svc.reset()


@pytest.fixture
def client():
    app = FastAPI()
    app.include_router(app_update.router, prefix="/api/v1")
    return TestClient(app)


# ---------- 版本唯一来源 ----------

def test_app_version_matches_desktop_manifests():
    desktop = REPO_ROOT / "desktop"
    tauri = json.loads((desktop / "src-tauri" / "tauri.conf.json").read_text(encoding="utf-8"))
    package = json.loads((desktop / "package.json").read_text(encoding="utf-8"))
    cargo = (desktop / "src-tauri" / "Cargo.toml").read_text(encoding="utf-8")
    assert tauri["version"] == version.APP_VERSION
    assert package["version"] == version.APP_VERSION
    assert re.search(r'^version\s*=\s*"([^"]+)"', cargo, re.M).group(1) == version.APP_VERSION


# ---------- 版本比较 ----------

@pytest.mark.parametrize("latest,current,expected", [
    ("v0.2.0", "0.1.0", True),
    ("0.1.0", "0.1.0", False),
    ("v0.1.0", "0.2.0", False),
    ("v0.10.0", "0.9.9", True),
    ("v1.0", "1.0.0", False),
    ("v0.2.0-beta.1", "0.2.0", False),
    ("v0.2.0", "0.2.0-beta.1", True),
    ("v0.2.0-beta.2", "0.2.0-beta.1", True),
    ("v0.2.0-beta.1", "0.2.0-alpha.3", True),
    ("v0.2.0-rc.1", "0.2.0-beta.9", True),
    ("v0.2.0-beta.1", "0.2.0-beta", True),
    ("v0.2.0+build.5", "0.2.0", False),
    ("garbage", "0.1.0", False),
    ("", "0.1.0", False),
])
def test_is_newer(latest, current, expected):
    assert svc.is_newer(latest, current) is expected


# ---------- 渠道探测 ----------

def test_channel_dev_when_not_frozen():
    assert svc.classify_channel(frozen=False, has_package=True,
                                exe=r"C:\Program Files\WindowsApps\GGIP_x64\ggip-backend.exe") == "dev"


def test_channel_store_by_package_identity():
    assert svc.classify_channel(frozen=True, has_package=True, exe=r"C:\Program Files\GGIP\ggip-backend.exe") == "store"


@pytest.mark.parametrize("exe", [
    r"C:\Program Files\WindowsApps\GGIP_1.0.0.0_x64__abc\ggip-backend.exe",
    "C:/Program Files/WindowsApps/GGIP/ggip-backend.exe",
])
def test_channel_store_by_windowsapps_path(exe):
    assert svc.classify_channel(frozen=True, has_package=False, exe=exe) == "store"


def test_channel_installer():
    assert svc.classify_channel(frozen=True, has_package=False,
                                exe=r"C:\Users\x\AppData\Local\GGIP\ggip-backend.exe") == "installer"


def _fake_kernel32(monkeypatch, rc):
    monkeypatch.setattr(svc.sys, "platform", "win32")
    monkeypatch.setattr(svc.ctypes, "windll", SimpleNamespace(kernel32=SimpleNamespace(
        GetCurrentPackageFullName=lambda size, name: rc)))


def test_has_package_identity_false_without_package(monkeypatch):
    _fake_kernel32(monkeypatch, 15700)
    assert svc.has_package_identity() is False


def test_has_package_identity_true(monkeypatch):
    _fake_kernel32(monkeypatch, 122)
    assert svc.has_package_identity() is True


def test_has_package_identity_false_when_call_fails(monkeypatch):
    monkeypatch.setattr(svc.sys, "platform", "win32")
    monkeypatch.setattr(svc.ctypes, "windll", None)
    assert svc.has_package_identity() is False


def test_has_package_identity_skipped_off_windows(monkeypatch):
    monkeypatch.setattr(svc.sys, "platform", "linux")
    assert svc.has_package_identity() is False


# ---------- 资产匹配 ----------

def test_find_asset_matches_exact_name():
    assets = [
        {"name": "GGIP_0.2.0_x64-setup.exe.sig", "size": 1, "browser_download_url": "u"},
        {"name": "GGIP_0.2.0_x64.msix", "size": 1, "browser_download_url": "u"},
        {"name": "GGIP_0.2.0_x64-setup.exe", "size": 1,
         "browser_download_url": svc.asset_url("GGIP_0.2.0_x64-setup.exe"), "digest": "sha256:" + "b" * 64},
    ]
    got = svc.find_asset(assets, "v0.2.0")
    assert got["name"] == "GGIP_0.2.0_x64-setup.exe" and got["digest"] == "sha256:" + "b" * 64


@pytest.mark.parametrize("tag,assets", [
    ("v0.2.0", [{"name": "GGIP_0.3.0_x64-setup.exe", "size": 1, "browser_download_url": "u"}]),
    ("v0.2.0", [{"name": "other_0.2.0_x64-setup.exe", "size": 1, "browser_download_url": "u"}]),
    ("v0.2.0", [{"name": "GGIP_0.2.0_x64-setup.exe.sig", "size": 1, "browser_download_url": "u"}]),
    ("v0.2.0", [{"name": "GGIP_0.2.0_arm64-setup.exe", "size": 1, "browser_download_url": "u"}]),
    ("v0.2.0", [{"name": "GGIP_0.2.0_x64-setup.exe", "size": "1", "browser_download_url": "u"}]),
    ("v0.2.0", [{"name": "GGIP_0.2.0_x64-setup.exe", "size": 1, "browser_download_url": 7}]),
    ("v0.2.0", [{"name": "GGIP_0.2.0_x64-setup.exe", "size": 1, "browser_download_url": None}]),
    ("nope", [{"name": "GGIP_0.2.0_x64-setup.exe", "size": 1, "browser_download_url": "u"}]),
    ("v0.2.0", []),
    ("v0.2.0", "not-a-list"),
    ("v0.2.0", [{"size": 1}]),
    ("v0.2.0", [None, 5]),
])
def test_find_asset_rejects_mismatches(tag, assets):
    assert svc.find_asset(assets, tag) is None


def test_find_asset_rejects_non_github_url():
    asset = {"name": "GGIP_0.2.0_x64-setup.exe", "size": 1,
             "browser_download_url": "https://evil.example.com/GGIP_0.2.0_x64-setup.exe"}
    assert svc.find_asset([asset], "v0.2.0") is None


@pytest.mark.parametrize("digest", [None, "sha256:short", "sha512:" + "a" * 128, 5])
def test_find_asset_treats_bad_digest_as_missing(digest):
    asset = {"name": "GGIP_0.2.0_x64-setup.exe", "size": 1,
             "browser_download_url": svc.asset_url("GGIP_0.2.0_x64-setup.exe"), "digest": digest}
    assert svc.find_asset([asset], "v0.2.0")["digest"] is None


# ---------- 域名白名单 ----------

@pytest.mark.parametrize("url", [
    "https://github.com/pwu2775-dev/Global-Geospatial-Intelligence-Platform/releases/download/v0.2.0/a.exe",
    "https://github.com:443/pwu2775-dev/Global-Geospatial-Intelligence-Platform/releases/download/v0.2.0/a.exe",
    "https://objects.githubusercontent.com/github-production-release-asset/1?X-Amz-Algorithm=AWS4-HMAC-SHA256",
    "https://release-assets.githubusercontent.com/github-production-release-asset/1",
])
def test_allowed_urls(url):
    assert svc.is_allowed_url(url)


@pytest.mark.parametrize("url", [
    "http://github.com/pwu2775-dev/Global-Geospatial-Intelligence-Platform/releases/download/a.exe",
    "https://github.com/someone-else/Global-Geospatial-Intelligence-Platform/releases/download/a.exe",
    "https://github.com/pwu2775-devx/y/releases/download/a.exe",
    "https://evil.example.com/a.exe",
    "https://github.com.evil.example.com/a.exe",
    "https://user@github.com.evil.example.com/a.exe",
    "https://user:pw@objects.githubusercontent.com/a.exe",
    "https://githubusercontent.com/a.exe",
    "https://objects.githubusercontent.com.evil.example.com/a.exe",
    "https://api.github.com/repos/pwu2775-dev/x/releases",
    "https://github.com:8443/pwu2775-dev/x/releases/download/a.exe",
    "ftp://github.com/a.exe",
    "not a url",
    "",
])
def test_rejected_urls(url):
    assert svc.is_allowed_url(url) is False


# ---------- 检查更新 ----------

def test_check_reports_available(monkeypatch):
    fake = use_client(monkeypatch, FakeResponse(200, release()))
    result = asyncio.run(svc.check())
    assert result["status"] == "available"
    assert result["latest_version"] == "0.2.0"
    assert result["notes"] == "更新说明"
    assert result["published_at"] == "2026-12-01T00:00:00Z"
    assert result["asset"] == {"name": "GGIP_0.2.0_x64-setup.exe", "size": 123456,
                               "url": svc.asset_url("GGIP_0.2.0_x64-setup.exe")}
    assert result["can_auto_install"] is True
    assert fake.urls == [svc.LATEST_API_URL]


def test_check_latest(monkeypatch):
    use_client(monkeypatch, FakeResponse(200, release(tag="v0.1.0")))
    result = asyncio.run(svc.check())
    assert result["status"] == "latest"
    assert result["can_auto_install"] is False


def test_check_no_auto_install_without_digest(monkeypatch):
    use_client(monkeypatch, FakeResponse(200, release(digest=None)))
    result = asyncio.run(svc.check())
    assert result["status"] == "available" and result["can_auto_install"] is False
    assert result["asset"]["name"] == "GGIP_0.2.0_x64-setup.exe"


def test_check_no_auto_install_without_asset(monkeypatch):
    use_client(monkeypatch, FakeResponse(200, release(assets=[])))
    result = asyncio.run(svc.check())
    assert result["status"] == "available" and result["asset"] is None and result["can_auto_install"] is False


def test_check_no_auto_install_outside_installer_channel(monkeypatch):
    monkeypatch.setattr(svc, "detect_channel", lambda: "store")
    use_client(monkeypatch, FakeResponse(200, release()))
    assert asyncio.run(svc.check())["can_auto_install"] is False


@pytest.mark.parametrize("status", [404, 403, 429, 500, 204])
def test_check_http_error_is_unavailable(monkeypatch, status):
    use_client(monkeypatch, FakeResponse(status, None))
    result = asyncio.run(svc.check())
    assert result["status"] == "unavailable"
    assert result["latest_version"] is None and result["asset"] is None


@pytest.mark.parametrize("exc", [httpx.TimeoutException("slow"), httpx.ConnectError("down"),
                                 httpx.RemoteProtocolError("bad")])
def test_check_network_error_is_unavailable(monkeypatch, exc):
    class Down(FakeClient):
        async def get(self, url, **kw):
            raise exc

    monkeypatch.setattr(svc, "_new_client", lambda **kw: Down([]))
    assert asyncio.run(svc.check())["status"] == "unavailable"


@pytest.mark.parametrize("payload", [
    None,
    [],
    {},
    {"tag_name": 5},
    {"tag_name": "not-a-version"},
    {"tag_name": ""},
    {"tag_name": "v0.2.0", "body": 7, "published_at": 9},
])
def test_check_malformed_body(monkeypatch, payload):
    use_client(monkeypatch, FakeResponse(200, payload))
    result = asyncio.run(svc.check())
    if isinstance(payload, dict) and isinstance(payload.get("tag_name"), str) and payload["tag_name"] == "v0.2.0":
        assert result["status"] == "available"
        assert result["notes"] is None and result["published_at"] is None
    else:
        assert result["status"] == "unavailable"


def test_check_non_json_body_is_unavailable(monkeypatch):
    use_client(monkeypatch, FakeResponse(200, None))
    assert asyncio.run(svc.check())["status"] == "unavailable"


def test_check_caches_and_force_bypasses(monkeypatch):
    fake = use_client(monkeypatch, FakeResponse(200, release()), FakeResponse(200, release(tag="v0.3.0")))
    assert asyncio.run(svc.check())["latest_version"] == "0.2.0"
    assert asyncio.run(svc.check())["latest_version"] == "0.2.0"
    assert len(fake.urls) == 1
    assert asyncio.run(svc.check(force=True))["latest_version"] == "0.3.0"
    assert len(fake.urls) == 2


def test_check_cache_expires(monkeypatch):
    use_client(monkeypatch, FakeResponse(200, release()), FakeResponse(200, release(tag="v0.3.0")))
    asyncio.run(svc.check())
    svc._cache_at -= svc.CACHE_TTL + 1
    assert asyncio.run(svc.check())["latest_version"] == "0.3.0"


def test_check_unavailable_result_is_not_cached_forever(monkeypatch):
    fake = use_client(monkeypatch, FakeResponse(404, None), FakeResponse(200, release()))
    assert asyncio.run(svc.check())["status"] == "unavailable"
    svc._cache_at -= svc.CACHE_TTL + 1
    assert asyncio.run(svc.check())["status"] == "available" and len(fake.urls) == 2


def test_check_sends_no_token(monkeypatch):
    fake = use_client(monkeypatch, FakeResponse(200, release()))
    asyncio.run(svc.check())
    assert fake.options["headers"] == {"Accept": "application/vnd.github+json", "User-Agent": "GGIP"}
    assert fake.options["follow_redirects"] is False


# ---------- 下载与校验 ----------

def test_download_rejects_non_installer_channel(monkeypatch):
    monkeypatch.setattr(svc, "detect_channel", lambda: "dev")
    with pytest.raises(svc.UpdateError):
        asyncio.run(svc.start_download())


def test_download_refuses_without_check_result():
    with pytest.raises(svc.UpdateError):
        asyncio.run(svc.start_download())


def test_download_refuses_without_digest(monkeypatch):
    use_client(monkeypatch, FakeResponse(200, release(digest=None)))
    asyncio.run(svc.check())
    with pytest.raises(svc.UpdateError, match="SHA-256"):
        asyncio.run(svc.start_download())


def test_download_refuses_non_whitelisted_url(monkeypatch):
    body = release()
    body["assets"][0]["browser_download_url"] = "https://evil.example.com/a.exe"
    use_client(monkeypatch, FakeResponse(200, body))
    assert asyncio.run(svc.check())["can_auto_install"] is False
    with pytest.raises(svc.UpdateError):
        asyncio.run(svc.start_download())


def test_prepare_download_rejects_oversized_and_bad_name():
    asset = _asset_of(release())
    with pytest.raises(svc.UpdateError, match="500 MB"):
        svc.prepare_download({**asset, "size": svc.MAX_BYTES + 1})
    with pytest.raises(svc.UpdateError, match="不合法"):
        svc.prepare_download({**asset, "name": "../evil.exe"})


def _prepare(data: bytes, **overrides):
    body = release(digest=_sha(data))
    asset = _asset_of(body)
    asset.update(overrides)
    return svc.prepare_download(asset)


def test_download_rejects_redirect_to_non_whitelisted_host(monkeypatch, tmp_path):
    _prepare(b"x")
    use_client(monkeypatch, FakeResponse(302, headers={"location": "https://evil.example.com/a.exe"}))
    with pytest.raises(svc.UpdateError, match="域名"):
        asyncio.run(svc.run_download())
    assert svc.progress()["state"] == "error"
    assert "域名" in svc.progress()["error"]
    assert not list((tmp_path / "updates").glob("*"))


def test_download_rejects_redirect_loop(monkeypatch, tmp_path):
    _prepare(b"x")
    loop_url = svc.asset_url("GGIP_0.2.0_x64-setup.exe")
    use_client(monkeypatch, *([FakeResponse(302, headers={"location": loop_url})] * 10))
    with pytest.raises(svc.UpdateError, match="重定向"):
        asyncio.run(svc.run_download())
    assert svc.progress()["state"] == "error"


@pytest.mark.parametrize("status", [404, 403, 500, 204])
def test_download_rejects_http_error(monkeypatch, status):
    _prepare(b"x")
    use_client(monkeypatch, FakeResponse(status, headers={}))
    with pytest.raises(svc.UpdateError, match="HTTP"):
        asyncio.run(svc.run_download())
    assert svc.progress()["state"] == "error"


def test_download_rejects_oversized_content_length(monkeypatch, tmp_path):
    _prepare(b"x")
    use_client(monkeypatch, FakeResponse(200, headers={"content-length": str(svc.MAX_BYTES + 1)}))
    with pytest.raises(svc.UpdateError, match="500 MB"):
        asyncio.run(svc.run_download())
    assert not list((tmp_path / "updates").glob("*"))


def test_download_rejects_oversized_body_without_length(monkeypatch, tmp_path):
    _prepare(b"x", size=0)
    monkeypatch.setattr(svc, "MAX_BYTES", 1000)
    use_client(monkeypatch, FakeResponse(200, headers={}, chunks=[b"x" * 600, b"x" * 600]))
    with pytest.raises(svc.UpdateError, match="500 MB"):
        asyncio.run(svc.run_download())
    assert not list((tmp_path / "updates").glob("*"))


def test_download_rejects_truncated_body(monkeypatch, tmp_path):
    _prepare(b"x")
    use_client(monkeypatch, FakeResponse(200, headers={"content-length": "2048"}, chunks=[b"x" * 100]))
    with pytest.raises(svc.UpdateError):
        asyncio.run(svc.run_download())
    assert svc.progress()["state"] == "error"
    assert not list((tmp_path / "updates").glob("*"))


def test_download_sha256_mismatch_deletes_file(monkeypatch, tmp_path):
    _prepare(b"other")
    use_client(monkeypatch, FakeResponse(200, headers={"content-length": "1024"}, chunks=[b"x" * 1024]))
    with pytest.raises(svc.UpdateError, match="校验失败"):
        asyncio.run(svc.run_download())
    assert svc.progress() == {"state": "error", "received": 1024, "total": 1024,
                              "error": "校验失败：安装包与发布页记录的 SHA-256 不符，已删除"}
    assert not list((tmp_path / "updates").glob("*"))


def test_download_follows_whitelisted_redirect_and_verifies(monkeypatch, tmp_path):
    data = b"x" * 4096
    _prepare(data)
    redirect_url = "https://objects.githubusercontent.com/github-production-release-asset/1?X-Amz-Signature=abc"
    fake = use_client(
        monkeypatch,
        FakeResponse(302, headers={"location": redirect_url}),
        FakeResponse(200, headers={"content-length": str(len(data))}, chunks=[data[:1000], data[1000:]]),
    )
    path = asyncio.run(svc.run_download())
    assert fake.urls == [svc.asset_url("GGIP_0.2.0_x64-setup.exe"), redirect_url]
    assert svc.progress() == {"state": "ready", "received": len(data), "total": len(data), "error": None}
    assert path == tmp_path / "updates" / "GGIP_0.2.0_x64-setup.exe"
    assert path.read_bytes() == data


def test_download_ready_without_content_length(monkeypatch):
    data = b"x" * 10
    _prepare(data)
    use_client(monkeypatch, FakeResponse(200, headers={}, chunks=[data]))
    asyncio.run(svc.run_download())
    assert svc.progress() == {"state": "ready", "received": 10, "total": 10, "error": None}


def test_download_clears_stale_file_from_previous_attempt(monkeypatch, tmp_path):
    _prepare(b"x")
    stale = tmp_path / "updates" / "GGIP_0.2.0_x64-setup.exe.part"
    stale.parent.mkdir(parents=True)
    stale.write_bytes(b"old")
    use_client(monkeypatch, FakeResponse(500))
    with pytest.raises(svc.UpdateError):
        asyncio.run(svc.run_download())
    assert not stale.exists()


def test_start_download_runs_to_ready(monkeypatch, tmp_path):
    data = b"x" * 500
    use_client(monkeypatch, FakeResponse(200, release(digest=_sha(data))),
               FakeResponse(200, headers={"content-length": "500"}, chunks=[data]))
    asyncio.run(svc.check())

    async def scenario():
        svc.start_download()
        with pytest.raises(svc.UpdateError, match="正在下载"):
            svc.start_download()
        await svc._task

    asyncio.run(scenario())
    assert svc.progress()["state"] == "ready"
    assert (tmp_path / "updates" / "GGIP_0.2.0_x64-setup.exe").read_bytes() == data


def test_start_download_error_is_visible_in_progress(monkeypatch):
    use_client(monkeypatch, FakeResponse(200, release()), FakeResponse(503))
    asyncio.run(svc.check())

    async def scenario():
        svc.start_download()
        with suppress(svc.UpdateError):
            await svc._task

    asyncio.run(scenario())
    assert svc.progress()["state"] == "error" and "503" in svc.progress()["error"]


# ---------- 安装 ----------

def _ready_file(tmp_path, data=b"installer"):
    path = tmp_path / "updates" / "GGIP_0.2.0_x64-setup.exe"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)
    svc._mark_ready(path, _sha(data))
    return path


@pytest.mark.parametrize("state", ["idle", "downloading", "verifying", "error"])
def test_install_refuses_when_not_ready(monkeypatch, state):
    monkeypatch.setattr(svc, "_state", {"state": state, "received": 0, "total": None, "error": None})
    with pytest.raises(svc.UpdateError, match="尚未"):
        svc.launch_install(parent_pid=4242)


def test_install_refuses_tampered_file(tmp_path):
    path = _ready_file(tmp_path)
    path.write_bytes(b"tampered")
    with pytest.raises(svc.UpdateError, match="校验"):
        svc.launch_install(parent_pid=4242)
    assert svc.progress()["state"] == "error"


def test_install_refuses_missing_file(tmp_path, monkeypatch):
    _ready_file(tmp_path)
    monkeypatch.setattr(svc, "_ready_path", tmp_path / "updates" / "missing.exe")
    with pytest.raises(svc.UpdateError, match="校验"):
        svc.launch_install(parent_pid=4242)


def test_install_refuses_off_windows(tmp_path, monkeypatch):
    _ready_file(tmp_path)
    monkeypatch.setattr(svc.sys, "platform", "linux")
    with pytest.raises(svc.UpdateError, match="Windows"):
        svc.launch_install(parent_pid=4242)


@pytest.mark.parametrize("pid", [0, -3])
def test_install_rejects_invalid_pid(tmp_path, pid):
    _ready_file(tmp_path)
    with pytest.raises(svc.UpdateError, match="外壳进程"):
        svc.launch_install(parent_pid=pid)


def test_install_spawns_detached_helper_then_kills_shell(tmp_path, monkeypatch):
    monkeypatch.setattr(svc.sys, "platform", "win32")
    path = _ready_file(tmp_path)
    calls = []
    monkeypatch.setattr(subprocess, "Popen", lambda *a, **kw: calls.append(("popen", a, kw)) or SimpleNamespace(pid=1))
    monkeypatch.setattr(subprocess, "run", lambda *a, **kw: calls.append(("run", a, kw)))
    svc.launch_install(parent_pid=4242)
    assert [c[0] for c in calls] == ["popen", "run"]
    args, kwargs = calls[0][1][0], calls[0][2]
    assert kwargs["creationflags"] == subprocess.CREATE_NEW_PROCESS_GROUP | subprocess.CREATE_NO_WINDOW
    assert kwargs["close_fds"] is True and "shell" not in kwargs
    assert args[0].lower() == "powershell.exe" and "-EncodedCommand" in args
    script = svc.decode_helper_script(args[-1])
    assert "Get-Process -Id 4242" in script and "WaitForExit" in script
    assert "Start-Process" in script
    assert "'/P','/R'" in script and str(path) in script
    assert calls[1] == ("run", (["taskkill", "/PID", "4242", "/F"],),
                        {"creationflags": subprocess.CREATE_NO_WINDOW, "capture_output": True})


def test_install_fails_cleanly_when_helper_cannot_start(tmp_path, monkeypatch):
    _ready_file(tmp_path)
    monkeypatch.setattr(svc.sys, "platform", "win32")

    def boom(*a, **kw):
        raise OSError("no powershell")

    killed = []
    monkeypatch.setattr(subprocess, "Popen", boom)
    monkeypatch.setattr(subprocess, "run", lambda *a, **kw: killed.append(a))
    with pytest.raises(svc.UpdateError, match="无法启动"):
        svc.launch_install(parent_pid=4242)
    assert killed == []
    assert svc.progress()["state"] == "ready"


def test_shell_pid_prefers_parent_pid_argument(monkeypatch):
    monkeypatch.setattr(svc.sys, "argv", ["ggip-backend", "--port", "1", "--parent-pid", "777"])
    assert svc.shell_pid() == 777
    monkeypatch.setattr(svc.sys, "argv", ["ggip-backend", "--parent-pid", "abc"])
    assert svc.shell_pid() == os.getppid()
    monkeypatch.setattr(svc.sys, "argv", ["ggip-backend", "--parent-pid"])
    assert svc.shell_pid() == os.getppid()
    monkeypatch.setattr(svc.sys, "argv", ["ggip-backend"])
    assert svc.shell_pid() == os.getppid()


def test_helper_script_quotes_path_safely():
    script = svc.helper_script(7, Path(r"C:\o'brien\GGIP_0.2.0_x64-setup.exe"))
    assert "''brien" in script


# ---------- 路由 ----------

def test_route_info(client, monkeypatch):
    monkeypatch.setattr(svc, "detect_channel", lambda: "store")
    r = client.get("/api/v1/app/update/info")
    assert r.status_code == 200
    assert r.json() == {"current_version": version.APP_VERSION, "channel": "store",
                        "store_url": svc.STORE_UPDATES_URL, "releases_url": svc.RELEASES_URL}


def test_route_check(monkeypatch, client):
    use_client(monkeypatch, FakeResponse(200, release()))
    r = client.get("/api/v1/app/update/check")
    assert r.status_code == 200 and r.json()["status"] == "available"
    assert set(r.json()) == {"status", "latest_version", "notes", "published_at", "asset", "can_auto_install"}
    assert set(r.json()["asset"]) == {"name", "size", "url"}


def test_route_check_force_skips_cache(monkeypatch, client):
    fake = use_client(monkeypatch, FakeResponse(200, release()), FakeResponse(200, release(tag="v0.3.0")))
    client.get("/api/v1/app/update/check")
    client.get("/api/v1/app/update/check")
    assert len(fake.urls) == 1
    assert client.get("/api/v1/app/update/check?force=1").json()["latest_version"] == "0.3.0"
    assert len(fake.urls) == 2


def test_route_progress_idle(client):
    assert client.get("/api/v1/app/update/progress").json() == {
        "state": "idle", "received": 0, "total": None, "error": None}


@pytest.mark.parametrize("channel", ["store", "dev"])
def test_route_download_rejected_outside_installer(client, monkeypatch, channel):
    monkeypatch.setattr(svc, "detect_channel", lambda: channel)
    assert client.post("/api/v1/app/update/download").status_code == 400


def test_route_download_rejected_without_check(client):
    assert client.post("/api/v1/app/update/download").status_code == 400


def test_route_install_rejected_when_not_ready(client):
    assert client.post("/api/v1/app/update/install").status_code == 400


def test_route_open_store_only_for_store_channel(client, monkeypatch):
    monkeypatch.setattr(svc, "detect_channel", lambda: "installer")
    assert client.post("/api/v1/app/update/open-store").status_code == 400


def test_route_open_store(client, monkeypatch):
    monkeypatch.setattr(svc, "detect_channel", lambda: "store")
    opened = []
    monkeypatch.setattr(svc.os, "startfile", lambda url: opened.append(url))
    assert client.post("/api/v1/app/update/open-store").status_code == 200
    assert opened == [svc.STORE_UPDATES_URL]


def test_route_open_store_failure(client, monkeypatch):
    monkeypatch.setattr(svc, "detect_channel", lambda: "store")
    monkeypatch.setattr(svc.os, "startfile", lambda url: (_ for _ in ()).throw(OSError("no handler")))
    assert client.post("/api/v1/app/update/open-store").status_code == 500


def test_open_store_falls_back_to_product_page(monkeypatch):
    opened = []

    def flaky(url):
        opened.append(url)
        if url == svc.STORE_UPDATES_URL:
            raise OSError("no handler")

    monkeypatch.setattr(svc.os, "startfile", flaky)
    assert svc.open_store() is True
    assert opened == [svc.STORE_UPDATES_URL, svc.STORE_PRODUCT_URL]


def test_open_store_failure_is_reported(monkeypatch):
    def broken(url):
        raise OSError("no handler")

    monkeypatch.setattr(svc.os, "startfile", broken)
    assert svc.open_store() is False


# ---------- 打包与注册 ----------

def test_app_update_registered_in_root_router():
    from app.api.router import api_v1_router

    paths = {r.path for r in api_v1_router.routes}
    assert {"/api/v1/app/update/info", "/api/v1/app/update/check", "/api/v1/app/update/download",
            "/api/v1/app/update/progress", "/api/v1/app/update/install",
            "/api/v1/app/update/open-store"} <= paths


@pytest.mark.skipif(sys.platform != "win32", reason="Windows 进程创建标志")
def test_helper_process_flags_actually_run_powershell(tmp_path, monkeypatch):
    """DETACHED_PROCESS 下 Windows PowerShell 退出码 0 但脚本不执行（0.1.0 应用内更新因此失效），
    这里用 launch_install 实际使用的标志真跑一次。"""
    ready = tmp_path / "GGIP_0.2.0_x64-setup.exe"
    ready.write_bytes(b"payload")
    digest = "sha256:" + svc.file_sha256(ready)
    monkeypatch.setattr(svc, "_state", {"state": "ready", "received": 7, "total": 7, "error": None})
    monkeypatch.setattr(svc, "_ready_path", ready)
    monkeypatch.setattr(svc, "_ready_digest", digest)
    marker = tmp_path / "ran.txt"
    monkeypatch.setattr(svc, "helper_script", lambda pid, path: f"Set-Content -LiteralPath '{marker}' -Value ok")
    spawned = []
    real_popen = subprocess.Popen

    def recording_popen(*args, **kwargs):
        proc = real_popen(*args, **kwargs)
        spawned.append(proc)
        return proc

    monkeypatch.setattr(svc.subprocess, "Popen", recording_popen)
    monkeypatch.setattr(svc.subprocess, "run", lambda *a, **k: None)  # 不真的 taskkill
    svc.launch_install(parent_pid=4242)
    spawned[0].wait(60)
    assert marker.exists()
