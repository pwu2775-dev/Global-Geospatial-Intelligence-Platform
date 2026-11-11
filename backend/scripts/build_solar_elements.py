"""生成太阳系目录的轨道根数快照 backend/app/services/solar_elements.json。

数据来源（全部为 NASA/JPL 公开接口，需联网，一次性离线生成后随代码发布）：
- 小行星 / 矮行星 / 彗星：JPL SBDB 日心黄道 J2000 吻切根数；
- 行星卫星：JPL Horizons 相对母星的吻切根数（ICRF 赤道系），在两年窗口内按 2 天采样，
  对平经度做线性拟合得到平均运动，避免直接用吻切平均运动带来的相位漂移。

用法：  backend/.venv/Scripts/python.exe backend/scripts/build_solar_elements.py [--verify]
"""
from __future__ import annotations

import json
import math
import re
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path

import httpx

OUT = Path(__file__).resolve().parents[1] / "app" / "services" / "solar_elements.json"
HEADERS = {"User-Agent": "GGIP/1.0 solar-catalog-builder"}
AU_KM = 149597870.7

# (id, SBDB 检索串)。id 采用 NAIF 约定：小行星 2000000+编号；冥王星 999；彗星与星际天体为本项目顺序号。
SMALL = [
    (999, "134340"), (2000001, "1"), (2136199, "136199"), (2136108, "136108"), (2136472, "136472"),
    (2225088, "225088"), (2050000, "50000"), (2090377, "90377"), (2090482, "90482"),
    (2000004, "4"), (2000002, "2"), (2000010, "10"), (2000003, "3"), (2000016, "16"), (2000433, "433"),
    (2101955, "101955"), (2162173, "162173"), (2025143, "25143"), (2065803, "65803"), (2099942, "99942"),
    (2486958, "486958"), (2000951, "951"), (2000243, "243"), (2000253, "253"), (2000021, "21"),
    (2002867, "2867"), (2004179, "4179"), (2152830, "152830"), (2052246, "52246"), (2003548, "3548"),
    (2002060, "2060"), (2469219, "469219"),
]
COMETS = [
    (1000001, "1P"), (1000002, "67P"), (1000003, "9P"), (1000004, "103P"), (1000005, "19P"), (1000006, "81P"),
    (1000007, "2P"), (1000008, "46P"), (1000009, "21P"), (1000010, "109P"), (1000011, "55P"),
    (1000012, "C/1995 O1"), (1000013, "C/2020 F3"), (1000014, "C/2023 A3"),
    (1000101, "1I"), (1000102, "2I"), (1000103, "3I"),
]
# (卫星 NAIF id, 母星中心, 母星在目录中的 id)
MOONS = [
    (401, 499, 499), (402, 499, 499),
    (501, 599, 599), (502, 599, 599), (503, 599, 599), (504, 599, 599), (505, 599, 599),
    (601, 699, 699), (602, 699, 699), (603, 699, 699), (604, 699, 699), (605, 699, 699),
    (606, 699, 699), (607, 699, 699), (608, 699, 699), (609, 699, 699),
    (701, 799, 799), (702, 799, 799), (703, 799, 799), (704, 799, 799), (705, 799, 799),
    (801, 899, 899), (802, 899, 899), (808, 899, 899),
    (901, 999, 999),
]


def sbdb(client: httpx.Client, body_id: int, sstr: str) -> dict:
    r = client.get("https://ssd-api.jpl.nasa.gov/sbdb.api", params={"sstr": sstr, "full-prec": "true", "phys-par": "true"})
    r.raise_for_status()
    data = r.json()
    orbit = data["orbit"]
    el = {e["name"]: float(e["value"]) for e in orbit["elements"] if e.get("value") not in (None, "")}
    phys = {p["name"]: p["value"] for p in data.get("phys_par", [])}
    out = {
        "id": body_id, "designation": data["object"]["fullname"].strip(), "frame": "ECLIPJ2000", "center": 10,
        "epoch_jd": float(orbit["epoch"]), "e": el["e"], "q_au": el["q"], "i": el["i"], "om": el["om"], "w": el["w"],
        "tp_jd": el["tp"], "source": "JPL SBDB",
    }
    if "diameter" in phys:
        try:
            out["diameter_km"] = float(phys["diameter"])
        except (TypeError, ValueError):
            pass
    if el["e"] < 1 and "per" in el:
        out["period_days"] = el["per"]
    return out


def horizons(client: httpx.Client, params: dict) -> str:
    base = {"format": "json", "REF_PLANE": "'FRAME'", "TIME_TYPE": "'TDB'"}
    for attempt in range(6):  # Horizons 对并发很敏感，503 时退避重试
        r = client.get("https://ssd.jpl.nasa.gov/api/horizons.api", params={**base, **params})
        if r.status_code != 503:
            break
        time.sleep(3 + attempt * 4)
    r.raise_for_status()
    result = r.json().get("result", "")
    if "$$SOE" not in result:
        raise ValueError(result[-400:])
    return result.split("$$SOE", 1)[1].split("$$EOE", 1)[0]


NUM = r"([+\-]?\d+\.\d+(?:E[+\-]\d+)?)"


