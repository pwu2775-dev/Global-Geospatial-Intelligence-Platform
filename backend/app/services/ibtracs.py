"""IBTrACS CSV 的流式精简索引与历史台风查询。"""

from __future__ import annotations

import csv
import sqlite3
from pathlib import Path

from app.services.tc_category import tc_category


def _number(value: str | None, kind=float):
    try:
        return kind(value) if value not in (None, "", " ") else None
    except (TypeError, ValueError):
        return None


def _wind(row: dict[str, str]) -> int | None:
    return _number(row.get("USA_WIND"), int) if _number(row.get("USA_WIND"), int) is not None else _number(row.get("WMO_WIND"), int)


def _pres(row: dict[str, str]) -> int | None:
    return _number(row.get("USA_PRES"), int) if _number(row.get("USA_PRES"), int) is not None else _number(row.get("WMO_PRES"), int)


def _sshs(row: dict[str, str], wind: int | None) -> int | None:
    value = _number(row.get("USA_SSHS"), int)
    if value is not None and -5 <= value <= 5:
        return value
    if wind is None:
        return None
    if wind < 34: return -1
    if wind < 64: return 0
    if wind < 83: return 1
    if wind < 96: return 2
    if wind < 113: return 3
    if wind < 137: return 4
    return 5


def build_database(csv_path: Path, database_path: Path) -> dict[str, int]:
    """逐行读取 CSV 并写入 SQLite，避免把完整原始档装入内存。"""
    database_path.parent.mkdir(parents=True, exist_ok=True)
    temp = database_path.with_suffix(database_path.suffix + ".part")
    temp.unlink(missing_ok=True)
    connection = sqlite3.connect(temp)
    try:
        connection.executescript("""
            CREATE TABLE storms (sid TEXT PRIMARY KEY, name TEXT, name_upper TEXT, season INTEGER, basin TEXT,
              subbasin TEXT, start_time TEXT, end_time TEXT, max_wind_kt INTEGER, min_pres_mb INTEGER,
              max_sshs INTEGER, n_points INTEGER, landfall INTEGER);
            CREATE TABLE points (sid TEXT, t TEXT, lat REAL, lon REAL, wind_kt INTEGER, pres_mb INTEGER,
              sshs INTEGER, nature TEXT, dist2land_km INTEGER);
            CREATE INDEX idx_points_sid_t ON points(sid, t);
            CREATE INDEX idx_storms_name_upper ON storms(name_upper);
        """)
        storms: dict[str, dict] = {}
        seen: set[tuple[str, str]] = set()
        with csv_path.open("r", encoding="utf-8-sig", errors="replace", newline="") as handle:
            reader = csv.DictReader(handle)
            next(reader, None)  # 第 2 行的单位行
            for row in reader:
                if (row.get("TRACK_TYPE") or "").strip().lower() != "main":
                    continue
                sid, stamp = (row.get("SID") or "").strip(), (row.get("ISO_TIME") or "").strip()
                if not sid or not stamp or (sid, stamp) in seen:
                    continue
                lat, lon = _number(row.get("LAT")), _number(row.get("LON"))
                if lat is None or lon is None:
                    continue
                seen.add((sid, stamp))
                lon = round(((lon + 180) % 360) - 180, 4)
                wind, pressure = _wind(row), _pres(row)
                category = _sshs(row, wind)
                connection.execute("INSERT INTO points VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                    (sid, stamp, lat, lon, wind, pressure, category, row.get("NATURE") or None, _number(row.get("DIST2LAND"), int)))
                storm = storms.setdefault(sid, {"name": None, "season": _number(row.get("SEASON"), int),
                    "basin": (row.get("BASIN") or "").strip() or None, "subbasin": (row.get("SUBBASIN") or "").strip() or None,
                    "start": stamp, "end": stamp, "wind": None, "pres": None, "sshs": None, "points": 0, "landfall": 0})
                name = (row.get("NAME") or "").strip()
                if name and name != "NOT_NAMED": storm["name"] = name
                storm["end"] = stamp
                storm["points"] += 1
                if wind is not None: storm["wind"] = max(storm["wind"], wind) if storm["wind"] is not None else wind
                if pressure is not None: storm["pres"] = min(storm["pres"], pressure) if storm["pres"] is not None else pressure
                if category is not None: storm["sshs"] = max(storm["sshs"], category) if storm["sshs"] is not None else category
                distance = _number(row.get("DIST2LAND"))
                if distance is not None and distance == 0: storm["landfall"] = 1  # 路径上有点位于陆地上
        for sid, storm in storms.items():
            connection.execute("INSERT INTO storms VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (sid, storm["name"], storm["name"].upper() if storm["name"] else None, storm["season"], storm["basin"], storm["subbasin"],
                 storm["start"], storm["end"], storm["wind"], storm["pres"], storm["sshs"], storm["points"], storm["landfall"]))
        connection.commit()
        points = connection.execute("SELECT count(*) FROM points").fetchone()[0]
    finally:
        connection.close()
    temp.replace(database_path)
    return {"storms": len(storms), "points": points}


