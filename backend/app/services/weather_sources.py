"""多源天气实况聚合：Open-Meteo / OpenWeatherMap One Call / 和风天气 / MET Norway。

背景（2026-11-09）：项目点位的「当前实况 / 小时预报 / 历史」此前 100% 由 Open-Meteo
一家提供，OpenWeatherMap 的密钥只用于前端气象瓦片。本模块把 OWM 的 One Call 3.0、
和风天气 v7 实况与挪威气象局 MET Norway 的 Locationforecast 2.0 接入同一套归一化读数，
用于两件事：

1. `/weather/sources/compare` —— 四家实况交叉校验（偏差、状态、归属），单个源失败
   或没配密钥都不影响其余源；
2. `/weather/current` 的兜底 —— Open-Meteo 整体不可用时，用其余源的真实实况填充
   `CurrentWeatherResponse`，并在 `source` 里标明实际来源，绝不伪装成 Open-Meteo。
   MET Norway 免密钥，是「一个密钥都没配」时唯一的自动兜底源。

设计约束：
- 单位统一：温度 °C、风速 m/s（Open-Meteo 与和风给的是 km/h，需换算；OWM metric 与
  MET Norway 本身就是 m/s）、气压 hPa；项目 `CurrentWeatherResponse` 沿用 km/h，
  回退时再乘回 3.6。
- 缺失字段一律 `None`，不补 0；上游返回的中文错误码原样写进 note。
- 每源独立异常隔离 + 10 分钟内存缓存（One Call 数据每 10 分钟更新、免费 1000 次/天）。
- 密钥一律走 `key_store`（含 .env 回退），不下发前端；和风需要专属 API Host，
  公共 `devapi.qweather.com` 仅作兼容默认值（官方已从 2026 年起逐步停服）。
- MET Norway 免密钥但条款严格：必须带可识别的 User-Agent、坐标截断到 4 位小数、
  不得在响应 `Expires` 之前重新请求同一份预报（见 `_met_gate` 守门），
  且需按 CC BY 4.0 / NLOD 署名。它给的是数值模式的当前时刻值，不是站点实测。
"""

from __future__ import annotations

import asyncio
import logging
import time
from dataclasses import dataclass, field
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from typing import Any

import httpx

from app.services.key_store import key_store
from app.services.openmeteo import openmeteo_client

logger = logging.getLogger(__name__)

CACHE_TTL_S = 600
_TIMEOUT_S = 12.0

_OWM_URL = "https://api.openweathermap.org/data/3.0/onecall"
_QW_DEFAULT_HOST = "devapi.qweather.com"
_MET_URL = "https://api.met.no/weatherapi/locationforecast/2.0/compact"
# MET Norway 强制要求带可识别的 User-Agent（含联系方式或项目 URL），否则 403。
# 实测 2026-11-09：UA 里含 `contact:` / 邮箱 `@` / 分号会被上游 WAF 拦截，
# 这种「应用名 + 项目 URL」的简洁形式可稳定返回 200，请勿改成塞邮箱的写法。
_MET_HEADERS = {"User-Agent": "GGIP/1.0 (https://ggip.local)", "Accept": "application/json"}

# MET Norway 要求「不得早于 Expires 重新请求」：缓存住下次允许刷新时间与上次读数，
# 项目侧 10 分钟缓存过期后仍先查这道门，未到点直接复用读数，绝不打上游。
_met_gate: dict[str, tuple[float, dict]] = {}

# 每个源最多缓存的坐标粒度：0.01° ≈ 1km，足以让相邻点击复用同一份读数
_cache: dict[str, tuple[float, dict]] = {}


@dataclass
class SourceReading:
    """归一化后的一家天气实况读数。"""

    id: str
    name: str
    status: str = "ok"                 # ok | missing_key | error
    note: str = ""
    attribution: str = ""
    elapsed_ms: int | None = None
    observed_at: str | None = None
    temp_c: float | None = None
    feels_like_c: float | None = None
    humidity_pct: float | None = None
    wind_speed_ms: float | None = None
    wind_dir_deg: float | None = None
    pressure_hpa: float | None = None
    precip_mm: float | None = None
    condition: str | None = None
    capabilities: dict[str, Any] = field(default_factory=dict)

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "name": self.name,
            "status": self.status,
            "note": self.note,
            "attribution": self.attribution,
            "elapsed_ms": self.elapsed_ms,
            "observed_at": self.observed_at,
            "temp_c": self.temp_c,
            "feels_like_c": self.feels_like_c,
            "humidity_pct": self.humidity_pct,
            "wind_speed_ms": self.wind_speed_ms,
            "wind_dir_deg": self.wind_dir_deg,
            "pressure_hpa": self.pressure_hpa,
            "precip_mm": self.precip_mm,
            "condition": self.condition,
            "capabilities": self.capabilities,
        }


