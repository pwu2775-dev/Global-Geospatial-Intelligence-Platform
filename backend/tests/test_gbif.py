"""GBIF 生物多样性服务测试。

全部合成数据 + monkeypatch，**不联网**。专项钉住：缺失字段 → None（不写 0）、
count=-1 原样返回、limit 收敛到 300、radius 转 geometry WKT、缓存与失败抛异常。
"""

from __future__ import annotations

import httpx
import pytest

from app.services import gbif as svc

OCC_PAYLOAD = {
    "offset": 0,
    "limit": 2,
    "endOfRecords": False,
    "count": -1,  # GBIF 对超大数据集不做精确计数
    "results": [
        {
            "key": 1,
            "scientificName": "Canis lupus",
            "taxonRank": "SPECIES",
            "kingdom": "Animalia",
            "phylum": "Chordata",
            "class": "Mammalia",
            "order": "Carnivora",
            "family": "Canidae",
            "genus": "Canis",
            "decimalLatitude": 0.0,        # 0 是合法坐标，必须保留
            "decimalLongitude": 0.0,
            "country": "CN",
            "eventDate": "2020-01-01",
            "basisOfRecord": "HUMAN_OBSERVATION",
            "occurrenceStatus": "PRESENT",
            "taxonKey": 244,
        },
        {"key": 2, "scientificName": "Panthera tigris", "taxonRank": "SPECIES"},  # 其余缺失 → None
        "garbage",  # 非 dict 条目必须丢弃
    ],
}

MATCH_FULL = {
    "usageKey": 5219173,
    "scientificName": "Canis lupus Linnaeus, 1758",
    "canonicalName": "Canis lupus",
    "rank": "SPECIES",
    "status": "ACCEPTED",
    "confidence": 99,
    "matchType": "EXACT",
    "kingdom": "Animalia",
    "phylum": "Chordata",
    "class": "Mammalia",
    "order": "Carnivora",
    "family": "Canidae",
    "genus": "Canis",
    "species": "Canis lupus",
}

MATCH_NONE = {"confidence": 100, "matchType": "NONE", "synonym": False}


@pytest.fixture(autouse=True)
def _clear():
    svc.reset_cache()
    yield
    svc.reset_cache()


_REAL = httpx.AsyncClient


def _install(monkeypatch, handler):
    def factory(**kw):
        return _REAL(transport=httpx.MockTransport(handler), **kw)

    monkeypatch.setattr(svc.httpx, "AsyncClient", factory)


def _search_handler(captured: dict, payload: dict = OCC_PAYLOAD):
    def handle(request: httpx.Request) -> httpx.Response:
        captured["url"] = str(request.url)
        captured["params"] = dict(request.url.params)
        return httpx.Response(200, json=payload)

    return handle


# ── parse_search ────────────────────────────────────────────────────────────

def test_parse_search_maps_fields_and_keeps_zero_coords():
    out = svc.parse_search(OCC_PAYLOAD)
    assert out["count"] == -1                      # 不硬改成 0
    assert out["endOfRecords"] is False
    assert out["offset"] == 0 and out["limit"] == 2
    assert len(out["results"]) == 2                # 非 dict 条目被丢弃
    first = out["results"][0]
    assert first["rank"] == "SPECIES"              # taxonRank → rank
    assert first["lat"] == 0.0 and first["lon"] == 0.0   # 0 保留
    assert first["country"] == "CN"
    assert first["eventDate"] == "2020-01-01"
    assert "taxonKey" not in first                 # 清洗后不带 taxonKey


def test_parse_search_missing_fields_are_none():
    rec = svc.parse_search(OCC_PAYLOAD)["results"][1]
    for field in ("kingdom", "phylum", "class", "order", "family", "genus",
                  "lat", "lon", "country", "eventDate", "basisOfRecord", "occurrenceStatus"):
        assert rec[field] is None
    assert rec["scientificName"] == "Panthera tigris"


def test_parse_search_empty_payload():
    out = svc.parse_search({})
    assert out["results"] == []
    assert out["count"] is None


