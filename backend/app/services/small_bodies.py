"""
小行星带 / 柯伊伯带 / 奥尔特云证据数据：NASA/JPL SBDB Query API（免密钥）。

- 全部已编号小行星的半长轴（约 90 万）→ 直方图，看柯克伍德空隙；
- H < 14 的小行星根数（约 3.3 万）→ 场景点；
- 全部 TNO 根数（约 8400）→ 场景点、a–e 图与动力学分类；
- e > 0.98 的彗星 → 1/a 分布（Oort spike）。
原始查询结果以 npz 缓存 30 天到 backend/data/local/belts/。
"""

from __future__ import annotations

import asyncio
import base64
import json
import logging
import os
import time
from pathlib import Path
from typing import Any

import httpx
import numpy as np
from app.paths import DATA_DIR

logger = logging.getLogger(__name__)

SBDB = "https://ssd-api.jpl.nasa.gov/sbdb_query.api"
CACHE = DATA_DIR / "local" / "belts"
TTL = 30 * 86400
ELEM = ["a", "e", "i", "om", "w", "ma", "epoch"]


class BeltsError(Exception):
    pass


QUERIES: dict[str, dict[str, str]] = {
    "ast_a": {"fields": "a", "sb-kind": "a", "sb-ns": "n"},
    "ast": {"fields": ",".join(ELEM + ["H"]), "sb-kind": "a", "sb-cdata": json.dumps({"AND": ["H|LT|14"]})},
    "tno": {"fields": ",".join(["full_name"] + ELEM + ["H"]), "sb-class": "TNO"},
    "comet": {"fields": "full_name,a,e,q,i", "sb-kind": "c", "sb-cdata": json.dumps({"AND": ["e|GT|0.98"]})},
}

_locks: dict[str, asyncio.Lock] = {}
_mem: dict[str, tuple[float, dict[str, Any]]] = {}


def _num(v: Any) -> float:
    try:
        return float(v)
    except (TypeError, ValueError):
        return float("nan")


async def _fetch(key: str) -> dict[str, np.ndarray]:
    """查询一次 SBDB；名称列保留为字符串数组，其余转 float64。"""
    async with httpx.AsyncClient(timeout=240, follow_redirects=True) as c:
        r = await c.get(SBDB, params=QUERIES[key])
        r.raise_for_status()
        js = r.json()
    fields, rows = js["fields"], js.get("data") or []
    out: dict[str, np.ndarray] = {}
    for k, f in enumerate(fields):
        col = [row[k] for row in rows]
        out[f] = np.array([str(s).strip() for s in col]) if f == "full_name" else np.array([_num(s) for s in col], dtype=np.float64)
    return out


def _load_npz(path: Path) -> dict[str, np.ndarray] | None:
    """读 npz 缓存；损坏（半截文件等）返回 None 并删掉坏文件（审查报告 2.30）。"""
    try:
        with np.load(path, allow_pickle=False) as z:
            return {k: z[k] for k in z.files}
    except (OSError, ValueError, EOFError, KeyError) as exc:
        logger.warning("npz 缓存损坏，删除后重新拉取：%s（%s）", path, exc)
        try:
            path.unlink(missing_ok=True)
        except OSError:
            pass
        return None


async def load(key: str) -> dict[str, np.ndarray]:
    lock = _locks.setdefault(key, asyncio.Lock())
    async with lock:
        f = CACHE / f"{key}.npz"
        if f.exists() and time.time() - f.stat().st_mtime < TTL:
            data = _load_npz(f)
            if data is not None:
                return data
            # 损坏文件已被删除：走重新拉取
        try:
            data = await _fetch(key)
        except (httpx.HTTPError, KeyError, ValueError) as exc:
            if f.exists():          # 过期缓存好过没有
                stale = _load_npz(f)
                if stale is not None:
                    return stale
            raise BeltsError(f"SBDB 查询失败：{exc}") from exc
        CACHE.mkdir(parents=True, exist_ok=True)
        # 原子写：先写 .tmp 再 os.replace（mars_dust 同款写法）。进程中途被杀/
        # 磁盘满时半截 npz 会让 30 天 TTL 内每次 load 都失败（审查报告 2.30）
        tmp = f.with_suffix(".tmp.npz")
        try:
            np.savez_compressed(tmp, **data)
            os.replace(tmp, f)
        finally:
            tmp.unlink(missing_ok=True)   # replace 失败时不留 .tmp 垃圾
        return data


def _b64(cols: list[np.ndarray]) -> str:
    """多列交错成行优先的 Float32，再 base64。"""
    return base64.b64encode(np.ascontiguousarray(np.stack(cols, axis=1), dtype=np.float32).tobytes()).decode()