def _num(value: Any) -> float | None:
    """上游字段常为字符串；空串/非数字一律当缺失，不补 0。"""
    if value is None or value == "":
        return None
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def _kmh_to_ms(v: float | None) -> float | None:
    return v / 3.6 if v is not None else None


def _cache_key(source: str, lat: float, lon: float) -> str:
    return f"{source}:{lat:.2f}:{lon:.2f}"


def _cached(key: str) -> dict | None:
    hit = _cache.get(key)
    if not hit:
        return None
    ts, payload = hit
    if time.time() - ts > CACHE_TTL_S:
        _cache.pop(key, None)
        return None
    return payload


def _remember(key: str, payload: dict) -> None:
    _cache[key] = (time.time(), payload)
    if len(_cache) > 512:  # 防止无界增长
        oldest = min(_cache, key=lambda k: _cache[k][0])
        _cache.pop(oldest, None)


async def _get_json_with_headers(
    url: str, *, params: dict | None = None, headers: dict | None = None
) -> tuple[dict, httpx.Headers]:
    """单个上游 GET，同时返回响应头（MET Norway 需要读 `Expires`）。"""
    async with httpx.AsyncClient(timeout=_TIMEOUT_S, follow_redirects=True) as client:
        resp = await client.get(url, params=params, headers=headers)
        resp.raise_for_status()
        return resp.json(), resp.headers


async def _get_json(url: str, *, params: dict | None = None, headers: dict | None = None) -> dict:
    """单个上游 GET。独立成函数便于测试注入 MockTransport。"""
    data, _ = await _get_json_with_headers(url, params=params, headers=headers)
    return data


def _credential(source_id: str, field: str = "api_key") -> str:
    try:
        return (key_store.active_value(source_id, field) or "").strip()
    except (KeyError, AttributeError):
        return ""


# ── Open-Meteo（现有主源，免密钥） ─────────────────────────────────────────────
async def _read_open_meteo(lat: float, lon: float) -> SourceReading:
    r = SourceReading(
        id="open-meteo", name="Open-Meteo",
        attribution="© Open-Meteo（基于各国气象机构模式）",
        capabilities={"hourly_forecast_h": 168, "daily_forecast_d": 16,
                      "history": "Archive 约 15 年（逐小时）", "requires_key": False},
    )
    wd = await openmeteo_client.get_forecast(lat, lon, forecast_hours=0)
    if wd is None:
        r.status = "error"
        r.note = "上游未返回数据（网络/服务异常）"
        return r
    r.temp_c = wd.temperature_2m
    r.feels_like_c = wd.apparent_temperature
    r.humidity_pct = wd.relative_humidity_2m
    r.wind_speed_ms = _kmh_to_ms(wd.wind_speed_10m)   # Open-Meteo 默认 km/h
    r.wind_dir_deg = wd.wind_direction_10m
    r.pressure_hpa = wd.pressure_msl
    r.precip_mm = wd.precipitation
    r.observed_at = wd.observation_time.isoformat() if wd.observation_time else None
    if wd.weather_code is not None:
        r.condition = f"WMO {wd.weather_code}"
    return r


