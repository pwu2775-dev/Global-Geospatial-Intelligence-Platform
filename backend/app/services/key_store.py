"""密钥管理：统一登记"哪些信源需要密钥" + 支持用户在界面里手动填写/更改，
并支持同一信源配置多个密钥、额度耗尽时自动轮询切换到下一个。

存储：用户在界面填写的密钥落盘到 backend/data/user_api_keys.json（不进
版本库，见 .gitignore）。未填写时回退读取根 .env（即 config.py 里已有的
静态配置），行为与此前完全一致——本模块只是在其上叠加一层"可在运行时
覆盖 + 轮询"的能力，不破坏纯 .env 部署方式。
"""

from __future__ import annotations

import asyncio
import json
import logging
import threading
import time
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import httpx

from app.config import settings
from app.core.redact import redact_secrets
from app.paths import DATA_DIR

logger = logging.getLogger(__name__)

_STORE_PATH = DATA_DIR / "user_api_keys.json"
_UA = {"User-Agent": "GGIP/1.0"}


@dataclass(frozen=True)
class KeyField:
    name: str
    label: str


@dataclass(frozen=True)
class KeySource:
    id: str
    name_zh: str
    fields: tuple[KeyField, ...]
    docs_url: str
    settings_attrs: tuple[str, ...]
    note: str = ""


