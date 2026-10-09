# AWC 航空气象接入设计（2026-10-10）

> 依据 `docs/aviation-maritime-source-gap-assessment-2026-10-10.md` 第一批第 1 项（AWC）。
> 本设计**只覆盖免 token 的第一批子项目 A**；G-AIRMET/PIREP、UN/LOCODE、EUROCONTROL/Eurostat、
> 历史 AIS 档案按评估报告顺序留待后续子项目，各自单独设计。

## 目标

把 NOAA/NWS Aviation Weather Center（AWC）的公开实测航空气象接进 GGIP：机场详情显示真实
METAR/TAF 与飞行类别，地图新增「全球 SIGMET 危险区」与「机场实测飞行类别」两个图层，
分析面板给出全球飞行类别与危险区口径统计。全程免密钥、不新增付费依赖。

## 已实测的上游事实（本设计的全部事实依据）

| 事实 | 实测值 |
| --- | --- |
| `metars.cache.csv.gz` 全量快照 | 261,033 B（gzip），解压 **5,290 行**站点 |
| 全球覆盖 | 非美国站 **2,938** 个；VHHH/EGLL/RJTT/ZBAA/YSSY/OMDB/SBGR/FAOR/UUEE/CYYZ/NZAA/VIDP 全部命中 |
| `flight_category` | **每站都有值**（非美国站空值率 0）：VFR 4075 / MVFR 571 / IFR 219 / LIFR 61 / 字面量 `null` 364 |
| CSV 列结构 | 共 **44 列**；`sky_cover`、`cloud_base_ft_agl` **各重复 4 次** → 禁止 `DictReader`，必须按索引取（`flight_category` = 30） |
| 字段可用率 | 能见度 4,925 行有值；首层云底 2,501 行有值 |
| 全球 SIGMET | `/api/data/isigmet?format=json` → **152 条活跃**、124,403 B，**自带多边形 `coords`** |
| SIGMET 字段 | `hazard`(VA/TS/TURB/ICE/TC…)、`base`/`top`(英尺)、`validTimeFrom`/`validTimeTo`(Unix 秒)、`firId`/`firName`、`rawSigmet` |
| TAF | `/api/data/taf?ids=<ICAO>&format=json`，1,548 B/站 |
| 上游限额 | 官方 100 请求/分钟；多数端点单次最多 400 条 |

## 架构决策：全量快照索引（方案甲）

三种候选取值方案：

- **甲（采用）全量快照索引**：每 10 分钟拉一次 261 KB 快照，服务端按站号建内存索引。
- 乙 视口 bbox 实时查询：**世界视角必然被 400 条上限截断**（全球 5,290 站），图层系统性不完整。
- 丙 混合（详情单站实时 + 图层快照）：两套取数路径、两套缓存与错误语义，而 METAR 本身
  半小时到一小时才更新一次，多出的复杂度买不到实际时效。

选甲的理由：地图在任意缩放级别都完整（含全球视角）；机场详情读内存索引，**零额外上游请求**；
分析面板拿到的是真实全球口径而非抽样；上游负载约 1 次/10 分钟，远低于 100 次/分钟限额。

## 后端设计

### 新模块 `backend/app/services/awc.py`

职责：AWC 取数、解析、缓存与降级。**不含任何 FastAPI 依赖**，可独立单测。

```python
ATTR = "NOAA/NWS Aviation Weather Center（美国联邦政府作品，公有领域）"
TTL_METAR = 600.0
TTL_SIGMET = 600.0
TTL_TAF = 600.0
FLIGHT_CATEGORIES = ("VFR", "MVFR", "IFR", "LIFR")

def parse_metar_csv(text: str) -> dict[str, dict]      # 纯函数，最易出错，必须单测
async def metar_stations() -> tuple[dict[str, dict], dict]
async def metar_for(idents: list[str]) -> dict[str, dict]
async def sigmets() -> tuple[list[dict], dict]
async def taf_for(ident: str) -> dict | None
def reset_cache() -> None                              # 供测试隔离
```

