"""MCP 进程的最小配置加载入口。"""

from __future__ import annotations

from dataclasses import dataclass, field
import os
from pathlib import Path


_REPOSITORY_ROOT = Path(__file__).resolve().parent.parent
_DEFAULT_TOKEN_STORE = _REPOSITORY_ROOT / "backend" / "data" / "mcp_tokens.json"
_DEFAULT_EXTERNAL_BUDGET = {
    "overpass": 60,
    "open_meteo": 120,
    "acled": 30,
    "default": 200,
}


@dataclass(frozen=True)
class MCPSettings:
    """集中保存会影响安全边界和外部信源压力的 MCP 运行参数。"""

    backend_base_url: str = "http://127.0.0.1:8000/api/v1"
    timeout_s: float = 30.0
    token_store_path: Path = _DEFAULT_TOKEN_STORE
    require_token: bool = True
    calls_per_minute: int = 60
    external_budget_per_hour: dict[str, int] = field(
        default_factory=lambda: dict(_DEFAULT_EXTERNAL_BUDGET)
    )
    #: 是否把每次工具调用上报给后端供「智能体」面板显示。默认开——用户能看见
    #: Agent 在做什么，是这套接入方案的重点之一；关掉只应是排查上报本身时的手段。
    report_calls: bool = True
    #: 天生慢的调用（推演要拉外部高程、大高程网格要打几十个 Open-Meteo 批次且
    #: 受分钟级滑动窗口限流）单独用的超时。端到端实测地震推演在 30 秒下被判成
    #: upstream_timeout——那是超时配得太紧，不是上游真的挂了。
    slow_timeout_s: float = 180.0


def load_settings() -> MCPSettings:
    """从环境读取显式覆盖；错误值直接失败以免安全配置悄悄失效。"""
    return MCPSettings(
        backend_base_url=os.environ.get(
            "GGIP_MCP_BACKEND_URL", "http://127.0.0.1:8000/api/v1"
        ),
        timeout_s=_float_env("GGIP_MCP_TIMEOUT_S", 30.0),
        token_store_path=Path(os.environ.get("GGIP_MCP_TOKEN_STORE", str(_DEFAULT_TOKEN_STORE))).expanduser(),
        require_token=_bool_env("GGIP_MCP_REQUIRE_TOKEN", True),
        calls_per_minute=_int_env("GGIP_MCP_CALLS_PER_MINUTE", 60),
        external_budget_per_hour=dict(_DEFAULT_EXTERNAL_BUDGET),
        report_calls=_bool_env("GGIP_MCP_REPORT_CALLS", True),
        slow_timeout_s=_float_env("GGIP_MCP_SLOW_TIMEOUT_S", 180.0),
    )


def _float_env(name: str, default: float) -> float:
    value = os.environ.get(name)
    if value is None:
        return default
    try:
        return float(value)
    except ValueError as exc:
        raise ValueError(f"环境变量 {name} 必须是浮点数，实际值为 {value!r}") from exc


def _int_env(name: str, default: int) -> int:
    value = os.environ.get(name)
    if value is None:
        return default
    try:
        return int(value)
    except ValueError as exc:
        raise ValueError(f"环境变量 {name} 必须是整数，实际值为 {value!r}") from exc


def _bool_env(name: str, default: bool) -> bool:
    value = os.environ.get(name)
    if value is None:
        return default
    normalized = value.strip().lower()
    if normalized in {"1", "true", "yes", "on"}:
        return True
    if normalized in {"0", "false", "no", "off"}:
        return False
    raise ValueError(f"环境变量 {name} 必须是布尔值，实际值为 {value!r}")
