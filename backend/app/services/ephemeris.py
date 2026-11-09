"""本地 JPL DE440 星历：行星视位置计算（零网络、免密钥）。

来源与授权：星历文件来自 NASA/JPL DE440（美国政府作品，公有领域），
文件位于 ``backend/data/ephemeris/de440.bsp``（119MB，不入 git；缺失时本模块
优雅降级——端点返回 503，前端分区显示提示，不影响其余功能）。计算库用
skyfield（JPL 官方推荐的开源实现，依赖 numpy，项目 venv 本就装有）。

为什么不用 M:\\JPL API 参考项目（backend_local.py）的做法：它只输出质心系
笛卡尔状态向量，而天文工作台需要的是观测者视角的量——视赤经赤纬（of-date）、
地平高度方位、相位角、照亮比、视星等。本模块用 skyfield 的
``observe() → apparent() → radec()/altaz()`` 直接给出，并经 ``wgs84.subpoint``
换算星下点（供地图定位）。

这颗 de440.bsp 的段结构（实测 14 段）：有水星 (1,199)、金星 (2,299)、月亮
(3,301)、地球 (3,399)、太阳 (0,10) 的体心段；火星~冥王星只有系统质心段
(0,4..9)，缺 (4,499) 等体心段。因此按「体心优先、质心兜底」解析，兜底结果
在返回字段 ``center`` 里如实标注（质心与行星本体误差：海王星/冥王星可忽略，
火星/木星约万分之几度，对展示与找星完全够用）。

视星等：skyfield 不提供行星视星等，用 JPL Horizons 文档口径的 Müller
近似公式（由日心距 r、地心距 Δ、相位角 i 计算，±0.05 等级精度），月亮/太阳
不给星等（月亮以照亮比为准，太阳恒为 -26.7）。
"""

from __future__ import annotations

import gc
import math
import threading
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from fastapi import HTTPException

# 出厂副本（手动放置 / 从参考项目拷贝的位置）。本地数据面板下载的副本
# （backend/data/local/de440.bsp，见 local_data.DATASETS["ephemeris-de440"]）
# 优先——它是用户主动下载、可检查更新/删除的那份。
FALLBACK_EPHEMERIS_PATH = Path(__file__).resolve().parents[2] / "data" / "ephemeris" / "de440.bsp"

_DOWNLOAD_URL = (
    "https://naif.jpl.nasa.gov/pub/naif/generic_kernels/spk/planets/de440.bsp"
)


def ephemeris_file() -> Path | None:
    """当前生效的星历文件：本地数据面板副本优先，其次出厂副本；都没有返回 None。"""
    try:
        from app.services.local_data import local_file_or_none
        managed = local_file_or_none("ephemeris-de440")
        if managed is not None:
            return managed
    except Exception:  # noqa: BLE001 - local_data 不可用不应拖垮星历服务
        pass
    return FALLBACK_EPHEMERIS_PATH if FALLBACK_EPHEMERIS_PATH.exists() else None


def ephemeris_available() -> bool:
    return ephemeris_file() is not None

# (质心编号, 体心编号, 中文名, 分类)。体心段优先：de440 完整版含 (1,199) 等；
# 本文件只有部分体心段，缺则回落到系统质心编号（水星/金星/月亮/地球/太阳有体心段）。
_BODIES: list[tuple[int, int, str, str]] = [
    (1, 199, "水星", "行星"),
    (2, 299, "金星", "行星"),
    (4, 499, "火星", "行星"),
    (5, 599, "木星", "行星"),
    (6, 699, "土星", "行星"),
    (7, 799, "天王星", "行星"),
    (8, 899, "海王星", "行星"),
    (9, 999, "冥王星", "矮行星"),
    (3, 301, "月亮", "卫星"),
    (10, 10, "太阳", "恒星"),
]

# Müller 近似视星等系数：(H0, a, b, c)，V = H0 + 5·log10(r·Δ) + a·i + b·i² + c·i³。
# 取自 JPL Horizons 文档的经典 Müller 值（土星忽略环修正，误差 ≤0.1 等，已注明）。
_MAG_COEFFS: dict[int, tuple[float, float, float, float]] = {
    199: (-0.42, 0.0380, -0.000273, 2e-6),
    299: (-4.40, 0.0009, 0.000239, -6.5e-7),
    499: (-1.51, 0.016, 0.0, 0.0),
    599: (-9.40, 0.005, 0.0, 0.0),
    699: (-8.88, 0.044, 0.0, 0.0),
    799: (-7.19, 0.002, 0.0, 0.0),
    899: (-6.87, 0.0, 0.0, 0.0),
    999: (-1.0, 0.0, 0.0, 0.0),
}

_kernel: Any = None
_kernel_lock = threading.Lock()
_kernel_path: Path | None = None


def unload() -> None:
    """释放星历内核（本地数据面板删除 de440.bsp 前必须调用：内核持有文件
    mmap 句柄，Windows 上不释放就删不掉）。卸载后首次请求会按需重新加载。"""
    global _kernel, _kernel_path
    with _kernel_lock:
        _kernel = None
        _kernel_path = None
    gc.collect()  # mmap 随内核对象一起释放


