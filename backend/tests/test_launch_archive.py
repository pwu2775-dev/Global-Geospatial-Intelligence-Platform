"""历史航天发射档案：本地静态快照的加载、归一化、筛选/统计与 API 形状。

不发任何外部请求（快照是随仓库落地的 1.8 MB CSV）；这里验证的是
「按发射场检索 + 长期回溯」这条核心链路，以及图片 slug 的安全解析。
"""

from __future__ import annotations

from app.api.v1 import space_archive as api
from app.services import launch_archive as la
from app.services import local_data


# ══ 快照与元数据 ══════════════════════════════════════════════════════════════

def test_snapshot_covers_space_age():
    m = la.meta()
    assert m["rows"] > 7600
    assert m["sites"] >= 50
    assert m["year_min"] == 1957
    assert m["year_max"] >= 2025
    assert m["license"] == "CC BY 4.0"
    assert "mcval.org" in m["source_url"]


def test_sites_are_sorted_by_launch_count():
    sites = la.sites()
    assert [s["count"] for s in sites] == sorted((s["count"] for s in sites), reverse=True)
    baikonur = next(s for s in sites if s["id"] == "Baikonur Cosmodrome")
    assert baikonur["name_zh"] == "拜科努尔航天发射场"
    assert baikonur["count"] > 1500
    assert baikonur["lat"] is not None and baikonur["lon"] is not None


def test_site_alias_from_launch_site_cards():
    assert la.normalize_site("Kennedy Space Center LC-39A") == "Kennedy Space Center"
    assert la.normalize_site("Cape Canaveral SLC-40") == "Cape Canaveral Space Force Station"
    assert la.normalize_site("Vandenberg SFB SLC-4E") == "Vandenberg Space Force Base"
    assert la.normalize_site("Rocket Lab Launch Complex 1") == "Rocket Lab Launch Complex 1, Mahia"
    assert la.normalize_site("Jiuquan Satellite Launch Center") == "Jiuquan Satellite Launch Center"
    assert la.normalize_site(None) is None


# ══ 检索 ════════════════════════════════════════════════════════════════════

def test_filter_by_site_uses_alias_and_counts_only_that_site():
    r = la.query(site="Kennedy Space Center LC-39A", limit=5)
    assert r["total"] > 200                    # LC-39A 所在的整个肯尼迪航天中心
    assert {i["site"] for i in r["items"]} == {"Kennedy Space Center"}
    assert r["stats"]["sites"] == 1
    assert r["stats"]["first_year"] == 1967   # 1967-11 Apollo 4（土星五号首飞，LC-39A）


def test_year_range_and_stats():
    r = la.query(site="Baikonur Cosmodrome", year_from=1957, year_to=1961, limit=10)
    assert r["total"] > 0
    assert all(1957 <= i["year"] <= 1961 for i in r["items"])
    assert r["stats"]["first_year"] == 1957
    assert r["stats"]["last_year"] == 1961
    assert r["stats"]["total"] == r["stats"]["success"] + r["stats"]["failure"] + r["stats"]["partial"]


def test_outcome_filter():
    r = la.query(outcome="failure", year_from=1957, year_to=1965, limit=5)
    assert r["total"] > 0
    assert all(i["outcome"] == "failure" for i in r["items"])
    assert r["stats"]["success"] == 0
    assert r["stats"]["success_rate"] == 0


def test_keyword_search_hits_mission_rocket_and_cospar():
    apollo = la.query(q="Apollo 11", limit=5)
    assert apollo["total"] >= 1
    assert any(i["mission"] == "Apollo 11" for i in apollo["items"])
    sputnik = la.query(q="1957-001", limit=5)
    assert sputnik["total"] >= 1
    assert any(i["cospar"] == "1957-001" for i in sputnik["items"])
    assert la.query(q="绝不存在的任务名xyz", limit=5)["total"] == 0


def test_pagination_and_order():
    desc = la.query(limit=5, order="desc")
    asc = la.query(limit=5, order="asc")
    assert desc["items"][0]["date_utc"] >= asc["items"][0]["date_utc"]
    assert asc["items"][0]["date_utc"] == "1957-10-04 19:28"
    page2 = la.query(limit=5, offset=5, order="asc")
    assert page2["offset"] == 5
    assert page2["items"][0]["date_utc"] >= asc["items"][-1]["date_utc"]
    assert len({i["id"] for i in desc["items"] + page2["items"]}) == 10


