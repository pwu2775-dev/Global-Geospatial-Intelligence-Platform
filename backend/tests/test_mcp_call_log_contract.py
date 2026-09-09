"""MCP 调用日志的跨进程契约测试：mcp_server 上报什么，后端就必须收得下什么。

这条边界特别容易无声失效，因为两侧的失败都是"安静"的：
- 后端 `CallLogBody` 声明了 `extra="ignore"`，字段名对不上就**静默丢弃**；
- 缺必填的 `tool_name` 会 422，而 `mcp_server/calllog.py` 刻意不让上报失败传染
  到工具调用（审计不该反向阻断 Agent 取数），所以它只写一行 warning 就返回。

两者叠加的结果是「面板日志永远空白，且哪儿都看不出原因」。开发过程中确实出现过
一次这样的漂移（tool/elapsed_ms/at/ok/error_kind ↔ tool_name/duration_ms/
timestamp/error/error_type 全不一致）。所以这里用真实的上报构造函数去喂真实的
后端模型，把契约钉死——任何一侧改字段名都会在这里立刻失败。
"""

from __future__ import annotations

from dataclasses import dataclass

import pytest
from pydantic import ValidationError

from app.api.v1.mcp_admin import CallLogBody, _serialize_call
from mcp_server.calllog import build_entry


@dataclass
class _FakeToken:
    name: str = "契约测试令牌"


@dataclass
class _FakeCtx:
    """只提供 build_entry 真正用到的字段，避免为一个契约测试拉起整套上下文。"""

    token: _FakeToken | None = None


def _envelope(*, ok: bool) -> dict:
    """一个字段填满的信封，确保每个可选字段也走到映射逻辑里。"""
    return {
        "ok": ok,
        "data": {"features": []},
        "meta": {
            "layer_id": "osint.datacenters",
            "source": "OpenInfraMap / OSM",
            "license": "ODbL",
            "fetched_at": "2026-09-10T03:12:44Z",
            "freshness_s": 41.0,
            "bbox": [116.0, 39.5, 116.5, 40.0],
            "count": 128,
            "truncated": True,
            "truncation_reason": "layer_cap",
            "trust": "platform",
            "upstream_status": 200,
            "elapsed_ms": 312.5,
        },
        "error": None if ok else {"kind": "upstream_timeout", "message": "超时", "retryable": True},
        "warnings": [],
    }


@pytest.mark.parametrize("ok", [True, False])
def test_report_entry_is_accepted_by_backend_model(ok: bool):
    entry = build_entry(_FakeCtx(token=_FakeToken()), "ggip_get_features", _envelope(ok=ok))

    body = CallLogBody.model_validate(entry)

    assert body.tool_name == "ggip_get_features"
    assert body.layer_id == "osint.datacenters"
    assert body.bbox == [116.0, 39.5, 116.5, 40.0]
    assert body.duration_ms == 312.5
    assert body.count == 128
    assert body.truncated is True
    assert body.error is not ok
    assert body.error_type == (None if ok else "upstream_timeout")


def test_no_reported_field_is_silently_dropped():
    """`extra="ignore"` 会吞掉名字对不上的字段，所以必须逐个确认它们真的被收下了。

    只断言"能通过校验"是不够的——少一个字段照样能过，面板却会缺列。"""
    entry = build_entry(_FakeCtx(token=_FakeToken()), "ggip_get_hazards", _envelope(ok=True))

    accepted = set(CallLogBody.model_fields) | {
        alias
        for field in CallLogBody.model_fields.values()
        for alias in (getattr(field.validation_alias, "choices", None) or [])
    }
    unknown = {key for key in entry if key not in accepted}

    assert not unknown, f"这些上报字段会被后端静默丢弃：{sorted(unknown)}"


def test_anonymous_session_still_reports_a_token_name():
    """本机免鉴权模式下 token 为 None；token_name 是必填，不能因此整条 422。"""
    entry = build_entry(_FakeCtx(token=None), "ggip_capabilities", _envelope(ok=True))

    body = CallLogBody.model_validate(entry)

    assert body.token_name


def test_missing_tool_name_is_rejected_rather_than_silently_ignored():
    """守住"必填字段真的必填"这个前提——它正是漂移会 422 的原因。"""
    with pytest.raises(ValidationError):
        CallLogBody.model_validate({"token_name": "x"})


def test_serialized_entry_redacts_any_token_plaintext():
    """即使调用方误把令牌明文塞进名称，落到 Redis 的审计条目里也不能有明文。"""
    entry = build_entry(_FakeCtx(token=_FakeToken(name="ggip_mcp_ABCdef123_XYZ")), "t", _envelope(ok=True))

    serialized = _serialize_call(CallLogBody.model_validate(entry))

    assert "ggip_mcp_ABCdef123_XYZ" not in str(serialized)
