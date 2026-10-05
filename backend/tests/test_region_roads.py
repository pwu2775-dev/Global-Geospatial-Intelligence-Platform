import asyncio

import pytest

from app.services import region_roads as rr


class TooLarge(Exception):
    pass


def way(i):
    return {"type": "way", "id": i, "tags": {"highway": "residential"}, "geometry": [{"lon": 0, "lat": 0}, {"lon": 0.001, "lat": 0}]}


def run(bbox, fetch, **kw):
    return asyncio.run(rr.fetch_roads(bbox, fetch, TooLarge, lambda q: None, **kw))


def test_detail_levels_by_span():
    assert rr.detail_for(0.1).key == "all" and rr.detail_for(0.3).key == "all"
    assert rr.detail_for(0.31).key == "mid" and rr.detail_for(1.0).key == "mid"
    assert rr.detail_for(1.01).key == "major" and rr.detail_for(3.0).key == "major"


def test_plan_tiles_covers_bbox_without_gaps_and_respects_size():
    tiles = rr.plan_tiles((113.0, 22.0, 113.35, 22.2), 0.1)
    assert len(tiles) == 4 * 2
    assert all(t[2] - t[0] <= 0.1 + 1e-9 and t[3] - t[1] <= 0.1 + 1e-9 for t in tiles)
    assert min(t[0] for t in tiles) == pytest.approx(113.0) and max(t[2] for t in tiles) == pytest.approx(113.35)
    assert min(t[1] for t in tiles) == pytest.approx(22.0) and max(t[3] for t in tiles) == pytest.approx(22.2)
    assert len(rr.plan_tiles((0, 0, 0.05, 0.05), 0.1)) == 1


def test_split4_partitions_tile():
    q = rr.split4((0, 0, 2, 2))
    assert sorted(q) == [(0, 0, 1, 1), (0, 1, 1, 2), (1, 0, 2, 1), (1, 1, 2, 2)]


def test_tile_query_uses_selector_and_bbox_order():
    s = rr.tile_query((113.0, 22.0, 113.1, 22.1), rr.DETAILS[0].selector)
    assert s == '[out:json][timeout:25];(way["highway"](22.0000,113.0000,22.1000,113.1000););out geom;'


def test_selectors_pass_the_real_overpass_validator():
    from app.api.v1 import osint
    for d in rr.DETAILS:
        assert osint._validate_overpass_query(rr.tile_query((113.0, 22.0, 113.1, 22.1), d.selector)) is None, d.key


def test_merges_tiles_and_dedups_ways_crossing_borders():
    calls = []

    async def fetch(q, **kw):
        calls.append(q)
        return {"osm3s": {"timestamp_osm_base": "T"}, "elements": [way(1), way(len(calls) + 100)]}

    res = run((0, 0, 0.25, 0.1), fetch)   # 0.25 跨度 → all 级，3×1 块
    assert res["tiles_total"] == 3 and len(calls) == 3
    ids = sorted(e["id"] for e in res["elements"])
    assert ids == [1, 101, 102, 103]       # way 1 在三块里重复出现，只留一条
    assert res["osm_base"] == "T" and not res["truncated"] and res["tiles_failed"] == 0


def test_too_large_tile_is_split_into_four_then_succeeds():
    sizes = []

    async def fetch(q, **kw):
        import re
        s, w, n, e = (float(x) for x in re.search(r"\(([-\d.]+),([-\d.]+),([-\d.]+),([-\d.]+)\)", q).groups())
        sizes.append(round(n - s, 4))
        if n - s > 0.06:
            raise TooLarge()
        return {"elements": [way(int(w * 1e4) * 1000 + int(s * 1e4))]}

    res = run((0, 0, 0.1, 0.1), fetch)
    assert sizes[0] == 0.1 and sizes.count(0.05) == 4
    assert res["tiles_total"] == 4 and len(res["elements"]) == 4 and res["tiles_failed"] == 0


def test_always_too_large_gives_up_after_max_depth_and_raises_if_nothing():
    async def fetch(q, **kw):
        raise TooLarge()

    with pytest.raises(RuntimeError):
        run((0, 0, 0.1, 0.1), fetch)


def test_transient_failure_is_retried_once_and_recovers():
    n = {"i": 0}

    async def fetch(q, **kw):
        n["i"] += 1
        if n["i"] == 2:
            raise RuntimeError("504")
        return {"elements": [way(n["i"])]}

    res = run((0, 0, 0.3, 0.1), fetch)
    assert res["tiles_failed"] == 0 and len(res["elements"]) == 3 and res["tiles_total"] == 3


def test_persistent_failure_is_retried_split_then_recorded_not_hidden():
    import re
    calls = {"n": 0}

    async def fetch(q, **kw):
        calls["n"] += 1
        w = float(re.search(r"\(([-\d.]+),([-\d.]+),", q).group(2))
        if 0.1 <= w < 0.2:            # 中间那一列始终失败
            raise RuntimeError("504")
        return {"elements": [way(calls["n"])]}

    res = run((0, 0, 0.3, 0.1), fetch)
    assert res["tiles_failed"] >= 1 and len(res["elements"]) == 2
    assert calls["n"] <= 4 * 3 + 60                 # 请求量受预算约束，不会无限放大
    w = rr.warning_text(res)
    assert "重新生成" in w and "RuntimeError: 504" in w


def test_truncation_stops_early_and_is_flagged():
    async def fetch(q, **kw):
        base = fetch.n * 1000
        fetch.n += 1
        return {"elements": [way(base + k) for k in range(10)]}
    fetch.n = 1

    res = run((0, 0, 0.3, 0.1), fetch, max_elements=15)
    assert res["truncated"] and res["tiles_total"] == 3 and len(res["elements"]) < 30
    assert "上限" in rr.warning_text(res)


def test_warning_mentions_reduced_detail_for_big_region_and_none_for_small_complete():
    big = {"detail": rr.DETAILS[2], "tiles_failed": 0, "tiles_total": 4, "truncated": False}
    assert "主干" in rr.warning_text(big) and "0.3°" in rr.warning_text(big)
    ok = {"detail": rr.DETAILS[0], "tiles_failed": 0, "tiles_total": 1, "truncated": False}
    assert rr.warning_text(ok) is None


def test_progress_is_reported():
    p = {}

    async def fetch(q, **kw):
        return {"elements": [way(1)]}

    run((0, 0, 0.3, 0.1), fetch, progress=p)
    assert p["fraction"] > 0 and "路网" in p["message"]


def test_empty_area_without_failures_is_a_valid_empty_result():
    async def fetch(q, **kw):
        return {"elements": []}

    res = run((0, 0, 0.1, 0.1), fetch)
    assert res["elements"] == [] and res["tiles_failed"] == 0 and rr.warning_text(res) is None


def test_progress_fraction_never_goes_backwards_when_tiles_are_split():
    seen = []

    class P(dict):
        def __setitem__(self, k, v):
            if k == "fraction":
                seen.append(v)
            super().__setitem__(k, v)

    async def fetch(q, **kw):
        import re
        s, w, n, e = (float(x) for x in re.search(r"\(([-\d.]+),([-\d.]+),([-\d.]+),([-\d.]+)\)", q).groups())
        if n - s > 0.06:
            raise TooLarge()
        return {"elements": [way(int(w * 1e4) * 1000 + int(s * 1e4))]}

    run((0, 0, 0.3, 0.1), fetch, progress=P())
    assert len(seen) >= 2 and all(b >= a for a, b in zip(seen, seen[1:]))
