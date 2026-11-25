import asyncio
import json

import httpx
import pytest
from fastapi import HTTPException

from app.api.v1 import localdata
from app.services import local_data


@pytest.mark.asyncio
async def test_ensure_download_records_meta(monkeypatch, tmp_path):
    monkeypatch.setattr(local_data, "LOCAL_DATA_DIR", tmp_path)
    client = httpx.AsyncClient
    transport = httpx.MockTransport(lambda request: httpx.Response(200, headers={"etag": "x", "content-length": "3"}, content=b"abc"))
    monkeypatch.setattr(local_data.httpx, "AsyncClient", lambda **kw: client(transport=transport, **kw))
    assert await local_data.ensure_dataset("co2") == tmp_path / "co2.txt"
    assert (tmp_path / "co2.txt").read_bytes() == b"abc"
    assert local_data.read_meta("co2")["rows"] == 1


@pytest.mark.asyncio
async def test_check_update_unknown_when_transport_fails(monkeypatch, tmp_path):
    monkeypatch.setattr(local_data, "LOCAL_DATA_DIR", tmp_path)
    (tmp_path / "co2.txt").write_text("x", encoding="utf-8")
    local_data.write_meta("co2", {"etag": "old"})
    client = httpx.AsyncClient
    transport = httpx.MockTransport(lambda request: (_ for _ in ()).throw(httpx.ConnectError("down")))
    monkeypatch.setattr(local_data.httpx, "AsyncClient", lambda **kw: client(transport=transport, **kw))
    assert (await local_data.check_update("co2"))["update_available"] is None


@pytest.mark.asyncio
async def test_check_update_blames_itself_not_upstream_when_never_downloaded(monkeypatch, tmp_path):
    """从未下载时说"我们还没下载"，不能甩锅成"上游未提供可比较的版本信息"。

    实测 AWC 的 stations.cache.xml.gz 与 EUROCONTROL 的年度 CSV 都带 ETag；
    本地没有可比对的版本，责任在本平台，不在上游。
    """
    monkeypatch.setattr(local_data, "LOCAL_DATA_DIR", tmp_path)
    client = httpx.AsyncClient
    transport = httpx.MockTransport(
        lambda request: httpx.Response(200, headers={"etag": '"abc"', "content-length": "3"}, content=b"abc"))
    monkeypatch.setattr(local_data.httpx, "AsyncClient", lambda **kw: client(transport=transport, **kw))

    first = await local_data.check_update("co2")
    assert first["update_available"] is None
    assert first["reason"] == "尚未下载到本地，没有可比对的版本"

    # 第二次调用时 check_update 已经写过 meta，措辞不能因此变成"上游未提供"
    second = await local_data.check_update("co2")
    assert second["update_available"] is None
    assert second["reason"] == "尚未下载到本地，没有可比对的版本"


@pytest.mark.asyncio
async def test_check_update_normalizes_weak_vs_strong_etag(monkeypatch, tmp_path):
    """GET 写入弱 ETag、HEAD 返回强 ETag 时不能误报「有更新」。

    实测 mcval.org 发射档案 CSV：下载响应 W/"9e6f…"，HEAD 响应 "9e6f…"。
    """
    monkeypatch.setattr(local_data, "LOCAL_DATA_DIR", tmp_path)
    (tmp_path / "co2.txt").write_text("x", encoding="utf-8")
    local_data.write_meta("co2", {"etag": 'W/"abc"', "size_bytes": 1})
    client = httpx.AsyncClient
    transport = httpx.MockTransport(
        lambda request: httpx.Response(200, headers={"etag": '"abc"', "content-length": "1"}))
    monkeypatch.setattr(local_data.httpx, "AsyncClient", lambda **kw: client(transport=transport, **kw))
    result = await local_data.check_update("co2")
    assert result["update_available"] is False
    assert "ETag" in result["reason"]

    local_data.write_meta("co2", {"etag": 'W/"abc"', "size_bytes": 1})
    transport2 = httpx.MockTransport(
        lambda request: httpx.Response(200, headers={"etag": '"def"', "content-length": "1"}))
    monkeypatch.setattr(local_data.httpx, "AsyncClient", lambda **kw: client(transport=transport2, **kw))
    assert (await local_data.check_update("co2"))["update_available"] is True


