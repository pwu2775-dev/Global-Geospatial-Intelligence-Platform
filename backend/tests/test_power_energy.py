"""能源面板扩展端点测试：EIA 油气煤 + 全球能源结构 + 可再生资源。

上游网络全部用 ``httpx.MockTransport`` mock，不联网；不依赖数据库。
"""

from __future__ import annotations

import httpx
import pytest
from fastapi import FastAPI

from app.api.v1 import power
from app.services.key_store import key_store

# 先抓住真实类，避免被 monkeypatch 后连测试客户端的 ASGI transport 也被换掉
REAL_CLIENT = httpx.AsyncClient


@pytest.fixture(autouse=True)
def _clear_cache():
    power._cache.clear()
    yield
    power._cache.clear()


def _app() -> FastAPI:
    app = FastAPI()
    app.include_router(power.router)
    return app


def _client(app: FastAPI) -> httpx.AsyncClient:
    return REAL_CLIENT(transport=httpx.ASGITransport(app=app), base_url="http://test")


def _install(monkeypatch, handler):
    """把 power 模块里的 httpx 调用换成 MockTransport。"""

    def factory(**kw):
        kw.pop("transport", None)
        return REAL_CLIENT(transport=httpx.MockTransport(handler), **kw)

    monkeypatch.setattr(power.httpx, "AsyncClient", factory)


def _enable_eia(monkeypatch):
    monkeypatch.setattr(key_store, "is_configured", lambda source_id: True)
    monkeypatch.setattr(key_store, "active_value", lambda source_id, field="api_key": "test-key")


def _resp(payload: object, status: int = 200) -> httpx.Response:
    return httpx.Response(status, json=payload, request=httpx.Request("GET", "https://test"))


# ── 1. 未配置密钥时优雅降级 ────────────────────────────────────────────────────

async def test_eia_table_rejects_mixed_duplicate_periods():
    def handler(request):
        return _resp({'response': {'data': [
            {'period': '2026-07', 'value': '432375', 'units': 'MBBL'},
            {'period': '2026-07', 'value': '13948', 'units': 'MBBL/D'},
        ]}})
    async with REAL_CLIENT(transport=httpx.MockTransport(handler)) as client:
        with pytest.raises(ValueError, match='重复报告期'):
            await power._eia_table(client, 'test-only', 'test', {})

async def test_fuels_us_disabled_without_key(monkeypatch):
    monkeypatch.setattr(key_store, "is_configured", lambda source_id: False)
    async with _client(_app()) as client:
        r = await client.get("/power/fuels/us")
    assert r.status_code == 200
    assert r.json()["enabled"] is False
    assert "EIA_API_KEY" in r.json()["note"]


# ── 2. 美国化石能源快照：三项各自解析 + 一项失败不影响其余 ──────────────────────

NG_PAYLOAD = {"response": {"data": [
    {"period": "2026-10-02", "value": "3500", "value-units": "billion cubic feet"},
    {"period": "2026-09-25", "value": "3600", "value-units": "billion cubic feet"},
]}}
COAL_PAYLOAD = {"response": {"data": [
    {"period": "2024", "production": "512540324", "production-units": "short tons"},
    {"period": "2023", "production": "578000000", "production-units": "short tons"},
]}}


async def test_fuels_us_parses_all_three(monkeypatch):
    _enable_eia(monkeypatch)

    def handler(request):
        url = str(request.url)
        if "natural-gas/stor/wkly" in url:
            return _resp(NG_PAYLOAD)
        if "petroleum/crd/crpdn" in url:
            assert request.url.params['facets[series][]'] == 'MCRFPUS1'
            return _resp({"response": {"data": [{"period": "2026-07", "value": "432375",
                                                 "value-units": "MBBL"}]}})
        if "coal/aggregate-production" in url:
            return _resp(COAL_PAYLOAD)
        raise AssertionError(f"未预期 {url}")

    _install(monkeypatch, handler)
    async with _client(_app()) as client:
        body = (await client.get("/power/fuels/us")).json()

    assert body["enabled"] is True
    assert body["natural_gas_storage"]["latest"] == {
        "period": "2026-10-02", "value": 3500.0, "units": "billion cubic feet"}
    assert body["natural_gas_storage"]["series"][1] == {"period": "2026-09-25", "value": 3600.0}
    assert body["crude_production"]["latest"]["value"] == 432375.0
    assert body["crude_production"]["latest"]["units"] == "MBBL"
    assert body["coal_production"]["latest"]["value"] == 512540324.0
    assert body["coal_production"]["latest"]["units"] == "short tons"


