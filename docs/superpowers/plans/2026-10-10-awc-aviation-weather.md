# AWC 航空气象接入 实现计划

> **面向 AI 代理的工作者：** 必需子技能：使用 superpowers:subagent-driven-development（推荐）或
> superpowers:executing-plans 逐任务实现此计划。步骤使用复选框（`- [ ]`）语法来跟踪进度。
>
> **本计划的实现分工：** 标有 `[opencode]` 的任务派给 `opencode/big-pickle`（OpenCode Zen 免费模型，
> 已实测连通、`--auto` 可落盘）；其余任务由主控亲自实现。**所有任务的验证由主控执行，不外包。**
> 派发 opencode 时遵守 `M:\Dev Ops\docs\opencode-offload-playbook.md`：自己先取 diff、
> 禁止其调用 git、每次调用用外部 timeout 包一层、**严格串行不得并行**、任务书给精确文件锚点。

**目标：** 把 AWC 免密钥实测航空气象接入 GGIP——机场详情显示 METAR/TAF 与飞行类别，新增
「全球 SIGMET 危险区」与「机场实测飞行类别」两个图层，分析面板给出全球口径统计。

**架构：** 后端每 10 分钟拉一次 261 KB 的全球 METAR 快照建内存索引，机场详情读索引（零额外
上游请求），图层与分析共用同一份快照；全球 SIGMET 走 JSON 接口取多边形。前端沿用
`PortsLayer.tsx` 的 `useReconcile` 幂等范式实现两个默认关闭的图层。

**技术栈：** Python 3.11 / FastAPI / httpx（stdlib `gzip` + `csv`）、React 18 / TypeScript / MapLibre GL JS 5。

**规格：** `docs/superpowers/specs/2026-10-10-awc-aviation-weather-design.md`

---

## 文件结构

| 文件 | 职责 |
| --- | --- |
| 创建 `backend/app/services/awc.py` | AWC 取数/解析/缓存/降级，无 FastAPI 依赖，可独立单测 |
| 创建 `backend/tests/test_awc.py` | 解析硬规则与缓存降级单测 |
| 修改 `backend/app/api/v1/aviation.py` | 5 个新端点的 HTTP 层 |
| 修改 `backend/app/api/v1/map.py` | 两个图层的元数据声明 |
| 修改 `backend/app/api/v1/mcp_catalog.py` | 两个图层登记（103 → 105） |
| 修改 `backend/app/api/v1/status.py` | AWC 信源可用性探测 |
| 修改 `frontend/src/api/aviation.ts` | 取数函数与类型 |
| 创建 `frontend/src/components/MapView/AirportWeatherLayer.tsx` | 机场实测飞行类别图层 |
| 创建 `frontend/src/components/MapView/SigmetLayer.tsx` | 全球 SIGMET 危险区图层 |
| 创建 `frontend/src/utils/aviationWeather.ts` | 飞行类别/危险区配色与中文名（两个图层与分析面板共用） |
| 修改 `frontend/src/components/Layout/DetailPanel.tsx` | `AirportWeather` 组件并接入 `AirportView` |
| 修改 `frontend/src/components/Analysis/AnalysisPanel.tsx` | `AviationWeatherSection` |
| 修改 `MapWorkspace.tsx` / `LayerPanel.tsx` / `LegendBar.tsx` / `layerRegistry.ts` / `layerRequirements.ts` | 挂载、中文名、图例、source 与端点登记、minZoom |
| 修改 `README.md` | 功能特性、数据源、API 端点总览 |

新增共用工具文件 `aviationWeather.ts` 的理由：配色与中文名被两个图层和一个分析面板同时使用，
放在任一层组件里都会造成跨组件依赖；单独成文件边界清晰。

---

## 任务 1：后端 AWC 服务模块 `[opencode]`

**文件：**
- 创建：`backend/app/services/awc.py`
- 测试：`backend/tests/test_awc.py`

**任务书必须包含的既有事实（big-pickle 无项目上下文）：**
`backend/app/services/` 下的模块风格参考 `airport_search.py`（纯函数、无框架依赖）与
`ibtracs.py`（缓存与磁盘）。httpx 用法参考 `backend/app/api/v1/places.py` 的 `_get_json`。

