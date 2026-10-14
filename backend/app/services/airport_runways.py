"""OurAirports runway geometry. Missing data stays missing, never inferred from designators."""
import math


def number(value, minimum=None, maximum=None):
    try:
        result = float(value)
    except (TypeError, ValueError):
        return None
    if not math.isfinite(result) or (minimum is not None and result < minimum) or (maximum is not None and result > maximum):
        return None
    return result


def parse_runway(row):
    result = {
        "le": row.get("le_ident") or "", "he": row.get("he_ident") or "",
        "length_ft": number(row.get("length_ft"), 1), "width_ft": number(row.get("width_ft"), 1),
        "surface": (row.get("surface") or "").strip() or None,
        "lighted": row.get("lighted") == "1", "closed": row.get("closed") == "1",
    }
    for end in ("le", "he"):
        result[f"{end}_latitude_deg"] = number(row.get(f"{end}_latitude_deg"), -90, 90)
        result[f"{end}_longitude_deg"] = number(row.get(f"{end}_longitude_deg"), -180, 180)
        result[f"{end}_elevation_ft"] = number(row.get(f"{end}_elevation_ft"), -2000, 30000)
        result[f"{end}_heading_degT"] = number(row.get(f"{end}_heading_degT"), 0, 360)
        result[f"{end}_displaced_threshold_ft"] = number(row.get(f"{end}_displaced_threshold_ft"), 0)
    result["geometry_available"] = all(result[f"{end}_{field}"] is not None for end in ("le", "he") for field in ("latitude_deg", "longitude_deg", "heading_degT")) and result["width_ft"] is not None
    return result
