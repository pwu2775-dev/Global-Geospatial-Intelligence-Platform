"""火星沙尘柱光学厚度：LMD（Montabone 等）逐日重建图 + 气候情景。

数据（NetCDF3 经典格式，scipy 直接读，无需新依赖）：
- 逐日重建图 dustscenario_MY{24..36}_v*.nc：每火星年 669 个火星日，3°×3°（120×60），变量 cdod610（9.3 μm 吸收柱光学厚度，
  归一到 610 Pa）、cdodrel（重建可靠度 0–1）、Ls。覆盖 1998–2022。文件头标明 CC BY-SA 3.0，须署名。
  MY24 的 Ls 0–105 是 MY25 与 MY26 的平均，不是观测；MY34 起只用 MCS 观测。
- 气候情景 dust_clim / dust_cold / dust_warm：669 火星日，5°×5°（72×36），同一物理量。

显示量：近可见光柱光学厚度 τ = 9.3 μm 吸收 × 2.6（LMD 页面给出的换算）。
每个火星年的原始文件约 57 MB，首次使用时下载并转成紧凑的 npz（uint16 τ×1000 + uint8 可靠度，约 5 MB），再删掉原件。
"""
from __future__ import annotations

import asyncio
import base64
import math
import os
import time
from collections import OrderedDict
from pathlib import Path

import httpx
import numpy as np
from app.paths import DATA_DIR as _DATA_ROOT

BASE = "https://www-mars.lmd.jussieu.fr/mars"
DATA_DIR = _DATA_ROOT / "local" / "mars_dust"
UA = {"User-Agent": "Mozilla/5.0 (GGIP solar-system research; personal use)"}

MY_MIN, MY_MAX = 24, 36
MY_FILES = {
    **{my: f"dustscenario_MY{my}_v2-0.nc" for my in range(24, 33)},
    33: "dustscenario_MY33_v2-1.nc",
    **{my: f"dustscenario_MY{my}_v2-5.nc" for my in range(34, 37)},
}
SCENARIOS = {"clim": "dust_clim.nc", "cold": "dust_cold.nc", "warm": "dust_warm.nc"}
VIS_FACTOR = 2.6
SOLS = 669
TAU_SCALE = 1000  # uint16 存 τ×1000
MAX_SERIES_YEARS = 4

SOURCE = {
    "name": "LMD 火星沙尘气候学（Montabone 等）",
    "url": f"{BASE}/dust_climatology/",
    "license": "CC BY-SA 3.0（使用须署名并注明改动）",
    "citation": [
        "Montabone, L. 等，Eight-year Climatology of Dust Optical Depth on Mars，Icarus 251，65–95（2015），doi:10.1016/j.icarus.2014.12.034",
        "Montabone, L. 等，Martian Year 34 Column Dust Climatology from Mars Climate Sounder Observations，JGR Planets（2020），doi:10.1029/2019JE006111",
    ],
}

_locks: dict[str, asyncio.Lock] = {}
_my_cache: "OrderedDict[int, dict]" = OrderedDict()
_scen_cache: dict | None = None


class DustError(RuntimeError):
    """上游不可达或数据损坏。"""


def _lock(key: str) -> asyncio.Lock:
    if key not in _locks:
        _locks[key] = asyncio.Lock()
    return _locks[key]


def npz_path(my: int) -> Path:
    return DATA_DIR / f"mars_dust_MY{my}.npz"


def scenario_path() -> Path:
    return DATA_DIR / "mars_dust_scenarios.npz"


def cached_years() -> list[int]:
    return [my for my in range(MY_MIN, MY_MAX + 1) if npz_path(my).exists()]


# ───────────────────────── NetCDF → 紧凑 npz ─────────────────────────

def _read_nc(path: Path) -> dict[str, np.ndarray]:
    from scipy.io import netcdf_file
    f = netcdf_file(str(path), "r", mmap=False)
    try:
        return {k: np.array(v[:]) for k, v in f.variables.items()}
    finally:
        f.close()


def convert_my_file(raw: Path, out: Path) -> None:
    """把一个火星年的逐日重建 NetCDF 转成紧凑 npz。"""
    v = _read_nc(raw)
    for need in ("cdod610", "cdodrel", "Ls", "longitude", "latitude"):
        if need not in v:
            raise DustError(f"{raw.name} 缺少变量 {need}")
    tau = np.clip(np.round(v["cdod610"].astype(np.float64) * VIS_FACTOR * TAU_SCALE), 0, 65535).astype(np.uint16)
    rel = np.clip(np.round(v["cdodrel"].astype(np.float64) * 255), 0, 255).astype(np.uint8)
    tmp = out.with_suffix(".tmp.npz")
    np.savez_compressed(tmp, tau=tau, rel=rel, ls=v["Ls"].astype(np.float32), lon=v["longitude"].astype(np.float32), lat=v["latitude"].astype(np.float32))
    os.replace(tmp, out)