def moon(client: httpx.Client, moon_id: int, center: int, parent: int) -> dict:
    text = horizons(client, {"COMMAND": f"'{moon_id}'", "EPHEM_TYPE": "'ELEMENTS'", "CENTER": f"'500@{center}'",
                             "START_TIME": "'2025-11-01'", "STOP_TIME": "'2027-11-01'", "STEP_SIZE": "'2d'"})
    rows = []
    for block in re.split(r"\n(?=\d{7}\.\d+ = A\.D\.)", text.strip()):
        jd = float(block.split("=", 1)[0])
        get = lambda key: float(re.search(rf"\b{key}\s*=\s*{NUM}", block).group(1))  # noqa: E731
        rows.append((jd, get("EC"), get("A"), get("IN"), get("OM"), get("W"), get("MA"), get("N")))
    # 平经度解缠：用吻切平均运动预测下一采样，选最近的 360° 分支。
    longs = []
    for k, row in enumerate(rows):
        lon = (row[4] + row[5] + row[6]) % 360
        if k:
            dt = (row[0] - rows[k - 1][0]) * 86400
            pred = longs[-1] + rows[k - 1][7] * dt
            lon += 360 * round((pred - lon) / 360)
        longs.append(lon)
    n = len(rows)
    t0 = rows[n // 2][0]
    xs = [r[0] - t0 for r in rows]
    mx, my = sum(xs) / n, sum(longs) / n
    slope = sum((x - mx) * (y - my) for x, y in zip(xs, longs)) / sum((x - mx) ** 2 for x in xs)
    l0 = my - slope * mx
    circ = lambda vals: math.degrees(math.atan2(sum(math.sin(math.radians(v)) for v in vals), sum(math.cos(math.radians(v)) for v in vals))) % 360  # noqa: E731
    mid = rows[n // 2]
    return {
        "id": moon_id, "frame": "ICRF", "center": parent, "epoch_jd": t0,
        "a_km": sum(r[2] for r in rows) / n, "e": sum(r[1] for r in rows) / n,
        "i": circ([r[3] for r in rows]), "om": circ([r[4] for r in rows]),
        "varpi": (mid[4] + mid[5]) % 360, "l0": l0 % 360, "n_deg_day": slope,
        "period_days": 360 / abs(slope), "source": "JPL Horizons（两年窗口平根数拟合）",
    }


def moon_position_km(el: dict, jd: float) -> tuple[float, float, float]:
    lon = el["l0"] + el["n_deg_day"] * (jd - el["epoch_jd"])
    m = math.radians((lon - el["varpi"]) % 360)
    e = el["e"]
    ecc = m
    for _ in range(20):
        ecc -= (ecc - e * math.sin(ecc) - m) / (1 - e * math.cos(ecc))
    x, y = el["a_km"] * (math.cos(ecc) - e), el["a_km"] * math.sqrt(1 - e * e) * math.sin(ecc)
    w, om, inc = math.radians(el["varpi"] - el["om"]), math.radians(el["om"]), math.radians(el["i"])
    cw, sw, co, so, ci, si = math.cos(w), math.sin(w), math.cos(om), math.sin(om), math.cos(inc), math.sin(inc)
    return ((co * cw - so * sw * ci) * x + (-co * sw - so * cw * ci) * y,
            (so * cw + co * sw * ci) * x + (-so * sw + co * cw * ci) * y,
            (sw * si) * x + (cw * si) * y)


def verify_moon(client: httpx.Client, el: dict, center: int) -> list[float]:
    """与 Horizons 真实矢量比较角误差（度），检验窗口内外的可用精度。"""
    errors = []
    for date, jd in (("2026-06-15", 2461206.5), ("2029-01-01", 2462137.5), ("2022-01-01", 2459580.5)):
        text = horizons(client, {"COMMAND": f"'{el['id']}'", "EPHEM_TYPE": "'VECTORS'", "CENTER": f"'500@{center}'",
                                 "START_TIME": f"'{date}'", "STOP_TIME": f"'{date} 00:01'", "STEP_SIZE": "'1m'"})
        m = re.search(rf"X\s*=\s*{NUM}\s+Y\s*=\s*{NUM}\s+Z\s*=\s*{NUM}", text)
        real = [float(v) for v in m.groups()]
        mine = moon_position_km(el, jd)
        dot = sum(a * b for a, b in zip(real, mine)) / (math.hypot(*real) * math.hypot(*mine))
        errors.append(round(math.degrees(math.acos(max(-1, min(1, dot)))), 2))
    return errors


def main() -> None:
    verify = "--verify" in sys.argv
    result: dict[str, dict] = {}
    failures: list[str] = []
    with httpx.Client(timeout=60, follow_redirects=True, headers=HEADERS) as client:
        def run_small(item):
            try:
                return sbdb(client, *item)
            except Exception as exc:  # noqa: BLE001
                failures.append(f"{item}: {exc}")
                return None

        def run_moon(item):
            try:
                el = moon(client, *item)
                if verify:
                    el["_verify_deg"] = verify_moon(client, el, item[1])
                return el
            except Exception as exc:  # noqa: BLE001
                failures.append(f"{item}: {exc}")
                return None

        with ThreadPoolExecutor(max_workers=4) as pool:
            for el in pool.map(run_small, SMALL + COMETS):
                if el:
                    result[str(el["id"])] = el
        with ThreadPoolExecutor(max_workers=1) as pool:
            for el in pool.map(run_moon, MOONS):
                if el:
                    if verify:
                        print(el["id"], "period", round(el["period_days"], 5), "err(deg) 2026/2029/2022:", el.pop("_verify_deg"))
                    result[str(el["id"])] = el
    payload = {"generated_at": datetime.now(timezone.utc).isoformat(),
               "note": "吻切/平根数快照，前端做二体开普勒传播；远离历元时精度下降，仅用于可视化定位。",
               "elements": result}
    OUT.write_text(json.dumps(payload, ensure_ascii=False, indent=1), encoding="utf-8")
    print("written", OUT, len(result), "bodies")
    for f in failures:
        print("FAILED", f)


if __name__ == "__main__":
    main()
