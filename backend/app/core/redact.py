"""上游错误文本脱敏：防止请求网址里的密钥经异常信息外泄。

背景（审查报告 1.3）：httpx.HTTPStatusError 的 str() 含完整请求网址，而
EIA / Census / Transitland / TomTom / OpenCage 等信源把密钥放在 query 参数里
（FIRMS 甚至放在路径段里），一旦 raise_for_status() 抛错，`str(exc)` 被原样写进
502 响应体或 key_store 的健康记录（GET /keys/status 会返回给前端），密钥就随
错误信息泄漏给前端、反代日志与错误聚合。

口径：对外文案**绝不包含请求网址**——HTTPStatusError 只保留状态码，
其他异常只保留类名；对必须拼接文本的兜底路径，用 redact_secrets 把
网址查询参数中的密钥值替换成 ***。
"""

from __future__ import annotations

import re
from urllib.parse import urlsplit, urlunsplit

import httpx

# 常见密钥参数名（不区分大小写）；map_key 是本仓库 FIRMS 信源的密钥字段名，
# k 是本仓库 Shoutcast 信源的密钥参数名（broadcast.py 的 {"k": key}）
SECRET_PARAM_NAMES = frozenset({
    "key", "api_key", "apikey", "token", "access_token", "tk", "k",
    "appid", "subscription-key", "client_secret", "map_key",
})

_REDACTED = "***"

# 文本里的 http(s) 网址（错误信息里 URL 一般以空白或引号结束，[^"'<>\s] 覆盖两种形态）
_URL_RE = re.compile(r"https?://[^\"'<>\s]+", re.IGNORECASE)


def _redact_url(url: str) -> str:
    try:
        parts = urlsplit(url)
    except ValueError:
        return url
    query = parts.query
    if "=" not in query:
        return url
    # 手工按 & 拆分、只替换命中的值：不做 parse_qsl/urlencode 往返，
    # 免得其余参数被重新编码（空格→+、逗号→%2C 之类），错误文本尽量原样
    pieces = query.split("&")
    changed = False
    for i, piece in enumerate(pieces):
        name, sep, _value = piece.partition("=")
        if sep and name.lower() in SECRET_PARAM_NAMES:
            pieces[i] = f"{name}={_REDACTED}"
            changed = True
    if not changed:
        return url
    return urlunsplit(parts._replace(query="&".join(pieces)))


def redact_secrets(text: str) -> str:
    """把文本里各网址查询参数中的密钥值替换成 ***，其余文字原样保留。

    供「错误文案里确需保留网址细节」的兜底路径使用；正常路径请直接用
    upstream_error_text，根本不把网址放进文案。
    """
    if not text:
        return text
    return _URL_RE.sub(lambda m: _redact_url(m.group(0)), text)


def upstream_error_text(exc: BaseException) -> str:
    """上游异常的对外安全文案：绝不包含请求网址（网址里可能带密钥）。

    - HTTPStatusError → 「HTTP 403」这类只含状态码的文字（调用方可再拼上下文）；
    - 其他异常 → 异常类名（httpx/asyncio 的类名不含任何请求细节）。
    """
    if isinstance(exc, httpx.HTTPStatusError):
        return f"HTTP {exc.response.status_code}"
    return type(exc).__name__