- [ ] **步骤 1：编写失败的测试**

```python
# backend/tests/test_awc.py
import time
import pytest
from app.services import awc

# 真实表头，故意保留 sky_cover / cloud_base_ft_agl 各重复 4 次的原始结构
HEADER = ("raw_text,station_id,observation_time,latitude,longitude,temp_c,dewpoint_c,"
          "wind_dir_degrees,wind_speed_kt,wind_gust_kt,visibility_statute_mi,altim_in_hg,"
          "sea_level_pressure_mb,corrected,auto,auto_station,maintenance_indicator_on,"
          "no_signal,lightning_sensor_off,freezing_rain_sensor_off,present_weather_sensor_off,"
          "wx_string,sky_cover,cloud_base_ft_agl,sky_cover,cloud_base_ft_agl,sky_cover,"
          "cloud_base_ft_agl,sky_cover,cloud_base_ft_agl,flight_category,"
          "three_hr_pressure_tendency_mb,maxT_c,minT_c,maxT24hr_c,minT24hr_c,precip_in,"
          "pcp3hr_in,pcp6hr_in,pcp24hr_in,snow_in,vert_vis_ft,metar_type,elevation_m")


def _row(raw, sid, obs, lat, lon, temp, dewp, wdir, wspd, gust, vis, altim, cat, metar_type, elev):
    cells = [f'"{raw}"', sid, obs, lat, lon, temp, dewp, wdir, wspd, gust, vis, altim,
             "", "", "TRUE", "TRUE", "", "", "", "", "", "", "FEW", "4000", "", "", "", "", "", "", cat]
    cells += [""] * (44 - len(cells) - 2)
    cells += [metar_type, elev]          # 43=metar_type, 44=elevation_m
    return ",".join(cells)


def test_parses_header_with_duplicate_columns():
    text = HEADER + "\n" + _row("METAR VHHH 091600Z 10009KT 9999 FEW040 27/19 Q1016",
                                "VHHH", "2026-10-09T16:00:00.000Z", "22.309", "113.922",
                                "27", "19", "100", "9", "", "6+", "29.99", "VFR", "METAR", "9") + "\n"
    idx = awc.parse_metar_csv(text)
    s = idx["VHHH"]
    assert s["lat"] == pytest.approx(22.309)
    assert s["flight_category"] == "VFR"
    assert s["clouds"] == [{"cover": "FEW", "base_ft": 4000}]


def test_literal_null_category_is_missing():
    text = HEADER + "\n" + _row("METAR XXXX 091600Z", "XXXX", "2026-10-09T16:00:00.000Z",
                                "1.0", "2.0", "10", "5", "", "", "", "", "", "null", "METAR", "0") + "\n"
    assert awc.parse_metar_csv(text)["XXXX"]["flight_category"] is None


def test_empty_numeric_stays_none_not_zero():
    text = HEADER + "\n" + _row("METAR YYYY 091600Z", "YYYY", "2026-10-09T16:00:00.000Z",
                                "1.0", "2.0", "", "", "", "", "", "", "", "VFR", "METAR", "0") + "\n"
    s = awc.parse_metar_csv(text)["YYYY"]
    assert s["temp_c"] is None and s["wind_kt"] is None and s["visibility"] is None


def test_station_without_coordinates_is_dropped():
    text = HEADER + "\n" + _row("METAR ZZZZ 091600Z", "ZZZZ", "2026-10-09T16:00:00.000Z",
                                "", "", "10", "5", "", "", "", "", "VFR", "METAR", "0") + "\n"
    assert "ZZZZ" not in awc.parse_metar_csv(text)


@pytest.mark.asyncio
async def test_snapshot_failure_falls_back_to_stale(monkeypatch):
    awc.reset_cache()
    good = HEADER + "\n" + _row("METAR VHHH 091600Z", "VHHH", "2026-10-09T16:00:00.000Z",
                                "22.309", "113.922", "27", "19", "100", "9", "", "6+", "", "VFR",
                                "METAR", "9") + "\n"

    async def ok():
        return good
    monkeypatch.setattr(awc, "_fetch_text", ok)
    stations, meta = await awc.metar_stations()
    assert meta["stale"] is False and "VHHH" in stations

    async def boom():
        raise RuntimeError("upstream down")
    monkeypatch.setattr(awc, "_fetch_text", boom)
    awc._metar_cache["ts"] = 0.0            # 强制过期
    stations2, meta2 = await awc.metar_stations()
    assert meta2["stale"] is True and "VHHH" in stations2
```