KEY_SOURCES: dict[str, KeySource] = {
    src.id: src
    for src in [
        KeySource(
            "openweather", "OpenWeatherMap 气象瓦片 / One Call",
            (KeyField("api_key", "API Key"),),
            "https://openweathermap.org/api", ("openweather_api_key",),
            "① 气象覆盖层真实瓦片（云/降水/温度/气压），前端另有独立的 VITE_OPENWEATHER_API_KEY；"
            "② 后端复用同一把 key 调 One Call 3.0 做多源实况校验与故障兜底。注意 One Call 需要在账户里"
            "单独订阅（每天 1000 次免费），瓦片 key 通过测试不代表 One Call 已开通。",
        ),
        KeySource(
            "qweather", "和风天气 QWeather",
            (KeyField("api_host", "专属 API Host"), KeyField("api_key", "API Key 或 JWT")),
            "https://dev.qweather.com/docs/configuration/api-host",
            ("qweather_api_host", "qweather_api_key"),
            "控制台「设置」里的专属 API Host（形如 h2a9cf3mhs.xy.qweatherapi.com），留空则回退到"
            "公共 devapi.qweather.com（官方 2026 年起逐步停服，建议填专属 Host）。凭据支持 API KEY"
            "（X-QW-Api-Key）与 EdDSA 签名 JWT（Bearer），按输入形态自动判别；用于多源实况校验与兜底。",
        ),
        KeySource(
            "maptiler", "MapTiler 底图",
            (KeyField("api_key", "API Key"),),
            "https://www.maptiler.com/cloud/", ("maptiler_api_key",),
            "卫星/地形/街道底图。前端 VITE_MAPTILER_API_KEY 已有独立的多密钥轮询与"
            "免密钥自动回退，此处仅管理后端独立密钥（探针、等高线等）；此处未配置不代表前端底图未配置。",
        ),
        KeySource(
            "aisstream", "AISStream.io 船舶 AIS",
            (KeyField("api_key", "API Key"),),
            "https://aisstream.io/", ("aisstream_api_key",),
            "WebSocket 长连接，无法主动发起一次性测试请求——健康状态取自当前连接是否在线。",
        ),
        KeySource(
            "acled", "ACLED 武装冲突事件",
            (KeyField("username", "用户名"), KeyField("password", "密码")),
            "https://acleddata.com/register/", ("acled_username", "acled_password"),
        ),
        KeySource(
            "reliefweb", "ReliefWeb 人道主义危机",
            (KeyField("appname", "Appname"),),
            "https://apidoc.reliefweb.int/parameters#appname", ("reliefweb_appname",),
        ),
        KeySource(
            "twelvedata", "Twelve Data 分钟外汇行情",
            (KeyField("api_key", "API Key"),),
            "https://twelvedata.com/forex", ("twelvedata_api_key",),
            "可选分钟行情；覆盖、额度和再分发权限取决于账户套餐。未配置不请求上游；按需手动加载。",
        ),
        KeySource(
            "fred", "FRED 经济指标",
            (KeyField("api_key", "API Key"),),
            "https://fredaccount.stlouisfed.org/apikeys", ("fred_api_key",),
        ),
        KeySource(
            "eia", "EIA 能源价格",
            (KeyField("api_key", "API Key"),),
            "https://www.eia.gov/opendata/register.php", ("eia_api_key",),
        ),
        KeySource(
            "bing_maps", "Bing Maps 卫星影像",
            (KeyField("api_key", "API Key"),),
            "https://www.bingmapsportal.com/", ("bing_maps_api_key",),
        ),
        KeySource(
            "tomtom", "TomTom 交通拥堵/事故",
            (KeyField("api_key", "API Key"),),
            "https://developer.tomtom.com/user-guide/how-to-get-an-api-key", ("tomtom_api_key",),
            "免注册信用卡的免费层：瓦片 5万次/日、非瓦片接口(事故检索) 2500次/日。拥堵瓦片与事故检索共用同一个 Key。",
        ),
        KeySource(
            "transitland", "Transitland 全球公交地铁",
            (KeyField("api_key", "API Key"),),
            "https://www.transit.land/documentation/rest-api", ("transitland_api_key",),
            "GTFS 公交/地铁数据聚合，覆盖数千个城市（是否覆盖某城市取决于当地是否发布 GTFS）。"
            "认证走 query 参数 apikey=（已用 curl 核实空 key 返回 401，本项目未持有真实 key 测试过实际调用）。",
        ),
        KeySource(
            "mapillary", "Mapillary 街景覆盖",
            (KeyField("api_key", "Access Token"),),
            "https://www.mapillary.com/dashboard/developers", ("mapillary_api_key",),
            "前端 VITE_MAPILLARY_API_KEY 独立使用（同 MapTiler 模式，token 设计为可在浏览器端"
            "直接暴露，不需要后端代理），此处仅用于后端探针与集中查看，不影响前端构建时变量。",
        ),
        KeySource(
            "nvd", "NVD CVE 检索",
            (KeyField("api_key", "API Key"),),
            "https://nvd.nist.gov/developers/request-an-api-key", ("nvd_api_key",),
        ),
        KeySource(
            "firms", "NASA FIRMS 活动火点",
            (KeyField("map_key", "Map Key"),),
            "https://firms.modaps.eosdis.nasa.gov/api/map_key/", ("firms_map_key",),
        ),
        KeySource(
            "tianditu", "天地图全球境界边界",
            (KeyField("api_key", "API Key"),),
            "https://console.tianditu.gov.cn/api/key", ("tianditu_api_key",),
        ),
        KeySource(
            "opensky", "OpenSky 航班（登录态，提升限额）",
            (KeyField("username", "用户名"), KeyField("password", "密码")),
            "https://opensky-network.org/", ("opensky_username", "opensky_password"),
            "留空则匿名访问（限额更低，10 秒轮询间隔）。",
        ),
        KeySource(
            "opensky_oauth", "OpenSky 机场到/离港航班 (OAuth2)",
            (KeyField("client_id", "Client ID"), KeyField("client_secret", "Client Secret")),
            "https://opensky-network.org/api", ("opensky_client_id", "opensky_client_secret"),
        ),
        KeySource(
            "shoutcast", "Shoutcast 电台目录",
            (KeyField("api_key", "API Key"),),
            "http://api.shoutcast.com/", ("shoutcast_api_key",),
        ),
        KeySource(
            "census", "US Census 美国人口普查",
            (KeyField("api_key", "API Key"),),
            "https://api.census.gov/data/key_signup.html", ("census_api_key",),
            "美国人口普查官方统计 API：州/县总人口等（2020 decennial、PEP 年度估计）。"
            "免费 key，注册即给；未配置时该面板显示「未配置密钥」。key 走 query 参数 key=。",
        ),
        KeySource(
            "openaq", "OpenAQ 全球空气质量",
            (KeyField("api_key", "API Key"),),
            "https://explore.openaq.org/", ("openaq_api_key",),
            "全球实测空气质量（PM2.5/PM10/NO2/O3 等）聚合平台 v3 API。免费 key，注册即给；"
            "认证走 ``X-API-Key`` 请求头（无 key / 无效 key 返回 401）。v1/v2 端点已退役（410），"
            "仅 v3 可用。未配置时该面板显示「未配置密钥」且**不请求上游**。",
        ),
        KeySource(
            "opencage", "OpenCage 地理编码",
            (KeyField("api_key", "API Key"),),
            "https://opencagedata.com/", ("opencage_api_key",),
            "正向（地名→坐标）与反向（坐标→地名）地理编码。免费层 **2500 次/天**，注册即给；"
            "认证走 query 参数 ``key=``（无 key / 无效 key 返回 HTTP 401 ``unknown API key``）。"
            "未配置时该面板显示「未配置密钥」且**不请求上游**。数据需按 OpenCage 署名要求注明 OSM 贡献者。",
        ),
        KeySource(
            "sasclouds", "自然资源卫星遥感云服务平台（登录令牌）",
            (KeyField("token", "登录令牌 token"),),
            "https://www.sasclouds.com/chinese/orbitalPredict/", ("sasclouds_token",),
            "该平台的轨道预测接口需要登录后的令牌。取法：浏览器登录 sasclouds.com 后按 F12 → 应用(Application) → "
            "本地存储空间(Local Storage) → https://www.sasclouds.com，复制键名为 token 的值（不是 Cookie 里的 HWWAFSESID）。"
            "令牌只保存在本机 backend/data/user_api_keys.json，仅用于代你向该平台请求轨道预测；令牌过期后需重新填写。"
            "请遵守平台的使用条款，不要用于批量抓取。",
        ),
        KeySource(
            "geonames", "GeoNames 全球地名",
            (KeyField("username", "用户名"),),
            "https://www.geonames.org/login", ("geonames_username",),
            "全球地名搜索、附近居民点及地名详情。需 GeoNames 免费用户名；每个用户名每天 10,000 credits、每小时 1,000 credits。"
            "搜索/详情通常每次 1 credit，附近居民点每次 3 credits。结果按 CC BY 4.0 署名 GeoNames；未配置时不请求上游。",
        ),
    ]
}