- 快照解析走线程池（沿用项目既有约定：重解析不阻塞事件循环）。
- httpx 使用模块级缓存的 SSL 上下文（沿用 `35e99c1` 的既有修复），带 `User-Agent` 与超时。
- 上游失败：返回**上一份成功快照**并把 `meta.stale` 置真，**绝不把失败呈现为「无危险区 / 无数据」**。
- `meta` 结构统一为 `{"fetched_at": float, "stale": bool, "count": int}`。

### 数据契约

站点记录（`parse_metar_csv` 输出值）：

```python
{
  "station": "VHHH", "raw": "METAR VHHH ...", "observed_at": "2026-10-09T16:00:00.000Z",
  "lat": 22.309, "lon": 113.922, "elev_m": 9,
  "temp_c": 27.0, "dewp_c": 19.0,
  "wind_dir": 100, "wind_kt": 9, "gust_kt": None,
  "visibility": "6+", "qnh_hpa": 1016.0,
  "flight_category": "VFR",          # 字面量 "null" / 空串 → None
  "wx": "", "metar_type": "METAR",
  "clouds": [{"cover": "FEW", "base_ft": 4000}],
}
```

解析硬规则：

1. 按 `csv.reader` 逐行读，用**表头首次出现的下标**取值（重复列名取第一个 `sky_cover`/`cloud_base_ft_agl` 作为首层云）。
2. `flight_category` 为空串或字面量 `"null"` → `None`，**不归入任何一类**。
3. 数值列空串 → `None`，**不写 0**（0 是合法观测值，缺失不是 0）。
4. 无 `lat`/`lon` 的站不入索引（无法落图）。
5. 四个 `sky_cover`/`cloud_base_ft_agl` 对依次取出，跳过空对。

SIGMET 记录：

```python
{
  "icao_id": "WIII", "fir": "WIIF", "fir_name": "WIIF JAKARTA", "series": "05",
  "hazard": "VA", "hazard_zh": "火山灰", "qualifier": "ERUPTION MT KRAKATAU",
  "valid_from": 1791540840, "valid_to": 1791562440,
  "base_ft": 0, "top_ft": 6000, "fl_base": "SFC", "fl_top": "FL060",
  "ring": [[lon, lat], ...], "raw": "WVID20 WIII 091014 ...",
}
```

- 只保留 `valid_to > now` 的条目（过期区不得继续画在地图上）。
- 环未显式闭合（首点 != 末点）且点数 ≥ 3 时**自动补上闭合点**，计入 `meta.auto_closed`。
  上游实测 156 条中有 **30 条**如此（均为合法 `AREA` 多边形，只是没重复首点）；GeoJSON 要求
  Polygon 环闭合，**丢弃它们等于少报约 19% 的在效危险区**。
- 闭合后仍不足 4 个位置的条目构不成 Polygon，计入 `meta.dropped`（实测仅 1 条）。

### 后端接口（`backend/app/api/v1/aviation.py` 扩充，前缀 `/api/v1/aviation`）

| 端点 | 返回 | 用途 |
| --- | --- | --- |
| `GET /metar?ids=A,B` | `{stations:[...], meta, attribution}` | 机场详情（读快照索引） |
| `GET /metar/global` | GeoJSON `FeatureCollection`（点） | 机场飞行类别图层 |
| `GET /sigmets` | GeoJSON `FeatureCollection`（多边形） | SIGMET 危险区图层 |
| `GET /taf?ids=A` | `{tafs:[...], meta, attribution}` | 机场详情 TAF |
| `GET /summary` | 分类计数 / 危险区类型分布 / IFR·LIFR 机场清单 | 分析面板 |

- `ids` 上限 20 个，超限 400；非法字符只允许 `[A-Za-z0-9]{4}`。
- 上游不可用且无历史快照 → `502` 并给出明确原因（沿用 `_errors.upstream_error`），
  不返回空数组冒充「该区域无气象」。
- 点要素 `properties` 携带 `station/flight_category/observed_at/temp_c/wind_kt/visibility/raw`，
  多边形携带上表 SIGMET 字段。

## 前端设计

### 两个新图层（默认关闭）