- [ ] **步骤 2：运行测试验证失败**

运行：`cd backend; .venv\Scripts\python.exe -m pytest tests/test_awc.py -q`
预期：collection error，`ModuleNotFoundError: No module named 'app.services.awc'`

- [ ] **步骤 3：编写最少实现代码**

`backend/app/services/awc.py` 必须实现规格中的全部公开函数，且遵守五条解析硬规则：
重复列名按**首次出现的下标**取值；`flight_category` 为 `""`/`"null"` → `None`；
数值空串 → `None`（**不写 0**）；无坐标站剔除；四组云层对依次取、跳过空对。
缓存结构用模块级 `_metar_cache = {"ts": 0.0, "stations": None, "meta": {}}`，
失败时**返回旧快照并置 `stale=True`**，无旧快照才抛异常。`reset_cache()` 清空三者。
上游 URL：`https://aviationweather.gov/data/cache/metars.cache.csv.gz`（gzip）、
`https://aviationweather.gov/api/data/isigmet?format=json`、`https://aviationweather.gov/api/data/taf`。
解析走 `asyncio.to_thread`。`qnh_hpa = round(float(altim_in_hg) * 33.8639, 1)`。

- [ ] **步骤 4：运行测试验证通过**

运行：`cd backend; .venv\Scripts\python.exe -m pytest tests/test_awc.py -q`
预期：全部 PASS

- [ ] **步骤 5：真实上游冒烟校验（主控执行，不外包）**

用真实上游跑一次解析，打印站点数、类别分布、SIGMET 条数，与规格中记录的实测值对齐
（约 5,290 站、152 条 SIGMET）。

- [ ] **步骤 6：Commit**

```bash
git add backend/app/services/awc.py backend/tests/test_awc.py
git commit -m "feat: 新增 AWC 航空气象服务（全球 METAR 快照索引与 SIGMET）"
```

---

## 任务 2：后端接口 `backend/app/api/v1/aviation.py` `[opencode]`

**文件：**
- 修改：`backend/app/api/v1/aviation.py`（现有 39 行，在文件末尾追加）
- 测试：`backend/tests/test_awc_endpoints.py`（创建）

**任务书必须包含：** 现有文件已有 `router = APIRouter(prefix="/aviation", tags=["aviation"])`，
以及 `/global-traffic`、`/airports/search` 两个端点；不要改动它们。错误处理沿用
`from app.api.v1._errors import upstream_error`。

- [ ] **步骤 1：编写失败的测试**

覆盖：`ids` 逗号分隔解析；`ids` 含非法字符 → 400；`ids` 超过 20 个 → 400；
`/metar/global` 返回 `FeatureCollection` 且每个 feature 的 `geometry.type == "Point"`；
`/sigmets` 返回 `FeatureCollection` 且多边形 `coordinates[0]` 首尾闭合；
`/summary` 的 `by_category` 四类计数之和等于有类别的站点数。

- [ ] **步骤 2：运行测试验证失败**

运行：`cd backend; .venv\Scripts\python.exe -m pytest tests/test_awc_endpoints.py -q`
预期：FAIL（404 或 AttributeError）

- [ ] **步骤 3：编写最少实现代码**

按规格「后端接口」表格实现 5 个端点。**无类别的站点不进入 `/metar/global` 的点集**
（该图层只画有类别的站，避免出现无法着色的点）；`/summary` 另给出 `uncategorized` 计数，
以便分析面板如实说明「有 N 站未给出类别」。

- [ ] **步骤 4：运行测试验证通过**

