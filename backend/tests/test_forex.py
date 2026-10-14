import asyncio

import pytest

from app.services import forex


@pytest.fixture(autouse=True)
def reset():
    forex.clear_cache()
    yield
    forex.clear_cache()


@pytest.mark.parametrize('value', [True, False, 0, -1, float('nan'), float('inf'), '1'])
def test_reject_invalid_values(value):
    with pytest.raises(forex.SourceError):
        forex._number(value)


def test_dates_duplicates_and_provenance():
    row = {'date': '2026-10-01', 'base': 'USD', 'quote': 'CNY', 'rate': 6.7,
           'providers': [{'key': 'ECB', 'date': '2026-09-30', 'rate': 6.8}]}
    assert forex._rows([row, row], 'USD', ['CNY'])[0]['providers'][0]['date'] == '2026-09-30'
    with pytest.raises(forex.SourceError):
        forex._rows([row, {**row, 'rate': 8}], 'USD', ['CNY'])
    with pytest.raises(forex.SourceError):
        forex._rows([{**row, 'quote': 'EUR'}], 'USD', ['CNY'])


def test_statistics_do_not_fill_missing_dates():
    rows = [{'date': '2026-10-01', 'rate': 2}, {'date': '2026-10-05', 'rate': 3}]
    result = forex.analysis(rows)
    assert result['percent_change'] == 50
    assert result['mean'] == 2.5
    assert result['first_date'] == '2026-10-01'
    assert forex.analysis([]) is None


async def test_singleflight_survives_caller_cancel(monkeypatch):
    calls = 0
    ready = asyncio.Event()
    async def request(path, params):
        nonlocal calls
        calls += 1
        await ready.wait()
        return [1]
    monkeypatch.setattr(forex, '_request', request)
    first = asyncio.create_task(forex._cached('rates', {}, 10))
    second = asyncio.create_task(forex._cached('rates', {}, 10))
    await asyncio.sleep(0)
    first.cancel()
    with pytest.raises(asyncio.CancelledError):
        await first
    ready.set()
    assert await second == [1]
    assert await forex._cached('rates', {}, 10) == [1]
    assert calls == 1


async def test_missing_quote_and_provider_validation(monkeypatch):
    async def catalog():
        return {'currencies': [{'code': 'USD'}, {'code': 'CNY'}, {'code': 'EUR'}], 'providers': [{'id': 'ECB'}]}
    async def cached(path, params, ttl):
        assert params['providers'] == 'ECB'
        return [{'date': '2026-10-01', 'base': 'USD', 'quote': 'CNY', 'rate': 6.7}]
    monkeypatch.setattr(forex, 'catalog', catalog)
    monkeypatch.setattr(forex, '_cached', cached)
    result = await forex.latest('USD', ['CNY', 'EUR'], 'ECB')
    assert result['status'] == 'partial'
    assert result['missing_quotes'] == ['EUR']
    for quotes, provider in [(['USD'], 'ECB'), (['CNY'], 'https://bad'), (['CNY', 'CNY'], 'ECB')]:
        with pytest.raises(ValueError):
            await forex.latest('USD', quotes, provider)
    with pytest.raises(ValueError):
        await forex.history('USD', 'CNY', '2020-01-01', '2026-01-01')