class KeyStore:
    """持久化的多密钥登记表 + 轮询状态（进程内单例）。"""

    def __init__(self, path: Path = _STORE_PATH) -> None:
        self._path = path
        self._data: dict[str, dict[str, Any]] = {}
        self._health: dict[str, dict[int, dict[str, Any]]] = {}
        self._save_lock = threading.Lock()   # 后台写盘线程互斥（审查报告 2.11）
        self._rotation_lock = threading.Lock()
        self._load()

    def _load(self) -> None:
        if self._path.exists():
            try:
                self._data = json.loads(self._path.read_text(encoding="utf-8"))
            except (json.JSONDecodeError, OSError):
                logger.warning("user_api_keys.json 解析失败，按空登记表处理")
                self._data = {}

    def _save(self) -> None:
        """落盘。写盘挪到线程执行，避免在事件循环里同步写（审查报告 2.11）；
        无事件循环的同步上下文（启动/测试/重启加载）仍直接写，保证返回即落盘。"""
        try:
            payload = json.dumps(self._data, ensure_ascii=False, indent=2)
        except (TypeError, ValueError):
            logger.exception("序列化 user_api_keys.json 失败")
            return
        try:
            asyncio.get_running_loop()
        except RuntimeError:
            self._write_payload(payload)
            return
        threading.Thread(target=self._write_payload, args=(payload,),
                         daemon=True, name="key-store-save").start()

    def _write_payload(self, payload: str) -> None:
        with self._save_lock:
            try:
                self._path.parent.mkdir(parents=True, exist_ok=True)
                self._path.write_text(payload, encoding="utf-8")
            except OSError:
                logger.exception("写入 user_api_keys.json 失败")

    def _env_credentials(self, source_id: str) -> dict[str, str] | None:
        src = KEY_SOURCES[source_id]
        values = {
            f.name: (getattr(settings, attr, "") or "")
            for f, attr in zip(src.fields, src.settings_attrs, strict=True)
        }
        return values if any(values.values()) else None

    def user_keys(self, source_id: str) -> list[dict[str, str]]:
        return list(self._data.get(source_id, {}).get("keys") or [])

    def active_index(self, source_id: str) -> int:
        entry = self._data.get(source_id) or {}
        keys = entry.get("keys") or []
        idx = entry.get("active_index", 0)
        return idx if keys and 0 <= idx < len(keys) else 0

    def get_active(self, source_id: str) -> tuple[dict[str, str] | None, str]:
        """返回 (凭据字典, origin)，origin ∈ {"user","env","none"}。

        优先级：用户在界面填写的密钥池 > 根 .env 静态配置 > 未配置。
        """
        keys = self.user_keys(source_id)
        if keys:
            return keys[self.active_index(source_id)], "user"
        env = self._env_credentials(source_id)
        if env:
            return env, "env"
        return None, "none"

    def active_value(self, source_id: str, field: str = "api_key") -> str:
        values, _ = self.get_active(source_id)
        return (values or {}).get(field, "")

    def is_configured(self, source_id: str) -> bool:
        _, origin = self.get_active(source_id)
        return origin != "none"

    def set_keys(self, source_id: str, keys: list[dict[str, str]]) -> None:
        if source_id not in KEY_SOURCES:
            raise KeyError(source_id)
        field_names = [f.name for f in KEY_SOURCES[source_id].fields]
        cleaned = []
        for k in keys:
            row = {name: str(k.get(name, "")).strip() for name in field_names}
            if any(row.values()):
                cleaned.append(row)
        self._data[source_id] = {"keys": cleaned, "active_index": 0}
        self._health.pop(source_id, None)
        self._save()

    def clear_keys(self, source_id: str) -> None:
        self._data.pop(source_id, None)
        self._health.pop(source_id, None)
        self._save()

    def advance(self, source_id: str) -> bool:
        """切到下一个用户填写的密钥；只有一个或没有时返回 False（无法轮换）。

        并发 401 时多个请求会各自 report_failure → advance（审查报告 2.11），
        连续跳过多个密钥：轮换加锁串行化，且调用方应带 failed_index，
        仅当激活密钥仍是失败的那个时才真正轮换。"""
        with self._rotation_lock:
            return self._advance_locked(source_id)

    def _advance_locked(self, source_id: str) -> bool:
        """advance 的锁内实现；report_failure 已持锁时走这里避免重入。"""
        keys = self.user_keys(source_id)
        if len(keys) < 2:
            return False
        entry = self._data.setdefault(source_id, {"keys": keys, "active_index": 0})
        entry["active_index"] = (entry.get("active_index", 0) + 1) % len(keys)
        self._save()
        logger.info("密钥轮询：%s 切换到第 %s 个密钥", source_id, entry["active_index"] + 1)
        return True

    def report_failure(self, source_id: str, detail: str = "",
                       failed_index: int | None = None) -> bool:
        """标记当前密钥请求失败（疑似额度耗尽/失效），并尝试轮换到下一个。

        返回是否成功轮换到了另一个密钥（False 表示只有一个密钥、无处可换，
        调用方应把原始错误照常抛给用户）。

        `failed_index`（审查报告 2.11）：发起请求时用的激活序号。并发 401 时
        另一请求可能已把激活密钥换走——此时本请求不再重复轮换，只记健康。
        """
        if not self.user_keys(source_id):
            return False  # 走的是 .env 静态配置，没有池可轮换
        idx = self.active_index(source_id)
        self.record_health(source_id, idx, False, detail or "请求失败（疑似额度耗尽或密钥失效）")
        with self._rotation_lock:
            if failed_index is not None and self.active_index(source_id) != failed_index:
                # 已有并发请求轮换过：不重复跳号
                return True
            return self._advance_locked(source_id)

    def record_health(self, source_id: str, index: int, ok: bool, detail: str) -> None:
        # 兜底脱敏：调用方传入的 detail 有时拼了 str(exc)，而部分上游（EIA/Census/
        # Transitland/OpenCage 等）把密钥放在请求网址参数里——健康记录经
        # GET /keys/status 返回给前端，出库前统一把网址里的密钥值擦掉（审查报告 1.3）
        self._health.setdefault(source_id, {})[index] = {
            "ok": ok, "detail": redact_secrets(detail), "checked_at": time.time(),
        }

    def health(self, source_id: str, index: int) -> dict | None:
        return self._health.get(source_id, {}).get(index)

    @staticmethod
    def mask(value: str) -> str:
        """密钥的脱敏预览（GET /keys/status 返回给前端）。

        短值保留首尾会暴露过多字符（7 位密钥只遮 1 位 ≈ 明文，审查报告 2.10），
        按长度分档：≤4 全遮；5–10 只留首尾各 1 位；更长才留首尾各 3 位。
        """
        if not value:
            return ""
        if len(value) <= 4:
            return "•" * len(value)
        if len(value) <= 10:
            return f"{value[0]}{'•' * (len(value) - 2)}{value[-1]}"
        return f"{value[:3]}{'•' * (len(value) - 6)}{value[-3:]}"

    def status(self, source_id: str) -> dict:
        src = KEY_SOURCES[source_id]
        keys = self.user_keys(source_id)
        env = self._env_credentials(source_id)
        origin = "user" if keys else ("env" if env else "none")
        entries: list[dict] = []
        if keys:
            active_idx = self.active_index(source_id)
            for i, k in enumerate(keys):
                entries.append({
                    "index": i,
                    "masked": {name: self.mask(v) for name, v in k.items()},
                    "active": i == active_idx,
                    "health": self.health(source_id, i),
                })
        elif env:
            entries.append({
                "index": 0,
                "masked": {name: self.mask(v) for name, v in env.items()},
                "active": True,
                "health": self.health(source_id, 0),
            })
        return {
            "id": source_id,
            "name_zh": src.name_zh,
            "docs_url": src.docs_url,
            "note": src.note,
            "fields": [{"name": f.name, "label": f.label} for f in src.fields],
            "origin": origin,
            "configured": origin != "none",
            "can_rotate": len(keys) > 1,
            "keys": entries,
        }

    def all_status(self) -> list[dict]:
        return [self.status(sid) for sid in KEY_SOURCES]


