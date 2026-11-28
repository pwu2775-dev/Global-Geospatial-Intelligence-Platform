"""监控快照代理与历史端点：白名单、留档、下载头、失败降级、上游回溯。"""

import httpx
import time

import pytest
from datetime import datetime, timedelta, timezone
from fastapi import HTTPException

from app.api.v1 import osint as osint_api
from app.services import camera_archive as ca

CAM = "snapshot:0a1b2c3d"
ALLOWED_URL = "https://images.data.gov.sg/api/traffic-images/2026/10/abc.jpg"
# 必须在任何 monkeypatch 之前抓住真类：osint_api.httpx 就是 httpx 模块本身，
# 替换之后再去读 httpx.AsyncClient 拿到的已经是替身，会自我递归。
_REAL_ASYNC_CLIENT = httpx.AsyncClient


@pytest.fixture(autouse=True)
def _isolated(monkeypatch, tmp_path):
    monkeypatch.setattr(ca, "CAMERA_DIR", tmp_path)
    osint_api._cache.pop("cctv", None)


def _mock_images(monkeypatch, handler):
    transport = httpx.MockTransport(handler)
    monkeypatch.setattr(osint_api.httpx, "AsyncClient",
                        lambda **kw: _REAL_ASYNC_CLIENT(transport=transport, **kw))


# ── 白名单 ───────────────────────────────────────────────────────────────────

def test_allowlist_rejects_unknown_host_and_bad_scheme():
    assert osint_api._reject_cctv_url(ALLOWED_URL) is None
    assert "白名单" in (osint_api._reject_cctv_url("https://evil.example/x.jpg") or "")
    assert "白名单" in (osint_api._reject_cctv_url("http://evil.example/x.jpg") or "")
    # 空串与 file:// 在协议这一关就被拒，走不到主机检查
    assert "http/https" in (osint_api._reject_cctv_url("file:///etc/passwd") or "")
    assert "http/https" in (osint_api._reject_cctv_url("") or "")


def test_allowlist_self_maintains_from_live_camera_list(monkeypatch):
    """某个源换了 CDN、或当前取数失败的源恢复后，无需改代码即可下载。"""
    assert "cdn.example-new.jp" not in osint_api._allowed_cctv_hosts()
    osint_api._cache["cctv"] = (time.time(), {"features": [
        {"properties": {"feed_url": "https://cdn.example-new.jp/a.jpg"}},
    ]})
    assert "cdn.example-new.jp" in osint_api._allowed_cctv_hosts()
    assert osint_api._reject_cctv_url("https://cdn.example-new.jp/a.jpg") is None


@pytest.mark.asyncio
async def test_fetch_rejects_non_image_and_empty(monkeypatch):
    _mock_images(monkeypatch, lambda r: httpx.Response(200, headers={"content-type": "text/html"}, content=b"<html>"))
    with pytest.raises(ValueError, match="不是图片"):
        await osint_api._fetch_cctv_image(ALLOWED_URL)

    _mock_images(monkeypatch, lambda r: httpx.Response(200, headers={"content-type": "image/jpeg"}, content=b""))
    with pytest.raises(ValueError, match="空图片"):
        await osint_api._fetch_cctv_image(ALLOWED_URL)


@pytest.mark.asyncio
async def test_fetch_revalidates_host_after_redirect(monkeypatch):
    """否则白名单可被一次跳转绕过。"""
    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.host == "images.data.gov.sg":
            return httpx.Response(302, headers={"location": "https://evil.example/x.jpg"})
        return httpx.Response(200, headers={"content-type": "image/jpeg"}, content=b"jpeg")

    _mock_images(monkeypatch, handler)
    with pytest.raises(ValueError, match="白名单外"):
        await osint_api._fetch_cctv_image(ALLOWED_URL)


@pytest.mark.asyncio
async def test_fetch_rejects_oversized_image(monkeypatch):
    monkeypatch.setattr(osint_api, "_CCTV_MAX_IMAGE_BYTES", 4)
    _mock_images(monkeypatch, lambda r: httpx.Response(200, headers={"content-type": "image/jpeg"}, content=b"12345"))
    with pytest.raises(ValueError, match="大小上限"):
        await osint_api._fetch_cctv_image(ALLOWED_URL)


