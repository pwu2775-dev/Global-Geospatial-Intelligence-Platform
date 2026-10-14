"""Daily Nasdaq Composite closes from FRED's public CSV export."""
import asyncio
import csv
import io
import math
import time
from datetime import date

import httpx

_cache = None
_lock = asyncio.Lock()


def parse_csv(text):
    reader = csv.DictReader(io.StringIO(text))
    if reader.fieldnames != ["observation_date", "NASDAQCOM"]:
        raise ValueError("Unexpected FRED export")
    rows = []
    for row in reader:
        day = date.fromisoformat(row["observation_date"]).isoformat()
        raw = row.get("NASDAQCOM")
        value = None if raw in (None, "", ".") else float(raw)
        if value is not None and (not math.isfinite(value) or value <= 0):
            raise ValueError("Invalid index")
        rows.append({"date": day, "value": value})
    rows.sort(key=lambda r: r["date"])
    if len({r["date"] for r in rows}) != len(rows):
        raise ValueError("Duplicate observations")
    valid = [r for r in rows if r["value"] is not None]
    if not valid:
        raise ValueError("Empty index")
    last = valid[-1]
    previous = valid[-2] if len(valid) > 1 else None
    change = last["value"] - previous["value"] if previous else None
    return {"source": "Nasdaq, Inc. / FRED", "date": last["date"], "value": last["value"],
            "previous_date": previous["date"] if previous else None, "change": change,
            "change_pct": change / previous["value"] * 100 if previous else None, "history": rows}


async def snapshot():
    global _cache
    async with _lock:
        if _cache and time.monotonic() - _cache[0] < 1800:
            return _cache[1]
        today = date.today()
        start = today.replace(year=today.year - 5, day=min(today.day, 28))
        async with httpx.AsyncClient(timeout=25) as client:
            response = await client.get("https://fred.stlouisfed.org/graph/fredgraph.csv",
                                        params={"id": "NASDAQCOM", "cosd": start.isoformat()})
            response.raise_for_status()
        result = parse_csv(response.text)
        _cache = (time.monotonic(), result)
        return result