key_store = KeyStore()


# ── 通用"带轮询重试"请求包装 ──────────────────────────────────────────────────
# 单密钥字段类的信源（FIRMS/NVD/EIA/Bing/天地图/Shoutcast/FRED/MapTiler等）
# 共用同一段重试逻辑：用当前激活密钥发起请求，命中 401/403/429 就判定为
# "疑似密钥失效或额度耗尽"，轮换到下一个密钥重试，直至用尽密钥池或成功。

_QUOTA_STATUS = (401, 403, 429)


async def request_with_rotation(
    source_id: str,
    call: Callable[[str], Awaitable[httpx.Response]],
    field: str = "api_key",
) -> httpx.Response | None:
    """用 `field` 对应的当前激活值调用 `call(value)`；命中限流/鉴权失败状态码时
    自动轮换到下一个密钥重试。返回最后一次响应（可能仍是失败状态，由调用方
    决定如何提示用户）；密钥池为空时返回 None。
    """
    pool_size = len(key_store.user_keys(source_id)) or 1
    last: httpx.Response | None = None
    for _ in range(pool_size):
        active_index = key_store.active_index(source_id)
        value = key_store.active_value(source_id, field)
        if not value:
            return last
        resp = await call(value)
        last = resp
        if resp.status_code not in _QUOTA_STATUS:
            if key_store.user_keys(source_id):
                key_store.record_health(source_id, key_store.active_index(source_id), True, "正常")
            return resp
        # failed_index=active_index：并发 401 时另一请求已轮换过就不重复跳号（审查 2.11）
        if not key_store.report_failure(source_id, f"HTTP {resp.status_code}",
                                        failed_index=active_index):
            return resp
    return last


