from app.services.transport_eurostat import parse_cube


def test_jsonstat_sparse_indices_and_zero():
    cube = {"id": ["unit", "geo", "time"], "size": [1, 2, 2],
            "dimension": {"unit": {"category": {"index": {"THS_PAS": 0}}},
                          "geo": {"category": {"index": {"DE": 0, "FR": 1}}},
                          "time": {"category": {"index": {"2020": 0, "2021": 1}}}},
            "value": {"1": 0, "2": 45}}
    assert parse_cube(cube) == [{"geo": "DE", "time": "2021", "value": 0},
                                {"geo": "FR", "time": "2020", "value": 45}]


def test_classified_metrics_use_distinct_eurostat_dimensions():
    from app.services.transport_eurostat import METRICS
    assert METRICS["rail_domestic_passengers"][1]["tra_cov"] == "NAT"
    assert METRICS["rail_international_passengers"][1]["tra_cov"] == "INTL"
    assert METRICS["road_international_freight"][1]["tra_oper"] == "LINTL"
    assert METRICS["electrified_rail_length"][1]["tra_infr"] == "RL_ELC"
