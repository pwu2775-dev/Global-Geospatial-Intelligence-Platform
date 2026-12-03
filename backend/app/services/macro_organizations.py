"""Current organization membership and same-period WDI member aggregates.

Membership is a fixed 2026-10-13 snapshot, not historical membership. WDI does
not publish Chinese Taipei: keep that APEC member visible as missing.
"""
from __future__ import annotations

import asyncio
import math
import time
from datetime import datetime, timezone

import httpx

from app.services.macro import _SSL_CONTEXT

MEMBERSHIP_AS_OF = "2026-10-13"
MIN_YEAR = 2015
SOURCE = "World Bank WDI"
INDICATORS = {"NY.GDP.MKTP.CD": "gdp", "SP.POP.TOTL": "population"}
_MEMBERS = {
    code: {"code": code, "name": name, "officialName": official, "flag": flag}
    for code, name, official, flag in [
        ("ALB", "阿尔巴尼亚", "Albania", "al"),
        ("AUT", "奥地利", "Austria", "at"),
        ("BEL", "比利时", "Belgium", "be"),
        ("BGR", "保加利亚", "Bulgaria", "bg"),
        ("CAN", "加拿大", "Canada", "ca"),
        ("HRV", "克罗地亚", "Croatia", "hr"),
        ("CYP", "塞浦路斯", "Cyprus", "cy"),
        ("CZE", "捷克", "Czechia", "cz"),
        ("DNK", "丹麦", "Denmark", "dk"),
        ("EST", "爱沙尼亚", "Estonia", "ee"),
        ("FIN", "芬兰", "Finland", "fi"),
        ("FRA", "法国", "France", "fr"),
        ("DEU", "德国", "Germany", "de"),
        ("GRC", "希腊", "Greece", "gr"),
        ("HUN", "匈牙利", "Hungary", "hu"),
        ("ISL", "冰岛", "Iceland", "is"),
        ("IRL", "爱尔兰", "Ireland", "ie"),
        ("ITA", "意大利", "Italy", "it"),
        ("LVA", "拉脱维亚", "Latvia", "lv"),
        ("LTU", "立陶宛", "Lithuania", "lt"),
        ("LUX", "卢森堡", "Luxembourg", "lu"),
        ("MLT", "马耳他", "Malta", "mt"),
        ("MNE", "黑山", "Montenegro", "me"),
        ("NLD", "荷兰", "Netherlands", "nl"),
        ("MKD", "北马其顿", "North Macedonia", "mk"),
        ("NOR", "挪威", "Norway", "no"),
        ("POL", "波兰", "Poland", "pl"),
        ("PRT", "葡萄牙", "Portugal", "pt"),
        ("ROU", "罗马尼亚", "Romania", "ro"),
        ("SVK", "斯洛伐克", "Slovakia", "sk"),
        ("SVN", "斯洛文尼亚", "Slovenia", "si"),
        ("ESP", "西班牙", "Spain", "es"),
        ("SWE", "瑞典", "Sweden", "se"),
        ("TUR", "土耳其", "Türkiye", "tr"),
        ("GBR", "英国", "United Kingdom", "gb"),
        ("USA", "美国", "United States of America", "us"),
        ("AUS", "澳大利亚", "Australia", "au"),
        ("BRN", "文莱", "Brunei Darussalam", "bn"),
        ("CHL", "智利", "Chile", "cl"),
        ("CHN", "中国", "People's Republic of China", "cn"),
        ("HKG", "中国香港", "Hong Kong, China", "hk"),
        ("IDN", "印度尼西亚", "Indonesia", "id"),
        ("JPN", "日本", "Japan", "jp"),
        ("KOR", "韩国", "Republic of Korea", "kr"),
        ("MYS", "马来西亚", "Malaysia", "my"),
        ("MEX", "墨西哥", "Mexico", "mx"),
        ("NZL", "新西兰", "New Zealand", "nz"),
        ("PNG", "巴布亚新几内亚", "Papua New Guinea", "pg"),
        ("PER", "秘鲁", "Peru", "pe"),
        ("PHL", "菲律宾", "The Republic of the Philippines", "ph"),
        ("RUS", "俄罗斯", "The Russian Federation", "ru"),
        ("SGP", "新加坡", "Singapore", "sg"),
        ("TWN", "中华台北", "Chinese Taipei", "tw"),
        ("THA", "泰国", "Thailand", "th"),
        ("VNM", "越南", "Viet Nam", "vn"),
        ("BRA", "巴西", "Brazil", "br"),
        ("EGY", "埃及", "Egypt", "eg"),
        ("ETH", "埃塞俄比亚", "Ethiopia", "et"),
        ("IND", "印度", "India", "in"),
        ("IRN", "伊朗", "Iran", "ir"),
        ("SAU", "沙特阿拉伯", "Saudi Arabia", "sa"),
        ("ZAF", "南非", "South Africa", "za"),
        ("ARE", "阿联酋", "United Arab Emirates", "ae"),
        ("KHM", "柬埔寨", "Cambodia", "kh"),
        ("LAO", "老挝", "Lao People's Democratic Republic", "la"),
        ("MMR", "缅甸", "Myanmar", "mm"),
        ("TLS", "东帝汶", "Timor-Leste", "tl"),
        ("BLR", "白俄罗斯", "Belarus", "by"),
        ("KAZ", "哈萨克斯坦", "Kazakhstan", "kz"),
        ("KGZ", "吉尔吉斯斯坦", "Kyrgyzstan", "kg"),
        ("PAK", "巴基斯坦", "Pakistan", "pk"),
        ("TJK", "塔吉克斯坦", "Tajikistan", "tj"),
        ("UZB", "乌兹别克斯坦", "Uzbekistan", "uz"),
        ("BHR", "巴林", "Bahrain", "bh"),
        ("KWT", "科威特", "Kuwait", "kw"),
        ("OMN", "阿曼", "Oman", "om"),
        ("QAT", "卡塔尔", "Qatar", "qa"),
    ]
}
ORGANIZATIONS = {
    key: {"id": key, "name": name, "fullName": full_name, "websiteUrl": website,
          "membershipSourceUrl": source, "membershipAsOf": MEMBERSHIP_AS_OF,
          "memberCount": len(codes.split()), "members": [_MEMBERS[c] for c in codes.split()]}
    for key, name, full_name, website, source, codes in [
        ("nato", "北约", "North Atlantic Treaty Organization", "https://www.nato.int/",
         "https://www.nato.int/cps/en/natohq/topics_52044.htm",
         "ALB BEL BGR CAN HRV CZE DNK EST FIN FRA DEU GRC HUN ISL ITA LVA LTU LUX MNE NLD MKD NOR POL PRT ROU SVK SVN ESP SWE TUR GBR USA"),
        ("eu", "欧盟", "European Union", "https://european-union.europa.eu/",
         "https://european-union.europa.eu/principles-countries-history/eu-countries_en",
         "AUT BEL BGR HRV CYP CZE DNK EST FIN FRA DEU GRC HUN IRL ITA LVA LTU LUX MLT NLD POL PRT ROU SVK SVN ESP SWE"),
        ("apec", "亚太经合组织", "Asia-Pacific Economic Cooperation", "https://www.apec.org/",
         "https://www.apec.org/who-we-are/our-members",
         "AUS BRN CAN CHL CHN HKG IDN JPN KOR MYS MEX NZL PNG PER PHL RUS SGP TWN THA USA VNM"),
        ("brics", "金砖国家", "BRICS", "https://mybharat.gov.in/pages/brics_new_delhi_2026",
         "https://mybharat.gov.in/pages/brics_new_delhi_2026",
         "BRA CHN EGY ETH IND IDN IRN RUS SAU ZAF ARE"),
        ("asean", "东盟", "Association of Southeast Asian Nations", "https://asean.org/",
         "https://asean.org/member-states/",
         "BRN KHM IDN LAO MYS MMR PHL SGP THA TLS VNM"),
        ("sco", "上海合作组织", "Shanghai Cooperation Organisation", "https://eng.sectsco.org/",
         "https://eng.sectsco.org/20170109/192193.html",
         "BLR CHN IND IRN KAZ KGZ PAK RUS TJK UZB"),
        ("g7", "七国集团", "Group of Seven", "https://g7.canada.ca/",
         "https://g7.canada.ca/en/g7-information/about/",
         "CAN FRA DEU ITA JPN GBR USA"),
        ("gcc", "海湾合作委员会", "Gulf Cooperation Council", "https://www.gcc-sg.org/",
         "https://www.gcc-sg.org/en/AboutUs/Pages/default.aspx",
         "BHR KWT OMN QAT SAU ARE"),
    ]
}
_MEMBERSHIP_NOTES = {
    "brics": "采用 2026 年印度主席国官方列出的 11 个成员，包含沙特阿拉伯；不是最初五国名单，也不包含伙伴国。",
    "asean": "采用东盟官方 11 个成员名单，包含 2025 年 10 月加入的东帝汶；历史统计也按当前成员汇总。",
    "sco": "采用上合组织官方 10 个成员名单，包含白俄罗斯；不包含观察员和对话伙伴。",
    "g7": "GDP 与人口仅汇总七个成员国家。欧盟也参与 G7，但不重复计入成员数量或国家统计。",
    "gcc": "采用海湾合作委员会官方六个成员国家名单。",
}
for _organization, _membership_note in _MEMBERSHIP_NOTES.items():
    ORGANIZATIONS[_organization]["membershipNote"] = _membership_note
    ORGANIZATIONS[_organization]["membershipNote_id"] = f"org.membership.{_organization}"
