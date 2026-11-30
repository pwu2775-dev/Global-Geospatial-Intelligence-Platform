"""模型接入：每种协议一个实现，对话循环只依赖 base.Provider。"""

from __future__ import annotations

from .base import Provider, ProviderError, ToolCall, ToolResult, ToolSpec, TurnResult


def make_provider(protocol: str, *, api_key: str | None, base_url: str | None, model: str) -> Provider:
    """按协议构造接入；未知协议抛 ValueError。"""
    if protocol == "anthropic":
        from .anthropic_provider import AnthropicProvider

        return AnthropicProvider(api_key=api_key, base_url=base_url, model=model)
    if protocol == "openai_compatible":
        from .openai_compat import OpenAICompatProvider

        if not base_url:
            raise ValueError("openai_compatible 需要 base_url")
        return OpenAICompatProvider(api_key=api_key, base_url=base_url, model=model)
    raise ValueError(f"未知协议: {protocol}")


__all__ = ["Provider", "ProviderError", "ToolCall", "ToolResult", "ToolSpec", "TurnResult", "make_provider"]
