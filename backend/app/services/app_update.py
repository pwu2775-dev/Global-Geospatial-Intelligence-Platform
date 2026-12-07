"""桌面版检查更新（见 docs/superpowers/specs/2026-12-02-app-update-check-design.md）。

按安装渠道分流：
- store    微软商店（MSIX）：只提示有新版，交给商店更新
- installer NSIS 安装包：应用内下载 → SHA-256 校验 → 一键安装并重启
- dev      源码运行：只显示当前版本与 Releases 链接

更新源是 GitHub 的公开发布接口，不带任何令牌。仓库目前是私有的，接口对未登录请求返回 404：
404 与网络失败一律当作「暂时无法检查」，不向上抛错。
"""

from __future__ import annotations

import asyncio
import base64
import ctypes
import hashlib
import os
import re
import subprocess
import sys
import time
from pathlib import Path
from urllib.parse import urlsplit

import httpx

from app import paths
from app.version import APP_VERSION

# ---------- 更新源 ----------
GITHUB_OWNER = "pwu2775-dev"
GITHUB_REPO = "Global-Geospatial-Intelligence-Platform"
RELEASES_URL = f"https://github.com/{GITHUB_OWNER}/{GITHUB_REPO}/releases"
LATEST_API_URL = f"https://api.github.com/repos/{GITHUB_OWNER}/{GITHUB_REPO}/releases/latest"
GITHUB_OWNER_PATH = f"/{GITHUB_OWNER}/"

# 微软商店协议地址：downloadsandupdates 是商店的「下载与更新」页；
# 打不开（旧系统没有该协议处理器）时退回产品页。
STORE_UPDATES_URL = "ms-windows-store://downloadsandupdates"
STORE_PRODUCT_URL = "ms-windows-store://pdp/?productid=9N6HH77N1RQT"

# 发布资产只允许这些主机，重定向的每一跳都检查
ALLOWED_HOSTS = frozenset({
    "github.com",
    "objects.githubusercontent.com",
    "release-assets.githubusercontent.com",
})
MAX_BYTES = 500 * 1024 * 1024
MAX_REDIRECTS = 5
CACHE_TTL = 600.0
REQUEST_HEADERS = {"Accept": "application/vnd.github+json", "User-Agent": "GGIP"}
HTTP_TIMEOUT = httpx.Timeout(10.0, read=30.0)

# 安装包命名：desktop/STORE.md「GGIP_<版本>_x64-setup.exe」，release.yml 用 *-setup.exe 收集产物
ASSET_NAME_RE = re.compile(r"^GGIP_(?P<version>[0-9][0-9A-Za-z.\-]*)_(?P<arch>x64)-setup\.exe$")
SHA256_RE = re.compile(r"^sha256:[0-9a-fA-F]{64}$")

# Tauri NSIS 安装器的命令行参数（按任务书给定，未联网核对）：
#   /P 被动模式（只显示进度，不询问）   /R 安装完成后重新启动应用
NSIS_ARGS = ("/P", "/R")
# 外壳退出后给它收尾的时间；超时也继续安装，避免卡死
SHELL_EXIT_WAIT_MS = 60000


class UpdateError(Exception):
    def __init__(self, message: str, status: int = 400):
        super().__init__(message)
        self.status = status


# ---------- 版本比较 ----------

def _split(version: str) -> tuple[list[int], list[str] | None] | None:
    s = version.strip().lower()
    if s[:1] in ("v", "V"):
        s = s[1:]
    core, sep, pre = s.partition("-")
    if not sep:
        core, _, pre = s.partition("+")
        pre = ""
    parts = core.split(".")
    if not core or not all(p.isdigit() for p in parts):
        return None
    return [int(p) for p in parts], (pre.split(".") if sep else None)


def is_newer(latest: str, current: str) -> bool:
    a = _split(latest)
    b = _split(current)
    if a is None or b is None:
        return False
    (a_num, a_pre), (b_num, b_pre) = a, b
    width = max(len(a_num), len(b_num))
    a_num = a_num + [0] * (width - len(a_num))
    b_num = b_num + [0] * (width - len(b_num))
    if a_num != b_num:
        return a_num > b_num
    if a_pre is None or b_pre is None:
        return b_pre is not None and a_pre is None
    for x, y in zip(a_pre, b_pre):
        if x == y:
            continue
        if x.isdigit() and y.isdigit():
            return int(x) > int(y)
        # 数字标识低于字母标识（semver 约定：alpha < beta < 正式号）
        if x.isdigit() != y.isdigit():
            return y.isdigit()
        return x > y
    return len(a_pre) > len(b_pre)


