"""本地数据集管理 API。"""

from fastapi import APIRouter, HTTPException

from app.services import local_data

router = APIRouter(prefix="/localdata", tags=["localdata"])


def _known(dataset_id: str) -> None:
    try:
        local_data.spec(dataset_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.get("/datasets")
async def datasets():
    return {"datasets": local_data.list_datasets()}


@router.post("/datasets/{dataset_id}/download")
async def download(dataset_id: str):
    _known(dataset_id)
    return local_data.start_download(dataset_id)


@router.get("/datasets/{dataset_id}/progress")
async def progress(dataset_id: str):
    _known(dataset_id)
    return local_data.get_dataset_status(dataset_id)


@router.post("/datasets/{dataset_id}/check")
async def check(dataset_id: str):
    _known(dataset_id)
    return await local_data.check_update(dataset_id)


@router.delete("/datasets/{dataset_id}")
async def delete(dataset_id: str):
    _known(dataset_id)
    return local_data.delete_dataset(dataset_id)
