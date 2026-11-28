"""经济 / 金融指标聚合。

免密钥（开箱即用）：
  - US Treasury FiscalData：美债收益率（各期限平均利率）与联邦债务总额
  - World Bank：主要经济体宏观指标（GDP / 通胀 / 失业率 / 军费等）
  - UN Comtrade（public preview）：战略商品贸易流

需免费密钥（缺失时优雅降级为空并附申请说明）：
  - FRED（.env: FRED_API_KEY）：22 项美国宏观指标（收益率曲线 / CPI / VIX / M2 …）
  - EIA（.env: EIA_API_KEY）：WTI / Brent 原油与亨利港天然气价格
"""

from __future__ import annotations

import asyncio
import csv
import time

import httpx
from fastapi import APIRouter, Query

from app.services.key_store import key_store
from app.api.v1._errors import upstream_error

router = APIRouter(prefix="/economy", tags=["economy"])


@router.get("/thematic")
async def thematic_map(domain: str = Query("economy", pattern="^(economy|production|health|tech|education|transport)$"),
                       indicator: str = "gdp", year: int = Query(2024, ge=1960, le=2100)):
    from app.services.thematic import distribution
    from app.api.v1.macro import _year
    from fastapi import HTTPException
    _year(str(year), latest=False)
    try:
        return await distribution(domain, indicator, str(year))
    except ValueError:
        raise HTTPException(422, "指标或来源数据格式不可用") from None
    except httpx.HTTPError:
        raise HTTPException(503, "世界银行专题数据暂不可用") from None


@router.get("/nasdaq")
async def nasdaq_index():
    """NASDAQ Composite daily closes; not intraday quotes."""
    from app.services.nasdaq import snapshot
    from fastapi import HTTPException
    try:
        return await snapshot()
    except (httpx.HTTPError, ValueError, TypeError, csv.Error) as exc:
        # TypeError：FRED CSV 短行的 observation_date 为 None 时 date.fromisoformat 抛出；
        # csv.Error：坏行（NUL/超长字段）——都是上游坏数据的 503 降级，不该 500（审查 2.25）
        raise HTTPException(503, f"纳斯达克收盘数据暂不可用（{type(exc).__name__}），请稍后重试") from None

_UA = {"User-Agent": "GGIP/1.0 (+https://ggip.local)"}
_cache: dict[str, tuple[float, object]] = {}

_TREASURY = "https://api.fiscaldata.treasury.gov/services/api/fiscal_service"
_WORLDBANK = "https://api.worldbank.org/v2"
_COMTRADE = "https://comtradeapi.un.org/public/v1/preview/C/A/HS"
_FRED = "https://api.stlouisfed.org/fred/series/observations"
_EIA = "https://api.eia.gov/v2"


async def _get_json(url: str, params: dict | list | None = None, timeout: float = 30.0,
                    headers: dict | None = None, attempts: int = 3):
    """带重试的 JSON 拉取（本地代理对部分域名存在间歇性路由失败，单次请求不可靠）。"""
    last: Exception = httpx.HTTPError("no attempt")
    for i in range(attempts):
        try:
            async with httpx.AsyncClient(timeout=timeout, headers={**_UA, **(headers or {})},
                                         follow_redirects=True) as c:
                r = await c.get(url, params=params)
                r.raise_for_status()
                return r.json()
        except (httpx.HTTPError, ValueError) as exc:
            last = exc
            if i + 1 < attempts:
                await asyncio.sleep(0.6 * (i + 1))
    raise last


def _cached(key: str, ttl: float):
    hit = _cache.get(key)
    if hit and time.time() - hit[0] < ttl:
        return hit[1]
    return None


def _store(key: str, val):
    _cache[key] = (time.time(), val)
    return val