async def test_fuels_us_one_failure_does_not_break_others(monkeypatch):
    _enable_eia(monkeypatch)

    def handler(request):
        url = str(request.url)
        if "natural-gas/stor/wkly" in url:
            return _resp(NG_PAYLOAD)
        if "petroleum/crd/crpdn" in url:
            return _resp({"error": "server"}, status=500)
        if "coal/aggregate-production" in url:
            return _resp(COAL_PAYLOAD)
        raise AssertionError(f"未预期 {url}")

    _install(monkeypatch, handler)
    async with _client(_app()) as client:
        r = await client.get("/power/fuels/us")
    body = r.json()

    assert r.status_code == 200
    assert body["natural_gas_storage"]["latest"]["value"] == 3500.0
    assert body["coal_production"]["latest"]["value"] == 512540324.0
    assert "error" in body["crude_production"]


# ── 3. 原油进口来源：汇总 / 降序 / limit / 占比 / 空串 ─────────────────────────

IMPORTS_PAYLOAD = {"response": {"data": [
    # 国家级来源：只有 originType == "CTY" 才计入
    {"period": "2026-07", "originName": "Canada", "quantity": "4000", "originType": "CTY"},
    {"period": "2026-07", "originName": "Mexico", "quantity": "3000", "originType": "CTY"},
    {"period": "2026-06", "originName": "Canada", "quantity": "1000", "originType": "CTY"},
    {"period": "2026-06", "originName": "Saudi Arabia", "quantity": "2000", "originType": "CTY"},
    {"period": "2026-06", "originName": "Brazil", "quantity": "", "originType": "CTY"},
    {"period": "2026-05", "originName": "Russia", "quantity": "99999", "originType": "CTY"},
    # 聚合层级：实测上游把 World / OPEC / "Canada (Region)" 混在同一张表里。
    # 不过滤就会让 Canada 被算两遍、占比之和超过 100%，排行榜随之失去意义。
    {"period": "2026-07", "originName": "World", "quantity": "998877", "originType": "AGG"},
    {"period": "2026-07", "originName": "OPEC", "quantity": "55555", "originType": "AGG"},
    {"period": "2026-07", "originName": "Canada (Region)", "quantity": "44444", "originType": "RGN"},
]}}


def _imports_handler(request):
    assert "crude-oil-imports" in str(request.url)
    return _resp(IMPORTS_PAYLOAD)


async def test_fuels_imports_aggregates_sorts_and_shares(monkeypatch):
    _enable_eia(monkeypatch)
    _install(monkeypatch, _imports_handler)
    async with _client(_app()) as client:
        body = (await client.get("/power/fuels/imports?months=2&limit=12")).json()

    # 只取最近 2 个月 → 2026-05 的 Russia 不应出现
    assert body["range"] == {"start": "2026-06", "end": "2026-07"}
    assert [o["origin"] for o in body["origins"]] == ["Canada", "Mexico", "Saudi Arabia"]
    canada = body["origins"][0]
    assert canada["quantity_kbbl"] == 5000.0      # 4000 + 1000
    assert body["total_kbbl"] == 10000
    assert sum(o["share_pct"] for o in body["origins"]) == pytest.approx(100, abs=0.5)
    # 空字符串数量不计入（既不是 0 也不是来源）
    assert all(o["origin"] != "Brazil" for o in body["origins"])
    # 聚合层级必须排除：否则 Canada 被算两遍，占比之和会超过 100%、总量也会虚高
    assert not ({o["origin"] for o in body["origins"]}
                & {"World", "OPEC", "Canada (Region)"})
    assert body["total_kbbl"] == 10000          # 998877 / 55555 / 44444 都没有混进来


async def test_fuels_imports_limit_applies(monkeypatch):
    _enable_eia(monkeypatch)
    _install(monkeypatch, _imports_handler)
    async with _client(_app()) as client:
        body = (await client.get("/power/fuels/imports?months=2&limit=1")).json()
    assert len(body["origins"]) == 1
    assert body["origins"][0]["origin"] == "Canada"


# ── 4. 国家清单：只保留 3 位大写字母 id ────────────────────────────────────────

async def test_world_countries_filters_aggregates(monkeypatch):
    _enable_eia(monkeypatch)
    facet = {"response": {"facets": [
        {"id": "CHN", "name": "China"},
        {"id": "USA", "name": "United States"},
        {"id": "GBR", "name": "United Kingdom"},
        {"id": "EU27", "name": "European Union (27)"},
        {"id": "OWID_KOS", "name": "Kosovo"},
        {"id": "World", "name": "World"},
        {"id": "cha", "name": "Chad"},
        {"id": "", "name": "Empty"},
    ]}}

    def handler(request):
        assert "international/facet/countryRegionId" in str(request.url)
        return _resp(facet)

    _install(monkeypatch, handler)
    async with _client(_app()) as client:
        body = (await client.get("/power/world/countries")).json()

    assert [c["id"] for c in body["countries"]] == ["CHN", "GBR", "USA"]