# ── 各信源的主动测试函数（面板里点"测试"按钮触发） ───────────────────────────

async def _get(url: str, **kw) -> httpx.Response:
    async with httpx.AsyncClient(timeout=15, headers=_UA, follow_redirects=True) as c:
        return await c.get(url, **kw)


async def _test_openweather(v: dict) -> tuple[bool, str]:
    r = await _get("https://api.openweathermap.org/data/2.5/weather",
                    params={"lat": 0, "lon": 0, "appid": v.get("api_key", "")})
    if r.status_code == 200:
        return True, "正常"
    if r.status_code == 401:
        return False, "密钥无效或未激活（新申请的 Key 通常需 10 分钟~2 小时才能生效）"
    return False, f"HTTP {r.status_code}"


async def _test_maptiler(v: dict) -> tuple[bool, str]:
    r = await _get("https://api.maptiler.com/maps/hybrid/style.json", params={"key": v.get("api_key", "")})
    if r.status_code == 200:
        return True, "正常"
    return False, f"HTTP {r.status_code}：{r.text[:80]}"


async def _test_aisstream(v: dict) -> tuple[bool, str]:
    from app.services.aisstream import ais_service  # 延迟导入避免循环依赖
    if ais_service.connected:
        return True, "WebSocket 当前在线（非主动测试，反映的是运行中的连接状态）"
    return False, "WebSocket 当前未连接——可能是密钥无效，也可能服务刚启动还未建连"


async def _test_acled(v: dict) -> tuple[bool, str]:
    async with httpx.AsyncClient(timeout=20, headers=_UA, follow_redirects=True) as c:
        r = await c.post(
            "https://acleddata.com/oauth/token",
            data={"grant_type": "password", "username": v.get("username", ""),
                  "password": v.get("password", ""), "client_id": "acled"},
        )
    if r.status_code == 200 and (r.json() or {}).get("access_token"):
        return True, "正常"
    return False, f"HTTP {r.status_code}：认证失败，请检查用户名/密码"