# ── 代理 + 查看即留档 ────────────────────────────────────────────────────────

@pytest.mark.asyncio
async def test_snapshot_proxies_and_archives(monkeypatch):
    _mock_images(monkeypatch, lambda r: httpx.Response(200, headers={"content-type": "image/jpeg"}, content=b"jpeg-bytes"))

    resp = await osint_api.cctv_snapshot(cam=CAM, url=ALLOWED_URL, download=False)
    assert resp.body == b"jpeg-bytes" and resp.media_type == "image/jpeg"
    assert "content-disposition" not in {k.lower() for k in resp.headers}
    frames = ca.list_frames(CAM)
    assert len(frames) == 1 and frames[0]["origin"] == "archive"


@pytest.mark.asyncio
async def test_snapshot_download_sets_content_disposition(monkeypatch):
    _mock_images(monkeypatch, lambda r: httpx.Response(200, headers={"content-type": "image/jpeg"}, content=b"x"))
    resp = await osint_api.cctv_snapshot(cam=CAM, url=ALLOWED_URL, download=True)
    disposition = resp.headers.get("content-disposition", "")
    assert disposition.startswith("attachment;")
    assert disposition.endswith('.jpg"') and CAM.replace(":", "-") in disposition


@pytest.mark.asyncio
async def test_snapshot_rejects_bad_cam_and_foreign_host(monkeypatch):
    _mock_images(monkeypatch, lambda r: httpx.Response(200, content=b"x"))
    with pytest.raises(HTTPException) as bad_cam:
        await osint_api.cctv_snapshot(cam="../../etc", url=ALLOWED_URL, download=False)
    assert bad_cam.value.status_code == 400

    with pytest.raises(HTTPException) as bad_url:
        await osint_api.cctv_snapshot(cam=CAM, url="https://evil.example/x.jpg", download=False)
    assert bad_url.value.status_code == 400


@pytest.mark.asyncio
async def test_snapshot_upstream_failure_is_502_and_writes_no_archive(monkeypatch):
    _mock_images(monkeypatch, lambda r: httpx.Response(500, content=b"boom"))
    with pytest.raises(HTTPException) as excinfo:
        await osint_api.cctv_snapshot(cam=CAM, url=ALLOWED_URL, download=False)
    assert excinfo.value.status_code == 502
    assert ca.list_frames(CAM) == [], "上游失败时绝不能写进脏归档"


@pytest.mark.asyncio
async def test_snapshot_still_serves_image_when_archiving_fails(monkeypatch):
    """留档是尽力而为——磁盘出问题不能让用户看不到画面。"""
    _mock_images(monkeypatch, lambda r: httpx.Response(200, headers={"content-type": "image/jpeg"}, content=b"ok"))
    monkeypatch.setattr(ca, "save_frame", lambda *a, **k: (_ for _ in ()).throw(OSError("磁盘满")))
    resp = await osint_api.cctv_snapshot(cam=CAM, url=ALLOWED_URL, download=False)
    assert resp.body == b"ok"


# ── 历史 ─────────────────────────────────────────────────────────────────────

@pytest.mark.asyncio
async def test_history_reports_native_support_only_for_singapore():
    ca.save_frame(CAM, b"a", datetime.now(timezone.utc).isoformat())

    lta = await osint_api.cctv_history(cam=CAM, source="LTA 新加坡")
    assert lta["native_history"] is True and "回溯" in lta["native_note"]
    assert len(lta["frames"]) == 1 and lta["frames"][0]["present"] is True

    other = await osint_api.cctv_history(cam=CAM, source="TfL 伦敦")
    assert other["native_history"] is False
    assert "原地覆盖" in other["native_note"], "必须如实说明上游不提供历史"
    assert len(other["frames"]) == 1, "没有原生历史也必须能列出本平台存档"


@pytest.mark.asyncio
async def test_history_frame_serves_archive_and_refuses_unlisted_file():
    ca.save_frame(CAM, b"archived", datetime.now(timezone.utc).isoformat())
    name = ca.list_frames(CAM)[0]["file"]

    resp = await osint_api.cctv_history_frame(cam=CAM, file=name, download=False)
    assert resp.body == b"archived"

    # 未登记的文件名一律拒绝——file 参数不能成为路径穿越入口
    with pytest.raises(HTTPException) as excinfo:
        await osint_api.cctv_history_frame(cam=CAM, file="../index.json", download=False)
    assert excinfo.value.status_code == 404


