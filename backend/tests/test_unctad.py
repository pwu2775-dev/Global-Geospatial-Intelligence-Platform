"""UNCTAD 服务测试。

全部使用**合成 Facts payload**，不联网。重点钉住：Facts 行 → 按实体分组的季度序列
且缺失保留 None 不补 0；季度轴按 Order 排序；缓存键与失败抛异常；LSCI/PLSCI 的
实体、过滤与返回结构。
"""

from __future__ import annotations

import httpx
import pytest

from app.services import unctad as un


@pytest.fixture(autouse=True)
def _clear():
    un.reset_cache()
    yield
    un.reset_cache()


# ── 合成 Facts / Quarters payload ──────────────────────────────────────


def _row(entity: str, code: str, label: str | None, quarter: str, value: object) -> dict:
    ent = {"Code": code}
    if label is not None:
        ent["Label"] = label
    return {entity: ent, "Quarter": {"Code": quarter}, "M6047": {"Value": value}}


def _lsci_payload() -> dict:
    return {
        "value": [
            _row("Economy", "008", "Albania", "2006Q01", 5.0),
            _row("Economy", "008", "Albania", "2006Q02", None),
            _row("Economy", "008", "Albania", "2006Q03", 7.5),
            _row("Economy", "024", "Angola", "2006Q01", 3.0),
        ]
    }


def _lsci_single_payload() -> dict:
    """模拟服务端 ``$filter`` 后只返回单个经济体。"""
    return {"value": _lsci_payload()["value"][:3]}


def _quarters_payload() -> dict:
    # 故意打乱顺序，Order 决定时间轴顺序
    return {
        "value": [
            {"Code": "2006Q03", "Order": 3},
            {"Code": "2006Q01", "Order": 1},
            {"Code": "2006Q04", "Order": 4},
            {"Code": "2006Q02", "Order": 2},
        ]
    }


# ── parse_facts ────────────────────────────────────────────────────────


def test_parse_facts_groups_by_entity_and_keeps_none():
    groups = un.parse_facts(_lsci_payload(), "Economy")
    assert set(groups) == {"008", "024"}
    assert groups["008"]["label"] == "Albania"
    assert groups["008"]["points"] == {"2006Q01": 5.0, "2006Q02": None, "2006Q03": 7.5}
    assert groups["024"]["points"] == {"2006Q01": 3.0}


def test_parse_facts_missing_measure_is_none_not_zero():
    payload = {"value": [{"Economy": {"Code": "008"}, "Quarter": {"Code": "2006Q01"}}]}
    groups = un.parse_facts(payload, "Economy")
    assert groups["008"]["points"]["2006Q01"] is None
    assert groups["008"]["label"] is None


def test_parse_facts_rejects_payload_without_value_list():
    with pytest.raises(ValueError):
        un.parse_facts({"value": "nope"}, "Economy")


# ── _quarter_axis ──────────────────────────────────────────────────────


def test_quarter_axis_sorted_by_order_not_input_order():
    assert un._quarter_axis(_quarters_payload()) == [
        "2006Q01", "2006Q02", "2006Q03", "2006Q04"]


def test_quarter_axis_rejects_missing_value():
    with pytest.raises(ValueError):
        un._quarter_axis({"foo": 1})


# ── fetch：缓存 + 失败抛异常 ───────────────────────────────────────────


async def test_fetch_caches_by_report_version_and_filters(monkeypatch):
    calls = {"n": 0}

    async def fake_get(report, version, body):
        calls["n"] += 1
        return _lsci_payload()

    monkeypatch.setattr(un, "_get", fake_get)
    first = await un.fetch("US.LSCI", "cur", {"$select": "A", "culture": "en"})
    second = await un.fetch("US.LSCI", "cur", {"culture": "en", "$select": "A"})  # 顺序无关
    assert calls["n"] == 1
    assert first is second

    await un.fetch("US.LSCI", "cur", {"culture": "en"})  # 不同过滤 → 重新请求
    assert calls["n"] == 2

    await un.fetch("US.LSCI", "10013", {"culture": "en"})  # 不同版本 → 重新请求
    assert calls["n"] == 3


