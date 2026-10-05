import ssl
import time

import httpx

from app.core import httpx_tuning


def test_default_clients_share_one_ssl_context_and_are_fast_after_warmup():
    assert httpx_tuning.install(warm_up=True)
    t = time.time()
    clients = [httpx.AsyncClient() for _ in range(5)]
    elapsed = time.time() - t
    assert elapsed < 0.5, f"5 个 AsyncClient 构造 {elapsed:.2f}s，缓存没生效（未缓存时每个约 0.7–1 s）"
    ctxs = {id(c._transport._pool._ssl_context) for c in clients}
    assert len(ctxs) == 1


def test_install_is_idempotent_and_returns_true():
    assert httpx_tuning.install() is True and httpx_tuning.install() is True


def test_custom_verify_is_not_cached():
    httpx_tuning.install()
    a = httpx.AsyncClient(verify=False)
    b = httpx.AsyncClient(verify=False)
    ca, cb = a._transport._pool._ssl_context, b._transport._pool._ssl_context
    assert ca is not cb and ca.verify_mode == ssl.CERT_NONE
    d = httpx.AsyncClient()
    assert d._transport._pool._ssl_context.verify_mode == ssl.CERT_REQUIRED


def test_client_still_verifies_certificates_by_default():
    httpx_tuning.install()
    ctx = httpx.Client()._transport._pool._ssl_context
    assert ctx.verify_mode == ssl.CERT_REQUIRED and ctx.check_hostname is True
