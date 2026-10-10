"""Eurostat 服务测试。

全部使用**合成 JSON-stat payload**，不联网。重点钉住三件事：
稀疏 value dict（含缺失下标）→ 时序且缺失保留 None 不补 0；维度过滤与缓存生效；
海运/航空的参数校验与返回结构。
"""

from __future__ import annotations

import httpx
import pytest

from app.services import eurostat as es


@pytest.fixture(autouse=True)
def _clear():
    es.reset_cache()
    yield
    es.reset_cache()


# ── 合成 JSON-stat payload ─────────────────────────────────────────────


def _cat(index: dict[str, int], labels: dict[str, str] | None = None) -> dict:
    return {"category": {"index": dict(index),
                         "label": dict(labels) if labels else {k: k for k in index}}}


def _mar_payload(value: dict | list | None, time=("2000", "2001", "2002", "2003", "2004")) -> dict:
    """单序列：只沿 time 变化（其余维度 size=1）。"""
    return {
        "id": ["freq", "direct", "unit", "rep_mar", "time"],
        "size": [1, 1, 1, 1, len(time)],
        "dimension": {
            "freq": _cat({"A": 0}, {"A": "Annual"}),
            "direct": _cat({"TOTAL": 0}, {"TOTAL": "Total"}),
            "unit": _cat({"THS_T": 0}, {"THS_T": "Thousand tonnes"}),
            "rep_mar": _cat({"DE": 0}, {"DE": "Germany"}),
            "time": _cat({t: i for i, t in enumerate(time)}, {t: t for t in time}),
        },
        "value": value if value is not None else {},
    }


def _two_rep_payload() -> dict:
    """rep_mar 两值 × time 两值：同一时点两条序列应相加。"""
    return {
        "id": ["freq", "direct", "unit", "rep_mar", "time"],
        "size": [1, 1, 1, 2, 2],
        "dimension": {
            "freq": _cat({"A": 0}, {"A": "Annual"}),
            "direct": _cat({"TOTAL": 0}, {"TOTAL": "Total"}),
            "unit": _cat({"THS_T": 0}, {"THS_T": "Thousand tonnes"}),
            "rep_mar": _cat({"DE": 0, "FR": 1}, {"DE": "Germany", "FR": "France"}),
            "time": _cat({"2000": 0, "2001": 1}, {"2000": "2000", "2001": "2001"}),
        },
        # 线性下标：DE/2000=0, DE/2001=1, FR/2000=2, FR/2001=3
        "value": {"0": 10.0, "1": 20.0, "2": 5.0, "3": 7.0},
    }


def _av_payload(value: dict, *, tra_meas: str = "PAS_CRD", unit: str = "PAS",
                time=("2019", "2020", "2021")) -> dict:
    """航空单序列（等价于已加 geo/freq/tra_meas/unit/tra_cov/schedule 过滤）。"""
    return {
        "id": ["freq", "unit", "tra_meas", "tra_cov", "schedule", "geo", "time"],
        "size": [1, 1, 1, 1, 1, 1, len(time)],
        "dimension": {
            "freq": _cat({"A": 0}, {"A": "Annual"}),
            "unit": _cat({unit: 0}, {unit: "Passengers" if unit == "PAS" else "Tonnes"}),
            "tra_meas": _cat({tra_meas: 0}, {tra_meas: "Passengers carried"}),
            "tra_cov": _cat({"TOTAL": 0}, {"TOTAL": "Total"}),
            "schedule": _cat({"TOTAL": 0}, {"TOTAL": "Total"}),
            "geo": _cat({"DE": 0}, {"DE": "Germany"}),
            "time": _cat({t: i for i, t in enumerate(time)}, {t: t for t in time}),
        },
        "value": value,
    }


# ── parse_jsonstat ─────────────────────────────────────────────────────


def test_parse_time_axis_is_from_category_index_and_values_follow_linear_index():
    payload = _mar_payload({str(i): float(100 + i) for i in range(5)})
    out = es.parse_jsonstat(payload)
    assert out["id"] == ["freq", "direct", "unit", "rep_mar", "time"]
    assert out["time"] == ["2000", "2001", "2002", "2003", "2004"]
    assert out["values"] == [100.0, 101.0, 102.0, 103.0, 104.0]


def test_parse_time_axis_is_ordered_by_position_not_dict_order():
    payload = _mar_payload({str(i): float(100 + i) for i in range(5)})
    # 打乱 index 的插入顺序：位置仍决定时间轴顺序
    idx = payload["dimension"]["time"]["category"]["index"]
    payload["dimension"]["time"]["category"]["index"] = dict(reversed(list(idx.items())))
    out = es.parse_jsonstat(payload)
    assert out["time"] == ["2000", "2001", "2002", "2003", "2004"]


def test_missing_indices_become_none_and_are_not_zero_filled():
    # 下标 1、3、4 缺失
    payload = _mar_payload({"0": 213318.0, "2": 242535.0})
    out = es.parse_jsonstat(payload)
    assert len(out["values"]) == 5
    assert out["values"][0] == 213318.0
    assert out["values"][1] is None
    assert out["values"][2] == 242535.0
    assert out["values"][3] is None and out["values"][4] is None