运行：`cd backend; .venv\Scripts\python.exe -m pytest tests/test_awc_endpoints.py tests/test_awc.py -q`
预期：全部 PASS

- [ ] **步骤 5：Commit**

```bash
git add backend/app/api/v1/aviation.py backend/tests/test_awc_endpoints.py
git commit -m "feat: 新增 AWC 航空气象接口（METAR/SIGMET/TAF/统计）"
```

---

## 任务 3：后端登记（map.py / mcp_catalog.py / status.py）

**文件：**
- 修改：`backend/app/api/v1/map.py`（在 `{"id": "infrastructure-airspace", ...}` 条目之后插入两条）
- 修改：`backend/app/api/v1/mcp_catalog.py`（追加两条 `_layer(...)`）
- 修改：`backend/app/api/v1/status.py`（在 IMF PortWatch 探针旁追加一条）

- [ ] **步骤 1：写入两个图层声明**

```python
{
    "id": "weather-aviation-metar",
    "name": "Airport Flight Category (METAR)",
    "description": "Observed flight category (VFR/MVFR/IFR/LIFR) from METAR at ~5,300 "
                   "reporting stations worldwide (NOAA/NWS Aviation Weather Center). "
                   "Stations without a reported category are not plotted.",
    "type": "geojson",
    "enabled_by_default": False,
},
{
    "id": "weather-aviation-sigmet",
    "name": "SIGMET Hazard Areas",
    "description": "Active international SIGMET hazard areas (volcanic ash, thunderstorm, "
                   "turbulence, icing, tropical cyclone) as polygons, aggregated by "
                   "NOAA/NWS Aviation Weather Center; original issuing authority is the FIR "
                   "shown in each SIGMET.",
    "type": "geojson",
    "enabled_by_default": False,
},
```

- [ ] **步骤 2：MCP 目录登记**

参考同文件既有 `_layer(...)` 写法追加两条，`domain` 取既有气象域（照抄邻近气象图层的
`domain`/`tool` 值，不新造域），`source="NOAA/NWS AWC"`，`endpoint="/aviation/metar/global"`
与 `"/aviation/sigmets"`。

- [ ] **步骤 3：状态探测**

在 `status.py` 追加 `("AWC 航空气象", "weather", "https://aviationweather.gov/api/data/metar?ids=VHHH&format=json", "GET")`
风格的一条，字段顺序与相邻条目完全一致。

- [ ] **步骤 4：验证**

运行：`cd backend; .venv\Scripts\python.exe -m pytest tests/test_mcp_catalog.py -q`
预期：既有计数类断言需要同步更新到 105；若该测试断言的是外部路由存在性则保持 PASS

- [ ] **步骤 5：Commit**

```bash
git add backend/app/api/v1/map.py backend/app/api/v1/mcp_catalog.py backend/app/api/v1/status.py
git commit -m "feat: 登记 AWC 两个图层到图层清单、MCP 目录与状态探测"
```

---

## 任务 4：前端共用工具与 API 层

**文件：**
- 创建：`frontend/src/utils/aviationWeather.ts`
- 修改：`frontend/src/api/aviation.ts`（在文件末尾追加）
- 测试：`frontend/src/utils/aviationWeather.test.ts`

- [ ] **步骤 1：编写失败的测试**

```typescript
import { describe, expect, it } from "vitest";
import { FLIGHT_CATEGORY_COLORS, HAZARD_ZH, categoryColor, hazardColor, hazardNameZh } from "./aviationWeather";

describe("aviationWeather", () => {
  it("maps the four flight categories to distinct colors", () => {
    const cs = Object.values(FLIGHT_CATEGORY_COLORS);
    expect(new Set(cs).size).toBe(4);
    expect(categoryColor("LIFR")).toBe(FLIGHT_CATEGORY_COLORS.LIFR);
  });
  it("returns null color for unknown or missing category", () => {
    expect(categoryColor(null)).toBeNull();
    expect(categoryColor("null")).toBeNull();
    expect(categoryColor("WHATEVER")).toBeNull();
  });
  it("falls back to the raw code when a hazard has no Chinese name", () => {
    expect(hazardNameZh("VA")).toBe(HAZARD_ZH.VA);
    expect(hazardNameZh("ZZ")).toBe("ZZ");
  });
  it("gives unknown hazards a stable visible color", () => {
    expect(hazardColor("ZZ")).toMatch(/^#[0-9a-f]{6}$/i);
  });
});
```