# ── OpenWeatherMap One Call 3.0（复用已有 openweather 密钥） ───────────────────
async def _read_openweather(lat: float, lon: float) -> SourceReading:
    r = SourceReading(
        id="openweather", name="OpenWeatherMap One Call 3.0",
        attribution="Weather data provided by OpenWeather",
        capabilities={"hourly_forecast_h": 48, "daily_forecast_d": 8,
                      "history": "Timemachine 1979-01-01 起（按时间戳单独调用）",
                      "alerts": "政府天气预警（地区相关）",
                      "free_quota": "One Call 订阅每日 1000 次免费",
                      "requires_key": True},
    )
    key = _credential("openweather")
    if not key:
        r.status = "missing_key"
        r.note = "未配置 OpenWeatherMap API Key（密钥面板 / OPENWEATHER_API_KEY）"
        return r
    params = {
        "lat": lat, "lon": lon, "appid": key, "units": "metric", "lang": "zh_cn",
        # 只取实况：预报/预警留给现有 Open-Meteo 链路，避免每次比价打满配额
        "exclude": "minutely,hourly,daily,alerts",
    }
    data = await _get_json(_OWM_URL, params=params)
    cur = data.get("current") or {}
    if not cur:
        r.status = "error"
        r.note = "上游响应缺少 current 字段"
        return r
    r.temp_c = _num(cur.get("temp"))
    r.feels_like_c = _num(cur.get("feels_like"))
    r.humidity_pct = _num(cur.get("humidity"))
    r.wind_speed_ms = _num(cur.get("wind_speed"))       # metric 单位即 m/s
    r.wind_dir_deg = _num(cur.get("wind_deg"))
    r.pressure_hpa = _num(cur.get("pressure"))
    rain = cur.get("rain") or {}
    r.precip_mm = _num(rain.get("1h")) if isinstance(rain, dict) else None
    wx = (cur.get("weather") or [{}])[0]
    r.condition = wx.get("description") if isinstance(wx, dict) else None
    dt = _num(cur.get("dt"))
    r.observed_at = datetime.fromtimestamp(dt, timezone.utc).isoformat() if dt else None
    return r


# ── 和风天气 QWeather v7 实况 ─────────────────────────────────────────────────
def _qweather_headers(key: str) -> dict:
    """官方支持 API Key 与 EdDSA 签名 JWT 两种认证，凭据形态自动判别。"""
    if key.count(".") == 2 and key.startswith("ey"):
        return {"Authorization": f"Bearer {key}"}
    return {"X-QW-Api-Key": key}


def _qweather_host() -> str:
    host = _credential("qweather", "api_host").strip()
    if not host:
        return _QW_DEFAULT_HOST
    # 允许直接粘贴控制台里的完整 URL 或带 scheme 的值
    host = host.replace("https://", "").replace("http://", "").strip().strip("/")
    return host.split("/")[0]


async def _read_qweather(lat: float, lon: float) -> SourceReading:
    r = SourceReading(
        id="qweather", name="和风天气 QWeather",
        attribution="天气数据 © 和风天气 QWeather",
        capabilities={"hourly_forecast_h": 24, "daily_forecast_d": 7,
                      "alerts": "灾害预警（分地区）", "air_quality": True,
                      "requires_key": True},
    )
    key = _credential("qweather")
    if not key:
        r.status = "missing_key"
        r.note = "未配置和风天气 API Key / JWT（密钥面板 / QWEATHER_API_KEY）"
        return r
    host = _qweather_host()
    url = f"https://{host}/v7/weather/now"
    # 和风坐标口径是「经度,纬度」，与项目 lat/lon 顺序相反
    params = {"location": f"{lon:.2f},{lat:.2f}", "lang": "zh"}
    data = await _get_json(url, params=params, headers=_qweather_headers(key))
    code = str(data.get("code", ""))
    if code != "200":
        r.status = "error"
        r.note = f"和风返回 code={code or '空'}（402/403 通常为额度或凭据问题，404 多为 Host 不对）"
        return r
    now = data.get("now") or {}
    if not now:
        r.status = "error"
        r.note = "上游响应缺少 now 字段"
        return r
    r.temp_c = _num(now.get("temp"))
    r.feels_like_c = _num(now.get("feelsLike"))
    r.humidity_pct = _num(now.get("humidity"))
    r.wind_speed_ms = _kmh_to_ms(_num(now.get("windSpeed")))   # 和风为 km/h
    r.wind_dir_deg = _num(now.get("wind360"))
    r.pressure_hpa = _num(now.get("pressure"))
    r.precip_mm = _num(now.get("precip"))
    r.condition = now.get("text")
    r.observed_at = now.get("obsTime")
    return r