@pytest.mark.asyncio
async def test_history_upstream_converts_to_singapore_local_time_and_picks_nearest(monkeypatch):
    # 存档只保留 30 天：用「当前 −1 小时」生成时间戳，避免测试随日期推移自然过期失效
    at_utc = datetime.now(timezone.utc) - timedelta(hours=1)
    at_iso = at_utc.strftime("%Y-%m-%dT%H:%M:%SZ")
    sgt = at_utc + timedelta(hours=8)
    ts_sgt = sgt.strftime("%Y-%m-%dT%H:%M:%S+08:00")
    sgt_naive = sgt.strftime("%Y-%m-%dT%H:%M:%S")
    seen: dict[str, str] = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen["date_time"] = request.url.params.get("date_time", "")
        return httpx.Response(200, json={"items": [{
            "timestamp": ts_sgt,
            "cameras": [
                {"camera_id": "2701", "location": {"latitude": 1.30, "longitude": 103.80},
                 "image": "https://images.data.gov.sg/api/traffic-images/1999/01/xx.jpg"},
                {"camera_id": "4798", "location": {"latitude": 1.36, "longitude": 103.90},
                 "image": "https://images.data.gov.sg/api/traffic-images/1999/01/yy.jpg"},
            ],
        }]})

    def image_handler(request: httpx.Request) -> httpx.Response:
        assert str(request.url).endswith("yy.jpg"), "应取离给定坐标最近的那台相机"
        return httpx.Response(200, headers={"content-type": "image/jpeg"}, content=b"historical")

    real = httpx.AsyncClient
    # 上游历史查询走 json，图片抓取走 image，用同一个 transport 分流
    def router(request: httpx.Request) -> httpx.Response:
        return handler(request) if request.url.host == "api.data.gov.sg" else image_handler(request)

    monkeypatch.setattr(osint_api.httpx, "AsyncClient",
                        lambda **kw: real(transport=httpx.MockTransport(router), **kw))

    # 传入 UTC 时刻，接口要求按 SGT 解释 → 必须 +8 小时再发
    resp = await osint_api.cctv_history_upstream(
        cam=CAM, at=at_iso, lat=1.36, lon=103.90, download=False)
    assert resp.body == b"historical"
    assert seen["date_time"] == sgt_naive

    frames = ca.list_frames(CAM)
    assert len(frames) == 1
    assert frames[0]["origin"] == "upstream"
    assert frames[0]["t"] == ts_sgt, "历史帧必须按上游给出的历史时刻留档"


@pytest.mark.asyncio
async def test_history_upstream_404_when_no_camera_near(monkeypatch):
    _mock_images(monkeypatch, lambda r: httpx.Response(200, json={"items": [{
        "timestamp": "2026-09-20T15:00:00+08:00",
        "cameras": [{"camera_id": "1", "location": {"latitude": 40.0, "longitude": -70.0},
                     "image": "https://images.data.gov.sg/x.jpg"}],
    }]}))
    with pytest.raises(HTTPException) as excinfo:
        await osint_api.cctv_history_upstream(
            cam=CAM, at="2026-09-20T07:00:00Z", lat=1.36, lon=103.90, download=False)
    assert excinfo.value.status_code == 404
    assert ca.list_frames(CAM) == []


@pytest.mark.asyncio
async def test_history_upstream_rejects_bad_iso_time():
    with pytest.raises(HTTPException) as excinfo:
        await osint_api.cctv_history_upstream(
            cam=CAM, at="昨天", lat=1.36, lon=103.90, download=False)
    assert excinfo.value.status_code == 400


@pytest.mark.asyncio
async def test_clear_history_removes_archive():
    ca.save_frame(CAM, b"a", datetime.now(timezone.utc).isoformat())
    assert (await osint_api.cctv_history_clear(cam=CAM))["removed"] == 1
    assert ca.list_frames(CAM) == []
