"""Local receiver configuration and JSON data adapter endpoints."""
from fastapi import APIRouter, HTTPException
from app.services import local_receivers as service

router = APIRouter(prefix="/local-receivers", tags=["local-receivers"])


@router.get("/receivers")
async def receivers():
    return {"receivers": service.list_receivers()}


@router.post("/receivers")
async def create(payload: service.ReceiverInput):
    try:
        return service.save_receiver(payload)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc


@router.put("/receivers/{receiver_id}")
async def update(receiver_id: str, payload: service.ReceiverInput):
    try:
        return service.save_receiver(payload, receiver_id)
    except KeyError as exc:
        raise HTTPException(404, "接收机不存在") from exc


@router.delete("/receivers/{receiver_id}")
async def delete(receiver_id: str):
    try:
        service.delete_receiver(receiver_id)
    except KeyError as exc:
        raise HTTPException(404, "接收机不存在") from exc
    return {"deleted": True}


@router.post("/probe")
async def probe(payload: service.ReceiverInput):
    result = await service.poll({"id": "probe", **payload.model_dump()}, force=True)
    service._results.pop("probe", None)
    return {k: v for k, v in result.items() if k not in {"aircraft", "ships"}} | {"plotted": len(result["aircraft"]) + len(result.get("ships", []))}


@router.get("/snapshot")
async def snapshot():
    return await service.snapshot()
