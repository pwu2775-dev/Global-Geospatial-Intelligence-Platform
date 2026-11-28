"""上游数据源失败的统一响应。

背景：各 OSINT / 气象端点原先在 except 分支里 `return {"features": [], "error": ...}`，
**状态码仍是 200**。前端有三类消费方，其中最主要的一类因此完全察觉不到失败：

  · MapLibre 的 geojson source（`data: "<url>"`）—— 拿到合法 JSON 就认为加载成功，
    渲染 0 个要素，不触发 map 的 error 事件。用户打开图层什么都没有，且无任何提示。
  · axios —— 200 即 resolve，错误被当成正常空结果。
  · 裸 fetch —— 本就不对 5xx reject，行为不受状态码影响。

对策：**响应体形状保持不变**（含 features/error 等既有字段，裸 fetch 消费方零影响），
仅把状态码改为 502，让 MapLibre 触发 error 事件、axios 走 reject，
前端得以集中捕获并在图层面板上标红。
"""

from __future__ import annotations

from fastapi.encoders import jsonable_encoder
from fastapi.responses import JSONResponse

from app.core.redact import redact_secrets

# 502 Bad Gateway：本服务正常，是其代理的上游数据源失败
UPSTREAM_STATUS = 502
# 400 Bad Request：调用方传参不合法（查询过短/过长、航点不足等），与上游无关
CLIENT_STATUS = 400


def _redact_secrets_deep(value: object) -> object:
    """递归把 payload 里字符串字段中的网址密钥参数替换成 ***。

    兜底防线：调用方传进来的 error 文案若拼接了 str(exc)，而部分上游（EIA/Census/
    Transitland/TomTom/OpenCage 等）把密钥放在请求网址参数里，异常文本就会带着
    完整网址进来——这里在出响应前统一擦掉（审查报告 1.3）。
    """
    if isinstance(value, str):
        return redact_secrets(value)
    if isinstance(value, dict):
        return {k: _redact_secrets_deep(v) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [_redact_secrets_deep(v) for v in value]
    return value


def upstream_error(payload: dict, status: int = UPSTREAM_STATUS) -> JSONResponse:
    """上游数据源失败：按原样返回既有响应体，附带 5xx 状态码。

    payload 应当保留调用处原有的全部字段（包括 "error"），
    以免改变任何已在读取这些字段的前端代码的行为。
    字符串字段会先过一遍密钥脱敏（见 _redact_secrets_deep）。
    """
    return JSONResponse(status_code=status, content=jsonable_encoder(_redact_secrets_deep(payload)))


def client_error(payload: dict, status: int = CLIENT_STATUS) -> JSONResponse:
    """调用方参数不合法。与 upstream_error 区分开，
    使前端能只对真正的数据源故障标红，而不把"查询词太短"也算成信源异常。
    """
    return JSONResponse(status_code=status, content=jsonable_encoder(payload))
