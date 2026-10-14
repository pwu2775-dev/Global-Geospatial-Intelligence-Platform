import asyncio
import pytest
import httpx
from app.services import forex_intraday as fx


@pytest.mark.parametrize('value', [True, 0, -1, None, 'nan', 'inf', 'bad'])
def test_numbers(value):
    with pytest.raises(fx.SourceError):
        fx.number(value)


def test_pair():
    for base, quote in [('usd', 'EUR'), ('USD', 'USD'), ('USD/XX', 'EUR')]:
        with pytest.raises(ValueError):
            fx.pair(base, quote)


def test_unconfigured_never_requests(monkeypatch):
    monkeypatch.setattr(fx.key_store, 'active_value', lambda _: '')
    async def fail(*args, **kwargs):
        raise AssertionError('network forbidden')
    monkeypatch.setattr(fx, '_fetch', fail)
    assert asyncio.run(fx.quote())['rate'] is None
    assert asyncio.run(fx.series('USD', 'EUR'))['bars'] == []
    assert fx.status()['coverage_count'] is None


@pytest.mark.parametrize('timezone_meta', [{}, {'exchange_timezone': 'UTC'}])
def test_series_sorted_utc(monkeypatch, timezone_meta):
    monkeypatch.setattr(fx.key_store, 'active_value', lambda _: 'test-only')
    async def fake(*args):
        return {'meta': {'symbol': 'USD/EUR', **timezone_meta}, 'values': [
            dict(datetime=t, open='1', high='2', low='1', close='1.5') for t in ['2026-10-14 12:05:00', '2026-10-14 12:00:00']]}
    monkeypatch.setattr(fx, '_fetch', fake)
    bars = asyncio.run(fx.series('USD', 'EUR'))['bars']
    assert bars[0]['time'] == '2026-10-14T12:00:00+00:00'
    assert bars[0]['close'] == 1.5


def test_quote_preserves_source_timestamp(monkeypatch):
    async def fake(*args):
        return {'symbol': 'USD/EUR', 'timestamp': 1, 'rate': 1.2}
    monkeypatch.setattr(fx, '_fetch', fake)
    assert asyncio.run(fx.quote('USD', 'EUR', key='test-only'))['as_of'] == '1970-01-01T00:00:01+00:00'


def test_cache_header_auth_and_quota(monkeypatch):
    fx._cache.clear(); fx._requests.clear()
    monkeypatch.setattr(fx, '_blocked_until', 0)
    calls = []
    original = httpx.AsyncClient
    def handler(request):
        calls.append(request)
        assert 'apikey' not in request.url.params
        assert request.headers['authorization'] == 'apikey test-only'
        return httpx.Response(200, json={'symbol': 'USD/EUR', 'rate': 1.2, 'timestamp': 1})
    monkeypatch.setattr(fx.httpx, 'AsyncClient', lambda **kw: original(transport=httpx.MockTransport(handler), **kw))
    async def run():
        await fx.quote('USD', 'EUR', key='test-only')
        await fx.quote('USD', 'EUR', key='test-only')
    asyncio.run(run())
    assert len(calls) == 1
    fx._cache.clear(); fx._requests.clear()


def test_upstream_error_does_not_echo_secrets(monkeypatch):
    fx._cache.clear(); fx._requests.clear()
    monkeypatch.setattr(fx, '_blocked_until', 0)
    original = httpx.AsyncClient
    def handler(request):
        return httpx.Response(200, json={'status': 'error', 'message': 'apikey=test-only rejected'})
    monkeypatch.setattr(fx.httpx, 'AsyncClient', lambda **kw: original(transport=httpx.MockTransport(handler), **kw))
    with pytest.raises(fx.SourceError) as error:
        asyncio.run(fx.quote('USD', 'EUR', key='test-only'))
    assert 'test-only' not in str(error.value)
    fx._cache.clear(); fx._requests.clear()