def test_parse_search_non_numeric_coord_is_none():
    out = svc.parse_search({"results": [{"key": 1, "decimalLatitude": "N/A",
                                         "decimalLongitude": ""}]})
    assert out["results"][0]["lat"] is None
    assert out["results"][0]["lon"] is None


# ── parse_species_match ─────────────────────────────────────────────────────

def test_parse_species_match_full():
    out = svc.parse_species_match(MATCH_FULL)
    assert out["name"] == "Canis lupus Linnaeus, 1758"
    assert out["taxonKey"] == 5219173              # usageKey → taxonKey
    assert out["confidence"] == 99
    assert out["matchType"] == "EXACT"
    assert out["kingdom"] == "Animalia"
    assert out["species"] == "Canis lupus"


def test_parse_species_match_none():
    out = svc.parse_species_match(MATCH_NONE)
    assert out["matchType"] == "NONE"
    assert out["taxonKey"] is None
    assert out["rank"] is None
    assert out["kingdom"] is None


# ── search ──────────────────────────────────────────────────────────────────

async def test_search_builds_params_and_caches(monkeypatch):
    captured: dict = {}
    calls = {"n": 0}

    def handle(request):
        calls["n"] += 1
        return _search_handler(captured)(request)

    _install(monkeypatch, handle)
    out = await svc.search(q="wolf", taxon_key=244, country="CN", limit=2)
    assert captured["params"]["q"] == "wolf"
    assert captured["params"]["taxonKey"] == "244"
    assert captured["params"]["country"] == "CN"
    assert captured["params"]["hasCoordinate"] == "true"
    assert out["count"] == -1
    assert out["attribution"] == svc.ATTRIBUTION
    assert "偏差" in out["note"]
    # 第二次同样参数 → 命中缓存
    await svc.search(q="wolf", taxon_key=244, country="CN", limit=2)
    assert calls["n"] == 1


async def test_search_limit_capped_to_300(monkeypatch):
    captured: dict = {}
    _install(monkeypatch, _search_handler(captured))
    out = await svc.search(limit=5000)
    assert captured["params"]["limit"] == "300"
    assert out["limit"] == 300


async def test_search_point_uses_decimal_lat_lon(monkeypatch):
    captured: dict = {}
    _install(monkeypatch, _search_handler(captured))
    await svc.search(lat=38.9, lon=-77.0, has_coordinate=True)
    assert captured["params"]["decimalLatitude"] == "38.9"
    assert captured["params"]["decimalLongitude"] == "-77.0"
    assert "geometry" not in captured["params"]


async def test_search_radius_uses_geometry_wkt(monkeypatch):
    captured: dict = {}
    _install(monkeypatch, _search_handler(captured))
    await svc.search(lat=38.9, lon=-77.0, radius_km=10)
    assert captured["params"]["geometry"].startswith("POLYGON((")
    assert "decimalLatitude" not in captured["params"]


async def test_search_radius_without_point_raises():
    with pytest.raises(ValueError):
        await svc.search(radius_km=10)


async def test_search_failure_raises(monkeypatch):
    def boom(_request):
        raise httpx.ConnectError("down")

    _install(monkeypatch, boom)
    with pytest.raises(httpx.HTTPError):
        await svc.search(q="wolf")


async def test_search_no_coordinate_omits_flag(monkeypatch):
    captured: dict = {}
    _install(monkeypatch, _search_handler(captured))
    await svc.search(q="wolf", has_coordinate=False)
    assert "hasCoordinate" not in captured["params"]


# ── species_match ───────────────────────────────────────────────────────────

async def test_species_match_and_cache(monkeypatch):
    calls = {"n": 0}

    def handle(request):
        calls["n"] += 1
        assert dict(request.url.params)["name"] == "Canis lupus"
        return httpx.Response(200, json=MATCH_FULL)

    _install(monkeypatch, handle)
    out = await svc.species_match("Canis lupus")
    assert out["query"] == "Canis lupus"
    assert out["taxonKey"] == 5219173
    await svc.species_match("Canis lupus")
    assert calls["n"] == 1


async def test_species_match_failure_raises(monkeypatch):
    def boom(_request):
        raise httpx.ConnectError("down")

    _install(monkeypatch, boom)
    with pytest.raises(httpx.HTTPError):
        await svc.species_match("Canis lupus")