def classify_tno(a: np.ndarray, e: np.ndarray) -> np.ndarray:
    """简化动力学分类：0 冥族(3:2) 1 2:1 共振 2 经典带 3 离散盘 4 独立天体(q ≥ 40) 5 其他(半人马等 a<30 / 内侧)。"""
    q = a * (1 - e)
    c = np.full(a.shape, 5, dtype=np.int8)
    c[(a >= 30) & (a < 50)] = 2
    c[(a >= 39.0) & (a <= 39.8)] = 0
    c[(a >= 47.4) & (a <= 48.2)] = 1
    c[(a >= 50) & (q < 40)] = 3
    c[(a >= 50) & (q >= 40)] = 4
    c[(a >= 30) & (a < 50) & (c == 2) & ~((a >= 42) & (a <= 48))] = 5   # 30–42 AU 的非共振天体并入「其他」
    return c


TNO_CLASSES = ["冥族（3:2）", "2:1 共振", "经典带", "离散盘", "独立天体", "其他"]
NOTABLE = ["Pluto", "Eris", "Haumea", "Makemake", "Gonggong", "Quaoar", "Sedna", "Orcus", "Arrokoth", "Leleākūhonua"]


async def belts() -> dict[str, Any]:
    hit = _mem.get("belts")
    if hit and time.time() - hit[0] < 3600:
        return hit[1]
    ast_a, ast, tno, comet = await asyncio.gather(load("ast_a"), load("ast"), load("tno"), load("comet"))

    a_all = ast_a["a"]
    a_all = a_all[np.isfinite(a_all)]
    edges = np.round(np.arange(1.5, 5.6 + 1e-9, 0.01), 3)
    hist, _ = np.histogram(a_all, bins=edges)
    zones = {
        "匈牙利族（1.78–2.0）": int(((a_all >= 1.78) & (a_all < 2.0)).sum()),
        "主带内区（2.06–2.50）": int(((a_all >= 2.06) & (a_all < 2.5)).sum()),
        "主带中区（2.50–2.82）": int(((a_all >= 2.5) & (a_all < 2.82)).sum()),
        "主带外区（2.82–3.28）": int(((a_all >= 2.82) & (a_all < 3.28)).sum()),
        "希尔达群（3.7–4.2）": int(((a_all >= 3.7) & (a_all < 4.2)).sum()),
        "木星特洛伊（5.05–5.35）": int(((a_all >= 5.05) & (a_all < 5.35)).sum()),
    }

    ok = np.all(np.isfinite(np.stack([ast[k] for k in ELEM])), axis=0) & (ast["e"] < 1)
    ast_cols = [ast[k][ok] for k in ELEM] + [np.nan_to_num(ast["H"][ok], nan=14.0)]

    tok = np.all(np.isfinite(np.stack([tno[k] for k in ELEM])), axis=0) & (tno["e"] < 1)
    tcls = classify_tno(tno["a"][tok], tno["e"][tok])
    names = tno["full_name"][tok]
    H = tno["H"][tok]
    notable = []
    for n in NOTABLE:
        idx = [k for k, s in enumerate(names) if f" {n}" in f" {s}" and "(" in s]
        if idx:
            k = idx[0]
            notable.append({"name": str(names[k]), "a": round(float(tno["a"][tok][k]), 2), "e": round(float(tno["e"][tok][k]), 3),
                            "i": round(float(tno["i"][tok][k]), 1), "H": None if not np.isfinite(H[k]) else round(float(H[k]), 2),
                            "cls": TNO_CLASSES[int(tcls[k])]})

    ca, ce = comet["a"], comet["e"]
    cok = np.isfinite(ca) & np.isfinite(ce) & (ca != 0)
    inv = 1.0 / ca[cok]                    # AU⁻¹，双曲为负
    cq = comet["q"][cok]
    cname = comet["full_name"][cok]
    far = np.where(ca[cok] > 0, ca[cok] * (1 + ce[cok]), np.nan)
    order = np.argsort(-np.nan_to_num(far, nan=-1))[:8]

    out = {
        "source": "NASA/JPL SBDB Query API",
        "fetched": int(min((CACHE / f"{k}.npz").stat().st_mtime for k in QUERIES) * 1000),
        "asteroids": {
            "count_numbered": int(a_all.size), "hist_edges": [float(edges[0]), float(edges[-1]), 0.01], "hist": hist.tolist(),
            "zones": zones, "sample_cols": ELEM + ["H"], "sample_count": int(ok.sum()), "sample": _b64(ast_cols), "sample_rule": "H < 14",
        },
        "tnos": {
            "count": int(tok.sum()), "cols": ELEM + ["H", "cls"], "data": _b64([tno[k][tok] for k in ELEM] + [np.nan_to_num(H, nan=8.0), tcls.astype(np.float64)]),
            "classes": TNO_CLASSES, "class_counts": [int((tcls == k).sum()) for k in range(len(TNO_CLASSES))], "notable": notable,
        },
        "comets": {
            "count": int(cok.sum()), "inv_a": np.round(inv, 7).tolist(), "q": np.round(cq, 3).tolist(),
            "farthest": [{"name": str(cname[k]), "aphelion_au": round(float(far[k])), "q": round(float(cq[k]), 2)} for k in order if np.isfinite(far[k])],
        },
    }
    _mem["belts"] = (time.time(), out)
    return out