def normalize_version(tag: str) -> str | None:
    parsed = _split(tag)
    return ".".join(str(n) for n in parsed[0]) if parsed else None


# ---------- 渠道探测 ----------

_ERROR_INSUFFICIENT_BUFFER = 122
_APPMODEL_ERROR_NO_PACKAGE = 15700


def has_package_identity() -> bool:
    if sys.platform != "win32":
        return False
    try:
        rc = ctypes.windll.kernel32.GetCurrentPackageFullName(ctypes.byref(ctypes.c_uint32(0)), None)
    except Exception:  # noqa: BLE001
        return False
    return rc != _APPMODEL_ERROR_NO_PACKAGE


def classify_channel(*, frozen: bool, has_package: bool, exe: str) -> str:
    if not frozen:
        return "dev"
    if has_package or "windowsapps" in exe.replace("/", "\\").lower():
        return "store"
    return "installer"


def detect_channel() -> str:
    return classify_channel(frozen=bool(getattr(sys, "frozen", False)),
                            has_package=has_package_identity(), exe=sys.executable)


def _is_windows() -> bool:
    return sys.platform == "win32"


# ---------- 域名白名单与资产匹配 ----------

def is_allowed_url(url: str) -> bool:
    try:
        parts = urlsplit(url)
        if parts.scheme != "https" or parts.username is not None or parts.password is not None:
            return False
        if parts.port not in (None, 443):
            return False
        host = (parts.hostname or "").lower()
        if host == "github.com":
            return parts.path.startswith(GITHUB_OWNER_PATH)
        return host in ALLOWED_HOSTS
    except ValueError:
        return False


def asset_url(name: str) -> str:
    version = ASSET_NAME_RE.match(name).group("version")  # type: ignore[union-attr]
    return f"{RELEASES_URL}/download/v{version}/{name}"


def find_asset(assets: object, tag: str) -> dict | None:
    if not isinstance(assets, list):
        return None
    want = normalize_version(tag)
    if want is None:
        return None
    for a in assets:
        if not isinstance(a, dict):
            continue
        name = a.get("name")
        if not isinstance(name, str):
            continue
        m = ASSET_NAME_RE.match(name)
        if not m or m.group("version") != want:
            continue
        url = a.get("browser_download_url")
        size = a.get("size")
        if not isinstance(url, str) or not is_allowed_url(url) or not isinstance(size, int) or size < 0:
            return None
        digest = a.get("digest")
        if not isinstance(digest, str) or not SHA256_RE.match(digest):
            digest = None
        return {"name": name, "size": size, "url": url, "digest": digest}
    return None


def _new_client(**kwargs) -> httpx.AsyncClient:
    return httpx.AsyncClient(**kwargs)


# ---------- 检查更新 ----------

_cache: dict | None = None
_cache_at: float = 0.0
_pending: dict | None = None
_task: asyncio.Task | None = None
_state: dict = {"state": "idle", "received": 0, "total": None, "error": None}
_ready_path: Path | None = None
_ready_digest: str | None = None


def reset() -> None:
    global _cache, _cache_at, _pending, _task, _state, _ready_path, _ready_digest
    _cache, _pending, _task, _ready_path, _ready_digest = None, None, None, None, None
    _cache_at = 0.0
    _state = {"state": "idle", "received": 0, "total": None, "error": None}


def _unavailable() -> dict:
    return {"status": "unavailable", "latest_version": None, "notes": None,
            "published_at": None, "asset": None, "can_auto_install": False}


async def check(force: bool = False) -> dict:
    global _cache, _cache_at, _pending
    if not force and _cache is not None and time.monotonic() - _cache_at < CACHE_TTL:
        return _cache
    try:
        async with _new_client(timeout=HTTP_TIMEOUT, follow_redirects=False, headers=REQUEST_HEADERS) as client:
            resp = await client.get(LATEST_API_URL)
        if resp.status_code != 200:
            result = _unavailable()
        else:
            result = _parse_release(resp.json())
    except (httpx.HTTPError, ValueError, TypeError, AttributeError, KeyError):
        result = _unavailable()
    _cache, _cache_at = result, time.monotonic()
    return result