ORGANIZATIONS["g7"]["participants"] = [{
    "id": "eu", "name": "欧盟", "fullName": "European Union", "flag": "eu",
    "websiteUrl": "https://european-union.europa.eu/",
}]
_cache: dict[str, tuple[float, dict, str]] = {}
_locks: dict[str, asyncio.Lock] = {}
_DEADLINE = 28.0


def clear_cache() -> None:
    _cache.clear()
    _locks.clear()


def catalog() -> dict:
    return {"organizations": list(ORGANIZATIONS.values()), "minYear": MIN_YEAR,
            "maxYear": datetime.now(timezone.utc).year}


async def _fetch_observations(organization: str) -> dict:
    """One multi-country, multi-indicator query; validate every bounded page."""
    countries = {m["code"] for m in ORGANIZATIONS[organization]["members"]} - {"TWN"}
    end = datetime.now(timezone.utc).year
    result: dict[tuple[str, str, int], float | None] = {}
    url = ("https://api.worldbank.org/v2/country/" + ";".join(sorted(countries))
           + "/indicator/" + ";".join(INDICATORS))
    async with httpx.AsyncClient(timeout=10, verify=_SSL_CONTEXT, follow_redirects=True,
                                 headers={"User-Agent": "GGIP/1.0"}) as client:
        pages, total, count, page = 1, None, 0, 1
        while page <= pages:
            response = await client.get(url, params={"format": "json", "source": 2,
                "per_page": 2000, "date": f"{MIN_YEAR}:{end}", "page": page})
            response.raise_for_status()
            payload = response.json()
            if not isinstance(payload, list) or len(payload) != 2 or not isinstance(payload[0], dict):
                raise ValueError("Invalid WDI batch response")
            meta, rows = payload
            page_count = int(meta["pages"])
            page_total = int(meta["total"])
            if (int(meta["page"]) != page or not 1 <= page_count <= 4
                    or page_total < 0 or page_total > len(countries) * len(INDICATORS) * (end - MIN_YEAR + 1)
                    or (total is not None and (total != page_total or pages != page_count))):
                raise ValueError("Invalid WDI pagination")
            pages, total = page_count, page_total
            if not isinstance(rows, list):
                raise ValueError("Invalid WDI observations")
            count += len(rows)
            for row in rows:
                if not isinstance(row, dict) or not isinstance(row.get("indicator"), dict):
                    raise ValueError("Invalid WDI observation")
                country, indicator = row.get("countryiso3code"), row["indicator"].get("id")
                year = int(row["date"])
                if country not in countries or indicator not in INDICATORS or not MIN_YEAR <= year <= end:
                    raise ValueError("Unexpected WDI entity, indicator or year")
                key = (country, INDICATORS[indicator], year)
                if key in result:
                    raise ValueError("Duplicate WDI observation")
                value = row.get("value")
                if value is not None:
                    if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value) or value < 0:
                        raise ValueError("Invalid WDI numeric value")
                    value = float(value)
                result[key] = value
            page += 1
        if count != total:
            raise ValueError("Incomplete WDI pagination")
    return result