def test_items_expose_public_fields_only():
    item = la.query(limit=1)["items"][0]
    assert not any(k.startswith("_") for k in item)
    assert {"date_utc", "site", "site_zh", "outcome_zh", "rocket", "mission", "wiki_slug"} <= set(item)


# ══ 维基图片 slug ═════════════════════════════════════════════════════════════

def test_wiki_slug_parsing():
    assert la._wiki_slug("https://en.wikipedia.org/wiki/Sputnik_1") == "Sputnik_1"
    assert la._wiki_slug("https://en.wikipedia.org/wiki/Vanguard_(rocket)") == "Vanguard_(rocket)"
    assert la._wiki_slug("https://en.wikipedia.org/wiki/STS-51-L#Launch") == "STS-51-L"
    assert la._wiki_slug("") is None
    assert la._wiki_slug("https://example.com/wiki/Sputnik_1") == "Sputnik_1"
    assert la._wiki_slug("https://en.wikipedia.org/wiki/foo/bar") is None   # 后端代理不接受路径分隔


def test_some_launches_have_usable_wiki_slugs():
    all_rows = la._load()[0]
    assert sum(1 for r in all_rows if r["wiki_slug"]) > 3000


# ══ 本地数据页接线 ══════════════════════════════════════════════════════════

def test_registered_as_downloadable_local_dataset():
    spec = local_data.spec(la.LOCAL_DATASET_ID)
    assert local_data.is_downloadable(spec)
    assert spec.group == "space"
    assert spec.filename == "launch_archive.csv"
    assert spec.source_url == "https://mcval.org/launches/data/launches.csv"
    assert "CC BY 4.0" in spec.license_note
    assert spec.approx_download_mb < 3
    assert any(d["id"] == la.LOCAL_DATASET_ID and d["group"] == "space"
               for d in local_data.list_datasets())


def test_downloaded_copy_takes_priority_over_builtin(monkeypatch, tmp_path):
    mini = tmp_path / "launch_archive.csv"
    mini.write_text(
        "launch_id,date_utc,cospar_launch,rocket,provider,provider_type,site,site_country,pad,"
        "outcome,mission,mission_type,orbit,payloads_catalogued,wikipedia,webcast\n"
        "x1,1961-04-12 06:07,,Vostok-K,Soviet Space Program,government,Baikonur Cosmodrome,"
        "Kazakhstan,1/5,success,Vostok 1,Human Spaceflight,LEO,1,,\n",
        encoding="utf-8",
    )
    monkeypatch.setattr(local_data, "local_file_or_none", lambda _id: mini)
    la._cache.update({"fingerprint": None, "rows": None, "sites": None, "meta": None})
    try:
        assert la.data_path() == mini
        assert la.meta()["rows"] == 1
        assert la.meta()["data_source"] == "local-data"
        assert la.query(limit=5)["items"][0]["mission"] == "Vostok 1"
    finally:
        la._cache.update({"fingerprint": None, "rows": None, "sites": None, "meta": None})


def test_builtin_snapshot_used_when_not_downloaded(monkeypatch):
    monkeypatch.setattr(local_data, "local_file_or_none", lambda _id: None)
    la._cache.update({"fingerprint": None, "rows": None, "sites": None, "meta": None})
    try:
        m = la.meta()
        assert m["data_source"] == "builtin"
        assert m["rows"] > 7600
    finally:
        la._cache.update({"fingerprint": None, "rows": None, "sites": None, "meta": None})


# ══ API 层 ══════════════════════════════════════════════════════════════════

async def test_api_sites_returns_meta():
    payload = await api.archive_sites()
    assert payload["meta"]["rows"] > 7600
    assert any(s["id"] == "Cape Canaveral Space Force Station" for s in payload["sites"])


async def test_api_archive_filters_and_paginates():
    payload = await api.archive(
        site="Jiuquan Satellite Launch Center", year_from=1970, year_to=1999,
        outcome="success", limit=10, offset=0, order="desc", q=None,
    )
    assert payload["total"] > 0
    assert len(payload["items"]) <= 10
    assert all(i["site"] == "Jiuquan Satellite Launch Center" for i in payload["items"])
    assert all(i["outcome"] == "success" for i in payload["items"])
    assert payload["meta"]["license"] == "CC BY 4.0"
