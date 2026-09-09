"""工具层共享上下文：把「后端客户端 / 能力目录 / 配额 / 令牌 / 配置」一次性注入，
避免每个工具模块各自持有全局单例——那样测试就没法给单个工具换掉后端了。

能力目录从后端 `GET /mcp/catalog` 拉取并缓存：目录是**服务端唯一真相**，
MCP 进程不自己维护一份平行清单（否则两边一改就漂移，而 Agent 的参数枚举
正是从这份目录来的，漂移会直接让工具调用参数失效）。
"""

from __future__ import annotations

import asyncio
import difflib
import time
from collections.abc import Iterable
from dataclasses import dataclass, field
from typing import Any

from .backend_client import BackendClient
from .config import MCPSettings
from .quota import QuotaGuard
from .tokens import TokenRecord, TokenStore

# 目录变动频率极低（改一次要改代码重启后端），但也不能永不刷新，
# 否则后端热更新后 MCP 进程会一直用旧枚举。10 分钟是够用的折中。
CATALOG_TTL_S = 600.0


def suggest_layer_ids(layer_id: str, known_ids: Iterable[str], limit: int = 5) -> list[str]:
    """图层 ID 未命中时给出可修正的候选，避免 Agent 在空错误里反复猜测。

    先做子串匹配（Agent 更常见的错误是只记住一半 id，例如传 "cables"），
    没命中再退到 `difflib` 的近似匹配兜住拼写错误。端到端实测发现纯子串匹配对
    `osint.elevaton_grd` → `osint.elevation_grid` 这种漏字母的情况完全无能为力，
    只能回一句"没有相近候选"，对 Agent 毫无帮助。`difflib` 是标准库，不算引入依赖。

    放在这里（而不是各工具模块各写一份）是因为它属于"目录"这件事，且两份实现
    一旦分头演进就会出现同一个拼写在不同工具里给出不同建议的怪现象。
    """
    requested = layer_id.lower()
    candidates = sorted(known_ids)
    substring = [
        candidate
        for candidate in candidates
        if requested in candidate.lower() or candidate.lower() in requested
    ]
    if substring:
        return substring[:limit]
    return difflib.get_close_matches(requested, candidates, n=limit, cutoff=0.6)


class CatalogCache:
    """带 TTL 的能力目录缓存；并发首次拉取只发一次请求。"""

    def __init__(self, client: BackendClient, ttl_s: float = CATALOG_TTL_S) -> None:
        self._client = client
        self._ttl_s = ttl_s
        self._payload: dict[str, Any] | None = None
        self._fetched_at: float = 0.0
        self._lock = asyncio.Lock()

    async def get(self) -> dict[str, Any]:
        """返回目录原始 payload；过期或未取过时回源。失败**不返回空目录**，
        而是让 BackendError 冒泡——空目录会让 Agent 误以为平台没有任何数据。"""
        async with self._lock:
            now = time.monotonic()
            if self._payload is not None and now - self._fetched_at < self._ttl_s:
                return self._payload
            response = await self._client.get("/mcp/catalog")
            self._payload = response.data
            self._fetched_at = now
            return self._payload

    async def layers(self) -> dict[str, dict[str, Any]]:
        """按 layer_id 索引的图层表。"""
        payload = await self.get()
        return {layer["id"]: layer for layer in payload.get("layers", [])}

    async def layer(self, layer_id: str) -> dict[str, Any] | None:
        return (await self.layers()).get(layer_id)

    def invalidate(self) -> None:
        self._payload = None


@dataclass
class ToolContext:
    """所有 `ggip_*` 工具的依赖入口。测试里整体替换即可，无需 monkeypatch 全局。"""

    settings: MCPSettings
    client: BackendClient
    catalog: CatalogCache
    quota: QuotaGuard
    tokens: TokenStore
    #: 当前会话认定的令牌；`require_token=False` 的本机调试场景下为 None。
    token: TokenRecord | None = None
    #: 调用日志上报回调（Phase 1 接到 Redis pub/sub；未接线时为空列表）。
    call_sinks: list[Any] = field(default_factory=list)

    @property
    def token_id(self) -> str:
        """配额按令牌隔离；无令牌的本机调试统一归到一个匿名桶。"""
        return self.token.id if self.token is not None else "anonymous"