# ── FRED：22 项宏观指标（需免费密钥）──────────────────────────────────────────
# (series_id, 中文名, 单位, 分组)
FRED_SERIES: list[tuple[str, str, str, str]] = [
    ("DGS10", "10年期国债收益率", "%", "利率"),
    ("DGS2", "2年期国债收益率", "%", "利率"),
    ("T10Y2Y", "10年-2年利差", "%", "利率"),
    ("T10Y3M", "10年-3月利差", "%", "利率"),
    ("FEDFUNDS", "联邦基金利率", "%", "利率"),
    ("MORTGAGE30US", "30年期房贷利率", "%", "利率"),
    ("CPIAUCSL", "消费者价格指数 CPI", "指数", "通胀"),
    ("PCEPILFE", "核心PCE物价指数", "指数", "通胀"),
    ("T5YIE", "5年期盈亏平衡通胀率", "%", "通胀"),
    ("UNRATE", "失业率", "%", "就业"),
    ("PAYEMS", "非农就业人数", "千人", "就业"),
    ("ICSA", "初请失业金人数", "人", "就业"),
    ("GDPC1", "实际GDP", "十亿美元", "增长"),
    ("INDPRO", "工业生产指数", "指数", "增长"),
    ("RSAFS", "零售销售额", "百万美元", "增长"),
    ("HOUST", "新屋开工", "千套", "增长"),
    ("UMCSENT", "密歇根消费者信心", "指数", "增长"),
    ("M2SL", "M2货币供应量", "十亿美元", "货币"),
    ("GFDEBTN", "联邦政府债务", "百万美元", "货币"),
    ("VIXCLS", "VIX波动率指数", "指数", "风险"),
    ("BAMLH0A0HYM2", "高收益债利差", "%", "风险"),
    ("DTWEXBGS", "美元贸易加权指数", "指数", "风险"),
]


async def _fred_one(client: httpx.AsyncClient, sid: str, key: str) -> dict | None:
    """取单个 FRED 序列的最近两个有效观测（用于计算环比变化）。"""
    try:
        r = await client.get(_FRED, params={
            "series_id": sid, "api_key": key, "file_type": "json",
            "sort_order": "desc", "limit": 8,
        })
        r.raise_for_status()
        obs = r.json().get("observations") or []
    except (httpx.HTTPError, ValueError):
        return None
    vals = [(o.get("date"), o.get("value")) for o in obs if o.get("value") not in (".", None, "")]
    if not vals:
        return None
    try:
        latest = float(vals[0][1])
        prev = float(vals[1][1]) if len(vals) > 1 else None
    except (TypeError, ValueError):
        return None
    return {"value": latest, "date": vals[0][0],
            "prev": prev, "change": (latest - prev) if prev is not None else None}


@router.get("/fred")
async def fred_indicators():
    """FRED 22 项美国宏观指标（需 FRED_API_KEY）。"""
    if not key_store.is_configured("fred"):
        return {"indicators": [], "enabled": False,
                "note": "未配置 FRED_API_KEY。免费申请："
                        "https://fredaccount.stlouisfed.org/apikeys ，"
                        "填入根目录 .env 或在左侧「密钥」面板手动填写即可启用。"}
    ck = "eco:fred"
    if (c := _cached(ck, 1800)):        # 30 分钟
        return c
    pool_size = len(key_store.user_keys("fred")) or 1
    out: list[dict] = []
    for _ in range(pool_size):
        key = key_store.active_value("fred")
        if not key:
            break
        async with httpx.AsyncClient(timeout=30, headers=_UA, follow_redirects=True) as client:
            results = await asyncio.gather(*[_fred_one(client, s[0], key) for s in FRED_SERIES])
        out = [
            {"id": sid, "name": name, "unit": unit, "group": group, **res}
            for (sid, name, unit, group), res in zip(FRED_SERIES, results, strict=True) if res
        ]
        # 22 项指标全部拿不到数据，视为密钥失效/额度耗尽，轮换后重试一轮
        if out or not key_store.report_failure("fred", "全部指标请求失败，疑似密钥失效或额度耗尽"):
            break
    if not out:
        # 失败/空结果不按完整 TTL 缓存（审查报告 2.27）：瞬时失败缓存后会被钉住
        return {"indicators": out, "enabled": True, "count": len(out), "source": "FRED"}
    return _store(ck, {"indicators": out, "enabled": True, "count": len(out), "source": "FRED"})


