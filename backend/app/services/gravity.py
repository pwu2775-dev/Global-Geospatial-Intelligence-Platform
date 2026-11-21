"""月球与火星重力场：从 PDS 球谐系数（完全归一化）计算全球 1° 自由空气重力异常与大地水准面（月面 / 火面「等势面」）网格。

· 月球：GRAIL GRGM1200A（NASA GSFC，PDS Geosciences，degree 1200）——只流式读取前 180 阶（文件按阶排序，读到 181 阶即断开，
  约 2 MB 而非 88 MB）；180 阶对应约 30 km 的空间分辨率，与 1° 网格（月面约 30 km）相当。
· 火星：MRO JGMRO_120F（JPL，PDS，degree 120，约 90 km 分辨率）。
· 自由空气异常 Δg = GM/R²·Σ(n−1)·Σ P̄nm(sinφ)(Cnm cos mλ + Snm sin mλ)，n ≥ 2，单位 mGal，在参考半径球面上；
  大地水准面 N = R·ΣΣ…（m）。两者都去掉扁率项 C20（得到相对参考椭球的异常，否则两极与赤道的系统差会盖住一切）。
· 数据来源：NASA PDS Geosciences Node，公有领域；引用 Lemoine et al. 2014（GRGM900C/1200A 系列）、Konopliv et al. 2016（JGMRO_120F）。
"""

from __future__ import annotations

import base64
import math
from pathlib import Path
from typing import Any

import httpx
import numpy as np

MODELS: dict[str, dict[str, Any]] = {
    "moon": {
        "name": "GRGM1200A（GRAIL）", "nmax": 180,
        "url": "https://pds-geosciences.wustl.edu/grail/grail-l-lgrs-5-rdr-v1/grail_1001/shadr/gggrx_1200a_sha.tab",
        "citation": "Lemoine et al. (2014) GRL 41; Goossens et al. (2016) GRAIL GRGM1200A, NASA PDS Geosciences Node",
        "resolution_km": 30,
    },
    "mars": {
        "name": "JGMRO_120F（MRO / Odyssey / MGS 跟踪）", "nmax": 120,
        "url": "https://pds-geosciences.wustl.edu/mro/mro-m-rss-5-sdp-v1/mrors_1xxx/data/shadr/jgmro_120f_sha.tab",
        "citation": "Konopliv et al. (2016) Icarus 274; JGMRO_120F, NASA PDS Geosciences Node",
        "resolution_km": 90,
    },
}
CACHE = Path(__file__).resolve().parents[2] / "data" / "local" / "gravity"
_GRIDS: dict[tuple[str, str], dict] = {}


class GravityError(RuntimeError):
    pass


def parse_sha(lines: list[str], nmax: int) -> tuple[float, float, np.ndarray, np.ndarray]:
    """SHADR 文本 → (参考半径 km, GM km³/s², C[n,m], S[n,m])，只取到 nmax 阶。首行是头记录。"""
    head = [x for x in lines[0].replace(",", " ").split()]
    R, GM = float(head[0]), float(head[1])
    if int(float(head[5])) != 1:
        raise GravityError("系数不是完全归一化的")
    C = np.zeros((nmax + 1, nmax + 1))
    S = np.zeros((nmax + 1, nmax + 1))
    for line in lines[1:]:
        parts = line.replace(",", " ").split()
        if len(parts) < 4:
            continue
        n, m = int(parts[0]), int(parts[1])
        if n > nmax:
            break
        C[n, m], S[n, m] = float(parts[2]), float(parts[3])
    return R, GM, C, S


async def load_coeffs(body: str) -> tuple[float, float, np.ndarray, np.ndarray]:
    meta = MODELS[body]
    nmax = meta["nmax"]
    f = CACHE / f"{body}_n{nmax}.npz"
    if f.exists():
        z = np.load(f)
        return float(z["R"]), float(z["GM"]), z["C"], z["S"]
    lines: list[str] = []
    try:
        async with httpx.AsyncClient(timeout=120, follow_redirects=True) as client:
            async with client.stream("GET", meta["url"]) as r:
                r.raise_for_status()
                buf = ""
                async for chunk in r.aiter_text():
                    buf += chunk
                    *full, buf = buf.split("\n")
                    lines.extend(full)
                    if len(lines) > 2 and _degree(lines[-1]) > nmax:
                        break
    except httpx.HTTPError as exc:
        raise GravityError(f"PDS 下载失败：{exc}") from exc
    if len(lines) < 10:
        raise GravityError("PDS 返回内容过短")
    R, GM, C, S = parse_sha(lines, nmax)
    CACHE.mkdir(parents=True, exist_ok=True)
    np.savez_compressed(f, R=R, GM=GM, C=C, S=S)
    return R, GM, C, S


def _degree(line: str) -> int:
    try:
        return int(line.replace(",", " ").split()[0])
    except (ValueError, IndexError):
        return -1


