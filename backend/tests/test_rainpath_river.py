import pytest

from app.services import rainpath_river as rr


def way(id, pts, nodes=None, kind="river", name=None):
    nodes = nodes or [id * 100 + i for i in range(len(pts))]
    return {"type": "way", "id": id, "nodes": nodes, "geometry": [{"lon": x, "lat": y} for x, y in pts],
            "tags": {"waterway": kind, **({"name": name} if name else {})}}


def net_of(*ways, cells=((0, 0),)):
    n = rr.RiverNet()
    n.add_ways(list(ways))
    n.loaded.update(cells)
    return n


def test_parse_way_filters_bad_input():
    assert rr.parse_way({"id": 1, "nodes": [1, 2], "geometry": [{"lon": 0, "lat": 0}, {"lon": 1, "lat": 0}], "tags": {"waterway": "drain"}}) is None
    assert rr.parse_way({"id": 1, "nodes": [1], "geometry": [{"lon": 0, "lat": 0}, {"lon": 1, "lat": 0}], "tags": {"waterway": "river"}}) is None
    assert rr.parse_way(way(1, [(0, 0), (0.01, 0)], kind="stream")).kind == "stream"


def test_snap_finds_nearest_segment_and_projects():
    n = net_of(way(1, [(0.01, 0.01), (0.02, 0.01)]), way(2, [(0.01, 0.0105), (0.02, 0.0105)]))
    s = n.snap(0.015, 0.0102, 200)
    assert s.way_id == 1 and abs(s.lat - 0.01) < 1e-9 and 0.0149 < s.lon < 0.0151
    assert n.snap(0.015, 0.05, 100) is None


def test_snap_needs_unloaded_cell():
    n = rr.RiverNet()
    with pytest.raises(rr.NeedCell) as e:
        n.snap(0.01, 0.01, 100)
    assert e.value.cell == (0, 0)


def test_follow_chain_across_ways_by_shared_node():
    a = way(1, [(0.01, 0.01), (0.02, 0.01)], nodes=[10, 11], name="甲")
    b = way(2, [(0.02, 0.01), (0.03, 0.012)], nodes=[11, 12], name="乙")
    n = net_of(a, b)
    w = rr.RiverWalker(n, n.snap(0.0125, 0.0101, 50))
    w.run()
    assert w.status == "end"
    assert [s["name"] for s in w.steps] == ["甲", "乙"]
    assert w.coords[0][0] == pytest.approx(0.0125, abs=1e-4) and w.coords[-1] == (0.03, 0.012)


def test_confluence_continues_along_main_from_mid_node():
    trib = way(1, [(0.01, 0.02), (0.015, 0.01)], nodes=[1, 50], kind="stream", name="支")
    main = way(2, [(0.01, 0.01), (0.015, 0.01), (0.02, 0.01)], nodes=[40, 50, 51], name="干")
    n = net_of(trib, main)
    w = rr.RiverWalker(n, n.snap(0.0105, 0.0195, 100))
    w.run()
    assert [s["name"] for s in w.steps] == ["支", "干"]
    assert w.coords[-1] == (0.02, 0.01)
    assert (0.01, 0.01) not in w.coords  # 不会倒走干流上游


def test_bifurcation_prefers_higher_rank_then_same_name():
    a = way(1, [(0.01, 0.01), (0.02, 0.01)], nodes=[1, 2], kind="river", name="主")
    canal = way(2, [(0.02, 0.01), (0.03, 0.03)], nodes=[2, 3], kind="canal", name="渠")
    river = way(3, [(0.02, 0.01), (0.03, 0.02)], nodes=[2, 4], kind="river", name="干")
    n = net_of(a, canal, river)
    w = rr.RiverWalker(n, n.snap(0.011, 0.01, 50))
    w.run()
    assert w.steps[-1]["name"] == "干"


