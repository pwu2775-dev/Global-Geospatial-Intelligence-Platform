# 新增遥感影像信源：Vantor Open Data / CBERS-4A WPM / Sentinel-2 补强 设计方案

> 2026-09-12。目标：调研三个信源的真实接入方式（不是假设），按各自数据形态如实接入，
> 不把三者伪装成同一种"可任意框选+任意日期检索"的东西——它们本来就不是。

---

## 一、现状

已有 `/humanitarian/sentinel2-scenes`（`backend/app/api/v1/humanitarian.py:429`）：
接 Element 84 Earth Search STAC（`sentinel-2-l2a`），bbox+日期+云量真检索，前端
`AnalysisPanel.tsx` 的 `Sentinel2Section` + `store/sentinel2Store.ts` +
`MapView/Sentinel2SceneLayer.tsx`（图层 id `osint-sentinel2-scenes`）。这一套已完整
可用，**本次不改动它**，Sentinel-2 这块工作是"确认现状已覆盖需求，不重复造轮子"。

新增两个信源，两者数据形态与 Sentinel-2 都不同，逐一核实如下（均为本次会话实测，
非查文档假设）。

---

## 二、信源核实结果

### CBERS-4A/WPM（中巴地球资源卫星，INPE Brazil Data Cube STAC）

- STAC API 根：`https://data.inpe.br/bdc/stac/v1/`，search 端点
  `https://data.inpe.br/bdc/stac/v1/search`，**标准 STAC bbox+datetime 检索**，
  与 Sentinel-2 那套请求形状几乎一致。
- collection：`CB4A-WPM-L4-DN-1`（Level-4-DN，正射校正，2m 分辨率，4 波段
  Blue/Green/Red/NIR）。实测 `bbox=-48.5,-16.2,-47.5,-15.2` 真实返回场景（见下）。
- **覆盖范围不是全球**：extent bbox 约 `[-85.8,-38.6,-34.0,15.6]`，即南美洲为主
  （巴西全境+邻国部分区域），前端必须如实标注"南美洲覆盖"而非"全球"。
- 实测样例：`id=CBERS_4A_WPM_20260829_205_134_L4`，`eo:cloud_cover` 字段**实测为
  null**（该 collection 不产出云量估计，与 Sentinel-2 不同，前端不能假装有云量
  滑块过滤）。资产含 `thumbnail`（PNG，`data.inpe.br` 域名直出，无需密钥）+
  `BAND0`~`BAND4` 单波段 GeoTIFF（COG，非合成 RGB，本次不做波段合成渲染，只用
  thumbnail 做预览，如实标注"单波段原始文件另需下载合成"）。
- CORS：`Access-Control-Allow-Origin: *`（已用 `curl -I` 实测）。无需密钥。

### Vantor Open Data Program（原 Maxar Open Data，2025-10 更名）

- **不是可任意框选+任意日期检索的 STAC API**，是静态目录树（S3 托管，
  `maxar-opendata.s3.amazonaws.com/events/catalog.json`），根目录下固定列出
  **54 个已知灾害事件**（如 `Brazil-Flooding-May24`），每个事件是独立
  Collection，事件不会因为用户查询任意范围/任意日期而新增——这是策展式目录，
  不是搜索引擎，前端文案必须如实说清楚这个区别。
- 每个事件 Collection 下一层是 `ard/acquisition_collections/{id}_collection.json`
  （约 10~40 个/事件，对应一次卫星过境的一组采集），**这一层带真实
  `extent.spatial.bbox`（数组的第一项是该次采集的整体外接框）与
  `extent.temporal.interval`**，实测样例：一次 2018-12-17 巴西阿雷格里port porto
  alegre附近采集，`bbox=[-51.56,-29.42,-51.52,-29.40]`。
- **再下一层才是真正的 STAC Item**（按类似 quadkey 的瓦片路径嵌套，一个采集下可能
  有几十到上百个瓦片级 Item），实测其 `assets` 只有 `visual`/`pan_analytic`/
  `ms_analytic`（均为 `.tif` COG）+ `data-mask`（`.gpkg`），**没有可直接
  `<img>` 显示的缩略图资产**（不同于 Sentinel-2/CBERS-4A 都有 `thumbnail`）。
  本项目没有 COG 瓦片渲染服务（rio-tiler/titiler 之类），如实的做法是**只做到
  "采集"这一层的足迹+元数据展示，不下钻到瓦片级 Item，不做像素预览**，为需要
  真实像素的用户提供该采集的官方 STAC collection 链接（可用 QGIS/浏览器插件打开）。