@pytest.mark.asyncio
@pytest.mark.parametrize("explicit_first", [False, True])
async def test_automatic_and_explicit_downloads_share_one_fetch(monkeypatch, tmp_path, explicit_first):
    monkeypatch.setattr(local_data, "LOCAL_DATA_DIR", tmp_path)
    started = asyncio.Event()
    release = asyncio.Event()
    calls = 0

    async def fetch(_dataset_id, target, _progress):
        nonlocal calls
        calls += 1
        started.set()
        await release.wait()
        target.write_bytes(b"abc")
        return {"etag": "x", "last_modified": None}

    monkeypatch.setattr(local_data, "_fetch", fetch)
    if explicit_first:
        local_data.start_download("co2")
    first = asyncio.create_task(local_data.ensure_dataset("co2"))
    await started.wait()
    assert local_data.start_download("co2")["state"] == "downloading"
    background = local_data._tasks["co2"]
    second = asyncio.create_task(local_data.ensure_dataset("co2"))
    await asyncio.sleep(0)
    release.set()

    assert await asyncio.gather(first, background, second) == [tmp_path / "co2.txt"] * 3
    assert calls == 1


@pytest.mark.asyncio
async def test_delete_conflicts_during_active_download_then_succeeds(monkeypatch, tmp_path):
    monkeypatch.setattr(local_data, "LOCAL_DATA_DIR", tmp_path)
    blocked = asyncio.Event()

    async def fetch(_dataset_id, target, _progress):
        await blocked.wait()
        target.write_bytes(b"abc")
        return {"etag": "x", "last_modified": None}

    monkeypatch.setattr(local_data, "_fetch", fetch)
    local_data.start_download("co2")
    background = local_data._tasks["co2"]
    try:
        with pytest.raises(HTTPException) as raised:
            await localdata.delete("co2")
        assert raised.value.status_code == 409
    finally:
        blocked.set()
        path = await background

    assert path.exists()
    assert (await localdata.delete("co2"))["state"] == "absent"
    assert not path.exists()


_MINI_IBTRACS = (
    "SID,SEASON,BASIN,SUBBASIN,NAME,ISO_TIME,NATURE,LAT,LON,TRACK_TYPE,USA_WIND,USA_PRES,USA_SSHS,WMO_WIND,WMO_PRES,DIST2LAND\n"
    "units,units,units,units,units,units,units,units,units,units,kt,mb,cat,kt,mb,km\n"
    "2020WP01,2020,WP,MM,ALPHA,2020-01-01 00:00:00,TS,10,120,main,40,990,0,,,100\n"
)


def _mock_client(monkeypatch, handler):
    client = httpx.AsyncClient
    transport = httpx.MockTransport(handler)
    monkeypatch.setattr(local_data.httpx, "AsyncClient", lambda **kw: client(transport=transport, **kw))


@pytest.mark.asyncio
async def test_ibtracs_download_builds_index_and_meta(monkeypatch, tmp_path):
    """真实运行暴露的 bug：构建后合并 meta 时 dict.update 传了两个参数。"""
    monkeypatch.setattr(local_data, "LOCAL_DATA_DIR", tmp_path)
    _mock_client(monkeypatch, lambda r: httpx.Response(
        200, headers={"etag": "e1", "content-length": str(len(_MINI_IBTRACS))}, content=_MINI_IBTRACS.encode()))
    path = await local_data._download("ibtracs")
    assert path == tmp_path / "ibtracs.sqlite" and path.exists()
    assert not (tmp_path / "ibtracs.csv").exists()          # 构建成功后删除原始 CSV
    meta = local_data.read_meta("ibtracs")
    assert meta["storms"] == 1 and meta["rows"] == 1 and meta["points"] == 1
    assert meta["etag"] == "e1" and meta["built_at"]
    assert meta["source_size_bytes"] == len(_MINI_IBTRACS)   # 更新检查比较的是上游文件大小
    assert local_data.get_dataset_status("ibtracs")["state"] == "ready"


@pytest.mark.asyncio
async def test_build_failure_does_not_redownload(monkeypatch, tmp_path):
    """构建失败应保留 CSV、置 error，且不能触发下载重试循环。"""
    monkeypatch.setattr(local_data, "LOCAL_DATA_DIR", tmp_path)
    calls = []
    def handler(request):
        calls.append(1)
        return httpx.Response(200, headers={"content-length": "3"}, content=b"bad")
    _mock_client(monkeypatch, handler)
    from app.services import ibtracs
    def boom(*_a, **_k):
        raise ValueError("坏文件")
    monkeypatch.setattr(ibtracs, "build_database", boom)
    with pytest.raises(RuntimeError):
        await local_data._download("ibtracs")
    assert len(calls) == 1
    assert (tmp_path / "ibtracs.csv").exists()
    st = local_data.get_dataset_status("ibtracs")
    assert st["state"] == "error" and "坏文件" in st["error"]