# ── 5 & 6. 全球一次能源构成：activity 校验 + 单位不混用 + 口径 note ─────────────

ENERGY_PAYLOAD = {"response": {"data": [
    {"period": "2024", "productId": "4411", "value": "40", "unit": "QBTU"},
    {"period": "2024", "productId": "4413", "value": "20", "unit": "QBTU"},
    {"period": "2024", "productId": "4415", "value": "15", "unit": "QBTU"},
    {"period": "2024", "productId": "4417", "value": "10", "unit": "QBTU"},
    {"period": "2024", "productId": "4418", "value": "15", "unit": "QBTU"},
    {"period": "2023", "productId": "4411", "value": "38", "unit": "QBTU"},
    # productId=44 上游会**同时返回三种单位的同一序列**（实测确有此事）。
    # 只有 MTOE 才是我们标注并展示的那个；TJ 量级大得离谱，取错就会把
    # 中国 2024 消费显示成 1.8 亿而不是 4298。
    {"period": "2024", "productId": "44", "value": "130", "unit": "MTOE"},
    {"period": "2024", "productId": "44", "value": "5443000", "unit": "TJ"},     # 诱饵
    {"period": "2024", "productId": "44", "value": "5.2", "unit": "QBTU"},       # 诱饵
    {"period": "2023", "productId": "44", "value": "125", "unit": "MTOE"},
    {"period": "2023", "productId": "44", "value": "5200000", "unit": "TJ"},     # 诱饵
]}}


def _energy_handler(request):
    assert "international/data" in str(request.url)
    return _resp(ENERGY_PAYLOAD)


async def test_world_energy_rejects_bad_activity(monkeypatch):
    monkeypatch.setattr(key_store, "is_configured", lambda source_id: False)
    async with _client(_app()) as client:
        r = await client.get("/power/world/energy?country=CHN&activity=3")
    assert r.status_code == 400


async def test_world_energy_mix_shares_internal_only(monkeypatch):
    _enable_eia(monkeypatch)
    _install(monkeypatch, _energy_handler)
    async with _client(_app()) as client:
        body = (await client.get("/power/world/energy?country=CHN&activity=1")).json()

    assert body["country"] == "CHN"
    assert body["activity"] == "1"
    assert body["activity_name"] == "生产"
    assert body["year"] == 2024
    assert len(body["mix"]) == 5
    mix_total = sum(m["value"] for m in body["mix"])
    assert mix_total == pytest.approx(100.0)
    assert all(m["unit"] == "quadrillion Btu" for m in body["mix"])
    # share_pct 只在 mix 内部计算，合计 100
    assert sum(m["share_pct"] for m in body["mix"]) == pytest.approx(100, abs=0.5)
    assert next(m for m in body["mix"] if m["fuel"] == "coal")["share_pct"] == 40.0
    # primary_energy 是另一种单位，绝不参与 mix 的占比/相加
    assert body["primary_energy"]["unit"] == "MTOE"
    assert body["primary_energy"]["series"][-1] == {"year": 2024, "value": 130.0}
    # 同一序列上游给了 MTOE / TJ / QBTU 三种单位，只能认 MTOE；
    # 若取到 TJ 诱饵，这里会变成 5443000
    assert [s["value"] for s in body["primary_energy"]["series"]] == [125.0, 130.0]
    assert body["primary_energy"]["series"][-1]["value"] != mix_total


async def test_world_energy_note_states_unit_mismatch(monkeypatch):
    _enable_eia(monkeypatch)
    _install(monkeypatch, _energy_handler)
    async with _client(_app()) as client:
        body = (await client.get("/power/world/energy?country=CHN&activity=2")).json()
    assert "口径不同" in body["note"]


# ── 7. 点位可再生资源：越界 400 / available=False 502 带 errors ─────────────────

async def test_resource_rejects_out_of_range():
    async with _client(_app()) as client:
        assert (await client.get("/power/resource?lat=100&lon=0")).status_code == 400
        assert (await client.get("/power/resource?lat=0&lon=200")).status_code == 400