- 许可：**CC BY-NC 4.0（非商业）**，必须在前端属性说明里注明，不能与
  Sentinel-2/CBERS-4A 的完全开放许可混为一谈。
- 分辨率：0.3~0.8m（实测样例 `gsd=0.48`），远高于 CBERS-4A 的 2m 和 Sentinel-2
  的 10m，这也是它最大的价值——但只覆盖这 54 个已知事件的过境范围，不是任意点位
  都有数据。
- CORS：`catalog.json` 响应头**没有** `Access-Control-Allow-Origin`（已用
  `curl -I` 实测），因此浏览器不能直接跨域取，必须走后端代理（本来就该这样——
  三个信源现在都经后端 `/humanitarian/*` 代理，前端不直连任何一个）。

---

## 三、接口设计

### CBERS-4A/WPM：`GET /api/v1/humanitarian/cbers4a-scenes`

与 `sentinel2_scenes` **同构**（bbox 校验、跨度上限 3°、15 分钟缓存、单飞去重、
域名白名单过滤资产 URL 全部照搬同一套纪律，只换 STAC root/collection/host 白名单）：

```
GET /humanitarian/cbers4a-scenes?south=&west=&north=&east=&start=&end=
→ {
    "scenes": [{
      "id": "CBERS_4A_WPM_20260829_205_134_L4",
      "captured_at": "2026-08-29T13:04:42Z",
      "cloud_cover": null,           // 该 collection 无云量估计，如实返回 null
      "thumbnail_url": "https://data.inpe.br/bdc/data/.../....png",
      "geometry": {...},
      "gsd_m": 2,
      "attribution": "CBERS-4A/WPM · 巴西国家空间研究院(INPE) Brazil Data Cube"
    }],
    "meta": { "count", "bbox", "source": "INPE Brazil Data Cube STAC · CB4A-WPM-L4-DN-1",
              "coverage_note": "覆盖南美洲，非全球" }
  }
```

不做 `max_cloud` 过滤参数（该信源没有云量字段，加一个不生效的参数会误导用户）。
域名白名单：`data.inpe.br`。

### Vantor：两段式（事件列表 → 采集足迹下钻）

```
GET /humanitarian/vantor-events?south=&west=&north=&east=
→ { "events": [{
      "id": "Brazil-Flooding-May24", "title": "Brazil Flooding",
      "description": "...", "bbox": [...], // 事件整体外接框
      "date_start": "2024-05-...", "date_end": "2024-05-...",
      "acquisition_count": 38
    }],
    "meta": { "count", "license": "CC BY-NC 4.0（非商业）",
              "source": "Vantor Open Data Program（原 Maxar Open Data）",
              "coverage_note": "仅收录已激活的灾害事件目录，非任意范围检索" } }

GET /humanitarian/vantor-events/{event_id}/acquisitions?south=&west=&north=&east=
→ { "acquisitions": [{
      "id": "10300100887C0F00", "bbox": [...], "captured_at": "2018-12-17T13:45:15Z",
      "gsd_m": 0.48,
      "stac_url": "https://maxar-opendata.s3.amazonaws.com/events/{event}/ard/acquisition_collections/{id}_collection.json"
    }],
    "meta": { "count", "event_id", "note": "仅到采集级别足迹，未下钻到瓦片级 COG；如需像素请打开 stac_url" } }
```

**事件列表的实现方式**：目录是静态的（54 个事件不会频繁变化），后端**周缓存**
整棵事件目录（抓根 `catalog.json` + 逐个事件 `collection.json` 取
`extent.spatial.bbox[0]`/`extent.temporal`/`title`/`description`/
`links` 里 child 数量当 `acquisition_count`），磁盘缓存（同 `airline_routes.geojson`
的既有模式），查询时只是"内存过滤已缓存的 54 条"，不现查外部。**下钻
acquisitions** 端点才在请求时现查该事件的 `collection.json`（轻量，一次请求，
≤40 条 child link），不设更长缓存也无妨（同一事件短期内不会变）。

两个端点都不设 bbox 跨度硬上限（54 个事件本身范围有限，用户传全球 bbox 只是
"多数事件被过滤掉"，不会引发外部重查询爆炸——事件目录已在服务端缓存）。

---

## 四、前端设计

### CBERS-4A/WPM：完全照抄 Sentinel-2 那一套三件套