- [ ] **步骤 2：运行测试验证失败**

运行：`cd frontend; npm test -- --reporter=dot src/utils/aviationWeather.test.ts`
预期：FAIL，模块不存在

- [ ] **步骤 3：编写实现**

`FLIGHT_CATEGORY_COLORS = { VFR: "#2ecc71", MVFR: "#3aa0ff", IFR: "#e74c3c", LIFR: "#b06bd6" }`；
`HAZARD_ZH` 覆盖 VA 火山灰、TS 雷暴、TURB 颠簸、ICE 积冰、TC 热带气旋、MTW 山地波、
DS 尘暴、SS 沙暴、RDOACT 放射性云、GR 冰雹；未知 hazard 回退原码与固定灰色。
`api/aviation.ts` 追加类型 `MetarStation` / `SigmetFeature` / `AviationSummary` 与函数
`fetchAirportWeather(icao, signal)`、`fetchAirportTaf(icao, signal)`、`fetchAviationSummary()`，
沿用既有 `apiClient.get<T>(...)` 写法。

- [ ] **步骤 4：运行测试验证通过 + Commit**

```bash
git add frontend/src/utils/aviationWeather.ts frontend/src/utils/aviationWeather.test.ts frontend/src/api/aviation.ts
git commit -m "feat: 新增航空气象共用配色与前端取数接口"
```

---

## 任务 5：机场实测飞行类别图层 `[opencode]`

**文件：**
- 创建：`frontend/src/components/MapView/AirportWeatherLayer.tsx`
- 测试：`frontend/src/components/MapView/AirportWeatherLayer.test.tsx`

**任务书必须包含的范式锚点：** 先读 `frontend/src/components/MapView/PortsLayer.tsx`
（92 行）作为唯一范式——`useMap()` 取图、`useMapStore((s) => s.activeLayerIds.has(...))`
取开关、`useReconcile(map, reconcile)`、`styleReady(map)` 守卫、`onRef` 保持最新开关、
幂等增删图层、卸载 effect 清理。**不要发明新的生命周期写法。**

- [ ] **步骤 1：编写失败的测试**

断言：图层 id 常量导出为 `weather-aviation-metar`；source id 以 `-src` 结尾（供
`layerRegistry` 反查）；`circle-color` 是 `["match", ["get","flight_category"], ...]` 形式
且包含四个类别键；未收录类别回退为透明（`rgba(0,0,0,0)`），**不得回退成 VFR 的颜色**。

- [ ] **步骤 2：运行测试验证失败**

运行：`cd frontend; npm test -- --reporter=dot src/components/MapView/AirportWeatherLayer.test.tsx`

- [ ] **步骤 3：编写实现**

数据源 `${API}/aviation/metar/global`；`circle` 图层，`minzoom` 3，
半径 `["interpolate", ["linear"], ["zoom"], 3, 2.5, 8, 5]`，
描边深色细边；点击走 `showSharedPopup`，弹窗内容包含站号、飞行类别、
**观测时刻（本地化）**、温度/露点、风向风速、能见度、原始报文，以及
`STATIC_POPUP_NOTE` 之外的**实时数据不添加该静态标注**（此层是实测数据，不要误标静态）。

- [ ] **步骤 4：运行测试验证通过 + Commit**

```bash
git add frontend/src/components/MapView/AirportWeatherLayer.tsx frontend/src/components/MapView/AirportWeatherLayer.test.tsx
git commit -m "feat: 新增机场实测飞行类别图层"
```

---

## 任务 6：全球 SIGMET 危险区图层 `[opencode]`

**文件：**
- 创建：`frontend/src/components/MapView/SigmetLayer.tsx`
- 测试：`frontend/src/components/MapView/SigmetLayer.test.tsx`