# ── 能力区分：可下载数据集 vs 需密钥的在线底图 ────────────────────────────────
# 真实运行暴露的 bug：两条 MapTiler 底图被登记成"可下载数据集"，source_url 是
# 含 {z}/{x}/{y} 与 <KEY> 的**瓦片模板**，被 _fetch 当普通文件 URL 请求，占位符被
# 百分号编码后 MapTiler 必然 404，用户点"下载"永远失败且看不出原因。

def test_basemap_entries_are_online_and_not_tile_templates():
    for did in ("maptiler-satellite", "maptiler-terrain"):
        item = local_data.spec(did)
        assert item.kind == "online" and item.key_source == "maptiler"
        assert not local_data.is_downloadable(item)
        assert "{z}" not in item.source_url and "{x}" not in item.source_url and "<KEY>" not in item.source_url


def test_online_resource_refuses_download_delete_and_path():
    for did in ("maptiler-satellite", "maptiler-terrain"):
        with pytest.raises(ValueError, match="在线底图"):
            local_data.start_download(did)
        with pytest.raises(ValueError, match="在线底图"):
            local_data.delete_dataset(did)
        with pytest.raises(ValueError, match="没有本地文件路径"):
            local_data.local_path(did)


@pytest.mark.asyncio
async def test_online_resource_refuses_update_check():
    with pytest.raises(ValueError, match="在线底图"):
        await local_data.check_update("maptiler-terrain")


def test_online_resource_reports_no_local_file(monkeypatch, tmp_path):
    monkeypatch.setattr(local_data, "LOCAL_DATA_DIR", tmp_path)
    d = local_data._dataset("maptiler-satellite")
    assert d["kind"] == "online" and d["key_source"] == "maptiler"
    assert d["exists"] is False and d["size_bytes"] is None and d["records"] is None
    assert local_data.local_file_or_none("maptiler-satellite") is None


def test_osm_export_points_at_a_real_extract():
    """原 URL https://map.openstreetmap.org/download/extract.pbf 域名都解析不到。"""
    item = local_data.spec("osm-export")
    assert item.kind == "file"
    assert item.source_url.startswith("https://download.geofabrik.de/")
    assert item.source_url.endswith(".osm.pbf")


@pytest.mark.parametrize("dataset_id", [
    "osm-export", "countries-meta", "timezone-boundaries", "ne-admin0", "ne-admin1", "vatsim-boundaries",
])
def test_base_datasets_are_downloadable_and_small(dataset_id):
    """「基础数据」这个分类的准入条件：可下载、且体量小到值得放进面板。"""
    item = local_data.spec(dataset_id)
    assert item.kind == "file" and item.group == "base"
    assert item.approx_download_mb <= 50
    assert item.filename


# ── 记录数与错误信息（真实运行暴露的次生缺陷）────────────────────────────────

def test_count_records_returns_none_for_binary_formats(tmp_path):
    """以前"不是 .json 就当 CSV 逐行数"，.pbf 会数出二进制里的换行字节数当记录数。"""
    pbf = tmp_path / "x.pbf"
    pbf.write_bytes(b"\n\n\n")
    assert local_data._count_records(pbf) is None
    assert local_data._count_records(tmp_path / "missing.sqlite") is None


def test_count_records_counts_geojson_features(tmp_path):
    p = tmp_path / "x.geojson"
    p.write_text(json.dumps({"type": "FeatureCollection", "features": [{"a": 1}, {"b": 2}]}), encoding="utf-8")
    assert local_data._count_records(p) == 2


def test_count_records_still_counts_plain_text_rows(tmp_path):
    p = tmp_path / "x.txt"
    p.write_text("1,2\n3,4\n", encoding="utf-8")
    assert local_data._count_records(p) == 2


def testerr_text_falls_back_to_class_name():
    """httpx 的连接类异常 str() 可能为空，否则前端只能看到"下载失败："。"""
    assert local_data.err_text(httpx.ConnectError("")) == "ConnectError"
    assert local_data.err_text(ValueError("   ")) == "ValueError"
    assert local_data.err_text(ValueError("boom")) == "boom"
    assert local_data.err_text(None) == "未知错误"