新增（不改动任何 Sentinel-2 现有文件）：
`store/cbers4aStore.ts`、`components/MapView/Cbers4aSceneLayer.tsx`
（图层 id `osint-cbers4a-scenes`，配色与 Sentinel-2 区分，例如青绿色系）、
`AnalysisPanel.tsx` 内新增 `Cbers4aSection()`（无云量滑块，因为没有云量字段；
文案注明"覆盖南美洲"）。`layerRegistry.ts`/`LayerPanel.tsx`（endpoint trigger 映射）/
`LegendBar.tsx` 三处按 Sentinel-2 的写法各加一行。`types/index.ts` 加
`Cbers4aScene` 接口（比 `Sentinel2Scene` 多一个可选 `gsdM`）。

### Vantor：事件列表 + 下钻，不是"检索表单"

新增 `store/vantorStore.ts`（`events: VantorEvent[]`、`selectedEventId`、
`acquisitions: VantorAcquisition[]`）、
`components/MapView/VantorEventLayer.tsx`（图层 id `osint-vantor-events`：
未选中事件时画全部匹配事件的外接框（虚线，弱化样式，提示"点击事件查看采集足迹"）；
选中事件后改画该事件的采集足迹多边形，样式与 Sentinel-2/CBERS-4A 场景足迹区分
（例如橙色，呼应"高分辨率/事件驱动"的定位）。`AnalysisPanel.tsx` 新增
`VantorSection()`：一个"按当前视口检索事件目录"按钮 → 事件卡片列表（标题+日期
范围+采集数量）→ 点击卡片下钻显示该事件的采集足迹列表（日期+GSD+"在 STAC 中查看"
外链，`target=_blank` `rel=noopener`）。必须在区块说明里明确写"策展式灾害事件
目录，非任意范围检索；CC BY-NC 4.0 非商业授权；分辨率 0.3~0.8m 但仅覆盖以下
已知事件的过境范围"。

---

## 五、必须守住的纪律（本次调研已验证，实施时不能违反）

1. **不假装三个信源同构**：CBERS-4A 检索表单不能带云量滑块（没有该字段）；
   Vantor 面板不能做成"填 bbox+日期→出结果"的检索表单（它本质是浏览 54 个
   已知条目，加日期范围筛选只是对这 54 条做本地过滤，不是对外部发起新查询）。
2. **Vantor 不做瓦片级像素预览**：没有 COG 瓦片渲染服务，不引入 rio-tiler 之类
   新依赖去补这个能力（超出本次范围）；只做采集级足迹+元数据+官方链接。
3. **资产 URL 域名白名单**：`cbers4a-scenes` 只放行 `data.inpe.br`；
   `vantor-events*` 只放行 `maxar-opendata.s3.amazonaws.com`（沿用 Sentinel-2
   `_safe_sentinel_url` 的模式，各自建一份，不共用同一份白名单常量）。
4. **许可证必须如实展示**：Vantor 是 CC BY-NC 4.0（非商业），与另两个信源的
   完全开放许可不同，前端属性文案与 README 都要写清楚，不能让用户以为可以
   商用。
5. **单测全绿之后必须再用真实 API 响应跑一遍端到端**（本项目反复验证过的
   纪律，[[mcp-agent-integration]] [[evacuation-under-hazard]] 都是这么栽过
   跟头又改过来的）——尤其是 Vantor 的事件目录抓取（54 次子请求）与
   CBERS-4A 的真实云量 null 值处理，mock 测试很容易漏掉。
6. **README 补充信源清单**，与现有 OSINT 数据源条目同风格。

---

## 六、实施顺序

1. 后端：`humanitarian.py` 新增 `cbers4a-scenes` + `vantor-events` +
   `vantor-events/{id}/acquisitions` 三个端点，单测覆盖真实响应结构的 mock
   （复用 `sentinel2_scenes` 附近已有的测试模式）。
2. 前端：CBERS-4A 三件套（镜像 Sentinel-2）+ Vantor 三件套（事件列表+下钻）+
   四处注册表（layerRegistry/LayerPanel/LegendBar/types）+ `MapWorkspace.tsx`
   挂载两个新图层组件。
3. 本会话对两批 codex 产出做真实数据端到端验证（直接打后端真实端点，不是只信
   mock 测试）+ 浏览器实测（搜索→图层显示→点击 Vantor 事件下钻）。
4. README 补充 + 记忆归档 + 提交。