def test_gap_of_few_metres_is_bridged_by_snap():
    a = way(1, [(0.01, 0.01), (0.02, 0.01)], nodes=[1, 2], name="甲")
    b = way(2, [(0.02008, 0.01), (0.03, 0.01)], nodes=[3, 4], name="乙")  # 无共享节点，相距约 9 m
    n = net_of(a, b)
    w = rr.RiverWalker(n, n.snap(0.011, 0.01, 50))
    w.run()
    assert [s["name"] for s in w.steps] == ["甲", "乙"]


def test_loop_guard_and_visited():
    a = way(1, [(0.01, 0.01), (0.02, 0.01)], nodes=[1, 2])
    b = way(2, [(0.02, 0.01), (0.01, 0.01)], nodes=[2, 1])
    n = net_of(a, b)
    w = rr.RiverWalker(n, n.snap(0.011, 0.01, 50))
    w.run()
    assert w.status == "end" and len(w.steps) == 2  # 第二段末端回到起点节点，但 way1 已访问，不再进入


def test_walker_resumes_after_need_cell():
    a = way(1, [(0.24, 0.01), (0.2499, 0.01)], nodes=[1, 2], name="甲")
    b = way(2, [(0.2499, 0.01), (0.26, 0.01)], nodes=[2, 3], name="乙")
    n = rr.RiverNet()
    n.add_ways([a], cell=(0, 0))
    n.loaded.add((-1, 0))
    w = rr.RiverWalker(n, n.snap(0.245, 0.01, 50))
    with pytest.raises(rr.NeedCell) as e:
        w.run()
    assert e.value.cell == (1, 0)
    n.add_ways([b], cell=(1, 0))
    w.run()
    assert [s["name"] for s in w.steps] == ["甲", "乙"] and w.status == "end"


def test_max_km_stops():
    a = way(1, [(0.0, 0.01), (0.2, 0.01)], nodes=[1, 2])
    n = net_of(a)
    w = rr.RiverWalker(n, n.snap(0.001, 0.01, 50), max_km=5)
    w.run()
    assert w.status == "max_km"


def coast(id, pts):
    return {"type": "way", "id": id, "nodes": list(range(len(pts))), "geometry": [{"lon": x, "lat": y} for x, y in pts],
            "tags": {"natural": "coastline"}}


def test_walker_stops_at_the_coast_instead_of_running_past_the_mouth():
    # 河向东流，海岸线是一条南北向的线 x=0.05；河道过了海岸线还有一条沿岸支渠继续往南
    river = way(1, [(0.01, 0.01), (0.049, 0.01)], nodes=[1, 2], name="河")
    canal = way(2, [(0.049, 0.01), (0.052, 0.005), (0.052, 0.0)], nodes=[2, 3, 4], kind="canal", name="沿岸渠")
    n = net_of(river, canal)
    n.add_ways([coast(9, [(0.05, 0.03), (0.05, -0.02)])])
    w = rr.RiverWalker(n, n.snap(0.011, 0.01, 50), coast_m=300)
    w.run()
    assert w.status == "coast" and [s["name"] for s in w.steps] == ["河"]
    assert w.coords[-1][0] > 0.0465  # 走到离海岸约 300 m 处就停


def test_near_coast_needs_loaded_cell_and_measures_distance():
    n = rr.RiverNet()
    with pytest.raises(rr.NeedCell):
        n.near_coast(0.01, 0.01, 100)
    n.loaded.add((0, 0))
    n.add_ways([coast(1, [(0.02, 0.0), (0.02, 0.05)])])
    assert n.near_coast(0.0195, 0.01, 100) and not n.near_coast(0.01, 0.01, 100)


def test_walker_without_coast_check_is_unchanged():
    river = way(1, [(0.01, 0.01), (0.049, 0.01)], nodes=[1, 2], name="河")
    n = net_of(river)
    n.add_ways([coast(9, [(0.05, 0.03), (0.05, -0.02)])])
    w = rr.RiverWalker(n, n.snap(0.011, 0.01, 50))
    w.run()
    assert w.status == "end"