@pytest.mark.asyncio
async def test_download_failure_surfaces_readable_reason(monkeypatch, tmp_path):
    monkeypatch.setattr(local_data, "LOCAL_DATA_DIR", tmp_path)

    async def no_sleep(*_a, **_k):
        return None

    monkeypatch.setattr(local_data.asyncio, "sleep", no_sleep)
    _mock_client(monkeypatch, lambda r: (_ for _ in ()).throw(httpx.ConnectError("")))
    with pytest.raises(RuntimeError):
        await local_data._download("countries-meta")
    assert "ConnectError" in (local_data.get_dataset_status("countries-meta")["error"] or "")


# ── 多镜像容错 ───────────────────────────────────────────────────────────────

@pytest.mark.asyncio
async def test_fetch_falls_back_to_next_mirror(monkeypatch, tmp_path):
    item = local_data.spec("ne-admin0")
    seen: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(str(request.url))
        if str(request.url) == item.source_url:
            return httpx.Response(500)
        return httpx.Response(200, headers={"etag": "from-mirror"}, content=b'{"features":[]}')

    _mock_client(monkeypatch, handler)
    headers = await local_data._fetch("ne-admin0", tmp_path / "out.geojson", {})
    assert headers["etag"] == "from-mirror"
    assert (tmp_path / "out.geojson").read_bytes() == b'{"features":[]}'
    assert seen[1] == item.mirrors[0] and not (tmp_path / "out.geojson.part").exists()


# ── 本地副本探测：绝不触发下载 ───────────────────────────────────────────────

@pytest.mark.asyncio
async def test_read_local_json_never_downloads_and_tolerates_bad_file(monkeypatch, tmp_path):
    monkeypatch.setattr(local_data, "LOCAL_DATA_DIR", tmp_path)

    def boom(**_kw):
        raise AssertionError("读本地副本不应发起任何网络请求")

    monkeypatch.setattr(local_data.httpx, "AsyncClient", boom)

    assert await local_data.read_local_json("countries-meta") is None          # 没下载过

    (tmp_path / "countries.json").write_text("{坏掉的", encoding="utf-8")
    assert await local_data.read_local_json("countries-meta") is None          # 损坏 → 当作没有

    (tmp_path / "countries.json").write_text('[{"cca2":"CN"}]', encoding="utf-8")
    assert await local_data.read_local_json("countries-meta") == [{"cca2": "CN"}]


# ── 星历文件替换前的句柄释放（WinError 5 修复）──────────────────────────────


@pytest.mark.asyncio
async def test_fetch_ephemeris_releases_lock_before_replace(monkeypatch, tmp_path):
    """真实运行暴露的 bug：更新下载 119MB 星历耗时数分钟，期间业务请求已把
    skyfield 内核 mmap 加载进来，替换时 Windows 报 WinError 5 拒绝访问。
    替换前必须先卸载内核句柄（且只有卸载之后替换才允许成功）。"""
    import os as os_module

    import app.services.ephemeris as eph

    state = {"unloaded": False}
    monkeypatch.setattr(eph, "unload", lambda: state.__setitem__("unloaded", True))
    real_replace = os_module.replace

    def guarded_replace(src, dst):
        if not state["unloaded"]:
            raise PermissionError(5, "拒绝访问。")
        return real_replace(src, dst)

    monkeypatch.setattr(os_module, "replace", guarded_replace)
    target = tmp_path / "de440.bsp"
    target.write_bytes(b"old-kernel")
    _mock_client(monkeypatch, lambda r: httpx.Response(200, content=b"new-kernel"))

    await local_data._fetch("ephemeris-de440", target, {})

    assert target.read_bytes() == b"new-kernel"
    assert not (tmp_path / "de440.bsp.part").exists()


@pytest.mark.asyncio
async def test_fetch_ephemeris_locked_target_reports_readable_error(monkeypatch, tmp_path):
    """句柄已卸载但目标仍被外部进程占用：报错可读、.part 清理干净、旧文件不损坏。"""
    import os as os_module

    import app.services.ephemeris as eph

    monkeypatch.setattr(eph, "unload", lambda: None)  # 卸载了也锁着 → 外部进程占用
    monkeypatch.setattr(os_module, "replace",
                        lambda src, dst: (_ for _ in ()).throw(PermissionError(5, "拒绝访问。")))
    target = tmp_path / "de440.bsp"
    target.write_bytes(b"old-kernel")
    _mock_client(monkeypatch, lambda r: httpx.Response(200, content=b"new-kernel"))

    with pytest.raises(OSError, match="仍被其他进程占用"):
        await local_data._fetch("ephemeris-de440", target, {})
    assert target.read_bytes() == b"old-kernel"            # 旧副本完好
    assert not (tmp_path / "de440.bsp.part").exists()      # .part 已清理