# ── MET Norway / Yr Locationforecast 2.0（免密钥，CC BY 4.0 / NLOD） ───────────
# 把上游的 symbol_code（如 partlycloudy_day）转成中文，前端展示更友好，
# 同时保留原码作为兜底。注意这家的读数是「数值模式当前时刻值」，不是站点实测。
_MET_SYMBOL_ZH = {
    "clearsky": "晴", "fair": "晴间多云", "partlycloudy": "多云", "cloudy": "阴",
    "fog": "雾", "lightrain": "小雨", "rain": "雨", "heavyrain": "大雨",
    "lightrainshowers": "小阵雨", "rainshowers": "阵雨", "heavyrainshowers": "强阵雨",
    "lightsnow": "小雪", "snow": "雪", "heavysnow": "大雪", "snowshowers": "阵雪",
    "lightsleet": "小雨夹雪", "sleet": "雨夹雪", "heavysleet": "大雨夹雪",
    "lightsnowshowers": "小阵雪", "heavysnowshowers": "强阵雪",
    "thunder": "雷暴", "heavythunder": "强雷暴",
}


def _met_symbol(snap: dict) -> str | None:
    data = snap.get("data") or {}
    for span in ("next_1_hours", "next_6_hours"):
        symbol = ((data.get(span) or {}).get("summary") or {}).get("symbol_code")
        if symbol:
            base = str(symbol).split("_")[0]
            return _MET_SYMBOL_ZH.get(base, str(symbol))
    return None


def _met_revalidate_at(headers: httpx.Headers) -> float | None:
    """解析 HTTP-date 形式的 Expires；MET 要求在此之前不得重取同一份预报。"""
    raw = headers.get("expires")
    if not raw:
        return None
    try:
        dt = parsedate_to_datetime(raw)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        # 上游偶发给出很远的 Expires，最多沿用 1 小时，避免读数长期陈旧
        return min(dt.timestamp(), time.time() + 3600)
    except (TypeError, ValueError, OverflowError):
        return None


async def _read_met_norway(lat: float, lon: float) -> SourceReading:
    r = SourceReading(
        id="met-norway", name="MET Norway（Yr）",
        attribution="天气数据 © MET Norway / Yr（CC BY 4.0、NLOD）",
        capabilities={"hourly_forecast_h": 240, "daily_forecast_d": 9,
                      "coverage": "全球；北欧精度最佳", "requires_key": False,
                      "kind": "数值模式当前时刻值，非站点实测",
                      "license": "CC BY 4.0 / NLOD（须署名）"},
    )
    gate_key = _cache_key("met-norway", lat, lon)
    gate = _met_gate.get(gate_key)
    if gate and time.time() < gate[0]:
        cached = {k: v for k, v in gate[1].items() if k != "elapsed_ms"}
        reuse = SourceReading(**cached)
        reuse.note = "沿用上次读数（遵守上游 Expires 缓存策略，未到刷新时间）"
        return reuse

    # 坐标按 MET 条款截断到 4 位小数（约 11m），也提高缓存命中率
    data, headers = await _get_json_with_headers(
        _MET_URL, params={"lat": f"{lat:.4f}", "lon": f"{lon:.4f}"}, headers=_MET_HEADERS,
    )
    series = (data.get("properties") or {}).get("timeseries") or []
    if not series:
        r.status = "error"
        r.note = "上游响应缺少 properties.timeseries"
        return r
    snap = series[0] or {}
    details = ((snap.get("data") or {}).get("instant") or {}).get("details") or {}
    if not details:
        r.status = "error"
        r.note = "上游响应缺少 instant.details"
        return r
    r.temp_c = _num(details.get("air_temperature"))
    r.humidity_pct = _num(details.get("relative_humidity"))
    r.wind_speed_ms = _num(details.get("wind_speed"))              # MET 原生 m/s
    r.wind_dir_deg = _num(details.get("wind_from_direction"))
    r.pressure_hpa = _num(details.get("air_pressure_at_sea_level"))
    precip = ((snap.get("data") or {}).get("next_1_hours") or {}).get("details") or {}
    r.precip_mm = _num(precip.get("precipitation_amount"))
    r.condition = _met_symbol(snap)
    r.observed_at = snap.get("time")                              # 模式时刻（UTC）
    expires = _met_revalidate_at(headers)
    if expires:
        _met_gate[gate_key] = (expires, r.to_dict())
        if len(_met_gate) > 512:
            _met_gate.pop(next(iter(_met_gate)), None)
    return r


_READERS = {
    "open-meteo": _read_open_meteo,
    "openweather": _read_openweather,
    "qweather": _read_qweather,
    "met-norway": _read_met_norway,
}