async def _observations(organization: str) -> tuple[dict, str]:
    try:
        async with asyncio.timeout(_DEADLINE):
            async with _locks.setdefault(organization, asyncio.Lock()):
                cached = _cache.get(organization)
                if cached and time.monotonic() < cached[0]:
                    return cached[1], cached[2]
                try:
                    for attempt in range(2):
                        try:
                            values = await _fetch_observations(organization)
                            break
                        except httpx.HTTPError:
                            if attempt == 1:
                                raise
                            await asyncio.sleep(0.35)
                    status = "ok"
                except (httpx.HTTPError, ValueError, KeyError, TypeError, TimeoutError):
                    values, status = {}, "failed"
                _cache[organization] = (time.monotonic() + (60 if status == "failed" else 21600), values, status)
                return values, status
    except TimeoutError:
        # Do not overwrite the result of a lock owner when a waiting caller times out.
        if not _locks[organization].locked():
            _cache[organization] = (time.monotonic() + 60, {}, "failed")
        return {}, "failed"


async def snapshot(organization: str, year: str) -> dict:
    meta = ORGANIZATIONS[organization]
    values, source_status = await _observations(organization)
    codes = [member["code"] for member in meta["members"]]
    def paired(code: str, period: int) -> bool:
        return all(values.get((code, key, period)) is not None for key in ("gdp", "population"))
    period = int(year) if year != "latest" else None
    basis = "requested_year"
    if year == "latest":
        coverage = [(sum(paired(c, y) for c in codes), y)
                    for y in range(MIN_YEAR, datetime.now(timezone.utc).year + 1)]
        count, selected = max(coverage)
        period = selected if count else None
        basis = "latest_full_common_year" if count == len(codes) else "latest_maximum_paired_coverage_year"
        if not count:
            basis = "source_unavailable" if source_status == "failed" else "no_paired_observations"
    covered = [c for c in codes if period is not None and paired(c, period)]
    complete = len(covered) == len(codes)
    status = "failed" if source_status == "failed" else "ok" if complete else "partial" if covered else "missing"
    resolved = str(period) if period is not None else None
    totals = {key: sum(values[(c, key, period)] for c in covered) if covered else None
              for key in ("gdp", "population")}
    population = totals["population"]
    totals["gdp_per_capita"] = totals["gdp"] / population if population is not None and population > 0 else None
    note = ("按 2026-10-13 成员名单汇总同年世界银行数据（估算），不是组织官方总量；历史年份也使用当前成员。"
            "缺失成员不作零值填补；覆盖小计仅包含 GDP 与人口均有同年数据的成员。人均 GDP 为覆盖 GDP ÷ 覆盖人口。")
    if organization == "apec":
        note += "世界银行不提供中华台北数据，成员仍计入 21 个经济体；小计不代表 APEC 总量。"
    if meta.get("membershipNote"):
        note += meta["membershipNote"]
    if source_status == "failed":
        note += "世界银行请求失败或超时，请稍后重试。"
    metrics = {key: {"value": value if complete else None, "coveredValue": value,
                        "period": resolved, "unit": unit, "label": label, "source": SOURCE,
                        "status": status if value is not None else "failed" if source_status == "failed" else "missing", "note": note}
               for key, value, label, unit in [("gdp", totals["gdp"], "GDP", "USD"),
                    ("population", totals["population"], "人口", "人"),
                    ("gdp_per_capita", totals["gdp_per_capita"], "人均 GDP（推导）", "USD/人")]}
    members = []
    for member in meta["members"]:
        row = dict(member)
        for key in ("gdp", "population"):
            value = values.get((member["code"], key, period))
            row[key] = {"value": value, "period": resolved,
                        "status": "failed" if source_status == "failed" else "ok" if value is not None else "missing"}
        gdp, pop = row["gdp"]["value"], row["population"]["value"]
        per_capita = gdp / pop if gdp is not None and pop is not None and pop > 0 else None
        row["gdp_per_capita"] = {"value": per_capita, "period": resolved,
                                "status": "ok" if per_capita is not None else "failed" if source_status == "failed" else "missing"}
        members.append(row)
    return {"organization": meta, "requestedPeriod": year, "period": resolved,
            "selectionBasis": basis, "status": status, "memberCount": len(codes),
            "coveredCount": len(covered), "missingMembers": [dict(m) for m in meta["members"] if m["code"] not in covered],
            "metrics": metrics, "members": members, "source": SOURCE,
            "sourceUrl": "https://data.worldbank.org/indicator/NY.GDP.MKTP.CD",
            "sourceUrls": {"gdp": "https://data.worldbank.org/indicator/NY.GDP.MKTP.CD",
                           "population": "https://data.worldbank.org/indicator/SP.POP.TOTL"},
            "aggregationMethod": "sum_current_members", "membershipAsOf": MEMBERSHIP_AS_OF,
            "checkedAt": datetime.now(timezone.utc).isoformat(), "note": note}
