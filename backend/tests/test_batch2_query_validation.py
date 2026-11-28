"""第二批 F 组回归：查询参数格式白名单（审查报告 2.27 第二条 / F 组，只读注入面）。

钉住：unctad 的 OData $filter、eurostat 的 rep_mar/geo、power World Bank 请求路径
拼接，只接受合法格式；带单引号 / 路径字符的输入返回 400/ValueError，不发上游。
"""

from __future__ import annotations

import httpx
import pytest
from fastapi import HTTPException

from app.services import unctad
from app.services import eurostat


# ── unctad：OData $filter 实体码白名单 ───────────────────────────────────────


async def test_unctad_lsci_rejects_quote_injection():
    with pytest.raises(ValueError):
        await unctad.fetch_lsci(country="x' or '1'eq'1")


async def test_unctad_plsci_rejects_quote_and_non_alpha():
    with pytest.raises(ValueError):
        await unctad.fetch_plsci(port="AEAJM'")
    with pytest.raises(ValueError):
        await unctad.fetch_plsci(port="AEAJ")      # 4 位不足
    with pytest.raises(ValueError):
        await unctad.fetch_plsci(port="AEAJM0")    # 含数字


async def test_unctad_valid_codes_pass_validation(monkeypatch):
    """合法码走通校验层（$filter 里是干净的码），不触网（fetch 已 mock）。"""
    captured: dict = {}

    async def fake_fetch(report, version=unctad.DEFAULT_VERSION, filters=None):
        captured["$filter"] = (filters or {}).get("$filter")
        return {"value": [{"Economy": {"Code": "008", "Label": "Albania"},
                           "Quarters": {"Code": "2023Q1"}, "Measure": {"Value": 55.0}}]}

    async def fake_axis(report, version):
        return ["2023Q1"]
    monkeypatch.setattr(unctad, "fetch", fake_fetch)
    monkeypatch.setattr(unctad, "_get_quarter_axis", fake_axis)
    out = await unctad.fetch_lsci(country="008")
    assert captured["$filter"] == "Economy/Code eq '008'"
    assert out["series"][0]["code"] == "008"


async def test_unctad_transport_statistics_keeps_existing_validation():
    """transport_statistics 原有的 M49 校验不受影响。"""
    with pytest.raises(ValueError):
        await unctad.transport_statistics("abc")


# ── eurostat：rep_mar / geo 白名单 ───────────────────────────────────────────


async def test_eurostat_maritime_goods_rejects_bad_code(monkeypatch):
    async def fail(*a, **k):
        raise AssertionError("非法代码不应触达上游")
    monkeypatch.setattr(eurostat, "fetch", fail)
    with pytest.raises(ValueError):
        await eurostat.maritime_goods(country="DE' or '1'='1")


_MIN_JSONSTAT = {"id": ["time"], "size": [1], "dimension": {"time": {"category": {"index": {}, "label": {}}}},
                 "value": [None]}


async def test_eurostat_maritime_goods_allows_valid_codes(monkeypatch):
    captured: dict = {}

    async def fake_fetch(code, filters=None):
        captured.update(filters or {})
        return dict(_MIN_JSONSTAT)
    monkeypatch.setattr(eurostat, "fetch", fake_fetch)
    await eurostat.maritime_goods(country="DE")      # 国家码
    assert captured["rep_mar"] == "DE"
    await eurostat.maritime_goods(country="EU27_2020")  # 聚合码（含下划线/数字）
    assert captured["rep_mar"] == "EU27_2020"


async def test_eurostat_aviation_movements_rejects_bad_geo():
    with pytest.raises(ValueError):
        await eurostat.aviation_movements(country="DE; DROP TABLE x")


# ── power /world/wb：countries 片段 ISO3 白名单 ──────────────────────────────


async def test_world_bank_energy_rejects_path_rewriting_countries():
    from app.api.v1 import power as P
    with pytest.raises(HTTPException) as ei:
        await P.world_bank_energy(countries="CHN/../../x?apikey=1", indicator="EG.ELC.RNEW.ZS")
    assert ei.value.status_code == 400


async def test_world_bank_energy_rejects_lowercase_and_short_codes():
    from app.api.v1 import power as P
    with pytest.raises(HTTPException):
        await P.world_bank_energy(countries="china", indicator="EG.ELC.RNEW.ZS")
    with pytest.raises(HTTPException):
        await P.world_bank_energy(countries="CN", indicator="EG.ELC.RNEW.ZS")