| 图层 id | 名称 | 渲染 |
| --- | --- | --- |
| `weather-aviation-metar` | 机场实测飞行类别 | `circle`，按 `flight_category` 着色：VFR `#2ecc71` / MVFR `#3aa0ff` / IFR `#e74c3c` / LIFR `#b06bd6`；无类别的站**不着色也不画点** |
| `weather-aviation-sigmet` | 全球 SIGMET 危险区 | `fill` + `line`，按 `hazard` 着色，弹窗给类型中文名、有效期、高度层、签发 FIR 与原始报文 |

- 图层 id 用 `weather-` 前缀 → 自动落入图层面板既有「气象图层」组，不新增分组机制。
- source id 用 `weather-aviation-metar-src` / `weather-aviation-sigmet-src`，
  命中 `layerRegistry` 既有 `-src` 后缀约定，无需登记。
- 组件实现沿用 `PortsLayer.tsx` 范式：`useReconcile` + `styleReady` + 幂等增删 + 卸载清理。

### 机场详情（`DetailPanel.tsx` 的 `AirportView`）

新增 `<AirportWeather icao={ident} />`，与既有 `<AirportFlights>` / `<AirportAtc>` 并列：
飞行类别徽章 + METAR 原始报文 + 温度/露点/风/能见度/气压/云层 + **观测时刻** + TAF 原文。
三态齐备：加载中 / 上游不可用（明示原因，不显示为「无气象」）/ 该机场无 METAR。

### 分析面板（`AnalysisPanel.tsx` 新增 `AviationWeatherSection`）

沿用既有 section 模式（参考 `TransportSection.tsx`）：全球四类飞行类别占比、危险区类型分布、
**当前 IFR/LIFR 机场清单**（点击定位）。数据来自 `/aviation/summary`，与图层共用同一份快照。

## 登记清单（新图层必须走完的既有面）

| 文件 | 改动 |
| --- | --- |
| `backend/app/api/v1/map.py` | 两个图层的元数据（id/name/description/type/enabled_by_default=False） |
| `backend/app/api/v1/mcp_catalog.py` | 两个图层登记，供 AI Agent 读取（103 → 105） |
| `backend/app/api/v1/status.py` | AWC 信源可用性探测 |
| `frontend/src/components/MapView/LayerPanel.tsx` | `LAYER_ZH` 中文名与说明 |
| `frontend/src/components/MapView/LegendBar.tsx` | 两个图例 |
| `frontend/src/components/MapView/MapWorkspace.tsx` | 挂载两个图层组件 |
| `frontend/src/utils/layerRegistry.ts` | 端点 → 图层映射 |
| `frontend/src/utils/layerRequirements.ts` | `weather-aviation-metar` minZoom 3 |
| `README.md` | 功能特性、数据源、API 端点总览 |
| `frontend/src/api/aviation.ts` | 新增取数函数与类型 |

## 如实披露约定（项目既有硬约定）

- 观测时刻与 SIGMET 有效期一律显式展示，不把快照时间冒称观测时间。
- 无 METAR 的机场**不着色、不填 0、不当 VFR**。
- 字面量 `null` 类别按缺失处理。
- 署名：AWC 为**聚合方**（美国联邦政府作品）；SIGMET 原始签发权归报文中的 FIR/气象当局，
  弹窗标出，不把 AWC 说成原始观测方。
- 不计算 AWC 未提供的字段（不做修正海压换算之外的推算、不推断颠簸强度）。

## 明确不做（YAGNI）

美国 G-AIRMET/AIRMET 与 PIREP；TAF 逐时段结构化解析（只给原文与关键字段，避免解析错报）；
Cesium 三维接入（README 已声明其余图层仅二维可用）；SIGMET 历史存档；METAR 历史序列。

## 测试与验证

- 后端 `backend/tests/test_awc.py`：重复列名按索引解析、字面量 `"null"`、缺能见度/云底、
  数值缺失不写 0、无坐标站剔除、快照 TTL 与失败回退 `stale`、SIGMET 过期过滤与未闭合环自动闭合、
  端点返回形状与 `ids` 校验。
- 前端：两个图层的配色/弹窗、`AirportWeather` 三态、分析聚合、图层登记（沿用
  `FeatureLayers.defs.test.ts` 的注册表校验思路）。
- 收尾：真实前后端起服务做浏览器验证并截图存 `output/`；`npm test`、`tsc`、`npm run build`、
  后端 `pytest` 全绿。