async def _safe_read(source: str, lat: float, lon: float) -> dict:
    key = _cache_key(source, lat, lon)
    hit = _cached(key)
    if hit:
        return hit
    started = time.perf_counter()
    try:
        reading = await _READERS[source](lat, lon)
    except httpx.HTTPStatusError as exc:
        reading = SourceReading(id=source, name=source, status="error",
                                note=f"上游 HTTP {exc.response.status_code}")
    except (httpx.HTTPError, ValueError, KeyError, TypeError) as exc:
        reading = SourceReading(id=source, name=source, status="error",
                                note=f"上游请求失败：{type(exc).__name__}")
    except Exception as exc:  # noqa: BLE001 — 单个源绝不能拖垮整次聚合
        logger.warning("天气源 %s 读取异常: %s", source, exc)
        reading = SourceReading(id=source, name=source, status="error",
                                note=f"读取异常：{type(exc).__name__}")
    reading.elapsed_ms = round((time.perf_counter() - started) * 1000)
    payload = reading.to_dict()
    # 错误/缺密钥只短暂缓存，避免配置好密钥后还要等 10 分钟
    if reading.status == "ok":
        _remember(key, payload)
    return payload


async def compare(lat: float, lon: float) -> dict:
    """并发取四家实况，返回归一化读数与温度离散度。"""
    readings = await asyncio.gather(
        *(_safe_read(s, lat, lon) for s in _READERS), return_exceptions=False,
    )
    temps = [r["temp_c"] for r in readings if r["status"] == "ok" and r["temp_c"] is not None]
    spread = None
    if len(temps) >= 2:
        spread = round(max(temps) - min(temps), 2)
    return {
        "lat": lat,
        "lon": lon,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "cache_ttl_s": CACHE_TTL_S,
        "sources": list(readings),
        "ok_count": sum(1 for r in readings if r["status"] == "ok"),
        "temp_spread_c": spread,
        "notes": [
            "各源观测时刻、站点/模式口径不同，数值差异属正常，不作真值判定",
            "Open-Meteo 与和风风速原始单位为 km/h，此处统一换算为 m/s；OWM 与 MET Norway 原生即 m/s",
            "MET Norway 为数值模式的当前时刻预报值（非站点实测），并遵守上游 Expires 缓存策略",
            "未配置密钥的源显示「未配置」，不会伪造数据",
        ],
    }


async def fallback_current(lat: float, lon: float) -> SourceReading | None:
    """Open-Meteo 挂掉时的实况兜底：已配置的站点实况源优先，免密钥 MET Norway 垫底。

    顺序理由：OWM 是站点实况；和风国内直连，代理整体故障时也还能通；
    MET Norway 免密钥、一个密钥都没配时仍能顶上，但给的是模式值，放最后。
    """
    for source in ("openweather", "qweather", "met-norway"):
        payload = await _safe_read(source, lat, lon)
        if payload.get("status") != "ok":
            continue
        return SourceReading(**{k: v for k, v in payload.items() if k != "elapsed_ms"})
    return None


_WMO_RULES = (
    (("雷", "thunder"), 95),
    (("雪", "snow", "sleet", "冻雨"), 71),
    (("暴雨", "大雨", "heavy rain"), 65),
    (("雨", "rain", "drizzle", "阵雨", "shower"), 61),
    (("雾", "霾", "fog", "haze", "mist"), 45),
    (("阴", "overcast"), 3),
    (("多云", "cloud", "少云"), 2),
    (("晴", "clear", "sun"), 0),
)


def condition_to_wmo(text: str | None) -> int | None:
    """把天气现象文字近似映射到 WMO code，仅用于界面图标；未知返回 None。"""
    if not text:
        return None
    low = text.lower()
    for keys, code in _WMO_RULES:
        if any(k in low for k in keys):
            return code
    return None