async def test_resource_unavailable_is_502_with_errors(monkeypatch):
    async def fake_resource(lat, lon):
        return {"lat": lat, "lon": lon, "power": None, "solar_atlas": None,
                "errors": {"power": "NASA down", "solar_atlas": "Solargis down"},
                "available": False, "attribution": "x"}

    monkeypatch.setattr(power.renewable_resource, "resource", fake_resource)
    async with _client(_app()) as client:
        r = await client.get("/power/resource?lat=22.3&lon=113.9")
    assert r.status_code == 502
    body = r.json()
    assert body["available"] is False
    assert set(body["errors"]) == {"power", "solar_atlas"}


async def test_resource_available_returns_payload(monkeypatch):
    async def fake_resource(lat, lon):
        return {"lat": lat, "lon": lon, "power": {"annual": {}}, "solar_atlas": {"annual": {}},
                "errors": {}, "available": True, "attribution": "x"}

    monkeypatch.setattr(power.renewable_resource, "resource", fake_resource)
    async with _client(_app()) as client:
        r = await client.get("/power/resource?lat=22.3&lon=113.9")
    assert r.status_code == 200
    assert r.json()["available"] is True


# ── 8. World Bank 能源指标：未知 indicator 400 / 正常解析 ──────────────────────

async def test_world_wb_rejects_unknown_indicator():
    async with _client(_app()) as client:
        r = await client.get("/power/world/wb?countries=CHN&indicator=NOT.A.REAL.ONE")
    assert r.status_code == 400


async def test_world_wb_parses_values(monkeypatch):
    payload = [
        {"page": 1, "pages": 1, "per_page": 200, "total": 3},
        [
            {"country": {"value": "China"}, "countryiso3code": "CHN",
             "date": "2023", "value": 28.5},
            {"country": {"value": "United States"}, "countryiso3code": "USA",
             "date": "2023", "value": 22.0},
            {"country": {"value": "India"}, "countryiso3code": "IND",
             "date": "2023", "value": None},
        ],
    ]

    def handler(request):
        assert "worldbank.org" in str(request.url)
        return _resp(payload)

    _install(monkeypatch, handler)
    async with _client(_app()) as client:
        body = (await client.get(
            "/power/world/wb?countries=CHN;USA;IND&indicator=EG.ELC.RNEW.ZS")).json()

    assert body["indicator"]["id"] == "EG.ELC.RNEW.ZS"
    assert body["attribution"] == "World Bank"
    codes = {v["iso"] for v in body["values"]}
    assert codes == {"CHN", "USA"}                 # IND 的 None 被跳过
    assert all(v["unit"] == "%" for v in body["values"])
    assert next(v for v in body["values"] if v["iso"] == "CHN")["year"] == "2023"


# ── OWID 端点（包服务）────────────────────────────────────────────────────────

def _owid_item(iso: str, country: str, year: int, primary: float | None):
    return {"country": country, "iso": iso, "year": year, "is_country": True,
            "population": None, "gdp": None, "primary_energy": primary,
            "electricity_generation": None, "electricity_demand": None,
            "energy_per_capita": None, "energy_per_gdp": None,
            "carbon_intensity_elec": None, "mix": {}}


async def test_owid_endpoints_happy_path(monkeypatch):
    items = [_owid_item("CHN", "China", 2024, 100.0),
             _owid_item("USA", "United States", 2023, 50.0)]

    async def fake_load():
        return items, {"rows": 2, "source": "local"}

    monkeypatch.setattr(power.owid_energy, "load", fake_load)
    async with _client(_app()) as client:
        countries = (await client.get("/power/world/owid/countries")).json()
        series = (await client.get("/power/world/owid/series?iso=CHN")).json()
        missing = (await client.get("/power/world/owid/series?iso=ZZZ")).json()
        compare = (await client.get("/power/world/owid/compare?isos=CHN,USA&year=2024")).json()

    assert countries["meta"]["rows"] == 2
    assert countries["countries"][0]["iso"] == "CHN"
    assert series["found"] is True and series["meta"]["source"] == "local"
    assert missing["found"] is False
    assert compare["values"][0]["value"] == 100.0
    assert compare["found"] is True


async def test_owid_compare_unknown_metric_is_400(monkeypatch):
    async def fake_load():
        return [_owid_item("CHN", "China", 2024, 100.0)], {"rows": 1}

    monkeypatch.setattr(power.owid_energy, "load", fake_load)
    async with _client(_app()) as client:
        r = await client.get("/power/world/owid/compare?isos=CHN&year=2024&metric=bogus")
    assert r.status_code == 400


async def test_owid_service_failure_is_502(monkeypatch):
    async def boom():
        raise RuntimeError("OWID down")

    monkeypatch.setattr(power.owid_energy, "load", boom)
    async with _client(_app()) as client:
        r = await client.get("/power/world/owid/series?iso=CHN")
    assert r.status_code == 502
