"""天体动力学：发射窗口猪排图（向量化兰伯特）与引力弹弓（飞掠）能量分析。

· 兰伯特：日心二体、零圈、顺行（转移方向与出发行星公转同向），万有变量法（Bate-Mueller-White / Vallado），
  对整张网格并行二分求 z，稳健且不需要初值。只算直接转移：不含逃逸/捕获段与深空机动，
  真实任务常有机动或断面轨道，与官方 C3 相差数 km²/s² 属正常。
· 行星位置/速度：本地 JPL DE440（skyfield，向量化时刻），与太阳系工作区场景同一星历、同一 ICRF 坐标。
· 飞掠：复用航天器完整航线（Horizons，等间隔采样），差分得日心速度与比轨道能量；到各行星距离的局部极小
  且在希尔球阈值内者为候选，再向 Horizons 取以行星为中心的细采样状态向量，求最近距离、v∞ 与偏转角。
"""

from __future__ import annotations

import json
import math
import re
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

import numpy as np

MU_SUN = 1.32712440018e11            # km³/s²
AU_KM = 149_597_870.7
DAY = 86400.0

# id: (中文名, 质心段, GM km³/s², 平均半径 km, 半长轴 AU, 希尔球半径 AU)
PLANETS: dict[int, tuple[str, int, float, float, float, float]] = {
    199: ("水星", 1, 22031.78, 2439.7, 0.387, 0.0012),
    299: ("金星", 2, 324858.59, 6051.8, 0.723, 0.0067),
    399: ("地球", 3, 398600.44, 6371.0, 1.000, 0.0100),
    499: ("火星", 4, 42828.37, 3389.5, 1.524, 0.0066),
    599: ("木星", 5, 126686534.0, 69911.0, 5.203, 0.355),
    699: ("土星", 6, 37931187.0, 58232.0, 9.537, 0.436),
    799: ("天王星", 7, 5793939.0, 25362.0, 19.19, 0.469),
    899: ("海王星", 8, 6836529.0, 24622.0, 30.07, 0.773),
}
PARKING_ALT_KM = 200.0

# 默认飞行时间范围（天），按目标
DEFAULT_TOF = {199: (60, 250), 299: (80, 250), 399: (80, 400), 499: (100, 500), 599: (500, 1500),
               699: (1200, 3600), 799: (2500, 6000), 899: (4000, 9000)}


def synodic_days(a: int, b: int) -> float:
    pa = 365.25 * PLANETS[a][4] ** 1.5
    pb = 365.25 * PLANETS[b][4] ** 1.5
    return abs(1 / (1 / pa - 1 / pb))


# ── 兰伯特 ────────────────────────────────────────────────────────────────────

