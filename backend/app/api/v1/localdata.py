"""本地数据集管理 API。

两类数据集共用同一组端点：
- 固定清单（`local_data`）——台风库、气候序列、基础数据；
- 区域数据集（`region_data`）——用户按地名/选区派生的行政区划、路网、高程。
按 id 前缀分派，前端只要看到一个统一列表，不必知道背后是两套存储。
"""

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from app.services import local_data, region_data

router = APIRouter(prefix="/localdata", tags=["localdata"])


class RegionRequest(BaseModel):
    """按区域下载的请求体。bbox 为 w,s,e,n；polygon 仅影响高程裁切。"""

    data_type: str = Field(..., description="admin | admin_tdt | roads | elevation")
    bbox: list[float] = Field(..., min_length=4, max_length=4, description="w,s,e,n")
    polygon: list[list[float]] | None = Field(default=None, description="选区多边形 [[lon,lat], …]")
    place: str | None = Field(default=None, description="地名搜索结果作为选区时的名称，仅用于展示")


def _known(dataset_id: str) -> None:
    try:
        local_data.spec(dataset_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


def _downloadable(dataset_id: str) -> None:
    """未知 id → 404；已知但是在线的底图资源 → 400 并说明为什么不能下载。"""
    _known(dataset_id)
    try:
        local_data.require_downloadable(dataset_id)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/datasets")
async def datasets():
    return {"datasets": local_data.list_datasets() + region_data.list_region_datasets()}


@router.post("/regions")
async def create_region(payload: RegionRequest):
    """按选区创建/覆盖一个区域数据集；返回 id，随后用 /datasets/{id}/progress 轮询进度。"""
    try:
        return region_data.start_region_download(payload.data_type, payload.bbox, payload.polygon, payload.place)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/datasets/{dataset_id}/download")
async def download(dataset_id: str):
    if region_data.is_region_id(dataset_id):
        try:
            return region_data.start_regenerate(dataset_id)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
    _downloadable(dataset_id)
    return local_data.start_download(dataset_id)


@router.get("/datasets/{dataset_id}/progress")
async def progress(dataset_id: str):
    if region_data.is_region_id(dataset_id):
        return region_data.get_region_status(dataset_id)
    _known(dataset_id)
    return local_data.get_dataset_status(dataset_id)


@router.post("/datasets/{dataset_id}/check")
async def check(dataset_id: str):
    if region_data.is_region_id(dataset_id):
        return await region_data.check_region_update(dataset_id)
    _downloadable(dataset_id)
    return await local_data.check_update(dataset_id)


@router.delete("/datasets/{dataset_id}")
async def delete(dataset_id: str):
    if region_data.is_region_id(dataset_id):
        try:
            return region_data.delete_region(dataset_id)
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
    _downloadable(dataset_id)
    try:
        return local_data.delete_dataset(dataset_id)
    except local_data.DatasetDownloadInProgress as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