def convert_scenarios(files: dict[str, Path], out: Path) -> None:
    arrays, ref = {}, None
    for key, p in files.items():
        v = _read_nc(p)
        arrays[key] = np.clip(np.round(v["cdod"].astype(np.float64) * VIS_FACTOR * TAU_SCALE), 0, 65535).astype(np.uint16)
        ref = ref or v
    tmp = out.with_suffix(".tmp.npz")
    np.savez_compressed(tmp, **arrays, ls=ref["Ls"].astype(np.float32), lon=ref["longitude"].astype(np.float32), lat=ref["latitude"].astype(np.float32))
    os.replace(tmp, out)


# ───────────────────────── 下载与加载 ─────────────────────────

async def _download(url: str, dest: Path) -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    part = dest.with_suffix(dest.suffix + ".part")
    try:
        async with httpx.AsyncClient(timeout=httpx.Timeout(30.0, read=300.0), follow_redirects=True, headers=UA) as client:
            async with client.stream("GET", url) as res:
                if res.status_code != 200:
                    raise DustError(f"LMD 服务器返回 {res.status_code}：{url}")
                with open(part, "wb") as fh:
                    async for chunk in res.aiter_bytes(1 << 20):
                        fh.write(chunk)
        if part.stat().st_size < 100_000:
            raise DustError("下载的文件过小，疑似不是数据文件")
        os.replace(part, dest)
    except httpx.HTTPError as exc:
        raise DustError(f"无法连接 LMD 服务器：{exc.__class__.__name__}") from exc
    finally:
        part.unlink(missing_ok=True)


async def ensure_my(my: int) -> Path:
    if not MY_MIN <= my <= MY_MAX:
        raise DustError(f"火星年 {my} 不在 MY{MY_MIN}–MY{MY_MAX} 范围内")
    out = npz_path(my)
    if out.exists():
        return out
    async with _lock(f"my{my}"):
        if out.exists():
            return out
        raw = DATA_DIR / MY_FILES[my]
        await _download(f"{BASE}/dust_climatology/dataset_v2/{MY_FILES[my]}", raw)
        try:
            await asyncio.to_thread(convert_my_file, raw, out)
        finally:
            raw.unlink(missing_ok=True)
    return out


async def ensure_scenarios() -> Path:
    out = scenario_path()
    if out.exists():
        return out
    async with _lock("scenarios"):
        if out.exists():
            return out
        files = {}
        try:
            for key, name in SCENARIOS.items():
                p = DATA_DIR / name
                await _download(f"{BASE}/dust_scenarios/dataset/{name}", p)
                files[key] = p
            await asyncio.to_thread(convert_scenarios, files, out)
        finally:
            for p in files.values():
                p.unlink(missing_ok=True)
    return out


async def load_my(my: int) -> dict:
    path = await ensure_my(my)
    if my in _my_cache:
        _my_cache.move_to_end(my)
        return _my_cache[my]
    z = await asyncio.to_thread(lambda: {k: v for k, v in np.load(path).items()})
    _my_cache[my] = z
    while len(_my_cache) > 3:
        _my_cache.popitem(last=False)
    return z


async def load_scenarios() -> dict:
    global _scen_cache
    path = await ensure_scenarios()
    if _scen_cache is None:
        _scen_cache = await asyncio.to_thread(lambda: {k: v for k, v in np.load(path).items()})
    return _scen_cache


# ───────────────────────── 采样与编码 ─────────────────────────

