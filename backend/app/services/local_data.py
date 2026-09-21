"""本地数据集管理：注册表、磁盘位置、meta 读写。

契约见 docs/global-climate-and-typhoon-history-design.md。骨架由主控编写；
下载/构建/进度/更新检查由子代理 A 补全，`local_path` 与 `ensure_dataset` 签名不得改动
(气候服务依赖它们)。
"""

from __future__ import annotations

import json
import asyncio
import csv
from datetime import datetime, timezone
from dataclasses import dataclass
from pathlib import Path

import httpx

LOCAL_DATA_DIR = Path(__file__).resolve().parents[2] / "data" / "local"


@dataclass(frozen=True)
class DatasetSpec:
    id: str
    name: str
    group: str            # "typhoon" | "climate"
    description: str
    source_name: str
    source_url: str
    license_note: str
    filename: str         # LOCAL_DATA_DIR 下的本地文件名
    approx_download_mb: float


_IBTRACS = (
    "https://www.ncei.noaa.gov/data/international-best-track-archive-for-climate-stewardship-ibtracs/"
    "v04r01/access/csv/ibtracs.since1980.list.v04r01.csv"
)

DATASETS: dict[str, DatasetSpec] = {
    s.id: s
    for s in [
        DatasetSpec(
            "ibtracs", "历史台风库(IBTrACS 1980 至今)", "typhoon",
            "全球热带气旋最佳路径，下载后构建为本地 sqlite 索引，支持检索与地图显示",
            "NOAA NCEI IBTrACS v04r01", _IBTRACS, "公开数据，引用 NOAA NCEI IBTrACS", "ibtracs.sqlite", 144,
        ),
        DatasetSpec(
            "co2", "大气 CO2 全球月均", "climate", "全球海洋表面月均 CO2 浓度(ppm)",
            "NOAA GML", "https://gml.noaa.gov/webdata/ccgg/trends/co2/co2_mm_gl.txt", "NOAA 公开数据", "co2.txt", 0.05,
        ),
        DatasetSpec(
            "ch4", "大气 CH4 全球月均", "climate", "全球月均甲烷浓度(ppb)",
            "NOAA GML", "https://gml.noaa.gov/webdata/ccgg/trends/ch4/ch4_mm_gl.txt", "NOAA 公开数据", "ch4.txt", 0.05,
        ),
        DatasetSpec(
            "n2o", "大气 N2O 全球月均", "climate", "全球月均氧化亚氮浓度(ppb)",
            "NOAA GML", "https://gml.noaa.gov/webdata/ccgg/trends/n2o/n2o_mm_gl.txt", "NOAA 公开数据", "n2o.txt", 0.03,
        ),
        DatasetSpec(
            "gistemp", "全球温度距平(GISTEMP)", "climate", "相对 1951-1980 的全球陆海温度距平(℃)",
            "NASA GISS GISTEMP v4", "https://data.giss.nasa.gov/gistemp/tabledata_v4/GLB.Ts+dSST.csv",
            "NASA 公开数据", "gistemp.csv", 0.02,
        ),
        DatasetSpec(
            "era5_t2", "全球日均 2 米气温(ERA5)", "climate", "1940 年至今全球日均气温，逐年逐日",
            "Climate Reanalyzer / ERA5 (C3S)", "https://climatereanalyzer.org/clim/t2_daily/json/era5_world_t2_day.json",
            "Copernicus C3S ERA5；Climate Reanalyzer 整理", "era5_t2.json", 0.3,
        ),
        DatasetSpec(
            "oisst", "全球日均海表温度(OISST)", "climate", "1981 年至今全球海表温度，逐年逐日",
            "Climate Reanalyzer / NOAA OISST v2.1",
            "https://climatereanalyzer.org/clim/sst_daily/json/oisst2.1_world2_sst_day.json",
            "NOAA OISST；Climate Reanalyzer 整理", "oisst.json", 0.15,
        ),
        DatasetSpec(
            "seaice", "北极海冰范围(日值)", "climate", "1978 年至今北极海冰范围(百万 km2)",
            "NSIDC Sea Ice Index v4.0",
            "https://noaadata.apps.nsidc.org/NOAA/G02135/north/daily/data/N_seaice_extent_daily_v4.0.csv",
            "NSIDC 公开数据", "seaice.csv", 2,
        ),
        DatasetSpec(
            "ocean_heat", "海洋热含量距平", "climate", "全球海洋热含量距平(二手聚合，非官方直连)",
            "global-warming.org 聚合", "https://global-warming.org/api/ocean-warming-api",
            "二手聚合，界面须标注", "ocean_heat.json", 0.01,
        ),
        DatasetSpec(
            "owid_co2", "各国 CO2 排放(OWID)", "climate", "各国历年 CO2 排放与人均排放",
            "Our World in Data", "https://raw.githubusercontent.com/owid/co2-data/master/owid-co2-data.csv",
            "CC BY 4.0，引用 Our World in Data", "owid_co2.csv", 0.4,
        ),
    ]
}