**任务书必须包含的范式锚点：** 多边形图层参考
`frontend/src/components/MapView/DisasterLayers.tsx`（`fill` + `line` 双图层、
`SIGMET_PICK_LAYERS` 一类的拾取层数组）；生命周期仍照 `PortsLayer.tsx`。

- [ ] **步骤 1：编写失败的测试**

断言：导出 `SIGMET_PICK_LAYERS` 包含 fill 与 line 两层；`fill-color` 由 `hazardColor`
按 `["get","hazard"]` 决定；`fill-opacity` 约 0.28、`line-width` 约 1.2；弹窗字符串包含
危险区中文名、有效期、高度层与原始报文。

- [ ] **步骤 2：运行测试验证失败**

运行：`cd frontend; npm test -- --reporter=dot src/components/MapView/SigmetLayer.test.tsx`

- [ ] **步骤 3：编写实现**

数据源 `${API}/aviation/sigmets`；`fill-opacity` 用 `["case", ["==", ["get","hazard"], "VA"], 0.42, 0.28]`
让火山灰更醒目；弹窗标注**签发 FIR 与原始报文**，并写明
「SIGMET 由各 FIR 气象当局签发，此处经 NOAA/NWS AWC 聚合」。

- [ ] **步骤 4：运行测试验证通过 + Commit**

```bash
git add frontend/src/components/MapView/SigmetLayer.tsx frontend/src/components/MapView/SigmetLayer.test.tsx
git commit -m "feat: 新增全球 SIGMET 危险区图层"
```

---

## 任务 7：图层挂载与登记

**文件：**
- 修改：`frontend/src/components/MapView/MapWorkspace.tsx`（import 区约 97 行、图层挂载区）
- 修改：`frontend/src/components/MapView/LayerPanel.tsx`（`LAYER_ZH`，约 36–156 行）
- 修改：`frontend/src/components/MapView/LegendBar.tsx`
- 修改：`frontend/src/utils/layerRegistry.ts`（`ENDPOINT_LAYERS`，约 118–167 行）
- 修改：`frontend/src/utils/layerRequirements.ts`（`LAYER_REQUIREMENTS`，约 31 行起）

- [ ] **步骤 1：挂载两个图层组件**（放在其他默认关闭图层的同级位置，不放进 ErrorBoundary 之外的边界）

- [ ] **步骤 2：登记中文名与说明**

```typescript
"weather-aviation-metar":  { name: "机场实测飞行类别", desc: "全球约 5,300 个 METAR 报站的实测飞行类别（VFR/MVFR/IFR/LIFR）·NOAA/NWS AWC·未给类别的站不绘制" },
"weather-aviation-sigmet": { name: "全球 SIGMET 危险区", desc: "在效 SIGMET 危险区多边形（火山灰/雷暴/颠簸/积冰/热带气旋等）·经 NOAA/NWS AWC 聚合·原始签发权属各 FIR 气象当局" },
```

- [ ] **步骤 3：图例与登记**

`LayerPanel` 的 `GROUP_ORDER` 前缀逻辑已把 `weather-` 归入「气象图层」，**不要新增分组**。
`ENDPOINT_LAYERS` 追加 `"/aviation/metar/global": ["weather-aviation-metar"]` 与
`"/aviation/sigmets": ["weather-aviation-sigmet"]`。
`LAYER_REQUIREMENTS` 追加 `"weather-aviation-metar": { minZoom: 3 }`。

- [ ] **步骤 4：验证**

运行：`cd frontend; npm test -- --reporter=dot src/utils/layerRegistry.test.ts src/utils/layerRequirements.test.ts`
预期：PASS

- [ ] **步骤 5：Commit**

```bash
git add frontend/src/components/MapView/MapWorkspace.tsx frontend/src/components/MapView/LayerPanel.tsx frontend/src/components/MapView/LegendBar.tsx frontend/src/utils/layerRegistry.ts frontend/src/utils/layerRequirements.ts
git commit -m "feat: 挂载并登记航空气象两个图层"
```

---

## 任务 8：机场详情「航空气象」块（主控亲自实现）

