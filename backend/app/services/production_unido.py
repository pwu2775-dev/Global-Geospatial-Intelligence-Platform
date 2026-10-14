"""UNIDO published indices; dynamic catalogs, ordinary HTTP, no invented observations."""
from datetime import datetime, timezone
from copy import deepcopy
import math
import re
import time

import httpx

BASE = "https://stat.unido.org/portal"
DATASETS = {"IIP", "CIP"}
_catalog_cache = {}


async def _request(method, path, payload=None):
    async with httpx.AsyncClient(timeout=25, follow_redirects=True) as client:
        response = await client.request(method, BASE + path, json=payload)
        response.raise_for_status()
        return response.json()


async def catalog(dataset="IIP"):
    if dataset not in DATASETS:
        raise ValueError("Unsupported dataset")
    cached = _catalog_cache.get(dataset)
    if cached and time.monotonic() - cached[0] < 900:
        return deepcopy(cached[1])
    result = {"dataset": dataset, "source": "UNIDO", "source_url": BASE + "/dataset/getDataset/" + dataset,
              "license": "CC BY 4.0 (unless otherwise stated)", "checked_at": datetime.now(timezone.utc).isoformat()}
    try:
        raw = await _request("GET", "/dataset/getDataset/" + dataset)
        if not isinstance(raw.get("id"), int) or not all(isinstance(raw.get(k), list) for k in ("countries", "variables", "periods", "activities")):
            raise ValueError("Invalid upstream catalog")
        result = {**result, "status": "ok", "dataset_id": raw["id"], "name": raw.get("name"),
                "source_publication_date": raw.get("dat_ins"), "production_year": raw.get("production_year"),
                **{k: raw[k] for k in ("countries", "variables", "periods", "activities")}}
        _catalog_cache[dataset] = (time.monotonic(), deepcopy(result))
        return result
    except (httpx.HTTPError, ValueError, KeyError, TypeError):
        return {**result, "status": "unavailable", "countries": [], "variables": [], "periods": [], "activities": []}


def _period_key(period):
    match = re.fullmatch(r"(\d{4})(?: M(\d{2})| Q([1-4]))?", period)
    if not match:
        raise ValueError("Invalid upstream period")
    year, month, quarter = match.groups()
    if month and not 1 <= int(month) <= 12:
        raise ValueError("Invalid upstream month")
    return int(year), int(month or (int(quarter) * 3 if quarter else 12))


async def series(country="CHN", dataset="IIP", variable=None, activity="C", frequency="monthly", limit=24):
    directory = await catalog(dataset)
    if directory["status"] != "ok":
        return {**directory, "country": country, "time": [], "values": [], "observations": []}
    matches = [c for c in directory["countries"] if c.get("iso3") == country]
    if len(matches) != 1:
        raise ValueError("Country must match exactly one catalog ISO3")
    variable = variable or ("53" if dataset == "IIP" else "cip")
    metadata = next((v for v in directory["variables"] if v.get("c") == variable), None)
    if metadata is None:
        raise ValueError("Unsupported variable")
    if dataset == "IIP" and variable not in {"52", "53"}:
        raise ValueError("Only original and seasonally adjusted indices are supported")
    if dataset == "CIP":
        frequency, limit = "annual", min(limit, 10)
    elif activity not in {a.get("c") for a in directory["activities"]}:
        raise ValueError("Unsupported activity")
    patterns = {"monthly": r"\d{4} M\d{2}", "quarterly": r"\d{4} Q[1-4]", "annual": r"\d{4}"}
    if frequency not in patterns or not 1 <= limit <= 24:
        raise ValueError("Unsupported frequency or limit")
    periods = sorted([p for p in directory["periods"] if re.fullmatch(patterns[frequency], p)], key=_period_key)[-limit:]
    payload = {"datasetId": directory["dataset_id"], "countryCode": matches[0]["c"], "periods": periods, "fullPrecision": True}
    payload.update({"variableCode": variable, "activityCodes": [activity]} if dataset == "IIP" else {"variableCodes": [variable]})
    unit = ("index" if dataset == "IIP" else "rank" if variable in {"cipRank", "quintile"}
            else "index (0–1)" if variable == "cip" else "raw fraction (0–1)" if variable == "MVAsh"
            else "source-defined (unconverted)")
    result = {"dataset": dataset, "country": country, "country_name": matches[0].get("lang", {}).get("en"),
              "variable": variable, "variable_metadata": metadata, "activity": activity if dataset == "IIP" else None,
              "frequency": frequency, "unit": unit, "base_year": metadata.get("base_year"),
              "seasonally_adjusted": variable == "53" if dataset == "IIP" else None,
              "source": "UNIDO", "source_url": directory["source_url"], "license": directory["license"],
              "source_publication_date": directory["source_publication_date"], "checked_at": directory["checked_at"],
              "note": "Published observations may be revised. Index levels are not growth rates; missing is not zero. CIP values retain source units.",
              "time": periods, "values": [None] * len(periods), "observations": [], "status": "missing"}
    try:
        raw = await _request("POST", "/dataset/" + ("getData" if dataset == "IIP" else "getDataWithoutActivities"), payload)
        if not isinstance(raw.get("data"), list):
            raise ValueError("Invalid data response")
        rows = {}
        for row in raw["data"]:
            period, value = row.get("p"), row.get("v")
            if period not in periods or row.get("a" if dataset == "IIP" else "c") != (activity if dataset == "IIP" else variable):
                continue
            if period in rows or (value is not None and (not isinstance(value, (int, float)) or isinstance(value, bool) or not math.isfinite(value))):
                raise ValueError("Ambiguous or invalid observations")
            rows[period] = row
        result.update(values=[rows[p]["v"] if p in rows else None for p in periods], observations=[rows[p] for p in periods if p in rows],
                      status="ok" if any(row["v"] is not None for row in rows.values()) else "missing", metadata={k: raw.get(k, []) for k in ("ym", "am", "vm")})
    except (httpx.HTTPError, ValueError, TypeError, KeyError):
        result["status"] = "unavailable"
    return result
