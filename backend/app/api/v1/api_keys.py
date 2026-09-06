"""密钥管理面板的后端接口：信源目录/填写状态/手动填写更改/测试/手动轮换。"""

from __future__ import annotations

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from app.services.key_store import KEY_SOURCES, key_store, run_key_test

router = APIRouter(prefix="/keys", tags=["keys"])


class SetKeysBody(BaseModel):
    keys: list[dict[str, str]]


def _require_source(source_id: str) -> None:
    if source_id not in KEY_SOURCES:
        raise HTTPException(404, "未知信源")


@router.get("/catalog")
async def catalog():
    """全部需要密钥的信源目录（字段结构、申请地址），不含任何密钥值。"""
    return {"sources": [
        {
            "id": s.id, "name_zh": s.name_zh, "docs_url": s.docs_url, "note": s.note,
            "fields": [{"name": f.name, "label": f.label} for f in s.fields],
        }
        for s in KEY_SOURCES.values()
    ]}


@router.get("/status")
async def status():
    """每个信源的填写情况（脱敏预览）+ 上次测试结果 + 是否支持多密钥轮换。"""
    return {"sources": key_store.all_status()}


@router.put("/{source_id}")
async def set_keys(source_id: str, body: SetKeysBody):
    """整体替换某信源的密钥池（支持传多组，实现"同一信源配置多个密钥"）。"""
    _require_source(source_id)
    key_store.set_keys(source_id, body.keys)
    if source_id == "aisstream":
        # AIS 是启动时才拉起的后台 WebSocket 服务；此前没配置密钥时不会启动，
        # 用户在面板里补填后需要在这里补一次启动，不必重启后端进程。
        from app.services.aisstream import ais_service
        ais_service.start()
    return key_store.status(source_id)


@router.delete("/{source_id}")
async def clear_keys(source_id: str):
    """清空用户手动填写的密钥，回退到根 .env 的静态配置（若有）。"""
    _require_source(source_id)
    key_store.clear_keys(source_id)
    return key_store.status(source_id)


@router.post("/{source_id}/rotate")
async def rotate(source_id: str):
    """手动切换到密钥池中的下一个密钥。"""
    _require_source(source_id)
    rotated = key_store.advance(source_id)
    return {"rotated": rotated, **key_store.status(source_id)}


@router.post("/{source_id}/test")
async def test_key(source_id: str, index: int | None = None):
    """对当前激活密钥（或指定索引）发起一次真实探测，判断是否可用。"""
    _require_source(source_id)
    if index is not None:
        keys = key_store.user_keys(source_id)
        if not (0 <= index < len(keys)):
            raise HTTPException(400, "索引超出范围")
        values, origin = keys[index], "user"
    else:
        values, origin = key_store.get_active(source_id)

    if not values:
        return {"ok": False, "detail": "未配置密钥", "origin": "none"}

    ok, detail = await run_key_test(source_id, values)
    if origin == "user":
        idx = index if index is not None else key_store.active_index(source_id)
        key_store.record_health(source_id, idx, ok, detail)
    return {"ok": ok, "detail": detail, "origin": origin}