**文件：**
- 修改：`frontend/src/components/Layout/DetailPanel.tsx:563-633`（`AirportView`）
- 测试：`frontend/src/components/Layout/AirportWeather.test.tsx`（创建）

**不能外包的原因：** `DetailPanel.tsx` 有 1,282 行，`AirportView` 与 `AirportFlights`、
`AirportAtc` 混在同一文件，弱模型改动大文件容易误伤相邻组件。

- [ ] **步骤 1：编写失败的测试**：加载中显示占位；上游失败显示「航空气象暂不可用」并给原因，
  **不得显示为「无气象」**；机场无 METAR 时显示「该机场无 METAR 报」；有数据时显示
  飞行类别徽章与观测时刻。

- [ ] **步骤 2：运行测试验证失败**

运行：`cd frontend; npm test -- --reporter=dot src/components/Layout/AirportWeather.test.tsx`

- [ ] **步骤 3：实现 `AirportWeather` 组件并接入**

在 `AirportView` 内 `<AirportFlights icao={ident} />` 与 `<AirportAtc icao={ident} />`
（约 628–630 行）之间插入 `<AirportWeather icao={ident} />`。组件用
`fetchAirportWeather` + `fetchAirportTaf`，同时保留既有空值省略风格。

- [ ] **步骤 4：运行测试验证通过 + Commit**

```bash
git add frontend/src/components/Layout/DetailPanel.tsx frontend/src/components/Layout/AirportWeather.test.tsx
git commit -m "feat: 机场详情新增实测航空气象（METAR/TAF 与飞行类别）"
```

---

## 任务 9：分析面板航空气象节（主控亲自实现）

**文件：**
- 修改：`frontend/src/components/Analysis/AnalysisPanel.tsx`（新增 `AviationWeatherSection`）
- 测试：`frontend/src/components/Analysis/AviationWeatherSection.test.tsx`（创建）

- [ ] **步骤 1：编写失败的测试**：四类占比渲染；`uncategorized > 0` 时显示
  「另有 N 站未给出类别」；IFR/LIFR 机场清单点击调用 `flyTo`；危险区类型分布按计数降序。

- [ ] **步骤 2：运行测试验证失败**，**步骤 3：实现**，**步骤 4：验证通过**

参考 `TransportSection.tsx` 的 section 结构与 `section-label` 样式；一行一句
「数据：NOAA/NWS AWC · 观测时刻见各机场详情」的署名。

- [ ] **步骤 5：Commit**

```bash
git add frontend/src/components/Analysis/AnalysisPanel.tsx frontend/src/components/Analysis/AviationWeatherSection.test.tsx
git commit -m "feat: 分析面板新增全球航空气象统计"
```

---

## 任务 10：README 更新

**文件：** 修改 `README.md`

- [ ] **步骤 1：** 「航空」功能特性加一条实测航空气象与两个图层；
- [ ] **步骤 2：** 「数据源」段落加入 NOAA/NWS AWC（含「SIGMET 原始签发权属各 FIR」的说明）；
- [ ] **步骤 3：** 「API 端点总览」的航空行补充 `/metar`、`/metar/global`、`/sigmets`、`/taf`、`/summary`；
- [ ] **步骤 4：** MCP 图层数 103 → 105；
- [ ] **步骤 5：Commit**

```bash
git add README.md
git commit -m "docs: README 同步 AWC 航空气象功能与数据源"
```

---

## 任务 11：端到端验证（主控执行）

- [ ] **步骤 1：后端全量测试**

运行：`cd backend; .venv\Scripts\python.exe -m pytest -q`
预期：全绿；**仅允许**既有 2 项与本工作无关的 FastAPI 版本漂移失败
（`test_urban_thermal.py::test_router_registered_in_root_router`、
`test_mcp_catalog.py::test_catalog_endpoints_exist_in_fastapi_route_table`）。

- [ ] **步骤 2：前端全量测试与构建**

运行：`cd frontend; npm test -- --reporter=dot`、`npx tsc --noEmit`、`npm run build`

- [ ] **步骤 3：真实浏览器验证**