def _parse_release(body: object) -> dict:
    if not isinstance(body, dict):
        return _unavailable()
    tag = body.get("tag_name")
    if not isinstance(tag, str):
        return _unavailable()
    latest = normalize_version(tag)
    if latest is None:
        return _unavailable()
    asset = find_asset(body.get("assets"), tag)
    channel = detect_channel()
    can_auto = channel == "installer" and asset is not None and asset["digest"] is not None
    global _pending
    _pending = {"asset": asset} if can_auto else None
    public = {k: asset[k] for k in ("name", "size", "url")} if asset else None
    notes = body.get("body")
    published = body.get("published_at")
    return {
        "status": "available" if is_newer(tag, APP_VERSION) else "latest",
        "latest_version": latest,
        "notes": notes if isinstance(notes, str) else None,
        "published_at": published if isinstance(published, str) else None,
        "asset": public,
        "can_auto_install": can_auto,
    }


# ---------- 下载与校验 ----------

def updates_dir() -> Path | None:
    return paths.USER_DIR / "updates" if paths.USER_DIR is not None else None


def progress() -> dict:
    return dict(_state)


_UNSET = object()


def _set(state: str, received=_UNSET, total=_UNSET, error: str | None = None) -> None:
    _state["state"] = state
    _state["error"] = error
    if received is not _UNSET:
        _state["received"] = received
    if total is not _UNSET:
        _state["total"] = total


def prepare_download(asset: dict | None) -> dict:
    """校验通过后把资产记为待下载项；不合法一律抛 UpdateError。"""
    global _pending
    if detect_channel() != "installer":
        raise UpdateError("当前渠道不支持应用内更新")
    if not asset or not asset.get("digest"):
        raise UpdateError("发布页没有提供安装包的 SHA-256，无法自动安装，请前往 Releases 页手动下载")
    if not is_allowed_url(asset["url"]) or not ASSET_NAME_RE.match(asset.get("name", "")):
        raise UpdateError("安装包地址或文件名不合法")
    if asset["size"] > MAX_BYTES:
        raise UpdateError("安装包超过 500 MB 上限")
    _pending = {"asset": asset}
    return asset


def start_download() -> None:
    global _task
    if _task is not None and not _task.done():
        raise UpdateError("正在下载更新", status=409)
    if updates_dir() is None:
        raise UpdateError("仅桌面版可用")
    prepare_download(_pending["asset"] if _pending else None)

    def finish(done: asyncio.Task) -> None:
        if not done.cancelled():
            done.exception()

    _task = asyncio.create_task(run_download())
    _task.add_done_callback(finish)


async def run_download() -> Path:
    global _ready_path, _ready_digest
    asset = _pending["asset"] if _pending else None
    if asset is None:
        raise UpdateError("请先检查更新")
    target_dir = updates_dir()
    if target_dir is None:
        raise UpdateError("仅桌面版可用")
    _ready_path = _ready_digest = None
    target_dir.mkdir(parents=True, exist_ok=True)
    final = target_dir / asset["name"]
    part = target_dir / (asset["name"] + ".part")
    received = 0
    try:
        _set("downloading", received=0, total=None)
        hasher = hashlib.sha256()
        async with _new_client(timeout=HTTP_TIMEOUT, follow_redirects=False,
                               headers={"User-Agent": "GGIP"}) as client:
            url = asset["url"]
            for _ in range(MAX_REDIRECTS + 1):
                if not is_allowed_url(url):
                    raise UpdateError("下载地址不在允许的域名内")
                async with client.stream("GET", url) as resp:
                    if resp.status_code in (301, 302, 303, 307, 308):
                        url = resp.headers.get("location", "")
                        continue
                    if resp.status_code != 200:
                        raise UpdateError(f"下载失败（HTTP {resp.status_code}）")
                    length = resp.headers.get("content-length")
                    total = int(length) if length and length.isdigit() else None
                    if total is not None and total > MAX_BYTES:
                        raise UpdateError("安装包超过 500 MB 上限")
                    _set("downloading", received=0, total=total)
                    with open(part, "wb") as fh:
                        async for chunk in resp.aiter_bytes(64 * 1024):
                            received += len(chunk)
                            if received > MAX_BYTES:
                                raise UpdateError("安装包超过 500 MB 上限")
                            hasher.update(chunk)
                            fh.write(chunk)
                            _set("downloading", received=received)
                    break
            else:
                raise UpdateError("下载重定向次数过多")
        if total is not None and received != total:
            raise UpdateError("下载不完整，请重试")
        _set("verifying", received=received, total=received)
        if hasher.hexdigest() != asset["digest"].split(":", 1)[1].lower():
            raise UpdateError("校验失败：安装包与发布页记录的 SHA-256 不符，已删除", status=422)
        os.replace(part, final)
    except UpdateError as exc:
        part.unlink(missing_ok=True)
        _set("error", error=str(exc))
        raise
    except Exception as exc:  # noqa: BLE001
        part.unlink(missing_ok=True)
        _set("error", error=f"下载失败：{exc}")
        raise UpdateError(f"下载失败：{exc}", status=502) from exc
    _mark_ready(final, asset["digest"])
    return final