def _stumpff(z: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    c = np.empty_like(z)
    s = np.empty_like(z)
    pos, neg, zero = z > 1e-8, z < -1e-8, np.abs(z) <= 1e-8
    sz = np.sqrt(z[pos])
    c[pos] = (1 - np.cos(sz)) / z[pos]
    s[pos] = (sz - np.sin(sz)) / sz ** 3
    sn = np.sqrt(-z[neg])
    c[neg] = (np.cosh(sn) - 1) / -z[neg]
    s[neg] = (np.sinh(sn) - sn) / sn ** 3
    c[zero], s[zero] = 0.5, 1 / 6
    return c, s


def lambert(r1: np.ndarray, r2: np.ndarray, tof: np.ndarray, mu: float, normal: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """向量化兰伯特（零圈）。r1, r2: (N,3) km；tof: (N,) s；normal: (N,3) 期望的角动量方向（顺行判据）。
    返回 v1, v2 (N,3) km/s；无解处为 NaN。"""
    r1n = np.linalg.norm(r1, axis=1)
    r2n = np.linalg.norm(r2, axis=1)
    cos_dth = np.clip(np.einsum("ij,ij->i", r1, r2) / (r1n * r2n), -1, 1)
    prograde = np.einsum("ij,ij->i", np.cross(r1, r2), normal) >= 0
    dth = np.where(prograde, np.arccos(cos_dth), 2 * np.pi - np.arccos(cos_dth))
    A = np.sin(dth) * np.sqrt(r1n * r2n / np.maximum(1 - np.cos(dth), 1e-12))
    sqmu = math.sqrt(mu)

    lo = np.full_like(tof, -400.0)
    hi = np.full_like(tof, 4 * math.pi ** 2 - 1e-6)
    for _ in range(90):
        z = (lo + hi) / 2
        c, s = _stumpff(z)
        y = r1n + r2n + A * (z * s - 1) / np.sqrt(c)
        ok = y > 0
        x = np.sqrt(np.where(ok, y, 0) / c)
        t = np.where(ok, (x ** 3 * s + A * np.sqrt(np.where(ok, y, 0))) / sqmu, -1.0)
        go_up = t < tof
        lo = np.where(go_up, z, lo)
        hi = np.where(go_up, hi, z)
    z = (lo + hi) / 2
    c, s = _stumpff(z)
    y = r1n + r2n + A * (z * s - 1) / np.sqrt(c)
    bad = (y <= 0) | (np.abs(A) < 1e-9) | (hi - lo > 1e-6) | (z > 4 * math.pi ** 2 - 1e-3)
    y = np.where(bad, np.nan, y)
    f = 1 - y / r1n
    g = A * np.sqrt(y / mu)
    gdot = 1 - y / r2n
    v1 = (r2 - f[:, None] * r1) / g[:, None]
    v2 = (gdot[:, None] * r2 - r1) / g[:, None]
    return v1, v2


# ── 星历 ──────────────────────────────────────────────────────────────────────

def planet_states(pid: int, ms: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """日心 ICRF 位置 (N,3) km 与速度 (N,3) km/s。"""
    from app.services.ephemeris import _get_kernel, _resolve
    from skyfield.api import load
    eph = _get_kernel()
    ts = load.timescale(builtin=True)
    dts = [datetime.fromtimestamp(m / 1000, tz=timezone.utc) for m in ms]
    t = ts.from_datetimes(dts)
    body, _ = _resolve(eph, pid, PLANETS[pid][1])
    sun = eph[10].at(t)
    b = body.at(t)
    return (b.position.km - sun.position.km).T, (b.velocity.km_per_s - sun.velocity.km_per_s).T


def departure_dv(c3: np.ndarray, pid: int) -> np.ndarray:
    """从 200 km 圆形停泊轨道出发所需的冲量（km/s）。"""
    mu, rp = PLANETS[pid][2], PLANETS[pid][3] + PARKING_ALT_KM
    return np.sqrt(c3 + 2 * mu / rp) - np.sqrt(mu / rp)


# ── 猪排图 ────────────────────────────────────────────────────────────────────

def porkchop(origin: int, target: int, dep_start: datetime, dep_end: datetime, tof_min: float, tof_max: float, n: int) -> dict[str, Any]:
    if origin == target or origin not in PLANETS or target not in PLANETS:
        raise ValueError("出发与目标须为不同的行星")
    n = max(20, min(200, n))
    d0, d1 = dep_start.timestamp() * 1000, dep_end.timestamp() * 1000
    if d1 <= d0:
        raise ValueError("出发结束日期须晚于开始日期")
    dep = np.linspace(d0, d1, n)
    arr = np.linspace(d0 + tof_min * DAY * 1000, d1 + tof_max * DAY * 1000, n)
    r1s, v1p = planet_states(origin, dep)
    r2s, v2p = planet_states(target, arr)
    I, J = np.meshgrid(np.arange(n), np.arange(n), indexing="ij")       # i: 出发, j: 到达
    tof = (arr[J] - dep[I]) / 1000
    valid = (tof >= tof_min * DAY) & (tof <= tof_max * DAY)
    ii, jj = I[valid], J[valid]
    normal = np.cross(r1s[ii], v1p[ii])
    v1, v2 = lambert(r1s[ii], r2s[jj], tof[valid], MU_SUN, normal)
    c3v = np.sum((v1 - v1p[ii]) ** 2, axis=1)
    vinf = np.linalg.norm(v2 - v2p[jj], axis=1)
    c3 = np.full((n, n), np.nan)
    va = np.full((n, n), np.nan)
    c3[ii, jj] = c3v
    va[ii, jj] = vinf
    total = departure_dv(c3, origin) + va

    def best(grid: np.ndarray) -> dict | None:
        if not np.isfinite(grid).any():
            return None
        k = int(np.nanargmin(grid))
        i, j = divmod(k, n)
        return {"dep_ms": int(dep[i]), "arr_ms": int(arr[j]), "tof_days": round(float(arr[j] - dep[i]) / 86_400_000, 1),
                "c3": round(float(c3[i, j]), 3), "vinf_arr": round(float(va[i, j]), 3), "dv_total": round(float(total[i, j]), 3)}

    def pack(g: np.ndarray) -> list[list[float | None]]:
        return [[None if not np.isfinite(v) else round(float(v), 3) for v in row] for row in g]

    return {
        "origin": origin, "target": target, "n": n,
        "dep_ms": [int(x) for x in dep], "arr_ms": [int(x) for x in arr],
        "c3": pack(c3), "vinf_arr": pack(va), "dv_total": pack(total),
        "best_c3": best(c3), "best_dv": best(total),
        "synodic_days": round(synodic_days(origin, target), 1),
        "tof_min": tof_min, "tof_max": tof_max,
        "note": "日心二体、零圈直接转移（万有变量兰伯特），不含逃逸/捕获段与深空机动；行星位置为 JPL DE440。"
                "总 Δv = 自 200 km 圆停泊轨道出发的冲量 + 到达 v∞（不含捕获）。",
    }


def transfer(origin: int, target: int, dep: datetime, arr: datetime, samples: int = 160) -> dict[str, Any]:
    d, a = np.array([dep.timestamp() * 1000]), np.array([arr.timestamp() * 1000])
    r1, v1p = planet_states(origin, d)
    r2, v2p = planet_states(target, a)
    tof = np.array([(a[0] - d[0]) / 1000])
    if tof[0] <= 0:
        raise ValueError("到达须晚于出发")
    v1, v2 = lambert(r1, r2, tof, MU_SUN, np.cross(r1, v1p))
    if not np.isfinite(v1).all():
        raise ValueError("该组日期无直接转移解")
    pts = conic_arc(r1[0], v1[0], r2[0], MU_SUN, samples)
    c3 = float(np.sum((v1[0] - v1p[0]) ** 2))
    return {"points_au": [[round(float(c) / AU_KM, 6) for c in p] for p in pts],
            "c3": round(c3, 3), "vinf_arr": round(float(np.linalg.norm(v2[0] - v2p[0])), 3),
            "dv_total": round(float(departure_dv(np.array(c3), origin) + np.linalg.norm(v2[0] - v2p[0])), 3),
            "tof_days": round(float(tof[0]) / DAY, 1), "dep_ms": int(d[0]), "arr_ms": int(a[0]),
            "v1": [round(float(x), 4) for x in v1[0]]}


def conic_arc(r1: np.ndarray, v1: np.ndarray, r2: np.ndarray, mu: float, samples: int) -> np.ndarray:
    """沿 (r1, v1) 决定的圆锥曲线，从 r1 扫到 r2 的点（按真近点角等分）。"""
    h = np.cross(r1, v1)
    hn = np.linalg.norm(h)
    e_vec = np.cross(v1, h) / mu - r1 / np.linalg.norm(r1)
    e = np.linalg.norm(e_vec)
    p = hn ** 2 / mu
    P = e_vec / e if e > 1e-8 else r1 / np.linalg.norm(r1)
    Q = np.cross(h / hn, P)
    nu1 = math.atan2(float(np.dot(r1, Q)), float(np.dot(r1, P)))
    nu2 = math.atan2(float(np.dot(r2, Q)), float(np.dot(r2, P)))
    if nu2 < nu1:
        nu2 += 2 * math.pi
    nus = np.linspace(nu1, nu2, samples)
    r = p / (1 + e * np.cos(nus))
    return r[:, None] * (np.cos(nus)[:, None] * P + np.sin(nus)[:, None] * Q)


# ── 飞掠 ──────────────────────────────────────────────────────────────────────

def energy_series(t_ms: np.ndarray, pos_km: np.ndarray) -> dict[str, np.ndarray]:
    """中心差分速度 → 日心速度、比轨道能量、当地逃逸速度。"""
    dt = np.gradient(t_ms / 1000)
    vel = np.gradient(pos_km, axis=0) / dt[:, None]
    r = np.linalg.norm(pos_km, axis=1)
    v = np.linalg.norm(vel, axis=1)
    return {"r": r, "v": v, "vel": vel, "energy": v ** 2 / 2 - MU_SUN / r, "v_esc": np.sqrt(2 * MU_SUN / r)}


def detect_encounters(t_ms: np.ndarray, pos_km: np.ndarray, vel: np.ndarray, planet_pos: dict[int, np.ndarray]) -> list[dict]:
    """到各行星距离的局部极小且在阈值内 → 候选交会；粗判类型：最近采样处相对行星的二体能量 < 0 视为被捕获（入轨），
    之后该行星不再继续找。精确类型以细采样的 v∞ 为准（见 encounter_geometry）。"""
    out = []
    step_s = float(np.median(np.diff(t_ms))) / 1000
    for pid, ppos in planet_pos.items():
        hill_km = PLANETS[pid][5] * AU_KM
        mu = PLANETS[pid][2]
        rel = pos_km - ppos
        d = np.linalg.norm(rel, axis=1)
        rel_v = np.gradient(rel, axis=0) / step_s
        rel_speed = np.linalg.norm(rel_v, axis=1)
        thresh = np.maximum(3 * hill_km, 1.5 * rel_speed * step_s)
        for i in range(1, len(d) - 1):
            if d[i] < d[i - 1] and d[i] <= d[i + 1] and d[i] < thresh[i]:
                # 采样很粗时最近点处的相对速度被差分平滑，用离开后 3 个采样内的最小相对能量判断是否被捕获
                tail = slice(i + 1, min(len(d), i + 4))
                bound = bool(np.any(rel_speed[tail] ** 2 / 2 - mu / d[tail] < 0) and np.all(d[tail] < hill_km))
                kind = "orbit" if bound else "flyby"
                out.append({"planet": pid, "index": i, "t_ms": int(t_ms[i]), "coarse_km": float(d[i]), "kind": kind})
                if kind == "orbit":
                    break
    return sorted(out, key=lambda e: e["t_ms"])


def flyby_deltas(ev: dict, t_ms: np.ndarray, series: dict[str, np.ndarray], planet_pos: dict[int, np.ndarray], pos_km: np.ndarray) -> dict:
    """飞掠前后（离开 3 倍希尔球、且相距至少 20 天的采样）的日心比轨道能量差。
    不比较前后日心速率：两处离太阳远近不同，速率差没有物理意义；速度改变量看 dv_assist。"""
    i, pid = ev["index"], ev["planet"]
    hill = 3 * PLANETS[pid][5] * AU_KM
    d = np.linalg.norm(pos_km - planet_pos[pid], axis=1)
    min_gap = 20 * 86_400_000
    b = i
    while b > 0 and (d[b] < hill or t_ms[i] - t_ms[b] < min_gap):
        b -= 1
    a = i
    while a < len(d) - 1 and (d[a] < hill or t_ms[a] - t_ms[i] < min_gap):
        a += 1
    return {"before_ms": int(t_ms[b]), "after_ms": int(t_ms[a]),
            "energy_before": round(float(series["energy"][b]), 2),
            "d_energy": round(float(series["energy"][a] - series["energy"][b]), 2),
            "energy_after": round(float(series["energy"][a]), 2)}


def parse_horizons_states(text: str) -> list[tuple[float, np.ndarray, np.ndarray]]:
    """Horizons VEC_TABLE 2 文本 → [(jd, r km, v km/s)]。"""
    sect = text.split("$$SOE", 1)[-1].split("$$EOE", 1)[0]
    out = []
    for block in re.split(r"\n(?=\d{7}\.\d+ = A\.D\.)", sect.strip()):
        jd = re.match(r"(\d{7}\.\d+)", block)
        p = re.search(r"X\s*=\s*([-+\d.E]+)\s+Y\s*=\s*([-+\d.E]+)\s+Z\s*=\s*([-+\d.E]+)", block)
        v = re.search(r"VX\s*=\s*([-+\d.E]+)\s+VY\s*=\s*([-+\d.E]+)\s+VZ\s*=\s*([-+\d.E]+)", block)
        if jd and p and v:
            out.append((float(jd.group(1)), np.array([float(x) for x in p.groups()]), np.array([float(x) for x in v.groups()])))
    return out


def encounter_geometry(states: list[tuple[float, np.ndarray, np.ndarray]], pid: int) -> dict | None:
    """行星中心的细采样 → 近拱点距离（由最近采样的状态向量按二体圆锥曲线解析求得，不受采样间隔影响）、高度、
    v∞（由能量）、偏转角 δ（双曲线：sin(δ/2) = 1/e；被捕获时为 None）、引力弹弓给出的日心速度改变量 2·v∞·sin(δ/2)。"""
    if len(states) < 3:
        return None
    rs = np.array([np.linalg.norm(s[1]) for s in states])
    k = int(np.argmin(rs))
    mu, radius = PLANETS[pid][2], PLANETS[pid][3]
    r, v = states[k][1], states[k][2]
    rn, vn = float(np.linalg.norm(r)), float(np.linalg.norm(v))
    h = np.cross(r, v)
    e_vec = np.cross(v, h) / mu - r / rn
    e = float(np.linalg.norm(e_vec))
    rp = float(np.dot(h, h)) / mu / (1 + e)
    energy = vn ** 2 / 2 - mu / rn
    vinf = math.sqrt(2 * energy) if energy > 0 else None
    defl = math.degrees(2 * math.asin(1 / e)) if e > 1 else None
    jd = states[k][0]
    return {"closest_ms": int((jd - 2440587.5) * 86_400_000), "r_min_km": round(rp, 1), "alt_km": round(rp - radius, 1),
            "ecc": round(e, 4), "vinf": round(vinf, 3) if vinf else None, "deflection_deg": round(defl, 1) if defl else None,
            "dv_assist": round(2 * vinf * math.sin(math.radians(defl) / 2), 3) if vinf and defl else None,
            "captured": energy <= 0}


CACHE_DIR = Path(__file__).resolve().parents[2] / "data" / "local" / "dynamics"


def cache_read(key: str, ttl_s: float) -> dict | None:
    p = CACHE_DIR / f"{key}.json"
    try:
        if p.exists() and time.time() - p.stat().st_mtime < ttl_s:
            return json.loads(p.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    return None


def cache_write(key: str, data: dict) -> None:
    try:
        CACHE_DIR.mkdir(parents=True, exist_ok=True)
        (CACHE_DIR / f"{key}.json").write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    except OSError:
        pass


# ── 真实任务（只录入可核实的发射/到达日期；不录入官方 C3） ─────────────────────
SITES = {
    "slc41": ("卡纳维拉尔角 SLC-41", 28.5833, -80.5829),
    "slc17": ("卡纳维拉尔角 SLC-17", 28.4470, -80.5650),
    "vafb3e": ("范登堡 SLC-3E", 34.6402, -120.5895),
    "wenchang": ("文昌 LC-101", 19.6145, 110.9510),
    "tanegashima": ("种子岛 吉信发射台", 30.4009, 130.9750),
    "baikonur31": ("拜科努尔 31 号工位", 45.9960, 63.5640),
}
MISSIONS = [
    {"name": "勇气号 MER-A", "origin": 399, "target": 499, "launch": "2003-06-10", "arrive": "2004-01-04", "site": "slc17"},
    {"name": "火星快车", "origin": 399, "target": 499, "launch": "2003-06-02", "arrive": "2003-12-25", "site": "baikonur31"},
    {"name": "机遇号 MER-B", "origin": 399, "target": 499, "launch": "2003-07-07", "arrive": "2004-01-25", "site": "slc17"},
    {"name": "好奇号 MSL", "origin": 399, "target": 499, "launch": "2011-11-26", "arrive": "2012-08-06", "site": "slc41"},
    {"name": "MAVEN", "origin": 399, "target": 499, "launch": "2013-11-18", "arrive": "2014-09-22", "site": "slc41"},
    {"name": "洞察号 InSight", "origin": 399, "target": 499, "launch": "2018-05-05", "arrive": "2018-11-26", "site": "vafb3e"},
    {"name": "希望号 Hope", "origin": 399, "target": 499, "launch": "2020-07-19", "arrive": "2021-02-09", "site": "tanegashima"},
    {"name": "天问一号", "origin": 399, "target": 499, "launch": "2020-07-23", "arrive": "2021-02-10", "site": "wenchang"},
    {"name": "毅力号 Mars 2020", "origin": 399, "target": 499, "launch": "2020-07-30", "arrive": "2021-02-18", "site": "slc41"},
    {"name": "金星快车", "origin": 399, "target": 299, "launch": "2005-11-09", "arrive": "2006-04-11", "site": "baikonur31"},
    {"name": "新视野号（木星飞掠）", "origin": 399, "target": 599, "launch": "2006-01-19", "arrive": "2007-02-28", "site": "slc41"},
]


def missions() -> list[dict]:
    out = []
    for m in MISSIONS:
        name, lat, lon = SITES[m["site"]]
        out.append({**m, "site_name": name, "site_lat": lat, "site_lon": lon,
                    "launch_ms": int(datetime.fromisoformat(m["launch"]).replace(tzinfo=timezone.utc).timestamp() * 1000),
                    "arrive_ms": int(datetime.fromisoformat(m["arrive"]).replace(tzinfo=timezone.utc).timestamp() * 1000)})
    return out


def to_dt(ms: float) -> datetime:
    return datetime.fromtimestamp(ms / 1000, tz=timezone.utc)


def horizons_window(center: int, t_ms: int, half_days: float) -> dict:
    start = to_dt(t_ms) - timedelta(days=half_days)
    stop = to_dt(t_ms) + timedelta(days=half_days)
    steps = int(min(2000, max(200, half_days * 2 * 48)))
    return {"CENTER": f"'500@{center}'", "START_TIME": f"'{start:%Y-%m-%d %H:%M}'", "STOP_TIME": f"'{stop:%Y-%m-%d %H:%M}'",
            "STEP_SIZE": f"'{steps}'"}


def escape_time(t_ms: np.ndarray, energy: np.ndarray) -> int | None:
    """日心能量由负转正、且此后一直保持为正的时刻（绕行星运动时的瞬时正能量不算逃逸）。"""
    pos = energy >= 0
    if not pos[-1]:
        return None
    k = len(pos) - 1
    while k > 0 and pos[k - 1]:
        k -= 1
    return int(t_ms[k]) if k > 0 else None