起前后端，打开两个图层，确认：世界视角下 METAR 点完整（非 400 条截断）；点击点弹出
观测时刻与原始报文；SIGMET 多边形着色且弹窗给 FIR 与原始报文；打开香港 VHHH 机场详情
看到实测气象；分析面板统计与图层口径一致。截图存 `output/`。

- [ ] **步骤 4：最终 commit 与推送**

```bash
git add -A
git commit -m "test: AWC 航空气象端到端验证与截图"
git push origin cesium-prototype
git rev-parse HEAD && git rev-parse origin/cesium-prototype   # 必须一致
```

---

## 自检记录

- **规格覆盖度：** 规格中的后端模块/接口/两个图层/机场详情/分析面板/登记清单/披露约定
  分别对应任务 1–2、5–6、8、9、3+7+10；「明确不做」各项均无对应任务（符合预期）。
- **占位符扫描：** 无「待定/TODO/后续实现」；每个代码步骤要么给了代码，要么给了精确锚点与
  可验证断言。
- **类型一致性：** `parse_metar_csv` 返回 `dict[str, dict]`，任务 2 的端点与任务 4 的
  `MetarStation` 字段名逐一对齐（`station`/`flight_category`/`observed_at`/`temp_c`/
  `wind_kt`/`visibility`/`raw`）；`SIGMET_PICK_LAYERS` 只在任务 6 定义并使用。

---

## 实现期间对计划的修正（事后如实记录）

1. **任务 1：SIGMET 未闭合环由「丢弃」改为「自动补闭合点」。** 计划与原始规格都写成
   "环未闭合即丢弃"，实测上游 156 条里有 **30 条**是合法 `AREA` 多边形但没重复首点，
   按原规则会少报约 **19%** 的在效危险区（其中 15 条雷暴、12 条颠簸）。改为自动闭合，
   可落图数 126 → **155**；`meta` 增加 `auto_closed` 计数。
2. **任务 1：新增经度展开。** 上游对部分 FIR（马加丹 UHMM、楠迪 NZZO）用 **0–360 东向
   连续经度**（西经 177°56′ 报成 `182.067`）。直接归一到 ±180 会让环跨 352°，MapLibre
   画出**横贯全球的假带**。改为环经度跨度 > 180° 时把负经度整体 +360 使其连续；实测
   异常环 0 条。
3. **任务 2：`/metar` 必须先 `metar_stations()` 再 `metar_for()`。** 计划里的调用顺序反了；
   `metar_for` 只读内存快照，冷缓存时首请求会返回**空数组却带正常 meta**，正是规格禁止的
   "用空数据冒充无数据"。
4. **任务 8：`AirportWeather` 独立成文件** `Layout/AirportWeather.tsx`，不再内联在
   `DetailPanel.tsx`。原因：`DetailPanel` 未导出 `Row`/`SectionTitle`，且**没有任何测试
   导入过 DetailPanel**（会牵连 maplibre 等重依赖）；项目本身也是 `Meteogram`/
   `SoundingChart`/`PointWeatherHistory`/`OnlinePhotos` 各自成文件的写法。
5. **任务 7 增补** `AviationWeatherRegistration.test.tsx`：钉住"新图层不会漏登记到
   LayerPanel 的中文名与图例"——这两处漏掉只会静默降级，不会报错。
6. **任务 10 增补**：首页「数据源与覆盖」页（`Landing/DataSourcesPage.tsx`）与首页能力条
   同步登记 AWC（能力卡数量被测试断言为 11 张，故只扩写描述、不加卡）；并顺带修正 README
   目录树里**既有的**过时计数（服务模块 32 → 实测 42、MapView 组件 106 → 实测 108）。
7. **任务 11 的浏览器验证与截图由用户自行完成**，本次不产出 `output/` 截图。
8. **未处理**：后端全量 `ruff check` 有 42 个既有告警（`rainpath.py` 16 个及若干测试文件的
   B905/B023/F401），全部位于本工作未触碰的文件，属既有 lint 债，不在本次范围。
   另有两项既有测试失败（`test_mcp_catalog` 与 `test_urban_thermal` 的 FastAPI 路由表断言），
   已用 `git stash` 在干净 HEAD 上复现确认与本次改动无关。
