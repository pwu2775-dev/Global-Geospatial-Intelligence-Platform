"""Eurostat inland transport statistics, fetched as bounded JSON-stat cubes."""
import asyncio
import math
import time
import httpx

BASE = "https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/"
METRICS = {
    "rail_passengers": ("rail_pa_total", {"unit": "THS_PAS"}, "铁路客运量", "千人次"),
    "rail_passenger_km": ("rail_pa_total", {"unit": "MIO_PKM"}, "铁路客运周转量", "百万人公里"),
    "rail_goods": ("rail_go_total", {"unit": "THS_T"}, "铁路货运量", "千吨"),
    "rail_goods_km": ("rail_go_total", {"unit": "MIO_TKM"}, "铁路货运周转量", "百万吨公里"),
    "road_goods": ("road_go_ta_tott", {"unit": "THS_T", "tra_type": "TOTAL", "tra_oper": "LOADED"}, "公路货运量", "千吨"),
    "road_goods_km": ("road_go_ta_tott", {"unit": "MIO_TKM", "tra_type": "TOTAL", "tra_oper": "LOADED"}, "公路货运周转量", "百万吨公里"),
    "bus_share": ("tran_hv_psmod", {"unit": "PC", "vehicle": "BUS_TOT"}, "公交与客车客运占比", "%"),
    "car_share": ("tran_hv_psmod", {"unit": "PC", "vehicle": "CAR"}, "小汽车客运占比", "%"),
    "rail_domestic_passengers": ("rail_pa_typepas", {"unit": "THS_PAS", "tra_cov": "NAT"}, "铁路国内客运量", "千人次"),
    "rail_international_passengers": ("rail_pa_typepas", {"unit": "THS_PAS", "tra_cov": "INTL"}, "铁路国际客运量", "千人次"),
    "rail_domestic_pkm": ("rail_pa_typepas", {"unit": "MIO_PKM", "tra_cov": "NAT"}, "铁路国内客运周转量", "百万人公里"),
    "rail_international_pkm": ("rail_pa_typepas", {"unit": "MIO_PKM", "tra_cov": "INTL"}, "铁路国际客运周转量", "百万人公里"),
    "train_share": ("tran_hv_psmod", {"unit": "PC", "vehicle": "TRN"}, "铁路客运占比", "%"),
    "rail_domestic_freight": ("rail_go_typeall", {"unit": "MIO_TKM", "tra_cov": "NAT"}, "铁路国内货运周转量", "百万吨公里"),
    "rail_international_freight": ("rail_go_typeall", {"unit": "MIO_TKM", "tra_cov": "INTL"}, "铁路国际货运周转量", "百万吨公里"),
    "rail_transit_freight": ("rail_go_typeall", {"unit": "MIO_TKM", "tra_cov": "TRS"}, "铁路过境货运周转量", "百万吨公里"),
    "road_domestic_freight": ("road_go_ta_tott", {"unit": "MIO_TKM", "tra_type": "TOTAL", "tra_oper": "LNAT"}, "公路国内货运周转量", "百万吨公里"),
    "road_international_freight": ("road_go_ta_tott", {"unit": "MIO_TKM", "tra_type": "TOTAL", "tra_oper": "LINTL"}, "公路国际货运周转量", "百万吨公里"),
    "road_freight_share": ("tran_hv_frmod", {"unit": "PC", "tra_mode": "ROAD"}, "公路货运方式占比", "%"),
    "rail_freight_share": ("tran_hv_frmod", {"unit": "PC", "tra_mode": "RAIL"}, "铁路货运方式占比", "%"),
    "motorway_length": ("tran_r_net", {"unit": "KM", "tra_infr": "MWAY"}, "高速公路里程", "公里"),
    "euro_rail_length": ("tran_r_net", {"unit": "KM", "tra_infr": "RL"}, "铁路线路长度", "公里"),
    "electrified_rail_length": ("tran_r_net", {"unit": "KM", "tra_infr": "RL_ELC"}, "电气化铁路长度", "公里"),
    "multitrack_rail_length": ("tran_r_net", {"unit": "KM", "tra_infr": "RL_TGE2"}, "复线及多线铁路长度", "公里"),
}
_cache = {}


def parse_cube(cube):
    ids, sizes = cube["id"], cube["size"]
    if len(ids) != len(sizes) or "geo" not in ids or "time" not in ids:
        raise ValueError("invalid Eurostat dimensions")
    categories = []
    for name, size in zip(ids, sizes, strict=True):
        index = cube["dimension"][name]["category"]["index"]
        if isinstance(index, list):
            index = {code: i for i, code in enumerate(index)}
        if len(index) != size:
            raise ValueError("invalid Eurostat category index")
        categories.append({int(i): code for code, i in index.items()})
    values = cube.get("value", {})
    items = values.items() if isinstance(values, dict) else enumerate(values)
    out = []
    for raw_index, value in items:
        if value is None:
            continue
        if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value):
            raise ValueError("invalid Eurostat value")
        index = int(raw_index)
        if index < 0 or index >= math.prod(sizes):
            raise ValueError("invalid Eurostat cell")
        coords = [0] * len(ids)
        for i in range(len(ids) - 1, -1, -1):
            coords[i], index = index % sizes[i], index // sizes[i]
        labels = {name: categories[i][coords[i]] for i, name in enumerate(ids)}
        out.append({"geo": labels["geo"], "time": labels["time"], "value": value})
    return out


async def get_metric(key):
    dataset, filters, label, unit = METRICS[key]
    cached = _cache.get(key)
    if cached and cached[0] > time.monotonic():
        return cached[1]
    try:
        async with httpx.AsyncClient(timeout=30, follow_redirects=True) as client:
            response = await client.get(BASE + dataset, params={"lang": "en", "sinceTimePeriod": "2000", "freq": "A", **filters})
            response.raise_for_status()
            rows = parse_cube(response.json())
        result = {"id": key, "label": label, "unit": unit, "dataset": dataset, "status": "ok", "rows": rows}
        _cache[key] = (time.monotonic() + 21600, result)
        return result
    except (httpx.HTTPError, ValueError, KeyError, TypeError):
        return {"id": key, "label": label, "unit": unit, "dataset": dataset, "status": "failed", "rows": []}


async def dashboard():
    return {"source": "Eurostat", "note": "欧洲及部分周边国家；货运吨数与周转量、客运人次与客公里口径不同。公路货运为装载货物口径；客运方式占比按客公里计算。缺失不补零。", "metrics": await asyncio.gather(*(get_metric(key) for key in METRICS))}
