"""状态拓扑/信源列表的渐进式加载：/status/services/stream (SSE)。

不再要求前端等全部 ~40 个探测都跑完才看到结果——每探测完一个就产出一条事件，
最后再产出一条汇总的 done 事件。这条测试锁定 SSE 事件的格式和收尾行为。
"""

from __future__ import annotations

import json

import httpx
import pytest

from app.api.v1 import status as status_mod


@pytest.fixture(autouse=True)
def isolate_optional_sources(monkeypatch):
    monkeypatch.setattr(status_mod, "_extra_status_tasks", lambda names: [])
    monkeypatch.setattr(status_mod.local_receivers, "list_receivers", lambda: [])


def _mock_client(monkeypatch, handler):
    real_async_client = httpx.AsyncClient

    def client_factory(*args, **kwargs):
        kwargs["transport"] = httpx.MockTransport(handler)
        return real_async_client(*args, **kwargs)

    monkeypatch.setattr(status_mod.httpx, "AsyncClient", client_factory)


def _parse_sse(raw_chunks: list[str]) -> tuple[list[dict], dict | None]:
    """把产出的一串 SSE 文本块解析成 (逐条服务事件, done 事件的 data)。"""
    services: list[dict] = []
    done: dict | None = None
    is_done_event = False
    for chunk in raw_chunks:
        for line in chunk.strip("\n").split("\n"):
            if line == "event: done":
                is_done_event = True
            elif line.startswith("data: "):
                payload = json.loads(line[len("data: "):])
                if is_done_event:
                    done = payload
                    is_done_event = False
                else:
                    services.append(payload)
    return services, done


async def test_stream_yields_one_event_per_service_then_a_done_event(monkeypatch):
    monkeypatch.setattr(status_mod, "_services", lambda: [
        ("Svc Up", "cat1", "https://example.com/up", "GET"),
        ("Svc Down", "cat2", "https://example.com/down", "GET"),
    ])
    monkeypatch.setattr(status_mod.ais_service, "_connected", True)

    def handler(request: httpx.Request) -> httpx.Response:
        if "up" in str(request.url):
            return httpx.Response(200)
        return httpx.Response(500)

    _mock_client(monkeypatch, handler)

    chunks = [c async for c in status_mod._service_status_stream()]
    services, done = _parse_sse(chunks)

    names = {s["name"] for s in services}
    assert names == {"Svc Up", "Svc Down", "AIS 数据流 (AISStream)"}
    assert done is not None
    assert done["summary"]["total"] == 3
    assert done["summary"]["up"] == 2   # Svc Up + AIS
    assert done["summary"]["down"] == 1
    assert "checked_at" in done


async def test_stream_summary_counts_slow_separately_from_up(monkeypatch):
    monkeypatch.setattr(status_mod, "_services", lambda: [
        ("Svc Slow", "cat1", "https://example.com/slow", "GET"),
    ])
    monkeypatch.setattr(status_mod.ais_service, "_connected", False)

    async def slow_probe(client, name, cat, url, method):
        return {"name": name, "category": cat, "status": "slow", "http": 200, "latency_ms": 3000}

    monkeypatch.setattr(status_mod, "_probe", slow_probe)

    chunks = [c async for c in status_mod._service_status_stream()]
    _, done = _parse_sse(chunks)

    assert done["summary"] == {"up": 0, "slow": 1, "down": 1, "total": 2}  # AIS 断线算 down