def spec(dataset_id: str) -> DatasetSpec:
    try:
        return DATASETS[dataset_id]
    except KeyError as exc:
        raise KeyError(f"未知数据集: {dataset_id}") from exc


def local_path(dataset_id: str) -> Path:
    """数据集在磁盘上的主文件路径(不保证存在)。"""
    return LOCAL_DATA_DIR / spec(dataset_id).filename


def meta_path(dataset_id: str) -> Path:
    return LOCAL_DATA_DIR / f"{dataset_id}.meta.json"


def read_meta(dataset_id: str) -> dict | None:
    p = meta_path(dataset_id)
    if not p.exists():
        return None
    try:
        return json.loads(p.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


def write_meta(dataset_id: str, meta: dict) -> None:
    LOCAL_DATA_DIR.mkdir(parents=True, exist_ok=True)
    meta_path(dataset_id).write_text(json.dumps(meta, ensure_ascii=False, indent=2), encoding="utf-8")


async def ensure_dataset(dataset_id: str) -> Path:
    """确保本地存在该数据集(缺失则下载，带 3 次重试)，返回主文件路径。
    由子代理 A 实现；下载失败且无本地文件时抛 RuntimeError。"""
    target = local_path(dataset_id)
    if target.exists():
        return target
    await _download(dataset_id)
    if not target.exists():
        raise RuntimeError(f"数据集下载失败: {dataset_id}")
    return target


_progress: dict[str, dict] = {}
_tasks: dict[str, asyncio.Task] = {}


def _now() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def _count_records(path: Path) -> int:
    if path.suffix.lower() == ".json":
        try:
            value = json.loads(path.read_text(encoding="utf-8"))
            return len(value) if isinstance(value, (list, dict)) else 1
        except (OSError, ValueError):
            return 0
    try:
        with path.open("r", encoding="utf-8", errors="replace", newline="") as handle:
            return sum(1 for _ in csv.reader(handle))
    except OSError:
        return 0


async def _fetch(dataset_id: str, raw_target: Path, progress: dict) -> dict:
    """流式下载到 .part 再原子改名；返回响应头里的 etag/last-modified。失败抛异常(由调用方重试)。"""
    item = spec(dataset_id)
    part = raw_target.with_suffix(raw_target.suffix + ".part")
    progress.update({"state": "downloading", "phase": "download", "bytes_done": 0, "bytes_total": None,
                     "fraction": None, "message": None, "error": None})
    try:
        async with httpx.AsyncClient(timeout=60, follow_redirects=True) as client:
            async with client.stream("GET", item.source_url, headers={"User-Agent": "GGIP/1.0"}) as response:
                response.raise_for_status()
                total = response.headers.get("content-length")
                progress["bytes_total"] = int(total) if total and total.isdigit() else None
                with part.open("wb") as handle:
                    async for chunk in response.aiter_bytes():
                        handle.write(chunk)
                        progress["bytes_done"] += len(chunk)
                        if progress["bytes_total"]:
                            progress["fraction"] = progress["bytes_done"] / progress["bytes_total"]
                headers = {"etag": response.headers.get("etag"), "last_modified": response.headers.get("last-modified")}
        part.replace(raw_target)
        return headers
    except BaseException:
        part.unlink(missing_ok=True)
        raise


async def _download(dataset_id: str) -> Path:
    """下载(最多 3 次重试，只重试下载本身) → 可选构建 → 写 meta。构建失败不会触发重新下载。"""
    item = spec(dataset_id)
    target = local_path(dataset_id)
    target.parent.mkdir(parents=True, exist_ok=True)
    raw_target = target.with_suffix(".csv") if dataset_id == "ibtracs" else target
    progress = _progress.setdefault(dataset_id, {})
    progress["id"] = dataset_id

    headers: dict | None = None
    last_error: Exception | None = None
    for attempt in range(3):
        try:
            headers = await _fetch(dataset_id, raw_target, progress)
            break
        except Exception as exc:  # noqa: BLE001
            last_error = exc
            await asyncio.sleep(0.8 * (attempt + 1))
    if headers is None:
        progress.update({"state": "error", "phase": None, "error": f"下载失败: {last_error}"})
        raise RuntimeError(f"下载失败: {dataset_id}") from last_error

    meta = {"id": dataset_id, "fetched_at": _now(), "source_url": item.source_url,
            "size_bytes": raw_target.stat().st_size, "etag": headers["etag"],
            "last_modified": headers["last_modified"], "rows": _count_records(raw_target)}
    if dataset_id == "ibtracs":
        progress.update({"state": "building", "phase": "build", "message": "正在构建台风索引"})
        try:
            from app.services import ibtracs
            counts = await asyncio.to_thread(ibtracs.build_database, raw_target, target)
        except Exception as exc:  # noqa: BLE001
            progress.update({"state": "error", "error": f"构建失败: {exc}", "message": "构建失败，保留原始 CSV"})
            raise RuntimeError(f"构建失败: {dataset_id}") from exc
        raw_target.unlink(missing_ok=True)
        # 更新检查比较的是上游文件(CSV)的 etag/大小，所以 size 用下载时记录的，不要覆盖成 sqlite 的大小
        meta.update({**counts, "rows": counts["storms"], "built_at": _now(),
                     "source_size_bytes": meta["size_bytes"], "size_bytes": target.stat().st_size})
    write_meta(dataset_id, meta)
    progress.update({"state": "ready", "phase": None, "fraction": 1.0, "message": None, "error": None})
    return target


def start_download(dataset_id: str) -> dict:
    spec(dataset_id)
    task = _tasks.get(dataset_id)
    if task and not task.done():
        return get_dataset_status(dataset_id)
    _progress[dataset_id] = {"id": dataset_id, "state": "downloading", "phase": "download", "bytes_done": 0,
                             "bytes_total": None, "fraction": None, "message": None, "error": None}
    task = asyncio.create_task(_download(dataset_id))
    _tasks[dataset_id] = task
    return {"id": dataset_id, "state": "downloading"}


def get_dataset_status(dataset_id: str) -> dict:
    spec(dataset_id)
    current = _progress.get(dataset_id)
    if current:
        return dict(current)
    state = "ready" if local_path(dataset_id).exists() else "absent"
    return {"id": dataset_id, "state": state, "phase": None, "bytes_done": 0, "bytes_total": None,
            "fraction": None, "message": None, "error": None}


def _dataset(dataset_id: str) -> dict:
    item, path, meta, status = spec(dataset_id), local_path(dataset_id), read_meta(dataset_id) or {}, get_dataset_status(dataset_id)
    exists = path.exists()
    records = meta.get("storms") if dataset_id == "ibtracs" else meta.get("rows")
    return {"id": item.id, "name": item.name, "group": item.group, "description": item.description,
            "source_name": item.source_name, "source_url": item.source_url, "license_note": item.license_note,
            "exists": exists, "size_bytes": path.stat().st_size if exists else None,
            "fetched_at": meta.get("fetched_at"), "records": records,
            "update_available": meta.get("update_available"), "last_checked_at": meta.get("last_checked_at"),
            "state": status["state"], "approx_download_mb": item.approx_download_mb}


def list_datasets() -> list[dict]:
    return [_dataset(dataset_id) for dataset_id in DATASETS]


async def check_update(dataset_id: str) -> dict:
    item, meta = spec(dataset_id), read_meta(dataset_id) or {}
    result: bool | None = None
    reason = "本地尚无可比较的版本信息"
    try:
        async with httpx.AsyncClient(timeout=20, follow_redirects=True) as client:
            response = await client.head(item.source_url, headers={"If-None-Match": meta.get("etag", "")})
        if response.status_code == 304:
            result, reason = False, "ETag 未变化"
        elif response.status_code >= 400:
            reason = f"上游返回 {response.status_code}，无法判断"
        else:
            etag, modified, length = response.headers.get("etag"), response.headers.get("last-modified"), response.headers.get("content-length")
            if meta.get("etag") and etag:
                result, reason = etag != meta["etag"], "ETag 比较"
            elif meta.get("last_modified") and modified:
                result, reason = modified != meta["last_modified"], "Last-Modified 比较"
            elif (meta.get("source_size_bytes") or meta.get("size_bytes")) is not None and length and length.isdigit():
                result, reason = int(length) != (meta.get("source_size_bytes") or meta["size_bytes"]), "Content-Length 比较"
            else:
                reason = "上游未提供可比较的版本信息"
    except httpx.HTTPError as exc:
        reason = f"上游不可达: {exc}"
    meta.update({"id": dataset_id, "update_available": result, "last_checked_at": _now()})
    write_meta(dataset_id, meta)
    return {"id": dataset_id, "update_available": result, "reason": reason, "checked_at": meta["last_checked_at"]}


def delete_dataset(dataset_id: str) -> dict:
    before = _dataset(dataset_id)
    local_path(dataset_id).unlink(missing_ok=True)
    meta_path(dataset_id).unlink(missing_ok=True)
    local_path(dataset_id).with_suffix(".csv").unlink(missing_ok=True)
    _progress.pop(dataset_id, None)
    before.update({"exists": False, "size_bytes": None, "fetched_at": None, "records": None, "state": "absent"})
    return before