def bilinear(grid: np.ndarray, lons: np.ndarray, lats: np.ndarray, lat: float, lon: float) -> np.ndarray:
    """在规则经纬网上双线性采样 grid[..., ny, nx]；经度循环，纬度夹在首末行之间。返回形状 grid.shape[:-2]。"""
    nx, ny = len(lons), len(lats)
    dlon = float(lons[1] - lons[0]); dlat = float(lats[1] - lats[0])
    fx = ((lon - float(lons[0])) % 360.0) / dlon
    i0 = int(math.floor(fx)); tx = fx - i0
    i0 %= nx; i1 = (i0 + 1) % nx
    fy = min(max((lat - float(lats[0])) / dlat, 0.0), ny - 1.0)
    j0 = min(int(math.floor(fy)), ny - 2); ty = fy - j0
    g = grid.astype(np.float64)
    top = g[..., j0 + 1, i0] * (1 - tx) + g[..., j0 + 1, i1] * tx
    bot = g[..., j0, i0] * (1 - tx) + g[..., j0, i1] * tx
    return bot * (1 - ty) + top * ty


def _b64(a: np.ndarray) -> str:
    return base64.b64encode(np.ascontiguousarray(a).tobytes()).decode("ascii")


def map_payload(z: dict, my: int, soy: int) -> dict:
    """某火星年第 soy（1–669）个火星日的全球图。tau 为 uint16 小端（τ×1000），按行自南向北、每行自西向东。"""
    if not 1 <= soy <= SOLS:
        raise DustError("soy 应在 1–669 之间")
    i = soy - 1
    tau = z["tau"][i].astype("<u2")
    lon, lat = z["lon"], z["lat"]
    return {
        "my": my, "soy": soy, "ls": round(float(z["ls"][i]), 2),
        "nx": int(len(lon)), "ny": int(len(lat)),
        "lon0": round(float(lon[0]), 3), "lat0": round(float(lat[0]), 3),
        "dlon": round(float(lon[1] - lon[0]), 3), "dlat": round(float(lat[1] - lat[0]), 3),
        "scale": TAU_SCALE, "tau": _b64(tau), "rel": _b64(z["rel"][i]),
        "max_tau": round(float(tau.max()) / TAU_SCALE, 3),
    }


def scenario_map_payload(s: dict, scenario: str, soy: int) -> dict:
    """气候情景的全球图（72×36，5°）。结构与观测图相同，只是没有可靠度（rel=None）。"""
    if scenario not in SCENARIOS:
        raise DustError(f"未知情景 {scenario}")
    if not 1 <= soy <= SOLS:
        raise DustError("soy 应在 1–669 之间")
    i = soy - 1
    tau = s[scenario][i].astype("<u2")
    lon, lat = s["lon"], s["lat"]
    return {
        "scenario": scenario, "soy": soy, "ls": round(float(s["ls"][i]), 2),
        "nx": int(len(lon)), "ny": int(len(lat)),
        "lon0": round(float(lon[0]), 3), "lat0": round(float(lat[0]), 3),
        "dlon": round(float(lon[1] - lon[0]), 3), "dlat": round(float(lat[1] - lat[0]), 3),
        "scale": TAU_SCALE, "tau": _b64(tau), "rel": None,
        "max_tau": round(float(tau.max()) / TAU_SCALE, 3),
    }


def series_at(z: dict, lat: float, lon: float) -> list[float]:
    """某点一整年的 τ（669 个火星日）。"""
    v = bilinear(z["tau"], z["lon"], z["lat"], lat, lon) / TAU_SCALE
    return [round(float(x), 3) for x in v]


def rel_at(z: dict, lat: float, lon: float) -> list[float]:
    v = bilinear(z["rel"], z["lon"], z["lat"], lat, lon) / 255.0
    return [round(float(x), 2) for x in v]


def scenario_series(s: dict, lat: float, lon: float) -> dict[str, list[float]]:
    return {k: [round(float(x), 3) for x in bilinear(s[k], s["lon"], s["lat"], lat, lon) / TAU_SCALE] for k in SCENARIOS}


def meta(ls: list[float] | None = None) -> dict:
    return {
        "my_range": [MY_MIN, MY_MAX], "sols": SOLS, "vis_factor": VIS_FACTOR,
        "cached": cached_years(), "source": SOURCE, "ls": ls,
        "coverage_note": "覆盖 1998 年 7 月至 2022 年 12 月（MY24–MY36）；之后没有观测重建，界面改用气候情景。",
        "notes": [
            "τ 为近可见光柱光学厚度（9.3 μm 吸收 × 2.6），归一到 610 Pa 参考气压，便于不同海拔比较。",
            "MY24 的 Ls 0–105 是 MY25 与 MY26 的平均，不是观测。",
            "重建图由多个轨道器的观测网格化并经克里金插值得到，沙尘暴边缘与细节被抹平；不是实时数据，更不是预报。",
        ],
        "updated": time.strftime("%Y-%m-%d", time.gmtime()),
    }