def _mark_ready(path: Path, digest: str) -> None:
    global _ready_path, _ready_digest
    _ready_path, _ready_digest = path, digest
    _set("ready", received=path.stat().st_size, total=path.stat().st_size)


def file_sha256(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as fh:
        for chunk in iter(lambda: fh.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


# ---------- 安装 ----------

def shell_pid() -> int:
    for i, arg in enumerate(sys.argv):
        if arg == "--parent-pid" and i + 1 < len(sys.argv):
            try:
                return int(sys.argv[i + 1])
            except ValueError:
                break
    return os.getppid()


def helper_script(pid: int, installer: Path) -> str:
    def ps(s: str) -> str:
        return "'" + s.replace("'", "''") + "'"

    args = ",".join(ps(a) for a in NSIS_ARGS)
    return "\n".join([
        "$ErrorActionPreference='SilentlyContinue'",
        f"$p = Get-Process -Id {int(pid)}",
        "if ($p) { $null = $p.WaitForExit(" + str(SHELL_EXIT_WAIT_MS) + ") }",
        "Start-Sleep -Milliseconds 800",
        f"Start-Process -FilePath {ps(str(installer))} -ArgumentList {args}",
    ])


def encode_helper_script(script: str) -> str:
    return base64.b64encode(script.encode("utf-16-le")).decode("ascii")


def decode_helper_script(encoded: str) -> str:
    return base64.b64decode(encoded).decode("utf-16-le")


def launch_install(parent_pid: int | None = None) -> None:
    if _state["state"] != "ready" or _ready_path is None or _ready_digest is None:
        raise UpdateError("更新包尚未下载完成")
    if parent_pid is None:
        parent_pid = shell_pid()
    if parent_pid <= 0:
        raise UpdateError("无法确定应用外壳进程")
    if not _is_windows():
        raise UpdateError("仅 Windows 安装版支持")
    path = _ready_path
    if not path.is_file() or file_sha256(path) != _ready_digest.split(":", 1)[1].lower():
        _set("error", error="校验失败：安装包已被改动，请重新下载")
        raise UpdateError("校验失败：安装包已被改动，请重新下载", status=422)

    try:
        subprocess.Popen(
            ["powershell.exe", "-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden",
             "-EncodedCommand", encode_helper_script(helper_script(parent_pid, path))],
            close_fds=True,
            # 不能加 DETACHED_PROCESS：没有控制台时 Windows PowerShell 直接以 0 退出、脚本不执行
            creationflags=subprocess.CREATE_NEW_PROCESS_GROUP | subprocess.CREATE_NO_WINDOW,
        )
    except OSError as exc:
        raise UpdateError(f"无法启动安装程序: {exc}", status=500) from None
    # 外壳退出会连带结束后端（见 desktop/src-tauri/src/main.rs 的 kill_backend 与 desktop_entry 的父进程监视）
    subprocess.run(["taskkill", "/PID", str(parent_pid), "/F"],
                   creationflags=subprocess.CREATE_NO_WINDOW, capture_output=True)


# ---------- 商店 ----------

def open_store() -> bool:
    for url in (STORE_UPDATES_URL, STORE_PRODUCT_URL):
        try:
            os.startfile(url)  # type: ignore[attr-defined]
            return True
        except OSError:
            continue
    return False
