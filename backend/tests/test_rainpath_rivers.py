from app.services import rainpath_rivers as rv


def test_match_rivers_merges_and_orders():
    samples = [[0.0, 0.0], [0.001, 0.0], [0.002, 0.0], [0.05, 0.0]]
    ways = [
        {"tags": {"name": "甲河", "waterway": "stream"}, "geometry": [{"lon": -0.001, "lat": 0.0}, {"lon": 0.0011, "lat": 0.0}]},
        {"tags": {"name:zh": "乙江", "waterway": "river"}, "geometry": [{"lon": 0.0015, "lat": 0.0}, {"lon": 0.01, "lat": 0.0}]},
        {"tags": {"waterway": "river"}, "geometry": [{"lon": 0.04, "lat": 0.0}, {"lon": 0.06, "lat": 0.0}]},  # 无名，忽略
    ]
    r = rv.match_rivers(samples, ways)
    assert [x["name"] for x in r] == ["甲河", "乙江"]
    assert r[0]["first_index"] == 0 and r[1]["last_index"] == 2


def test_far_way_not_matched():
    assert rv.match_rivers([[0, 0]], [{"tags": {"name": "远河"}, "geometry": [{"lon": 1, "lat": 1}, {"lon": 1.1, "lat": 1}]}]) == []


def test_haversine():
    assert abs(rv.haversine_km([0, 0], [1, 0]) - 111.19) < 0.5


def test_match_waters_inside_and_near():
    ring = [{"lon": 0.0, "lat": 0.0}, {"lon": 0.01, "lat": 0.0}, {"lon": 0.01, "lat": 0.01}, {"lon": 0.0, "lat": 0.01}, {"lon": 0.0, "lat": 0.0}]
    ways = [{"tags": {"natural": "water", "water": "reservoir", "name": "某水库"}, "geometry": ring},
            {"tags": {"natural": "water", "name": "无关湖"}, "geometry": [{"lon": 1 + d[0], "lat": 1 + d[1]} for d in [(0, 0), (.01, 0), (.01, .01), (0, .01), (0, 0)]]}]
    r = rv.match_waters([[-0.5, 0], [0.005, 0.005], [0.006, 0.006], [0.5, 0.5]], ways)
    assert r == [{"name": "某水库", "kind": "reservoir", "first_index": 1, "last_index": 2}]


def test_match_waters_ignores_unclosed_or_unnamed():
    open_way = {"tags": {"natural": "water", "name": "x"}, "geometry": [{"lon": 0, "lat": 0}, {"lon": 1, "lat": 0}, {"lon": 1, "lat": 1}, {"lon": 0, "lat": 1}]}
    assert rv.match_waters([[0.5, 0.5]], [open_way]) == []