# ── EIA：能源价格（需免费密钥）────────────────────────────────────────────────
# 注：EIA 对任何未带密钥的请求一律返回 403，故无密钥时无法验证路径；
#     以下按 EIA v2 官方文档实现，首次配置密钥后如有偏差请对照文档调整。
EIA_SERIES: list[tuple[str, str, str, str, str]] = [
    # (route, series_id(facet), 中文名, 单位, 频率)
    ("petroleum/pri/spt", "RWTC", "WTI 原油现货", "美元/桶", "daily"),
    ("petroleum/pri/spt", "RBRTE", "Brent 原油现货", "美元/桶", "daily"),
    ("natural-gas/pri/fut", "RNGWHHD", "亨利港天然气", "美元/百万英热", "daily"),
]


async def _eia_one(client: httpx.AsyncClient, route: str, sid: str, key: str) -> dict | None:
    try:
        r = await client.get(f"{_EIA}/{route}/data/", params={
            "api_key": key, "frequency": "daily", "data[0]": "value",
            "facets[series][]": sid, "sort[0][column]": "period",
            "sort[0][direction]": "desc", "length": 2,
        })
        r.raise_for_status()
        rows = ((r.json() or {}).get("response") or {}).get("data") or []
    except (httpx.HTTPError, ValueError):
        return None
    if not rows:
        return None
    try:
        latest = float(rows[0].get("value"))
        prev = float(rows[1].get("value")) if len(rows) > 1 and rows[1].get("value") is not None else None
    except (TypeError, ValueError):
        return None
    return {"value": latest, "date": rows[0].get("period"),
            "prev": prev, "change": (latest - prev) if prev is not None else None}


@router.get("/energy")
async def eia_energy():
    """EIA 能源价格：WTI / Brent 原油、亨利港天然气（需 EIA_API_KEY）。"""
    if not key_store.is_configured("eia"):
        return {"prices": [], "enabled": False,
                "note": "未配置 EIA_API_KEY。免费申请："
                        "https://www.eia.gov/opendata/register.php ，"
                        "填入根目录 .env 或在左侧「密钥」面板手动填写即可启用。"}
    ck = "eco:eia"
    if (c := _cached(ck, 1800)):
        return c
    pool_size = len(key_store.user_keys("eia")) or 1
    out: list[dict] = []
    for _ in range(pool_size):
        key = key_store.active_value("eia")
        if not key:
            break
        async with httpx.AsyncClient(timeout=30, headers=_UA, follow_redirects=True) as client:
            results = await asyncio.gather(*[_eia_one(client, r, s, key) for r, s, *_ in EIA_SERIES])
        out = [
            {"id": sid, "name": name, "unit": unit, **res}
            for (_route, sid, name, unit, _f), res in zip(EIA_SERIES, results, strict=True) if res
        ]
        if out or not key_store.report_failure("eia", "全部品类请求失败，疑似密钥失效或额度耗尽"):
            break
    if not out:
        # 失败/空结果不按完整 TTL 缓存（审查报告 2.27）
        return {"prices": out, "enabled": True, "count": len(out), "source": "EIA"}
    return _store(ck, {"prices": out, "enabled": True, "count": len(out), "source": "EIA"})


# ── US Treasury（免密钥）──────────────────────────────────────────────────────