def to_current_payload(r: SourceReading, lat: float, lon: float) -> dict:
    """把兜底读数映射成 `CurrentWeatherResponse` 字段（风速还原为项目用的 km/h）。"""
    observed: datetime | None = None
    if r.observed_at:
        try:
            observed = datetime.fromisoformat(str(r.observed_at).replace("Z", "+00:00"))
        except ValueError:
            observed = None
    return {
        "latitude": lat,
        "longitude": lon,
        "temperature_2m": r.temp_c,
        "apparent_temperature": r.feels_like_c,
        "relative_humidity_2m": r.humidity_pct,
        "precipitation": r.precip_mm,
        "rain": None,
        "snowfall": None,
        "pressure_msl": r.pressure_hpa,
        "cloud_cover": None,
        "wind_speed_10m": r.wind_speed_ms * 3.6 if r.wind_speed_ms is not None else None,
        "wind_direction_10m": r.wind_dir_deg,
        "wind_gusts_10m": None,
        "weather_code": condition_to_wmo(r.condition),
        "observation_time": observed or datetime.now(timezone.utc),
        "source": f"{r.id}（Open-Meteo 不可用时的实况兜底）",
    }


# ── 官方气象预警（Open-Meteo 明确不提供；点位详情面板此前也没有） ────────────────
# 2026-11-09 核实：OpenWeatherMap One Call 3.0 的 alerts 段是各国官方政府预警；
# 和风天气「实时天气预警 v1」覆盖全球官方预警（含中国大陆），而旧版 v7 预警
# 已于 2026-10-01 全面停服，必须走 /weatheralert/v1/current/{lat}/{lon}。
_QW_ALERT_PATH = "weatheralert/v1/current"
_OWM_ALERT_ATTR = "Weather data provided by OpenWeather（各国官方预警）"
_QW_ALERT_ATTR = "天气预警 © 和风天气 QWeather（以官方发布为准）"
_ALERT_SEVERITY_RANK = {"extreme": 4, "severe": 3, "moderate": 2, "minor": 1, "unknown": 0}


def _ts_iso(value: Any) -> str | None:
    """OWM 的 start/end 是 Unix 秒；和风的 ISO 字符串原样返回。"""
    if isinstance(value, str):
        return value or None
    n = _num(value)
    if n is None:
        return None
    try:
        return datetime.fromtimestamp(n, timezone.utc).isoformat()
    except (OverflowError, OSError, ValueError):
        return None


def _norm_owm_alert(a: dict) -> dict:
    event = a.get("event") or "天气预警"
    start = _ts_iso(a.get("start"))
    end = _ts_iso(a.get("end"))
    tags = a.get("tags") if isinstance(a.get("tags"), list) else []
    return {
        "id": f"owm:{a.get('sender_name', '')}:{event}:{a.get('start', '')}",
        "source": "openweather", "source_name": "OpenWeatherMap 官方预警",
        "sender": a.get("sender_name"), "event": event, "headline": event,
        "severity": None, "urgency": None, "certainty": None, "color": None,
        "message_type": None,
        "issued_at": None, "effective_at": start, "onset_at": None, "expire_at": end,
        "description": a.get("description"), "instruction": None, "criteria": None,
        "tags": tags, "attribution": _OWM_ALERT_ATTR,
    }


def _norm_qw_alert(a: dict, attributions: list[str]) -> dict:
    etype = a.get("eventType") or {}
    mtype = a.get("messageType") or {}
    color = a.get("color") or {}
    return {
        "id": f"qweather:{a.get('id') or a.get('headline')}",
        "source": "qweather", "source_name": "和风天气官方预警",
        "sender": a.get("senderName"), "event": etype.get("name"),
        "headline": a.get("headline") or etype.get("name") or "天气预警",
        "severity": a.get("severity"), "urgency": a.get("urgency"),
        "certainty": a.get("certainty"), "color": color.get("code"),
        "message_type": mtype.get("code"),
        "issued_at": _ts_iso(a.get("issuedTime")),
        "effective_at": _ts_iso(a.get("effectiveTime")),
        "onset_at": _ts_iso(a.get("onsetTime")),
        "expire_at": _ts_iso(a.get("expireTime")),
        "description": a.get("description"), "instruction": a.get("instruction"),
        "criteria": a.get("criteria"), "tags": a.get("responseTypes") or [],
        "attribution": " · ".join([_QW_ALERT_ATTR, *attributions]),
    }


