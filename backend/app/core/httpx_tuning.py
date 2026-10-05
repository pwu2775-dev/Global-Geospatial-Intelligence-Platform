"""httpx 的 SSL 上下文缓存。

问题：httpx 0.28 每创建一个 `AsyncClient()`/`Client()` 都会重新构造 SSL 上下文并加载 certifi CA 包，
在这台机器上实测每次 **0.7–1.0 s，且是同步阻塞**。本项目约 110 处是「每个请求现建一个 client」，
于是每次对外取数都会把整个事件循环卡住近 1 秒——页面一次性开着几十个图层时，请求排队叠加，
连「本地数据」这类本地接口也会超过前端 15 s 的超时。

做法：对默认参数（verify=True、无客户端证书）的调用进程内只构造一次 SSL 上下文并复用——
SSLContext 本来就是线程安全、可共享的（httpx 自己也支持 `verify=ctx` 传同一个对象）。
自定义 verify/cert 的调用不受影响，照旧每次构造。装不上（httpx 内部结构变了）就静默跳过，只是不优化。
"""

from __future__ import annotations

import functools
import logging

log = logging.getLogger(__name__)
_installed = False


def install(warm_up: bool = True) -> bool:
    """把 httpx 的 create_ssl_context 换成带缓存的版本；返回是否生效。幂等。"""
    global _installed
    if _installed:
        return True
    try:
        import httpx._config as cfg
        import httpx._transports.default as transport
        original = cfg.create_ssl_context
    except (ImportError, AttributeError):
        log.warning("httpx 内部结构与预期不符，跳过 SSL 上下文缓存")
        return False

    cache: dict[bool, object] = {}

    @functools.wraps(original)
    def cached(verify=True, cert=None, trust_env=True):  # noqa: ANN001
        if verify is True and cert is None:
            ctx = cache.get(trust_env)
            if ctx is None:
                ctx = cache[trust_env] = original(verify, cert, trust_env)
            return ctx
        return original(verify, cert, trust_env)

    cfg.create_ssl_context = cached
    if hasattr(transport, "create_ssl_context"):
        transport.create_ssl_context = cached
    _installed = True
    if warm_up:
        cached(True, None, True)     # 启动时就付掉这 ~1 s，别让第一个用户请求去付
    return True