@router.get("/treasury")
async def treasury():
    """美国财政部：各期限国债平均利率 + 联邦债务总额（免密钥）。"""
    ck = "eco:treasury"
    if (c := _cached(ck, 3600)):
        return c
    rates: list[dict] = []
    debt: dict | None = None
    try:
        j = await _get_json(f"{_TREASURY}/v2/accounting/od/avg_interest_rates",
                            {"sort": "-record_date", "page[size]": 40})
        rows = j.get("data") or []
        latest_date = rows[0].get("record_date") if rows else None
        seen: set[str] = set()
        for r in rows:
            if r.get("record_date") != latest_date:
                break
            desc = r.get("security_desc") or ""
            if desc in seen:
                continue
            seen.add(desc)
            try:
                rates.append({"name": desc, "rate": float(r.get("avg_interest_rate_amt")),
                              "date": r.get("record_date")})
            except (TypeError, ValueError):
                continue
    except (httpx.HTTPError, ValueError, IndexError):
        pass
    try:
        j = await _get_json(f"{_TREASURY}/v2/accounting/od/debt_to_penny",
                            {"sort": "-record_date", "page[size]": 2})
        rows = j.get("data") or []
        if rows:
            cur = float(rows[0].get("tot_pub_debt_out_amt"))
            prev = float(rows[1].get("tot_pub_debt_out_amt")) if len(rows) > 1 else None
            debt = {"total": cur, "date": rows[0].get("record_date"),
                    "change": (cur - prev) if prev is not None else None}
    except (httpx.HTTPError, ValueError, TypeError):
        pass
    if not rates and debt is None:
        # 两个上游都失败时不按完整 TTL 缓存（审查报告 2.27）
        return {"rates": rates, "debt": debt, "source": "U.S. Treasury FiscalData"}
    return _store(ck, {"rates": rates, "debt": debt, "source": "U.S. Treasury FiscalData"})


# ── World Bank（免密钥）───────────────────────────────────────────────────────

WB_INDICATORS: list[tuple[str, str, str]] = [
    ("NY.GDP.MKTP.CD", "GDP 总量", "美元"),
    ("NY.GDP.PCAP.CD", "人均 GDP（现价美元）", "美元/人"),
    ("NY.GDP.MKTP.KD.ZG", "GDP 增长率", "%"),
    ("FP.CPI.TOTL.ZG", "通货膨胀率", "%"),
    ("SL.UEM.TOTL.ZS", "失业率", "%"),
    ("MS.MIL.XPND.GD.ZS", "军费占GDP比重", "%"),
    ("NE.EXP.GNFS.ZS", "出口占GDP比重", "%"),
    ("IS.AIR.PSGR", "航空载客量（注册承运人）", "人次"),
    ("IS.AIR.DPRT", "航空起飞次数（注册承运人）", "架次"),
    ("IS.AIR.GOOD.MT.K1", "航空货运周转量", "百万吨公里"),
    ("IS.SHP.GOOD.TU", "集装箱港口运输量", "TEU"),
    ("IS.RRS.GOOD.MT.K6", "铁路货运周转量", "百万吨公里"),
    ("IS.RRS.PASG.KM", "铁路客运周转量", "百万人公里"),
    ("IS.RRS.TOTL.KM", "铁路线路长度", "公里"),
    ("SP.POP.TOTL", "人口规模", "人"),
    ("SP.DYN.CBRT.IN", "粗出生率", "‰"),
    ("SP.DYN.CDRT.IN", "粗死亡率", "‰"),
]
WB_COUNTRIES = "USA;CHN;JPN;DEU;IND;GBR;FRA;RUS;KOR;BRA"
WB_CN: dict[str, str] = {
    "United States": "美国", "China": "中国", "Japan": "日本", "Germany": "德国",
    "India": "印度", "United Kingdom": "英国", "France": "法国",
    "Russian Federation": "俄罗斯", "Korea, Rep.": "韩国", "Brazil": "巴西",
}


@router.get("/worldbank")
async def worldbank(indicator: str = Query("NY.GDP.MKTP.CD", max_length=40)):
    """世界银行：主要经济体宏观指标最新值（免密钥）。"""
    valid = {i[0] for i in WB_INDICATORS}
    if indicator not in valid:
        indicator = "NY.GDP.MKTP.CD"
    ck = f"eco:wb:{indicator}"
    if (c := _cached(ck, 86400)):       # 24 小时（年度数据）
        return c
    try:
        j = await _get_json(f"{_WORLDBANK}/country/{WB_COUNTRIES}/indicator/{indicator}",
                            {"format": "json", "mrnev": 1, "per_page": 60})
    except (httpx.HTTPError, ValueError):
        return upstream_error({"error": "World Bank 暂不可达。"})
    rows = j[1] if isinstance(j, list) and len(j) > 1 and isinstance(j[1], list) else []
    out = []
    for r in rows:
        if r.get("value") is None:
            continue
        cname = (r.get("country") or {}).get("value") or ""
        out.append({
            "country": WB_CN.get(cname, cname),
            "code": (r.get("countryiso3code") or ""),
            "year": r.get("date"),
            "value": float(r["value"]),
        })
    out.sort(key=lambda x: -x["value"])
    meta = next((i for i in WB_INDICATORS if i[0] == indicator), None)
    return _store(ck, {
        "indicator": indicator,
        "name": meta[1] if meta else indicator,
        "unit": meta[2] if meta else "",
        "values": out, "source": "World Bank",
        "note": "年度官方统计；各国最新可用年份可能不同。航空指标按注册承运人归属，不代表境内机场吞吐量；吨公里是运输周转量，TEU 是箱量。" if indicator.startswith("IS.") else "年度统计，各国最新可用年份可能不同。",
    })