async def _test_reliefweb(v: dict) -> tuple[bool, str]:
    r = await _get("https://api.reliefweb.int/v2/disasters",
                    params={"appname": v.get("appname", ""), "limit": 1})
    if r.status_code == 200:
        return True, "正常"
    return False, f"HTTP {r.status_code}（appname 需经 ReliefWeb 审批）"


async def _test_fred(v: dict) -> tuple[bool, str]:
    r = await _get("https://api.stlouisfed.org/fred/series/observations",
                    params={"series_id": "GNPCA", "file_type": "json", "api_key": v.get("api_key", "")})
    if r.status_code == 200:
        return True, "正常"
    return False, f"HTTP {r.status_code}"


async def _test_eia(v: dict) -> tuple[bool, str]:
    r = await _get("https://api.eia.gov/v2/petroleum/pri/spt/data/",
                    params={"api_key": v.get("api_key", ""), "frequency": "daily",
                            "data[0]": "value", "facets[series][]": "RWTC",
                            "sort[0][column]": "period", "sort[0][direction]": "desc", "length": 1})
    if r.status_code == 200:
        return True, "正常"
    return False, f"HTTP {r.status_code}"


async def _test_bing_maps(v: dict) -> tuple[bool, str]:
    r = await _get("https://dev.virtualearth.net/REST/v1/Imagery/Metadata/Aerial",
                    params={"output": "json", "key": v.get("api_key", "")})
    try:
        ok = r.status_code == 200 and bool((r.json() or {}).get("resourceSets"))
    except ValueError:
        ok = False
    return (True, "正常") if ok else (False, f"HTTP {r.status_code}：密钥无效或类型非 Basic")


async def _test_tomtom(v: dict) -> tuple[bool, str]:
    r = await _get("https://api.tomtom.com/traffic/services/4/flowSegmentData/absolute/10/json",
                    params={"point": "52.41072,4.84239", "key": v.get("api_key", "")})
    try:
        ok = r.status_code == 200 and "flowSegmentData" in (r.json() or {})
    except ValueError:
        ok = False
    return (True, "正常") if ok else (False, f"HTTP {r.status_code}：密钥无效或额度耗尽")


async def _test_transitland(v: dict) -> tuple[bool, str]:
    r = await _get(
        "https://transit.land/api/v2/rest/feeds",
        params={"apikey": v.get("api_key", ""), "limit": 1},
    )
    if r.status_code == 200:
        return True, "正常"
    if r.status_code == 401:
        return False, "密钥无效"
    return False, f"HTTP {r.status_code}"


async def _test_mapillary(v: dict) -> tuple[bool, str]:
    # 实测 graph.mapillary.com/me 只接受"用户令牌"(OAuth 用户授权)，本项目实际
    # 使用的"客户端令牌"（前端直连 VITE_MAPILLARY_API_KEY 用的那种，形如
    # "MLY|app_id|hash"）打 /me 会稳定返回 400 MLYApiException——即使令牌本身
    # 完全有效。改用矢量瓦片端点本身做健康检测：无效令牌返回 403，有效令牌
    # 返回 200（已用真实有效/无效令牌分别验证过）。z0 全球概览瓦片体积很小。
    r = await _get("https://tiles.mapillary.com/maps/vtp/mly1_public/2/0/0/0",
                    params={"access_token": v.get("api_key", "")})
    if r.status_code == 200:
        return True, "正常"
    return False, f"HTTP {r.status_code}：密钥无效或格式不正确"


async def _test_nvd(v: dict) -> tuple[bool, str]:
    r = await _get("https://services.nvd.nist.gov/rest/json/cves/2.0",
                    params={"keywordSearch": "test", "resultsPerPage": 1},
                    headers={**_UA, "apiKey": v.get("api_key", "")})
    if r.status_code == 200:
        return True, "正常"
    return False, f"HTTP {r.status_code}"


async def _test_firms(v: dict) -> tuple[bool, str]:
    r = await _get("https://firms.modaps.eosdis.nasa.gov/mapserver/mapkey_status/",
                    params={"MAP_KEY": v.get("map_key", "")})
    try:
        j = r.json() or {}
    except ValueError:
        j = {}
    if r.status_code == 200 and "transaction_limit" in j:
        used, limit = j.get("current_transactions"), j.get("transaction_limit")
        return True, f"正常（额度 {used}/{limit}）"
    return False, f"HTTP {r.status_code}：密钥无效"