def test_dense_list_value_with_null_gaps_keeps_none():
    payload = _mar_payload([100.0, None, 300.0], time=("2000", "2001", "2002"))
    out = es.parse_jsonstat(payload)
    assert out["values"] == [100.0, None, 300.0]


def test_parse_extracts_unit_and_dimension_labels():
    out = es.parse_jsonstat(_mar_payload({"0": 1.0}))
    assert out["unit"] == "THS_T"
    assert out["unit_label"] == "Thousand tonnes"
    assert out["labels"]["rep_mar"] == "Germany"
    assert out["labels"]["direct"] == "Total"


def test_parse_sums_multiple_series_at_the_same_time_point():
    out = es.parse_jsonstat(_two_rep_payload())
    assert out["time"] == ["2000", "2001"]
    assert out["values"] == [15.0, 27.0]


def test_parse_rejects_payload_without_time_dimension():
    with pytest.raises(ValueError):
        es.parse_jsonstat({"id": ["geo"], "size": [1], "dimension": {"geo": _cat({"DE": 0})}})


# ── fetch：缓存 + 失败抛异常 ───────────────────────────────────────────


async def test_fetch_caches_by_code_and_filters(monkeypatch):
    calls = {"n": 0}

    async def fake_get(code, filters):
        calls["n"] += 1
        return _mar_payload({"0": 1.0})

    monkeypatch.setattr(es, "_get", fake_get)
    first = await es.fetch("mar_go_aa", {"direct": "TOTAL", "rep_mar": "DE"})
    second = await es.fetch("mar_go_aa", {"rep_mar": "DE", "direct": "TOTAL"})  # 顺序无关
    assert calls["n"] == 1
    assert first is second

    await es.fetch("mar_go_aa", {"direct": "TOTAL"})  # 不同过滤 → 重新请求
    assert calls["n"] == 2


async def test_fetch_failure_raises_runtime_error(monkeypatch):
    real = httpx.AsyncClient
    transport = httpx.MockTransport(
        lambda request: (_ for _ in ()).throw(httpx.ConnectError("down")))
    monkeypatch.setattr(es.httpx, "AsyncClient", lambda **kw: real(transport=transport, **kw))
    with pytest.raises(RuntimeError):
        await es.fetch("mar_go_aa", {"direct": "TOTAL"})


# ── maritime_goods ─────────────────────────────────────────────────────


async def test_maritime_goods_rejects_unknown_direction():
    with pytest.raises(ValueError):
        await es.maritime_goods(country="DE", series="SIDEWAYS")


async def test_maritime_goods_filters_and_structure(monkeypatch):
    captured: dict = {}

    async def fake_fetch(code, filters):
        captured["code"] = code
        captured["filters"] = filters
        return _mar_payload({str(i): float(100 + i) for i in range(5)})

    monkeypatch.setattr(es, "fetch", fake_fetch)
    out = await es.maritime_goods(country="DE", series="total")  # 小写应被归一化
    assert captured["code"] == "mar_go_aa"
    assert captured["filters"] == {"direct": "TOTAL", "rep_mar": "DE"}
    assert out["series"] == "TOTAL"
    assert out["country"] == "DE"
    assert out["unit"] == "THS_T" and out["unit_label"] == "千吨"
    assert out["time"][0] == "2000" and out["values"][0] == 100.0
    assert out["attribution"] == es.ATTRIBUTION
    assert "滞后" in out["note"] and "非实时" in out["note"]


async def test_maritime_goods_without_country_only_filters_direction(monkeypatch):
    captured: dict = {}

    async def fake_fetch(code, filters):
        captured["filters"] = filters
        return _two_rep_payload()

    monkeypatch.setattr(es, "fetch", fake_fetch)
    out = await es.maritime_goods()
    assert captured["filters"] == {"direct": "TOTAL"}
    assert out["country"] is None
    assert out["values"] == [15.0, 27.0]


# ── aviation_movements ─────────────────────────────────────────────────


async def test_aviation_requires_country():
    with pytest.raises(ValueError):
        await es.aviation_movements(country=None)


async def test_aviation_rejects_unknown_kind():
    with pytest.raises(ValueError):
        await es.aviation_movements(country="DE", kind="helicopters")


@pytest.mark.parametrize(("kind", "code", "tra_meas", "unit"), [
    ("passengers", "avia_paoc", "PAS_CRD", "PAS"),
    ("freight", "avia_gooc", "FRM_BRD", "T"),
])
async def test_aviation_kind_selects_dataset_and_narrows_filters(monkeypatch, kind, code, tra_meas, unit):
    captured: dict = {}

    async def fake_fetch(dataset, filters):
        captured["code"] = dataset
        captured["filters"] = filters
        return _av_payload({"0": 1.0, "1": None, "2": 3.0}, tra_meas=tra_meas, unit=unit)

    monkeypatch.setattr(es, "fetch", fake_fetch)
    out = await es.aviation_movements(country="DE", kind=kind)
    assert captured["code"] == code
    assert captured["filters"]["geo"] == "DE"
    assert captured["filters"]["tra_meas"] == tra_meas
    assert captured["filters"]["unit"] == unit
    # 该年 null 保留为 None，不补 0
    assert out["values"] == [1.0, None, 3.0]
    assert out["unit"] == unit
    assert "非实时" in out["note"]