@router.get("/worldbank/indicators")
async def worldbank_indicators():
    """可选的世界银行指标清单。"""
    return {"indicators": [{"id": i, "name": n, "unit": u} for i, n, u in WB_INDICATORS]}


# ── UN Comtrade（免密钥 public preview）───────────────────────────────────────
# preview 接口不返回名称字段，故自备代码→名称映射
COMMODITIES: list[tuple[str, str]] = [
    ("27", "矿物燃料/石油"),
    ("85", "电机电气设备"),
    ("84", "机械设备"),
    ("87", "车辆"),
    ("72", "钢铁"),
    ("26", "矿砂/矿渣"),
    ("10", "谷物"),
    ("30", "药品"),
    ("88", "航空器"),
    ("93", "武器弹药"),
    ("71", "贵金属/宝石"),
]
REPORTERS: list[tuple[int, str]] = [
    (842, "美国"), (156, "中国"), (276, "德国"), (392, "日本"),
    (643, "俄罗斯"), (699, "印度"), (826, "英国"), (250, "法国"),
    (410, "韩国"), (76, "巴西"),
]
_FLOW_ZH = {"X": "出口", "M": "进口"}


@router.get("/trade")
async def trade_flows(
    commodity: str = Query("27", max_length=6, description="HS 2位商品码"),
    flow: str = Query("X", pattern="^[XM]$", description="X=出口 M=进口"),
    year: int = Query(2023, ge=2000, le=2100),
):
    """UN Comtrade：主要经济体的战略商品贸易总额（免密钥 preview 接口）。

    注：preview 接口有速率限制，故各国串行请求并长时间缓存。"""
    valid_cmd = {c[0] for c in COMMODITIES}
    if commodity not in valid_cmd:
        commodity = "27"
    ck = f"eco:trade:{commodity}:{flow}:{year}"
    if (c := _cached(ck, 86400)):
        return c

    out: list[dict] = []
    for code, name in REPORTERS:
        try:
            j = await _get_json(_COMTRADE, {
                "reporterCode": code, "period": year, "flowCode": flow,
                "cmdCode": commodity, "partnerCode": 0,
            }, attempts=2)
        except (httpx.HTTPError, ValueError):
            continue
        rows = (j or {}).get("data") or []
        val = next((x.get("primaryValue") for x in rows if x.get("primaryValue")), None)
        if val:
            out.append({"country": name, "code": code, "value": float(val)})
    out.sort(key=lambda x: -x["value"])
    cname = next((c[1] for c in COMMODITIES if c[0] == commodity), commodity)
    result = {
        "commodity": commodity, "commodity_name": cname,
        "flow": flow, "flow_name": _FLOW_ZH.get(flow, flow), "year": year,
        "values": out, "source": "UN Comtrade",
    }
    if not out:
        # Comtrade 限流时全部 reporter 被跳过，空 values 是失败而非"没有贸易"——
        # 不按 24h 完整 TTL 缓存（审查报告 2.27），上游恢复后下一次请求即重算
        return result
    return _store(ck, result)


@router.get("/trade/commodities")
async def trade_commodities():
    """可选的战略商品清单（HS 2位）。"""
    return {"commodities": [{"code": c, "name": n} for c, n in COMMODITIES]}

@router.get("/transport/eurostat")
async def transport_eurostat():
    from app.services.transport_eurostat import dashboard
    return await dashboard()