async def test_fetch_failure_raises_runtime_error(monkeypatch):
    real = httpx.AsyncClient
    transport = httpx.MockTransport(
        lambda request: (_ for _ in ()).throw(httpx.ConnectError("down")))
    monkeypatch.setattr(un.httpx, "AsyncClient", lambda **kw: real(transport=transport, **kw))
    with pytest.raises(RuntimeError):
        await un.fetch("US.LSCI", "cur", {"culture": "en"})


# ── fetch_lsci ─────────────────────────────────────────────────────────


async def test_fetch_lsci_country_filter_and_alignment(monkeypatch):
    captured: dict = {}

    async def fake_fetch(report, version, filters):
        captured["report"] = report
        captured["version"] = version
        captured["filters"] = filters
        return _lsci_single_payload()

    async def fake_axis(report, version):
        return ["2006Q01", "2006Q02", "2006Q03", "2006Q04"]

    monkeypatch.setattr(un, "fetch", fake_fetch)
    monkeypatch.setattr(un, "_get_quarter_axis", fake_axis)

    out = await un.fetch_lsci(country="008")
    assert captured["report"] == "US.LSCI"
    assert captured["filters"]["$filter"] == "Economy/Code eq '008'"
    assert captured["filters"]["culture"] == "en"
    assert "Economy/Code" in captured["filters"]["$select"]

    assert out["dataset"] == "US.LSCI"
    assert out["entity"] == "Economy"
    assert out["code"] == "008"
    assert len(out["series"]) == 1
    series = out["series"][0]
    assert series["code"] == "008" and series["label"] == "Albania"
    assert series["time"] == ["2006Q01", "2006Q02", "2006Q03", "2006Q04"]
    assert series["values"] == [5.0, None, 7.5, None]  # 缺失季度保留 None
    assert out["attribution"] == un.ATTRIBUTION
    assert "非实时" in out["note"]


async def test_fetch_lsci_without_country_returns_all_entities_without_summing(monkeypatch):
    captured: dict = {}

    async def fake_fetch(report, version, filters):
        captured["filters"] = filters
        return _lsci_payload()

    async def fake_axis(report, version):
        return ["2006Q01", "2006Q02", "2006Q03", "2006Q04"]

    monkeypatch.setattr(un, "fetch", fake_fetch)
    monkeypatch.setattr(un, "_get_quarter_axis", fake_axis)

    out = await un.fetch_lsci()
    assert "$filter" not in captured["filters"]  # 不按实体过滤
    assert out["code"] is None
    assert [s["code"] for s in out["series"]] == ["008", "024"]  # 按实体分组，不求和
    albania = out["series"][0]
    angola = out["series"][1]
    assert albania["values"] == [5.0, None, 7.5, None]
    assert angola["values"] == [3.0, None, None, None]


# ── fetch_plsci ────────────────────────────────────────────────────────


async def test_fetch_plsci_uses_port_entity_and_filter(monkeypatch):
    captured: dict = {}

    async def fake_fetch(report, version, filters):
        captured["report"] = report
        captured["filters"] = filters
        return {"value": [_row("Port", "AEAJM", "United Arab Emirates, Ajman", "2006Q01", 23.1)]}

    async def fake_axis(report, version):
        return ["2006Q01", "2006Q02"]

    monkeypatch.setattr(un, "fetch", fake_fetch)
    monkeypatch.setattr(un, "_get_quarter_axis", fake_axis)

    out = await un.fetch_plsci(port="AEAJM")
    assert captured["report"] == "US.PLSCI"
    assert captured["filters"]["$filter"] == "Port/Code eq 'AEAJM'"
    assert captured["filters"]["$select"].startswith("Port/Code")
    assert out["entity"] == "Port"
    assert out["series"][0]["code"] == "AEAJM"
    assert out["series"][0]["values"] == [23.1, None]
    assert "港口" in out["note"]