# ── 分类：suggest / detail / children / vernacular ───────────────────────────

SUGGEST_PAYLOAD = [
    {
        "key": 5219416,
        "canonicalName": "Panthera tigris",
        "scientificName": "Panthera tigris (Linnaeus, 1758)",
        "rank": "SPECIES",
        "status": "ACCEPTED",
        "kingdom": "Animalia",
        "phylum": "Chordata",
        "class": "Mammalia",
        "order": "Carnivora",
        "family": "Felidae",
        "genus": "Panthera",
        "species": "Panthera tigris",
        "higherClassificationMap": {"1": "Animalia", "44": "Chordata"},
    },
    {"key": 2435194, "canonicalName": "Panthera", "rank": "GENUS", "kingdom": "Animalia"},
    "garbage",
]

DETAIL_PAYLOAD = {
    "key": 5219173,
    "scientificName": "Canis lupus Linnaeus, 1758",
    "canonicalName": "Canis lupus",
    "rank": "SPECIES",
    "taxonomicStatus": "ACCEPTED",
    "kingdom": "Animalia",
    "class": "Mammalia",
    "order": "Carnivora",
    "family": "Canidae",
    "genus": "Canis",
    "species": "Canis lupus",
    "parentKey": 5219142,
    "authorship": "Linnaeus, 1758",
    "publishedIn": "Syst. Nat.",
    "numDescendants": 37,
    "vernacularName": "gray wolf",
    "higherClassificationMap": {"1": "Animalia", "44": "Chordata", "359": "Mammalia"},
}

CHILDREN_PAYLOAD = {
    "offset": 0,
    "limit": 10,
    "results": [
        {"key": 6164200, "scientificName": "Canis lupus albus", "rank": "SUBSPECIES"},
        {"key": 6164189, "scientificName": "Canis lupus alces", "rank": "SUBSPECIES"},
    ],
}

VERNACULAR_PAYLOAD = {
    "results": [
        {"vernacularName": "狼", "language": "zho", "preferred": True},
        {"vernacularName": "gray wolf", "language": "eng", "preferred": None},
        {"vernacularName": "lobo", "language": "spa"},
    ],
}


def _handler_by_path(captured: dict, routes: dict[str, object]):
    def handle(request: httpx.Request) -> httpx.Response:
        captured["path"] = request.url.path
        captured["params"] = dict(request.url.params)
        for suffix, payload in routes.items():
            if request.url.path.endswith(suffix):
                return httpx.Response(200, json=payload)
        raise AssertionError(f"未预期 GET {request.url}")

    return handle


def test_parse_species_summary_maps_common_shape():
    out = svc.parse_species_summary(SUGGEST_PAYLOAD[0])
    assert out["key"] == 5219416
    assert out["scientificName"] == "Panthera tigris (Linnaeus, 1758)"
    assert out["canonicalName"] == "Panthera tigris"
    assert out["rank"] == "SPECIES"
    assert out["status"] == "ACCEPTED"
    assert out["kingdom"] == "Animalia"
    assert out["higherClassificationMap"] == {"1": "Animalia", "44": "Chordata"}


def test_parse_species_summary_non_dict_is_empty():
    assert svc.parse_species_summary("garbage") == {}


def test_parse_vernacular_names_prioritizes_zh_zh_en():
    out = svc.parse_vernacular_names(VERNACULAR_PAYLOAD)
    assert [r["name"] for r in out] == ["狼", "gray wolf", "lobo"]  # zh > en > other
    assert out[0]["language"] == "zho"
    assert out[2]["preferred"] is False  # bool() 归一


async def test_species_suggest_parses_and_caches(monkeypatch):
    calls = {"n": 0}
    captured: dict = {}

    def handle(request):
        calls["n"] += 1
        captured["params"] = dict(request.url.params)
        return httpx.Response(200, json=SUGGEST_PAYLOAD)

    _install(monkeypatch, handle)
    out = await svc.species_suggest("Panthera tigris", rank="species", limit=5)
    assert captured["params"]["q"] == "Panthera tigris"
    assert captured["params"]["rank"] == "species"
    assert out["count"] == 2                       # 非 dict 条目丢弃
    assert out["suggestions"][0]["key"] == 5219416
    await svc.species_suggest("Panthera tigris", rank="species", limit=5)
    assert calls["n"] == 1


