# 道路交通信息接入（拥堵/事故/红绿灯位置） 设计方案

> 2026-09-12。目标：调研公开的、覆盖面广的道路交通信源（拥堵、事故、红绿灯），核实
> 真实可行性后接入。不做成一个"大而全"的信源，三类数据本来就来自不同性质的信源，
> 分别如实接入。

---

## 一、调研结论

逐个核实后，公开、免费、覆盖面广的道路交通信源事实上分两类：

### 1）拥堵/事故：没有任何免密钥的全球广覆盖信源，TomTom 是最优选择

调研过 TomTom、HERE、Mapbox Traffic、Waze、Google、各国政府开放交通数据（英国
WebTRIS、芬兰 Digitraffic、日本 JARTIC、欧盟 DATEX II 等）。结论：

- **Waze/Google 没有可用的公开免费 API**（Waze 仅政府/机构合作伙伴可用；Google
  TrafficLayer 只能嵌入式渲染，拿不到底层拥堵数据）。
- **各国政府开放交通数据真实存在但覆盖面窄**（英国 WebTRIS 仅英格兰战略路网，
  芬兰 Digitraffic 仅芬兰——本项目已接入 `road-tms`；日本 JARTIC 实测需要签名
  请求，未在预算内继续核实；EU DATEX II 是约 50~60 个成员国各自的接入点，无
  统一入口）。要做到"覆盖面广"，单靠这类信源需要为每个国家单独对接，成本极高。
- **TomTom Traffic API** 是唯一覆盖广（83 个国家/地区）且有**免登记信用卡**免费层
  的信源：注册免信用卡，流量瓦片/矢量瓦片每日 5 万次免费、非瓦片接口（Incidents/
  Flow Segment Data）每日 2500 次免费。需要 API Key（免费申请），因此接入方式
  沿用本项目既有的密钥管理机制（`key_store.py` 的 `KeySource` 登记 + 界面「密钥」
  面板手动填写 + 健康测试），密钥留在服务端，瓦片/接口均经后端代理转发。

  实测端点（`curl` 验证过 URL 结构与鉴权行为，未配置密钥时返回 401）：
  - 矢量流量瓦片：`GET api.tomtom.com/traffic/map/4/tile/flow/{type}/{z}/{x}/{y}.pbf?key=`
    （`type` = `absolute`|`relative`|`relative-delay`；图层名固定为 `"Traffic flow"`，
    携带 `traffic_level`（`relative` 下 0~1，0=拥堵 1=畅通）、`road_type`、
    `road_closure` 等 tag）。
  - 事故/施工/封路：`GET api.tomtom.com/traffic/services/5/incidentDetails?bbox=&key=`
    （`iconCategory` 0~14 枚举事件类型，`magnitudeOfDelay` 0~4 枚举延误程度，
    `delay` 秒数，`geometry` 为 Point 或 LineString）。

  **诚实边界**：这是商业信源的免费额度，不是"永久免费无限"；额度耗尽会返回
  429，需要像本项目其它信源一样优雅降级（不崩，明确提示），不能假装是无限资源。

### 2）红绿灯：只有"位置"，没有任何公开信源提供"实时相位状态"

OSM 用 `highway=traffic_signals` 标注红绿灯**位置**（全球覆盖，取决于当地测绘
完整度），这是本项目已有的 `/osint/overpass` 受限查询通道（`backend/app/api/v1/
osint.py`）已经能直接表达的查询——**不需要任何后端改动**，前端直接发送
`[out:json][timeout:25];(node["highway"="traffic_signals"](s,w,n,e););out geom;`
即满足现有 `_validate_overpass_query` 的语法约束。

**没有找到任何全球或广覆盖的免费"红绿灯实时相位/倒计时"数据源**（真实存在的
SCOOT/UTMC 之类信号配时数据是一城一城的市政合作，不公开、不广覆盖）——前端必须
明确标注"仅标注位置，非实时相位状态"，不能让用户误以为是信号灯实时状态。

---

## 二、接口设计

### 拥堵：矢量瓦片代理（新增，`backend/app/api/v1/map.py`）

沿用文件里已有的 Bing 瓦片代理写法（`_bing_tile_template`/`bing_satellite_tile`
那一段），TomTom 不需要 quadkey 转换，比 Bing 简单：

```
GET /api/v1/map/tile/traffic-flow/{z}/{x}/{y}.pbf?type=relative
→ 200 + application/x-protobuf（原样转发 TomTom 响应体）
→ 404 {"error": "TomTom not configured", "note": "未配置 TOMTOM_API_KEY，免费申请：..."}（密钥未配置）
→ 502（上游不可达）
```

- 密钥通过 `request_with_rotation("tomtom", call, field="api_key")` 取值（支持
  用户在密钥面板配置多个 key 轮询）。
- 短缓存（60 秒，内存 `_cache`，key 为 `f"tomtom:flow:{type}:{z}:{x}:{y}"`）——
  拥堵数据本身每分钟更新，缓存太久失真，但同一瓦片短时间内被多个客户端/重绘
  重复请求是常见情况，不缓存会立刻打穿 5 万/日额度。
- `type` 只允许 `absolute|relative|relative-delay`（白名单校验，拒绝其它值），
  `z` 限制在 `0~22`。

### 事故/施工：`GET /api/v1/map/traffic-incidents`（新增）

