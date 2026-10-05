import asyncio

import httpx

from app.services import dem_source as ds


class FakeClient:
    def __init__(self, status=None, exc=None):
        self.status, self.exc, self.calls = status, exc, []

    async def head(self, url, timeout=None):
        self.calls.append(url)
        if self.exc:
            raise self.exc
        return httpx.Response(self.status)


def setup_function(_f):
    ds._coverage.clear()


def run(c, lon=139.7, lat=35.68, **kw):
    return asyncio.run(ds.pick_source(c, lon, lat, **kw))


def test_tile_of_matches_known_tiles():
    assert ds.tile_of(139.7, 35.68, 13) == (7274, 3225)
    assert ds.tile_of(-180, 85.0, 0) == (0, 0)


def test_covered_point_uses_mapterhorn_z13_512():
    c = FakeClient(200)
    s = run(c)
    assert s.name == "mapterhorn" and s.tile_size == 512 and s.zoom == 13
    assert c.calls == ["https://tiles.mapterhorn.com/13/7274/3225.webp"]
    assert "Mapterhorn" in s.label


def test_404_means_no_high_res_coverage_and_is_cached():
    c = FakeClient(404)
    assert run(c).name == "aws" and run(c).name == "aws"
    assert len(c.calls) == 1                      # 第二次命中缓存，不再探测


def test_rate_limit_or_server_error_or_network_failure_fall_back_without_caching():
    for c in (FakeClient(429), FakeClient(503), FakeClient(exc=httpx.ConnectError("x"))):
        assert run(c).name == "aws"
    assert ds._coverage == {}                     # 失败不缓存，下次还会重新探测


def test_prefer_aws_skips_probe():
    c = FakeClient(200)
    assert run(c, prefer="aws").name == "aws" and c.calls == []


def test_sources_have_distinct_budgets():
    assert ds.AWS.tile_size == 256 and ds.AWS.zoom == 12
    assert ds.mapterhorn_source().max_tile_fetch > ds.AWS.max_tile_fetch
