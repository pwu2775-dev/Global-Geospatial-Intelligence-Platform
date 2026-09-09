"""GGIP MCP 工具的统一响应信封。"""

from __future__ import annotations

from dataclasses import asdict, dataclass
from datetime import datetime, timezone
import json
from typing import Any, Literal, Sequence


TrustLevel = Literal["platform", "untrusted_external"]
ErrorKind = Literal[
    "invalid_params",
    "upstream_error",
    "upstream_timeout",
    "quota_exceeded",
    "not_authorized",
    "unknown_layer",
    "internal",
]
TruncationReason = Literal["layer_cap", "upstream_cap", "byte_cap"]


@dataclass(frozen=True)
class Meta:
    """携带数据质量事实，避免 Agent 把降级或截断结果误判为完整数据。"""

    layer_id: str | None = None
    source: str | None = None
    license: str | None = None
    fetched_at: str | None = None
    freshness_s: float | None = None
    bbox: list[float] | None = None
    count: int | None = None
    truncated: bool = False
    truncation_reason: TruncationReason | None = None
    trust: TrustLevel = "platform"
    upstream_status: int | None = None
    elapsed_ms: float | None = None

    def __post_init__(self) -> None:
        if self.truncated and self.truncation_reason is None:
            raise ValueError("truncated=True 时必须提供 truncation_reason")
        if self.fetched_at is None:
            # 信封生成时统一记录 UTC，调用方不必各自处理时区和 Z 后缀。
            fetched_at = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
            object.__setattr__(self, "fetched_at", fetched_at)


def ok_envelope(data: Any, meta: Meta, warnings: Sequence[str] | None = None) -> dict:
    """构造成功信封，使所有工具的机器可读形状保持稳定。"""
    return {
        "ok": True,
        "data": data,
        "meta": asdict(meta),
        "warnings": list(warnings) if warnings is not None else [],
    }


def error_envelope(
    kind: ErrorKind,
    message: str,
    *,
    retryable: bool,
    meta: Meta | None = None,
    warnings: Sequence[str] | None = None,
) -> dict:
    """构造失败信封，保留错误类型以区分无数据和取数失败。"""
    return {
        "ok": False,
        "data": None,
        "meta": asdict(meta if meta is not None else Meta()),
        "error": {"kind": kind, "message": message, "retryable": retryable},
        "warnings": list(warnings) if warnings is not None else [],
    }


def to_text(envelope: dict) -> str:
    """序列化为 MCP 文本内容，同时保留中文以便人和 Agent 直接阅读。"""
    return json.dumps(envelope, ensure_ascii=False)