```
GET /api/v1/map/traffic-incidents?south=&west=&north=&east=
→ {
    "incidents": [{
      "id": "...",
      "geometry": {...},                 // Point 或 LineString，原样透传
      "icon_category": 6, "icon_category_zh": "拥堵",
      "magnitude_of_delay": 2, "magnitude_of_delay_zh": "中等",
      "delay_s": 180,
      "description": "..." | null        // TomTom 未必总是返回，如实置 null
    }],
    "meta": { "count", "bbox", "source": "TomTom Traffic Incidents",
              "configured": true|false }  // 未配置密钥时 configured=false 且 incidents=[]，
                                          // 不是"查了没有"，前端必须能区分两者
  }
```

- bbox 跨度上限 **1.5°**（比 Sentinel-2/CBERS-4A 的 3° 更紧，因为 Incidents 是
  非瓦片接口，每日仅 2500 次额度，必须更保守）。
- 5 分钟缓存 + 同 key 单飞去重（沿用 `humanitarian.py` 里 Sentinel-2/CBERS-4A
  那套 `_cache`/`_inflight` 模式）。
- 未配置密钥时**不报错**，返回 `{"incidents": [], "meta": {"configured": false, ...}}`，
  前端据此显示"未配置密钥"而不是"该区域无事故"——避免 [[mcp-agent-integration]]
  里"空结果被误读成已确认无数据"那类问题在这里重演。

### 红绿灯：不新增后端接口，前端直接复用 `/osint/overpass`

---

## 三、前端设计

三个新图层，图层 id 前缀 `road-*`（`LayerPanel.tsx` 已有"按 id 前缀自动分组到
「道路交通」"的逻辑，不需要改分组代码）：

- **`road-congestion`**（拥堵流量）：新组件 `TrafficFlowLayer.tsx`。MapLibre
  `vector` source 直接指向后端瓦片代理 URL 模板，`source-layer: "Traffic flow"`，
  一个 `line` 图层，`line-color` 用 `interpolate` 表达式把 `traffic_level`
  （0~1）映射成红→黄→绿。默认不透明度参照 `mapStore.layerOpacity` 现有机制。
- **`road-incidents`**（事故/施工/封路）：新组件 `TrafficIncidentsLayer.tsx`，
  结构参照 `DisasterLayers.tsx`（zoom≥7 才拉取、视野中心 ±0.7° 固定请求框、
  moveend 触发、120s 客户端超时），点状/线状要素按 `magnitude_of_delay` 着色，
  点击弹窗显示事件类型/延误/描述。
- **`road-signals`**（红绿灯位置）：新组件 `TrafficSignalsLayer.tsx`，直接
  `POST /osint/overpass`（同 `SpatialQuery.tsx` 已有的调用方式），**`minZoom: 14`
  门控**（信号灯密度极高，必须限制在高缩放级别才查询，否则城市中心一次就是
  几千个点），请求框用当前 `map.getBounds()`（高缩放下视口本身已经很小，不需要
  额外固定半径）。图例/弹窗必须包含"仅标注位置，非实时相位状态"字样。

`layerRequirements.ts` 新增：
```ts
"road-congestion": { requiresServerCredential: "TOMTOM_API_KEY" },
"road-incidents":  { requiresServerCredential: "TOMTOM_API_KEY" },
"road-signals":    { minZoom: 14 },
```

四处注册表各加三行：`layerRegistry.ts`（source→layer + endpoint→layer 映射）、
`LayerPanel.tsx` 的 `LAYER_ZH`、`LegendBar.tsx`、`MapWorkspace.tsx` 挂载。

---

## 四、密钥登记（`backend/app/services/key_store.py`）

```python
KeySource(
    "tomtom", "TomTom 交通拥堵/事故",
    (KeyField("api_key", "API Key"),),
    "https://developer.tomtom.com/user-guide/how-to-get-an-api-key",
    ("tomtom_api_key",),
    "免注册信用卡的免费层：瓦片 5万次/日、非瓦片接口(事故) 2500次/日。"
    "拥堵瓦片与事故检索共用同一个 Key。",
),
```

`_test_tomtom`：打一次 Flow Segment Data（固定坐标，如阿姆斯特丹市中心）验证
200 且响应体含 `flowSegmentData` 字段。`config.py` 新增 `tomtom_api_key: str = ""`，
`.env.example` 按 Bing/天地图同款格式补注释。

---

## 五、必须守住的纪律

1. **不假装免费额度无限**：429/耗尽时优雅降级，不崩，前端有明确提示。
2. **`configured: false` 与"该区域无事故"必须能区分**——不静默把"未配置密钥"
   伪装成"空结果"。
3. **红绿灯图层必须声明"仅位置，非实时状态"**——这是调研阶段就确认的信源边界，
   不能让 UI 暗示比实际更多的信息。
4. **密钥留在服务端**，瓦片与接口都经后端代理，不下发到前端网络面板。
5. 本会话没有真实 TomTom Key 可用，无法端到端验证拥堵/事故这两条真实数据链路
   ——只能验证"未配置密钥时优雅降级"这条路径与红绿灯这条免密钥路径。这是本次
   诚实的验证边界，不是遗漏；用户后续在「密钥」面板填入免费申请的 Key 后即可
   生效，不需要重新部署。