async def _test_tianditu(v: dict) -> tuple[bool, str]:
    # 浏览器端密钥要求浏览器 UA，否则 403（code 301012）；与瓦片代理保持一致
    headers = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
               "Referer": "https://map.tianditu.gov.cn/"}
    async with httpx.AsyncClient(timeout=15, headers=headers, follow_redirects=True) as c:
        r = await c.get(
            "http://t0.tianditu.gov.cn/ibo_w/wmts",
            params={"SERVICE": "WMTS", "REQUEST": "GetTile", "VERSION": "1.0.0", "LAYER": "ibo",
                    "STYLE": "default", "TILEMATRIXSET": "w", "FORMAT": "tiles",
                    "TILEMATRIX": 1, "TILEROW": 0, "TILECOL": 0, "tk": v.get("api_key", "")},
        )
    if r.status_code == 200 and r.content and "json" not in r.headers.get("content-type", ""):
        return True, "正常"
    try:
        info = r.json()
        return False, f"HTTP {r.status_code}：{info.get('msg') or info.get('resolve') or info}"
    except ValueError:
        return False, f"HTTP {r.status_code}"


async def _test_opensky(v: dict) -> tuple[bool, str]:
    async with httpx.AsyncClient(timeout=20, headers=_UA,
                                  auth=(v.get("username", ""), v.get("password", ""))) as c:
        r = await c.get("https://opensky-network.org/api/states/all",
                         params={"lamin": 0, "lamax": 1, "lomin": 0, "lomax": 1})
    if r.status_code == 200:
        return True, "正常"
    if r.status_code == 401:
        return False, "用户名/密码无效"
    return False, f"HTTP {r.status_code}"


async def _test_opensky_oauth(v: dict) -> tuple[bool, str]:
    async with httpx.AsyncClient(timeout=20, headers=_UA) as c:
        r = await c.post(
            "https://auth.opensky-network.org/auth/realms/opensky-network/protocol/openid-connect/token",
            data={"grant_type": "client_credentials", "client_id": v.get("client_id", ""),
                  "client_secret": v.get("client_secret", "")},
        )
    if r.status_code == 200 and (r.json() or {}).get("access_token"):
        return True, "正常"
    return False, f"HTTP {r.status_code}：Client ID/Secret 无效"


async def _test_shoutcast(v: dict) -> tuple[bool, str]:
    r = await _get("http://api.shoutcast.com/legacy/Top500", params={"k": v.get("api_key", ""), "limit": 1})
    if r.status_code == 200:
        return True, "正常"
    return False, f"HTTP {r.status_code}"


async def _test_openaq(v: dict) -> tuple[bool, str]:
    # v3 用 X-API-Key 请求头；无 key / 无效 key 稳定 401。用最小参数列表查询做健康检测。
    headers = {**_UA, "X-API-Key": v.get("api_key", "")}
    async with httpx.AsyncClient(timeout=15, headers=headers, follow_redirects=True) as c:
        r = await c.get("https://api.openaq.org/v3/parameters", params={"limit": 1})
    if r.status_code == 200:
        return True, "正常"
    if r.status_code == 401:
        return False, "密钥无效或未激活（新申请的 Key 通常需几分钟生效）"
    return False, f"HTTP {r.status_code}"


async def _test_opencage(v: dict) -> tuple[bool, str]:
    # key 走 query 参数；无 key 返回 401 "missing API key"，无效返回 401 "unknown API key"。
    r = await _get("https://api.opencagedata.com/geocode/v1/json",
                   params={"q": "Berlin", "key": v.get("api_key", ""), "limit": 1})
    if r.status_code == 200:
        try:
            code = (r.json().get("status") or {}).get("code")
        except ValueError:
            code = None
        if code == 200:
            return True, "正常"
        return False, f"上游 status.code={code}"
    if r.status_code == 401:
        return False, "密钥无效（missing/unknown API key）"
    if r.status_code in (402, 403, 429):
        return False, f"HTTP {r.status_code}：额度耗尽或受限"
    return False, f"HTTP {r.status_code}"


async def _test_geonames(v: dict) -> tuple[bool, str]:
    username = (v.get("username") or "").strip()
    if not username:
        return False, "GeoNames 用户名不能为空"
    async with httpx.AsyncClient(timeout=15, headers=_UA, follow_redirects=True) as client:
        response = await client.get(
            "https://secure.geonames.org/searchJSON",
            params={"name": "Shenzhen", "country": "CN", "maxRows": 1,
                    "style": "SHORT", "username": username},
        )
    if response.status_code != 200:
        return False, f"HTTP {response.status_code}"
    try:
        payload = response.json()
    except ValueError:
        return False, "GeoNames 返回非 JSON"
    status = payload.get("status") or {}
    if status:
        # Never reflect the supplied username or upstream request URL in key health text.
        return False, f"GeoNames 错误码 {status.get('value', 'unknown')}"
    return True, "正常"


