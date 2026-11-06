"""航天发射统计聚合：维度守恒、国家归类、专题识别口径与 API 形状。"""

from __future__ import annotations

from app.api.v1 import space_archive as api
from app.services import launch_stats as st


def _row(mission="", mtype="", orbit="", provider="", outcome="success", year=1969):
    return {"mission": mission, "mission_type": mtype, "orbit": orbit,
            "provider": provider, "outcome": outcome, "year": year}


# ══ 聚合守恒 ════════════════════════════════════════════════════════════════

def test_build_conserves_totals_across_dimensions():
    d = st.build()
    years = d["years"]
    assert years[0] == "1957" and len(years) >= 69
    total_all = d["total"]["全部发射"]["all"]
    assert sum(total_all) == d["meta"]["rows"]
    for dim in ("by_nation", "by_site_country", "by_provider", "by_mission_type",
                "by_orbit", "by_provider_type"):
        summed = [sum(series["all"][i] for series in d[dim].values()) for i in range(len(years))]
        assert summed == total_all, dim


def test_success_rate_is_consistent():
    d = st.build()
    series = d["total"]["全部发射"]
    for i, (all_n, succ, rate) in enumerate(zip(series["all"], series["success"], series["rate"])):
        if all_n:
            assert rate == round(succ / all_n * 100, 1), (d["years"][i], all_n, succ, rate)
        else:
            assert rate is None
    assert series["success_rate"] == round(sum(series["success"]) / sum(series["all"]) * 100, 1)
    assert (sum(series["success"]) + sum(series["failure"])
            + sum(series["partial"])) == sum(series["all"])


def test_rankings_sorted_and_labelled():
    d = st.build()
    rows = d["rankings"]["site_country"]
    assert [r["count"] for r in rows] == sorted((r["count"] for r in rows), reverse=True)
    assert rows[0]["name"] != rows[0]["id"] or rows[0]["id"] == "USA"
    assert d["labels"]["mission_type"]["Human Exploration"] == "载人航天"
    assert d["labels"]["site_country"]["Kazakhstan"].startswith("哈萨克斯坦")
    assert len(d["by_provider"]) <= 31  # TOP 30 + 其他组织


# ══ 国家归类 ════════════════════════════════════════════════════════════════

def test_provider_nation_rules():
    assert st.nation_of("National Aeronautics and Space Administration") == "美国"
    assert st.nation_of("SpaceX") == "美国"
    assert st.nation_of("Soviet Space Program") == "俄罗斯/苏联"
    assert st.nation_of("Progress Rocket Space Center") == "俄罗斯/苏联"
    assert st.nation_of("China Aerospace Science and Technology Corporation") == "中国"
    assert st.nation_of("Arianespace") == "欧洲"
    assert st.nation_of("Indian Space Research Organization") == "印度"
    assert st.nation_of("Institute of Space and Astronautical Science") == "日本"
    assert st.nation_of("完全未知的机构") == "其他/未归类"


def test_unclassified_share_is_small():
    d = st.build()
    other = next(r for r in d["rankings"]["nation"] if r["id"] == "其他/未归类")
    assert other["count"] < d["meta"]["rows"] * 0.02


# ══ 专题识别 ════════════════════════════════════════════════════════════════

def test_crewed_lunar_mars_topics():
    assert {"crewed", "lunar"} <= st.topics_of(_row("Apollo 11", "Human Exploration", "LO"))
    assert "mars" in st.topics_of(_row("Tianwen-1", "Planetary Science", "Mars"))
    assert "lunar" in st.topics_of(_row("Chang'e 6", "Lunar Exploration", "LO"))
    assert "crewed" in st.topics_of(_row("Crew-13", "Human Exploration", "LEO"))
    assert "planetary" in st.topics_of(_row("Tianwen-2", "Planetary Science", "Helio-N/A"))


def test_topic_keywords_do_not_overmatch_earth_missions():
    # 这些是历史踩过的坑：裸串 MER/Mars/Moon/Chang'e/Galileo 误伤地球任务
    assert "mars" not in st.topics_of(_row("INMARSAT II F-1", "Communications", "GEO"))
    assert "mars" not in st.topics_of(_row("Mercury-Atlas 6", "Human Exploration", "LEO"))
    assert "lunar" not in st.topics_of(_row("Changes In Latitudes, Changes In Attitudes", "Communications", "SSO"))
    assert "lunar" not in st.topics_of(_row("CentiSpace-1 Group 05", "Navigation", "LEO"))
    assert "planetary" not in st.topics_of(_row("Galileo L14 (FOC FM33 & FM34)", "Navigation", "MEO"))
    assert "planetary" not in st.topics_of(_row("Nancy Grace Roman Space Telescope", "Astrophysics", "LEO"))


def test_topic_series_and_recent_events():
    d = st.build()
    for key, label in st.TOPICS.items():
        t = d["topics"][key]
        assert t["label"] == label
        assert len(t["series"]["all"]) == len(d["years"])
        assert t["series"]["total"] == sum(t["series"]["all"])
        assert t["events"], key
    # events 必须按时间倒序且包含近期任务（早期版本只留前 400 条，导致全是老任务）
    crew = d["topics"]["crewed"]["events"]
    assert crew[0]["date_utc"] >= crew[-1]["date_utc"]
    assert any(e["date_utc"] >= "2024" for e in crew)


# ══ API ════════════════════════════════════════════════════════════════════

async def test_api_stats_shape():
    payload = await api.archive_stats()
    assert payload["meta"]["rows"] > 7600
    assert "by_nation" in payload and "topics" in payload and "rankings" in payload
    assert payload["meta"]["license"] == "CC BY 4.0"
    assert "国家" in payload["meta"]["note"]


async def test_exclude_mega_constellation():
    """剔除星链等巨型星座：总数减少、两口径分别缓存、meta 披露。"""
    full = await api.archive_stats(exclude_mega=False)
    less = await api.archive_stats(exclude_mega=True)
    ft, lt = full["total"]["全部发射"]["total"], less["total"]["全部发射"]["total"]
    assert lt < ft
    assert ft - lt == full["meta"]["mega_total"] > 400  # 星链 427+ 其他巨型星座
    assert less["meta"]["exclude_mega"] is True
    assert less["meta"]["rows_effective"] == less["meta"]["rows"] - less["meta"]["mega_total"]
    # 近三年占比应显著（2024-2026 每年至少减 50 次）
    for y in ("2024", "2025", "2026"):
        i, j = full["years"].index(y), less["years"].index(y)
        assert ft > 0 and full["total"]["全部发射"]["all"][i] - less["total"]["全部发射"]["all"][j] >= 50
    # 全量口径 note 提示可切换；剔除后不再提示
    assert "剔除巨型星座" in full["meta"]["note"]
    assert "剔除巨型星座开关" not in less["meta"]["note"]