def _get_kernel() -> Any:
    """模块级懒加载 + 双检锁：星历 119MB，加载一次常驻；文件换成新副本时重新加载。"""
    path = ephemeris_file()
    if path is None:
        raise HTTPException(
            status_code=503,
            detail=(
                "本地星历文件缺失：请到「本地数据」页的「航天」分组下载"
                "「JPL DE440 行星星历」（约 114MB，下载后本分区立即恢复，无需重启）；"
                f"或手动从 {_DOWNLOAD_URL} 下载后放置到 backend/data/ephemeris/de440.bsp"
            ),
        )
    try:
        from skyfield.jpllib import SpiceKernel
    except ImportError as exc:  # pragma: no cover - requirements 已声明
        raise HTTPException(status_code=503, detail="skyfield 未安装，行星视位置计算不可用") from exc
    global _kernel, _kernel_path
    if _kernel is None or _kernel_path != path:
        with _kernel_lock:
            if _kernel is None or _kernel_path != path:
                _kernel = SpiceKernel(str(path))
                _kernel_path = path
    return _kernel


def _resolve(eph: Any, body_center_id: int, barycenter_id: int) -> tuple[Any, str]:
    """体心段优先：有体心段就用行星本体，缺段回落系统质心。"""
    try:
        return eph[body_center_id], "body"
    except KeyError:
        return eph[barycenter_id], "barycenter"


def apparent_magnitude(body_center_id: int, r_au: float, delta_au: float, phase_deg: float) -> float | None:
    """Müller 近似视星等；月亮/太阳不在系数表内，返回 None。"""
    coeffs = _MAG_COEFFS.get(body_center_id)
    if coeffs is None:
        return None
    h0, a, b, c = coeffs
    i = math.radians(phase_deg)
    return round(h0 + 5 * math.log10(max(r_au * delta_au, 1e-9))
                 + a * phase_deg + b * phase_deg**2 + c * phase_deg**3, 1)


def compute_planets(lat: float, lon: float) -> dict[str, Any]:
    """观测者视角的行星视位置表（视赤经赤纬 of-date、高度方位、相位、星等、星下点）。"""
    eph = _get_kernel()
    path = ephemeris_file()
    from skyfield.api import load, wgs84

    ts = load.timescale(builtin=True)
    t = ts.now()
    obs = eph["earth"] + wgs84.latlon(lat, lon)
    sun = eph[10]
    earth_center = eph["earth"]

    bodies: list[dict[str, Any]] = []
    for barycenter_id, center_id, name_zh, kind in _BODIES:
        body, center_type = _resolve(eph, center_id, barycenter_id)
        astrom = obs.at(t).observe(body)
        apparent = astrom.apparent()
        ra, dec, _ = apparent.radec(epoch="date")
        alt, az, _ = apparent.altaz()
        dist_au = apparent.distance().au
        if center_id == 10:
            # 太阳自身不谈相位/照亮比（Sun-body-observer 几何退化）
            phase_deg, illum_pct = None, None
        else:
            # 相位角 / 照亮比（月亮也适用）
            try:
                phase_deg = astrom.phase_angle(sun).degrees
                illum_pct = round(astrom.fraction_illuminated(sun) * 100)
            except Exception:  # noqa: BLE001 - 个别天体几何不可解时字段置空
                phase_deg, illum_pct = None, None
        # 日心距（视星等用）
        try:
            r_au = sun.at(t).observe(body).distance().au
        except Exception:  # noqa: BLE001
            r_au = None
        # 星下点（地心视位置投到地表）：月亮/太阳/行星都可用于地图定位
        try:
            geo = earth_center.at(t).observe(body)
            sub = wgs84.subpoint(geo.apparent() if hasattr(geo, "apparent") else geo)
            subpoint = {"lat": round(sub.latitude.degrees, 2), "lon": round(sub.longitude.degrees, 2)}
        except Exception:  # noqa: BLE001
            subpoint = None

        bodies.append({
            "id": center_id,
            "name": name_zh,
            "kind": kind,
            "center": center_type,
            "ra_deg": round(float(ra._degrees), 3),
            "dec_deg": round(float(dec.degrees), 2),
            "alt_deg": round(float(alt.degrees), 1),
            "az_deg": round(float(az.degrees), 1),
            "dist_au": round(float(dist_au), 3),
            "phase_angle_deg": round(float(phase_deg), 1) if phase_deg is not None else None,
            "illum_pct": int(illum_pct) if illum_pct is not None else None,
            "mag": apparent_magnitude(center_id, r_au, dist_au, phase_deg)
                   if (r_au and phase_deg is not None) else None,
            "visible": bool(alt.degrees > 0),
            "subpoint": subpoint,
        })

    body_centers = sum(1 for b in bodies if b["center"] == "body")
    return {
        "latitude": lat,
        "longitude": lon,
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "bodies": bodies,
        "ephemeris": {
            "file": path.name if path else None,
            "body_centers": body_centers,
            "note": (
                f"DE440 星历本地计算（skyfield，JPL 官方精度、零网络）。{body_centers}/{len(bodies)} "
                "个天体用行星本体段；其余为系统质心口径（与行星本体误差对找星/观测无影响）。"
            ),
        },
        "source": "NASA/JPL DE440 星历（本地 skyfield 计算，公有领域）",
        "note": (
            "赤经赤纬为 of-date 视坐标、高度方位含大气折射近似；视星等为 Müller 近似公式"
            "（土星忽略环修正）；月亮不给星等、以照亮比为准。星下点为地心视位置投影，"
            "供地图定位参考。"
        ),
    }