async def test_species_suggest_blank_q_raises(monkeypatch):
    with pytest.raises(ValueError):
        await svc.species_suggest("   ")


async def test_species_detail_fetches_vernaculars_and_caches(monkeypatch):
    calls = {"n": 0}
    captures: dict = {}

    # 注意 detail 会发两次请求：/species/{key} 和 /species/{key}/vernacularNames
    def handle(request: httpx.Request) -> httpx.Response:
        calls["n"] += 1
        captures["paths"] = captures.get("paths", []) + [request.url.path]
        if request.url.path.endswith("vernacularNames"):
            return httpx.Response(200, json=VERNACULAR_PAYLOAD)
        return httpx.Response(200, json=DETAIL_PAYLOAD)

    _install(monkeypatch, handle)
    out = await svc.species_detail(5219173)
    assert out["taxon"]["key"] == 5219173
    assert out["taxon"]["authorship"] == "Linnaeus, 1758"
    assert out["taxon"]["numDescendants"] == 37
    assert out["vernaculars"][0]["name"] == "狼"
    await svc.species_detail(5219173)
    assert calls["n"] == 2                        # detail 双请求，二次命中缓存


async def test_species_detail_bad_key_raises():
    with pytest.raises(ValueError):
        await svc.species_detail("abc")  # type: ignore[arg-type]


async def test_species_children_parses(monkeypatch):
    captured: dict = {}
    _install(monkeypatch, _handler_by_path(captured, {"/children": CHILDREN_PAYLOAD}))
    out = await svc.species_children(5219173, limit=10)
    assert captured["params"]["limit"] == "10"
    assert out["count"] == 2
    assert out["children"][0]["rank"] == "SUBSPECIES"


async def test_species_suggest_failure_raises(monkeypatch):
    def boom(_request):
        raise httpx.ConnectError("down")

    _install(monkeypatch, boom)
    with pytest.raises(httpx.HTTPError):
        await svc.species_suggest("wolf")


SEARCH_BACKUP_PAYLOAD = {
    "offset": 0, "limit": 1, "endOfRecords": True, "count": 161,
    "results": [{
        "key": 1900889,
        "scientificName": "Felis catus Linnaeus, 1758",
        "canonicalName": "Felis catus",
        "rank": "SPECIES",
        "taxonomicStatus": "ACCEPTED",
        "kingdom": "Animalia",
        "genus": "Felis",
    }],
}


async def test_species_suggest_falls_back_to_species_search(monkeypatch):
    """中文俗名在 suggest 零命中（suggest 只匹配学名）→ 回退 /species/search 并标注 fallback。"""
    captured: dict = {}

    def handle(request: httpx.Request) -> httpx.Response:
        captured["path"] = request.url.path
        if request.url.path.endswith("/species/suggest"):
            return httpx.Response(200, json=[])
        return httpx.Response(200, json=SEARCH_BACKUP_PAYLOAD)

    _install(monkeypatch, handle)
    out = await svc.species_suggest("猫")
    assert captured["path"].endswith("/species/search")  # 发生了回退
    assert out["fallback"] is True
    assert out["count"] == 1                            # 俗名检索有命中 → 不是 0
    assert out["suggestions"][0]["canonicalName"] == "Felis catus"
    assert "回退" in out["note"]


