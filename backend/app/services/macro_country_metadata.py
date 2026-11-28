"""Optional country filter metadata. Source failures never invalidate the WDI directory."""
from __future__ import annotations

import asyncio
import csv
import hashlib
import io
import json
import re
import ssl
import time
from datetime import datetime, timezone

import httpx

from app.services import local_data

POLITICAL_URL = "https://ourworldindata.org/grapher/political-regime"
REGIMES = {0: "封闭型威权体制", 1: "选举型威权体制", 2: "选举民主", 3: "自由民主"}
CONTINENTS = {"Africa", "Asia", "Europe", "North America", "South America", "Oceania", "Antarctica"}
_cache: dict[str, tuple[float, dict, dict]] = {}
_locks: dict[str, asyncio.Lock] = {}
_SSL_CONTEXT = ssl.create_default_context()


def clear_cache() -> None:
    _cache.clear()
    _locks.clear()


async def _download(url: str, limit: int) -> str:
    async with httpx.AsyncClient(timeout=4, verify=_SSL_CONTEXT, follow_redirects=True,
                                 headers={"User-Agent": "GGIP/1.0"}) as client:
        async with client.stream("GET", url) as response:
            response.raise_for_status()
            chunks, size = [], 0
            async for chunk in response.aiter_bytes():
                size += len(chunk)
                if size > limit:
                    raise ValueError("metadata exceeds size limit")
                chunks.append(chunk)
            return b"".join(chunks).decode("utf-8-sig")


def parse_continents(records: object) -> dict:
    if not isinstance(records, list) or not 1 <= len(records) <= 500:
        raise ValueError("invalid geographic metadata")
    result = {}
    for row in records:
        if not isinstance(row, dict) or not re.fullmatch(r"[A-Z]{3}", str(row.get("cca3", ""))):
            continue
        values = row.get("continents")
        if values is None:
            # mledoze's actual schema uses geographic region/subregion, not WB regions.
            region, subregion = row.get("region"), row.get("subregion")
            if region == "Americas":
                region = "South America" if subregion == "South America" else (
                    "North America" if subregion in {"North America", "Northern America", "Central America", "Caribbean"} else None)
            elif region == "Antarctic":
                region = "Antarctica"
            values = [region] if region in CONTINENTS else []
        if isinstance(values, list) and values and all(v in CONTINENTS for v in values):
            result[row["cca3"]] = sorted(set(values))
    if not result:
        raise ValueError("no continent coverage")
    return result


async def _load_continents() -> tuple[dict, dict]:
    item = local_data.spec("countries-meta")
    records = await local_data.read_local_json("countries-meta")
    if records is None:
        for url in (item.source_url, *item.mirrors):
            try:
                records = json.loads(await _download(url, 3_000_000))
                return parse_continents(records), {"source": item.source_name, "url": url, "license": item.license_note}
            except (httpx.HTTPError, ValueError):
                continue
        raise ValueError("geographic metadata unavailable")
    return parse_continents(records), {"source": item.source_name, "url": item.source_url, "license": item.license_note}


def parse_political(text: str, metadata: dict) -> tuple[dict, dict]:
    columns = metadata.get("columns")
    if not isinstance(columns, dict) or not columns:
        raise ValueError("missing political metadata columns")
    column, info = next(iter(columns.items()))
    if not isinstance(info, dict):
        raise ValueError("invalid political metadata")
    title = str(info.get("titleShort") or info.get("titleLong") or column)
    if "regime" not in title.lower():
        raise ValueError("unexpected political classification")
    reader = csv.DictReader(io.StringIO(text))
    if not reader.fieldnames or not {"Code", "Year", column} <= set(reader.fieldnames):
        raise ValueError("political CSV schema does not match metadata")
    source = str(info.get("citationShort") or "V-Dem / Regimes of the World (via Our World in Data)")
    version = str(info.get("lastUpdated") or info.get("timespan") or "unknown")
    provenance = {"source": source, "url": POLITICAL_URL, "dataset_version": version,
                  "data_url": POLITICAL_URL + ".csv", "metadata_url": POLITICAL_URL + ".metadata.json",
                  "sha256": hashlib.sha256(text.encode("utf-8")).hexdigest(),
                  "license": "CC BY-SA (V-Dem data); see source metadata"}
    result = {}
    for index, row in enumerate(reader):
        if index >= 100_000:
            raise ValueError("political CSV exceeds row limit")
        code = row.get("Code", "")
        if not re.fullmatch(r"[A-Z]{3}", code):
            continue  # OWID aggregates and historical entities are not ISO country records.
        try:
            year, value = int(row["Year"]), float(row[column])
        except (ValueError, TypeError):
            continue
        if not 1900 <= year <= datetime.now(timezone.utc).year or value not in REGIMES:
            continue
        if code not in result or year > result[code]["year"]:
            result[code] = {"id": int(value), "label": REGIMES[int(value)], "year": year, **provenance}
    if not result:
        raise ValueError("political CSV has no valid observations")
    return result, provenance


async def _load_political() -> tuple[dict, dict]:
    text, raw = await asyncio.gather(_download(POLITICAL_URL + ".csv", 5_000_000),
                                    _download(POLITICAL_URL + ".metadata.json", 1_000_000))
    return parse_political(text, json.loads(raw))


async def _cached(kind: str) -> tuple[dict, dict]:
    async with _locks.setdefault(kind, asyncio.Lock()):
        existing = _cache.get(kind)
        if existing and time.monotonic() < existing[0]:
            return existing[1], existing[2]
        checked = datetime.now(timezone.utc).isoformat()
        try:
            values, provenance = await asyncio.wait_for(
                _load_continents() if kind == "continents" else _load_political(), 6)
            provenance = {**provenance, "status": "ok", "checked_at": checked}
            ttl = 12 * 3600
        except (httpx.HTTPError, ValueError, TypeError, KeyError, OSError, TimeoutError,
                csv.Error):
            values, ttl = {}, 60
            provenance = {"source": "mledoze/countries" if kind == "continents" else "V-Dem / Regimes of the World via OWID",
                          "url": local_data.spec("countries-meta").source_url if kind == "continents" else POLITICAL_URL,
                          "status": "unavailable", "checked_at": checked}
        _cache[kind] = (time.monotonic() + ttl, values, provenance)
        return values, provenance


async def enrich_countries(countries: list[dict]) -> list[dict]:
    geography, politics = await asyncio.gather(_cached("continents"), _cached("political_regime"))
    return [{**row, "continents": geography[0].get(row["code"], []),
             "political_regime": politics[0].get(row["code"]),
             "metadata_sources": {"continents": geography[1], "political_regime": politics[1]}}
            for row in countries]
