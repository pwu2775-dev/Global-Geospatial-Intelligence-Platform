import asyncio

import httpx
import pytest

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
async def test_background_download_deduplicates(monkeypatch, tmp_path):
    monkeypatch.setattr(local_data, "LOCAL_DATA_DIR", tmp_path)
    async def slow(_):
        await asyncio.sleep(0)
        return tmp_path / "co2.txt"
    monkeypatch.setattr(local_data, "ensure_dataset", slow)
    assert local_data.start_download("co2")["state"] == "downloading"
    assert local_data.start_download("co2")["state"] == "downloading"
    await asyncio.sleep(0)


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