async def test_species_suggest_fallback_still_empty_is_honest(monkeypatch):
    """suggest 与全文检索都零命中 → count=0 且如实标注回退，不冒充上游失败。"""
    def handle(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("/species/suggest"):
            return httpx.Response(200, json=[])
        return httpx.Response(200, json={"offset": 0, "limit": 5, "results": []})

    _install(monkeypatch, handle)
    out = await svc.species_suggest("不存在的物种xyz")
    assert out["fallback"] is True
    assert out["count"] == 0 and out["suggestions"] == []
    assert "回退" in out["note"]


async def test_species_suggest_no_fallback_on_hit(monkeypatch):
    """学名联想有命中时不发第二次请求，fallback=False。"""
    calls = {"n": 0}

    def handle(request: httpx.Request) -> httpx.Response:
        calls["n"] += 1
        return httpx.Response(200, json=SUGGEST_PAYLOAD)

    _install(monkeypatch, handle)
    out = await svc.species_suggest("Panthera tigris")
    assert calls["n"] == 1
    assert out["fallback"] is False
    assert "fallback" in out and out["fallback"] is False


async def test_species_suggest_fallback_failure_raises(monkeypatch):
    """suggest 零命中后回退检索失败 → 抛异常，不把上游故障算成「没有该物种」。"""
    def handle(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("/species/suggest"):
            return httpx.Response(200, json=[])
        raise httpx.ConnectError("down")

    _install(monkeypatch, handle)
    with pytest.raises(httpx.HTTPError):
        await svc.species_suggest("猫")


# ── 深挖一组：IUCN 红色名录 / 物种媒体 / 分面统计 ───────────────────────────

REDLIST_PAYLOAD = {
    "category": "VULNERABLE",
    "usageKey": 176685119,
    "scientificName": "Puma concolor (Linnaeus, 1771)",
    "taxonomicStatus": "ACCEPTED",
    "iucnTaxonID": "18868",
    "code": "VU",
}

MEDIA_PAYLOAD = {
    "offset": 0,
    "limit": 5,
    "endOfRecords": False,
    "results": [
        {
            "type": "StillImage",
            "format": "image/png",
            "identifier": "https://zenodo.org/record/6376990/files/figure.png",
            "references": "https://doi.org/10.5281/zenodo.6376990",
            "title": "图 12. Puma concolor 标本点位",
            "license": "CC BY 4.0",
            "credit": "Museu Paraense",
            "creator": "Bezerra, A.",
            "publisher": "Zenodo",
            "created": "2018-07-27T00:00:00.000+00:00",
            "source": "felid specimens",
        },
        # 非 StillImage → 丢弃
        {"type": "GO_FILE", "identifier": "https://x.example/a.txt"},
        # identifier 不是 http(s) → 丢弃
        {"type": "StillImage", "identifier": "not-a-url"},
        # license 缺失（发布方未标注）→ 保留为 None，不许编造
        {"type": "StillImage", "identifier": "https://img.example/b.png",
         "title": "uncertified"},
        "garbage",
    ],
}

FACET_PAYLOAD = {
    "offset": 0,
    "limit": 0,
    "endOfRecords": False,
    "count": -1,  # 分面的分母样本同样可能 -1
    "results": [],
    "facets": [
        {"field": "COUNTRY", "counts": [
            {"name": "US", "count": 11763}, {"name": "AR", "count": 3416},
        ]},
    ],
}


def test_parse_redlist_full_and_empty():
    out = svc.parse_redlist(REDLIST_PAYLOAD)
    assert out["category"] == "VULNERABLE"
    assert out["code"] == "VU"
    assert out["iucnTaxonID"] == "18868"
    # 空 payload（无评级）→ 全 None
    empty = svc.parse_redlist(None)
    assert empty["category"] is None and empty["code"] is None


async def test_redlist_category_builds_and_caches(monkeypatch):
    captured: dict = {}
    calls = {"n": 0}

    def handle(request: httpx.Request) -> httpx.Response:
        calls["n"] += 1
        captured["path"] = request.url.path
        assert dict(request.url.params) == {}
        return httpx.Response(200, json=REDLIST_PAYLOAD)

    _install(monkeypatch, handle)
    out = await svc.redlist_category(2435099)
    assert captured["path"].endswith("/species/2435099/iucnRedListCategory")
    assert out["code"] == "VU" and out["category"] == "VULNERABLE"
    assert out["taxon_key"] == 2435099
    assert "多数类群未被" in out["note"]
    await svc.redlist_category(2435099)
    assert calls["n"] == 1


async def test_redlist_204_means_no_record_not_failure(monkeypatch):
    """上游 204（无评级记录）→ category=None 如实返回，不算「数据源不可用」。"""
    calls = {"n": 0}

    def handle(request: httpx.Request) -> httpx.Response:
        calls["n"] += 1
        return httpx.Response(204)

    _install(monkeypatch, handle)
    out = await svc.redlist_category(1)
    assert out["category"] is None and out["code"] is None
    assert out["taxon_key"] == 1
    await svc.redlist_category(1)
    assert calls["n"] == 1  # 空评级同样缓存


async def test_redlist_failure_raises(monkeypatch):
    def handle(request: httpx.Request) -> httpx.Response:
        return httpx.Response(500)

    _install(monkeypatch, handle)
    with pytest.raises((httpx.HTTPError, RuntimeError, OSError)):
        await svc.redlist_category(2435099)


def test_parse_media_keeps_only_displayable_images():
    rows = svc.parse_media(MEDIA_PAYLOAD)
    assert len(rows) == 2  # GO_FILE / 非 URL / garbage 被丢弃
    first = rows[0]
    assert first["identifier"] == "https://zenodo.org/record/6376990/files/figure.png"
    assert first["license"] == "CC BY 4.0"
    assert first["creator"] == "Bezerra, A."
    second = rows[1]
    assert second["license"] is None  # 发布方未标注 → None，前端如实提示


async def test_species_media_end_to_end_and_cache(monkeypatch):
    calls = {"n": 0}

    def handle(request: httpx.Request) -> httpx.Response:
        calls["n"] += 1
        assert request.url.path.endswith("/species/5219173/media")
        assert dict(request.url.params)["limit"] == "8"
        return httpx.Response(200, json=MEDIA_PAYLOAD)

    _install(monkeypatch, handle)
    out = await svc.species_media(5219173)
    assert out["count"] == 2 and len(out["media"]) == 2
    assert "许可随条目展示" in out["note"]
    await svc.species_media(5219173)
    assert calls["n"] == 1


async def test_species_media_no_image_is_honest_empty(monkeypatch):
    """results 为空 → 这是「没有媒体」而非失败，返回空列表。"""
    _install(monkeypatch, lambda request: httpx.Response(
        200, json={"offset": 0, "limit": 8, "endOfRecords": True, "results": []}))
    out = await svc.species_media(5219173)
    assert out["media"] == [] and out["count"] == 0


async def test_species_media_failure_raises(monkeypatch):
    def boom(_request):
        raise httpx.ConnectError("down")

    _install(monkeypatch, boom)
    with pytest.raises(httpx.HTTPError):
        await svc.species_media(5219173)


async def test_occurrence_facets_builds_params_and_caches(monkeypatch):
    captured: dict = {}
    calls = {"n": 0}

    def handle(request: httpx.Request) -> httpx.Response:
        calls["n"] += 1
        captured["params"] = dict(request.url.params)
        return httpx.Response(200, json=FACET_PAYLOAD)

    _install(monkeypatch, handle)
    out = await svc.occurrence_facets(2435099, "country", limit=5)
    assert captured["params"] == {
        "taxonKey": "2435099", "facet": "country", "facetLimit": "5", "limit": "0",
    }
    assert out["facet"] == "country"
    assert out["counts"] == [{"name": "US", "count": 11763}, {"name": "AR", "count": 3416}]
    assert out["sample_count"] == -1  # 分母样本未精确计数，原样带回
    assert "采样强度" in out["note"]
    await svc.occurrence_facets(2435099, "country", limit=5)
    assert calls["n"] == 1


async def test_occurrence_facets_rejects_unknown_dimension():
    with pytest.raises(ValueError):
        await svc.occurrence_facets(2435099, "isAdmin")


async def test_occurrence_facets_no_group_is_honest_empty(monkeypatch):
    """上游对该分类没有任何分面组 → counts=[]（没有记录），不是失败。"""
    _install(monkeypatch, lambda request: httpx.Response(
        200, json={"offset": 0, "limit": 0, "count": 0, "results": [], "facets": []}))
    out = await svc.occurrence_facets(2435099, "year")
    assert out["counts"] == [] and out["sample_count"] == 0
