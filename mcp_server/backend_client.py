"""GGIP 后端 REST API 的异步客户端及其错误归一层。"""

from __future__ import annotations

import json
from dataclasses import dataclass
from time import perf_counter
from typing import Any, Mapping

import httpx

try:  # 既支持从仓库根以包方式导入，也支持在 mcp_server 目录直接启动。
    from .envelope import ErrorKind
except ImportError:  # pragma: no cover - 由实际 MCP 启动方式决定。
    from envelope import ErrorKind


class BackendError(Exception):
    """把 HTTP 细节收敛为契约错误，供工具层可靠决定是否重试。"""

    def __init__(
        self,
        kind: ErrorKind,
        message: str,
        *,
        retryable: bool,
        upstream_status: int | None = None,
    ) -> None:
        super().__init__(message)
        self.kind = kind
        self.message = message
        self.retryable = retryable
        self.upstream_status = upstream_status


@dataclass(frozen=True)
class BackendResponse:
    """仅保留工具层需要的响应事实，避免传播 httpx 的可变对象。"""

    data: Any
    status: int
    elapsed_ms: float


class BackendClient:
    """通过单一边界访问后端，确保失败不会被伪装成正常空结果。"""

    def __init__(
        self,
        base_url: str,
        *,
        timeout_s: float = 30.0,
        max_bytes: int = 8 * 1024 * 1024,
        client: httpx.AsyncClient | None = None,
    ) -> None:
        self._base_url = base_url.rstrip("/")
        self._max_bytes = max_bytes
        self._owns_client = client is None
        self._client = client or httpx.AsyncClient(timeout=httpx.Timeout(timeout_s))

    async def get(
        self, path: str, params: Mapping[str, Any] | None = None, *, timeout_s: float | None = None
    ) -> BackendResponse:
        """读取后端资源，并在发送前移除无语义的 None 查询参数。"""
        filtered_params = (
            {key: value for key, value in params.items() if value is not None}
            if params is not None
            else None
        )
        return await self._request("GET", path, params=filtered_params, timeout_s=timeout_s)

    async def post(self, path: str, json_body: Any, *, timeout_s: float | None = None) -> BackendResponse:
        """以 JSON 调用后端；响应仍经过同一错误和字节上限边界。"""
        return await self._request("POST", path, json_body=json_body, timeout_s=timeout_s)

    async def aclose(self) -> None:
        """只关闭本类创建的连接，避免夺走调用方注入客户端的生命周期。"""
        if self._owns_client:
            await self._client.aclose()

    async def _request(
        self,
        method: str,
        path: str,
        *,
        params: Mapping[str, Any] | None = None,
        json_body: Any = None,
        timeout_s: float | None = None,
    ) -> BackendResponse:
        started_at = perf_counter()
        try:
            async with self._client.stream(
                method,
                self._url(path),
                params=params,
                json=json_body,
                # 少数端点天生慢（推演要拉外部高程、大高程网格要打几十个
                # Open-Meteo 批次并受分钟级限流），统一超时会把它们判成
                # upstream_timeout——那是配置问题，不是上游真的挂了。
                **({"timeout": httpx.Timeout(timeout_s)} if timeout_s is not None else {}),
            ) as response:
                status = response.status_code
                if not 200 <= status < 300:
                    raise self._status_error(status)

                body = bytearray()
                async for chunk in response.aiter_bytes():
                    if len(body) + len(chunk) > self._max_bytes:
                        raise BackendError(
                            "upstream_error",
                            f"上游响应超过字节上限 {self._max_bytes} 字节",
                            retryable=False,
                            upstream_status=status,
                        )
                    body.extend(chunk)

                try:
                    data = json.loads(body)
                except (json.JSONDecodeError, UnicodeDecodeError) as exc:
                    raise BackendError(
                        "upstream_error",
                        "上游响应不是有效 JSON",
                        retryable=False,
                        upstream_status=status,
                    ) from exc

                return BackendResponse(
                    data=data,
                    status=status,
                    elapsed_ms=(perf_counter() - started_at) * 1000,
                )
        except BackendError:
            raise
        except httpx.TimeoutException as exc:
            raise BackendError(
                "upstream_timeout",
                f"请求后端超时：{exc}",
                retryable=True,
            ) from exc
        except httpx.TransportError as exc:
            raise BackendError(
                "upstream_error",
                f"请求后端失败：{exc}",
                retryable=True,
            ) from exc
        except Exception as exc:
            # 这里也必须显式归类，不能让调用方把意外失败误当作无数据。
            raise BackendError("internal", f"后端客户端内部错误：{exc}", retryable=False) from exc

    def _url(self, path: str) -> str:
        return f"{self._base_url}/{path.lstrip('/')}"

    @staticmethod
    def _status_error(status: int) -> BackendError:
        if status in (400, 422):
            kind: ErrorKind = "invalid_params"
            retryable = False
        elif status in (401, 403):
            kind = "not_authorized"
            retryable = False
        elif status == 404:
            kind = "unknown_layer"
            retryable = False
        elif 500 <= status < 600:
            kind = "upstream_error"
            retryable = True
        else:
            kind = "upstream_error"
            retryable = False
        return BackendError(
            kind,
            f"后端返回 HTTP {status}",
            retryable=retryable,
            upstream_status=status,
        )