def legendre(nmax: int, lat_deg: np.ndarray) -> np.ndarray:
    """完全归一化（4π）缔合勒让德函数 P̄nm(sinφ)，形状 (nmax+1, nmax+1, nlat)；不含 Condon-Shortley 相位。"""
    x = np.sin(np.radians(lat_deg))
    u = np.cos(np.radians(lat_deg))
    P = np.zeros((nmax + 1, nmax + 1, len(x)))
    P[0, 0] = 1.0
    if nmax >= 1:
        P[1, 1] = math.sqrt(3) * u
    for m in range(2, nmax + 1):
        P[m, m] = u * math.sqrt((2 * m + 1) / (2 * m)) * P[m - 1, m - 1]
    for m in range(0, nmax):
        P[m + 1, m] = x * math.sqrt(2 * m + 3) * P[m, m]
        for n in range(m + 2, nmax + 1):
            a = math.sqrt((2 * n - 1) * (2 * n + 1) / ((n - m) * (n + m)))
            b = math.sqrt((2 * n + 1) * (n + m - 1) * (n - m - 1) / ((n - m) * (n + m) * (2 * n - 3)))
            P[n, m] = a * x * P[n - 1, m] - b * P[n - 2, m]
    return P


def synthesize(C: np.ndarray, S: np.ndarray, weights: np.ndarray, lat: np.ndarray, lon: np.ndarray) -> np.ndarray:
    """Σn w_n Σm P̄nm(sinφ)(Cnm cos mλ + Snm sin mλ)，返回 (nlat, nlon)。"""
    nmax = C.shape[0] - 1
    P = legendre(nmax, lat)
    Cw, Sw = C * weights[:, None], S * weights[:, None]
    A = np.einsum("nm,nmk->km", Cw, P)          # (nlat, m)
    B = np.einsum("nm,nmk->km", Sw, P)
    m = np.arange(nmax + 1)
    lam = np.radians(lon)
    return A @ np.cos(np.outer(m, lam)) + B @ np.sin(np.outer(m, lam))


def peaks(grid: np.ndarray, lat: np.ndarray, lon: np.ndarray, sign: int, count: int = 10, sep_deg: float = 10) -> list[dict]:
    """最强的正（sign=1）或负（-1）异常，彼此相距至少 sep_deg（大圆角）。"""
    order = np.argsort(-sign * grid, axis=None)
    out: list[dict] = []
    for k in order:
        i, j = divmod(int(k), grid.shape[1])
        la, lo = float(lat[i]), float(lon[j])
        if abs(la) > 85:
            continue
        if any(_gc(la, lo, p["lat"], p["lon"]) < sep_deg for p in out):
            continue
        out.append({"lat": la, "lon": lo, "value": round(float(grid[i, j]), 1)})
        if len(out) >= count:
            break
    return out


def _gc(a1: float, o1: float, a2: float, o2: float) -> float:
    p = math.pi / 180
    c = math.sin(a1 * p) * math.sin(a2 * p) + math.cos(a1 * p) * math.cos(a2 * p) * math.cos((o1 - o2) * p)
    return math.degrees(math.acos(max(-1.0, min(1.0, c))))


async def grid(body: str, kind: str) -> dict:
    if body not in MODELS:
        raise GravityError("只支持 moon / mars")
    if kind not in ("freeair", "geoid"):
        raise GravityError("kind 须为 freeair 或 geoid")
    key = (body, kind)
    if key in _GRIDS:
        return _GRIDS[key]
    R, GM, C, S = await load_coeffs(body)
    C = C.copy()
    C[0, :] = 0
    C[1, :] = 0
    S[:2, :] = 0
    C[2, 0] = 0                                       # 去掉扁率项
    nmax = C.shape[0] - 1
    n = np.arange(nmax + 1, dtype=float)
    lat = np.arange(-90.0, 90.0 + 1e-9, 1.0)
    lon = np.arange(-180.0, 180.0, 1.0)
    if kind == "freeair":
        vals = synthesize(C, S, n - 1, lat, lon) * GM / R ** 2 * 1e8          # km/s² → mGal
        unit, scale = "mGal", 10.0
    else:
        vals = synthesize(C, S, np.ones_like(n), lat, lon) * R * 1000          # km → m
        unit, scale = "m", 10.0
    q = np.clip(np.round(vals * scale), -32767, 32767).astype("<i2")
    out = {
        "body": body, "kind": kind, "unit": unit, "model": MODELS[body]["name"], "nmax": nmax,
        "resolution_km": MODELS[body]["resolution_km"], "reference_radius_km": R, "gm": GM,
        "nx": len(lon), "ny": len(lat), "lon0": -180.0, "lat0": -90.0, "dlon": 1.0, "dlat": 1.0, "scale": scale,
        "data": base64.b64encode(q.tobytes()).decode("ascii"),
        "min": round(float(vals.min()), 1), "max": round(float(vals.max()), 1),
        "mean": round(float(np.average(vals, weights=np.repeat(np.cos(np.radians(lat))[:, None], len(lon), 1))), 2),
        "rms": round(float(np.sqrt(np.average(vals ** 2, weights=np.repeat(np.cos(np.radians(lat))[:, None], len(lon), 1)))), 1),
        "p02": round(float(np.percentile(vals, 2)), 1), "p98": round(float(np.percentile(vals, 98)), 1),
        "highs": peaks(vals, lat, lon, 1), "lows": peaks(vals, lat, lon, -1),
        "citation": MODELS[body]["citation"],
        "note": ("球谐展开至 %d 阶（约 %d km 分辨率），在参考半径 %.1f km 的球面上计算；已去掉扁率项 C20。"
                 % (nmax, MODELS[body]["resolution_km"], R)),
    }
    _GRIDS[key] = out
    return out