async def _test_qweather(v: dict) -> tuple[bool, str]:
    """用北京坐标实况探测和风凭据：专属 Host + API Key / JWT 都要对。"""
    key = (v.get("api_key") or "").strip()
    host = (v.get("api_host") or "").strip().replace("https://", "").replace("http://", "").strip("/")
    if not key:
        return False, "和风天气 API Key / JWT 不能为空"
    host = (host.split("/")[0] if host else "devapi.qweather.com")
    headers = ({"Authorization": f"Bearer {key}"}
               if key.count(".") == 2 and key.startswith("ey")
               else {"X-QW-Api-Key": key})
    try:
        async with httpx.AsyncClient(timeout=15, headers=headers, follow_redirects=True) as client:
            response = await client.get(
                f"https://{host}/v7/weather/now",
                params={"location": "116.41,39.92", "lang": "zh"},
            )
        payload = response.json()
    except (httpx.HTTPError, ValueError) as exc:
        return False, f"请求失败：{type(exc).__name__}"
    if str(payload.get("code", "")) == "200":
        return True, "正常（北京实况可读）"
    return False, f"和风 code={payload.get('code') or response.status_code}（检查 Host / 凭据 / 额度）"


_SAS_UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) "
           "Chrome/141.0.0.0 Safari/537.36")


async def _test_sasclouds(v: dict) -> tuple[bool, str]:
    token = (v.get("token") or "").strip()
    if not token:
        return False, "令牌不能为空"
    page = "https://www.sasclouds.com/chinese/orbitalPredict/"
    headers = {"User-Agent": _SAS_UA, "Accept": "application/json, text/plain, */*",
               "Referer": page, "Origin": "https://www.sasclouds.com", "token": token}
    # 平台前置华为云 WAF：简短 UA 或没有 WAF cookie 会被 403；先访问页面拿 cookie 再带令牌请求
    async with httpx.AsyncClient(timeout=20, headers=headers, follow_redirects=True) as c:
        await c.get(page)
        r = await c.get("https://www.sasclouds.com/api/sateorbit/v2/satorbit/config")
    try:
        payload = r.json()
    except ValueError:
        return False, f"HTTP {r.status_code}：返回非 JSON（可能被平台防火墙拦截）"
    if r.status_code == 200 and payload.get("code") == 0:
        return True, f"正常（卫星目录 {len(payload.get('data') or [])} 项）"
    return False, f"平台返回：{str(payload.get('message') or r.status_code)[:60]}（令牌可能已被新的登录作废）"


TEST_FUNCS: dict[str, Callable[[dict], Awaitable[tuple[bool, str]]]] = {
    "sasclouds": _test_sasclouds,
    "openweather": _test_openweather,
    "qweather": _test_qweather,
    "maptiler": _test_maptiler,
    "aisstream": _test_aisstream,
    "acled": _test_acled,
    "reliefweb": _test_reliefweb,
    "fred": _test_fred,
    "eia": _test_eia,
    "bing_maps": _test_bing_maps,
    "tomtom": _test_tomtom,
    "transitland": _test_transitland,
    "mapillary": _test_mapillary,
    "nvd": _test_nvd,
    "firms": _test_firms,
    "tianditu": _test_tianditu,
    "opensky": _test_opensky,
    "opensky_oauth": _test_opensky_oauth,
    "shoutcast": _test_shoutcast,
    "openaq": _test_openaq,
    "opencage": _test_opencage,
    "geonames": _test_geonames,
}


async def _test_twelvedata(values: dict[str, str]) -> tuple[bool, str]:
    from app.services.forex_intraday import probe
    return await probe(values.get("api_key", ""))


TEST_FUNCS["twelvedata"] = _test_twelvedata


async def run_key_test(source_id: str, values: dict[str, str]) -> tuple[bool, str]:
    fn = TEST_FUNCS.get(source_id)
    if fn is None:
        return False, "该信源暂无自动测试"
    try:
        return await fn(values)
    except httpx.HTTPError as exc:
        return False, f"请求异常：{type(exc).__name__}"
    except Exception as exc:  # noqa: BLE001
        logger.exception("测试密钥时出现意外错误：%s", source_id)
        return False, f"测试出错：{type(exc).__name__}"