def _kmh(kt):
    """节 → km/h；缺失保持 None(绝不当 0，否则会被误判成热带低压)。"""
    return None if kt is None else kt * 1.852


def _summary(row: sqlite3.Row) -> dict:
    result = dict(row)
    category, catname, color = tc_category(_kmh(result.get("max_wind_kt")))
    result.update({"category": category, "catname": catname, "color": color, "landfall": bool(result["landfall"])})
    result.pop("name_upper", None)
    return result


def search(database_path: Path, q: str | None = None, year_from: int | None = None, year_to: int | None = None,
           basin: str | None = None, min_wind_kt: int | None = None, min_sshs: int | None = None,
           sort: str = "intensity", limit: int = 50, offset: int = 0) -> dict:
    where, values = [], []
    if q: where.append("(name_upper LIKE ? OR sid LIKE ?)"); values += [f"%{q.upper()}%", f"%{q}%"]
    if year_from is not None: where.append("season >= ?"); values.append(year_from)
    if year_to is not None: where.append("season <= ?"); values.append(year_to)
    if basin: where.append("basin = ?"); values.append(basin)
    if min_wind_kt is not None: where.append("max_wind_kt >= ?"); values.append(min_wind_kt)
    if min_sshs is not None: where.append("max_sshs >= ?"); values.append(min_sshs)
    clause = " WHERE " + " AND ".join(where) if where else ""
    order = {"recent": "season DESC, start_time DESC", "name": "name_upper ASC", "intensity": "max_wind_kt DESC"}.get(sort, "max_wind_kt DESC")
    with sqlite3.connect(database_path) as connection:
        connection.row_factory = sqlite3.Row
        total = connection.execute("SELECT count(*) FROM storms" + clause, values).fetchone()[0]
        rows = connection.execute("SELECT * FROM storms" + clause + f" ORDER BY {order} LIMIT ? OFFSET ?", values + [limit, offset]).fetchall()
    return {"total": total, "items": [_summary(row) for row in rows]}


def get_storm(database_path: Path, sid: str) -> dict | None:
    with sqlite3.connect(database_path) as connection:
        connection.row_factory = sqlite3.Row
        storm = connection.execute("SELECT * FROM storms WHERE sid = ?", [sid]).fetchone()
        if not storm: return None
        result = _summary(storm)
        points = []
        for row in connection.execute("SELECT * FROM points WHERE sid = ? ORDER BY t", [sid]):
            point = dict(row); cat, _, color = tc_category(_kmh(point["wind_kt"]))
            point.update({"category": cat, "color": color}); points.append(point)
    result["points"] = points
    features = []
    for index, point in enumerate(points):
        props = {"kind": "point", "name": result["name"], "color": point["color"], "stormcolor": result["color"],
                 "windspeed": _kmh(point["wind_kt"]), "category": point["category"], "catname": tc_category(_kmh(point["wind_kt"]))[1],
                 "time": point["t"][5:16], "forecast": 0}
        features.append({"type": "Feature", "geometry": {"type": "Point", "coordinates": [point["lon"], point["lat"]]}, "properties": props})
        if index + 1 < len(points):
            features.append({"type": "Feature", "geometry": {"type": "LineString", "coordinates": [[point["lon"], point["lat"]], [points[index + 1]["lon"], points[index + 1]["lat"]]]}, "properties": {**props, "kind": "track"}})
    result["track"] = {"type": "FeatureCollection", "features": features}
    return result


def seasons(database_path: Path) -> dict:
    names = {"WP": "西北太平洋", "EP": "东北太平洋", "NA": "北大西洋", "NI": "北印度洋", "SI": "南印度洋", "SP": "南太平洋", "SA": "南大西洋"}
    with sqlite3.connect(database_path) as connection:
        years = [row[0] for row in connection.execute("SELECT DISTINCT season FROM storms WHERE season IS NOT NULL ORDER BY season")]
        basins = [{"code": row[0], "name_zh": names.get(row[0], row[0]), "count": row[1]} for row in connection.execute("SELECT basin, count(*) FROM storms WHERE basin IS NOT NULL GROUP BY basin ORDER BY basin")]
    return {"years": years, "basins": basins}


def status(database_path: Path, built_at: str | None = None) -> dict:
    if not database_path.exists(): return {"available": False, "storms": 0, "points": 0, "from_year": None, "to_year": None, "built_at": None}
    with sqlite3.connect(database_path) as connection:
        storms, low, high = connection.execute("SELECT count(*), min(season), max(season) FROM storms").fetchone()
        points = connection.execute("SELECT count(*) FROM points").fetchone()[0]
    return {"available": True, "storms": storms, "points": points, "from_year": low, "to_year": high, "built_at": built_at}