async def _read_owm_alerts(lat: float, lon: float) -> tuple[list[dict], dict]:
    meta = {"id": "openweather", "name": "OpenWeatherMap One Call 3.0", "status": "ok", "note": ""}
    key = _credential("openweather")
    if not key:
        meta.update(status="missing_key", note="未配置 OpenWeatherMap API Key（需订阅 One Call 3.0）")
        return [], meta
    data = await _get_json(_OWM_URL, params={
        "lat": lat, "lon": lon, "appid": key, "units": "metric", "lang": "zh_cn",
        # 只保留 alerts：仍是一次 One Call 调用，计入每日 1000 次免费额度
        "exclude": "current,minutely,hourly,daily",
    })
    return [_norm_owm_alert(a) for a in (data.get("alerts") or []) if isinstance(a, dict)], meta


async def _read_qw_alerts(lat: float, lon: float) -> tuple[list[dict], dict]:
    meta = {"id": "qweather", "name": "和风天气实时预警 v1", "status": "ok", "note": ""}
    key = _credential("qweather")
    if not key:
        meta.update(status="missing_key", note="未配置和风天气凭据（预警 v1 建议使用 JWT）")
        return [], meta
    host = _qweather_host()
    url = f"https://{host}/{_QW_ALERT_PATH}/{lat:.2f}/{lon:.2f}"
    data = await _get_json(url, params={"localTime": "true", "lang": "zh"},
                           headers=_qweather_headers(key))
    code = str((data.get("code") or "") or "")
    if code and code != "200":
        meta.update(status="error", note=f"和风返回 code={code}（预警 v1 需 JWT + 专属 API Host）")
        return [], meta
    attrs = ((data.get("metadata") or {}).get("attributions") or [])
    attrs = [str(x) for x in attrs if x]
    return [_norm_qw_alert(a, attrs) for a in (data.get("alerts") or []) if isinstance(a, dict)], meta


_ALERT_READERS = {"openweather": _read_owm_alerts, "qweather": _read_qw_alerts}
_ALERT_NAMES = {"openweather": "OpenWeatherMap One Call 3.0", "qweather": "和风天气实时预警 v1"}


async def _safe_alerts(source: str, lat: float, lon: float) -> tuple[list[dict], dict]:
    """单个预警源异常隔离；绝不因为一家失败让整个端点报错。"""
    try:
        return await _ALERT_READERS[source](lat, lon)
    except httpx.HTTPStatusError as exc:
        note = f"上游 HTTP {exc.response.status_code}"
        if source == "qweather":
            note += "（预警 v1 需 JWT + 专属 API Host；v7 预警已于 2026-10-01 停服）"
        return [], {"id": source, "name": _ALERT_NAMES[source], "status": "error", "note": note}
    except (httpx.HTTPError, ValueError, KeyError, TypeError) as exc:
        return [], {"id": source, "name": _ALERT_NAMES[source], "status": "error",
                    "note": f"上游请求失败：{type(exc).__name__}"}
    except Exception as exc:  # noqa: BLE001
        logger.warning("预警源 %s 读取异常: %s", source, exc)
        return [], {"id": source, "name": _ALERT_NAMES[source], "status": "error",
                    "note": f"读取异常：{type(exc).__name__}"}


async def fetch_alerts(lat: float, lon: float) -> dict:
    """聚合两家的官方气象预警；无预警/缺密钥/失败都返回 200 与空列表。"""
    ck = _cache_key("alerts", lat, lon)
    hit = _cached(ck)
    if hit:
        return hit
    results = await asyncio.gather(*(_safe_alerts(s, lat, lon) for s in _ALERT_READERS))
    seen: set[str] = set()
    alerts: list[dict] = []
    for group, _ in results:
        for a in group:
            if a["id"] not in seen:
                seen.add(a["id"])
                alerts.append(a)
    alerts.sort(key=lambda a: _ALERT_SEVERITY_RANK.get(str(a.get("severity") or "unknown"), 0),
                reverse=True)
    payload = {
        "lat": lat, "lon": lon,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "cache_ttl_s": CACHE_TTL_S,
        "alerts": alerts[:20],
        "sources": [meta for _, meta in results],
        "ok_count": sum(1 for _, m in results if m["status"] == "ok"),
        "notes": [
            "预警来自各国官方发布机构，可能存在延迟，以官方最新通报为准",
            "Open-Meteo 不提供气象预警；此区块由新接入的 OpenWeatherMap / 和风天气提供",
            "未配置密钥的源显示「未配置」，不会伪造预警",
        ],
    }
    # 只有至少一个源成功才缓存：刚配好密钥时无需等 10 分钟才生效
    if payload["ok_count"] > 0:
        _remember(ck, payload)
    return payload
