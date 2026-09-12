# Mapillary 街景接入 设计方案

> 2026-09-12。目标：接入 Mapillary 众包街景影像，重点是与既有图层/交互体系的
> 融合，不是简单"再加一个数据源"。本次调研了官方参考实现
> （`mapillary/api-demo`，MapLibre + MapillaryJS 官方示例）并逐条对照本项目
> 现有的点击路由/图层注册机制，找出真正需要改的地方。

---

## 一、调研结论

### 信源与许可

- **覆盖层**：矢量瓦片 `https://tiles.mapillary.com/maps/vtp/mly1_public/2/{z}/{x}/{y}?access_token=`，
  同一个 source 里有三个 `source-layer`：`overview`（聚合点，z0~6）、
  `sequence`（LineString，每次连续拍摄的轨迹，z6+）、`image`（单张影像的
  精确点位，z14+）——分层是官方示例的既定做法，本项目照抄这套分层，避免
  低缩放级别下把地图糊满点。
- **影像与详情**：Entity API `graph.mapillary.com`（image_id → 缩略图/拍摄
  时间/朝向角/序列号等），**Image Radius Search**（按经纬度+半径查最近影像，
  2026-04 新增）。
- **鉴权**：`access_token` 直接作为 URL query 参数使用（瓦片与部分 Entity API），
  这是 Mapillary 官方示例本身的用法——**token 设计为可在浏览器端直接暴露**，
  与本项目 `VITE_MAPTILER_API_KEY`/`VITE_OPENWEATHER_API_KEY` 走的是同一类
  "客户端密钥"模式，不需要像 Bing/天地图那样后端代理转发（那两个是因为
  quadkey 转换/CORS 需要后端介入，不是安全模型的区别）。免费注册，
  `mapillary.com/dashboard/developers` 生成，无需信用卡。速率限制：
  Entity API 6万次/分钟、搜索 API 1万次/分钟、瓦片 5万次/天，对本项目规模
  足够宽松。
- **许可**：影像 CC BY-SA 4.0，**要求逐张署名到摄影者** + **应用内必须
  可见展示 Mapillary 标志并链接回官网**——MapillaryJS 官方 viewer 默认自带
  attribution 控件，本次接入保持默认开启，不得关闭。

### 官方参考实现（`github.com/mapillary/api-demo`）与本项目的融合点

官方示例是地图+查看器左右分屏的独立页面，本项目是"一张大地图 + 可收纳侧栏 +
悬浮面板"的架构，不能照抄布局，但**核心交互机制**直接复用：

1. **覆盖层三段式**（见上）与 hover/active 高亮（当前查看的影像点用橙色圆圈
   放大高亮，`filter: ["==","id",当前image_id]` 这种写法）。
2. **点击→开查看器**：`map.on('click', 'mly-image', handler)` 之类的
   **图层级点击监听**，不是全局路由。
3. **方向锥形指示器（FOV cone）**：查看器里"往哪看"要同步回地图——用一个
   `maplibregl.Marker`（自定义 SVG 扇形），`rotationAlignment:'map'`，
   `setRotation(compassAngle)`，随 viewer 的 `'image'` 事件（每次浏览到新
   一张影像）更新位置与朝向。**这正是"融合性"最直接的体现**：用户在街景里
   转向，地图上的锥形也跟着转。
4. **地图跟随视角**：查看器切换影像时 `map.flyTo({center: 新影像坐标})`，
   但用户刚点击打开时不应该再飞一次（那次地图已经在那个位置了）——用一个
   `suppressFlyTo` 标记只抑制"打开时的第一帧"。

### 与本项目点击路由机制的对接（关键，必须做对）

本项目 `MapInteractions.tsx` 有一个全局点击路由 `onClick`，内部用一个固定的
`INTERACTIVE` 数组做 `queryRenderedFeatures` 白名单——**只要图层 id 在这个
数组里，命中后 `f` 非空，路由函数就什么都不做**（把"要不要弹窗"这件事完全
交还给该图层自己独立注册的 `map.on('click', id, ...)` 处理），**不在这个数组
里的图层，点击会因为“查不到东西”而落到位置检查器分支**。这是本项目现有的
既定机制（`TransportLayers.tsx` 导出 `TRANSPORT_PICK_LAYERS`，
`DisasterLayers.tsx` 导出 `DISASTER_PICK_LAYERS`，都被 spread 进
`MapInteractions.tsx` 的 `INTERACTIVE`），**不是需要新发明的东西，是需要照抄
的东西**：

```ts
// MapillaryLayer.tsx
export const MAPILLARY_PICK_LAYERS = [MLY_IMG, MLY_SEQ, MLY_OVW];
```
```ts
// MapInteractions.tsx
import { MAPILLARY_PICK_LAYERS } from "./MapillaryLayer";
...
  ...DISASTER_PICK_LAYERS, ...TRANSPORT_PICK_LAYERS, ...MAPILLARY_PICK_LAYERS,
```

不这样做的后果（本项目已经在别的功能上踩过、有据可查）：点击街景覆盖点时，
查看器面板和"位置检查器"面板会同时弹出——用户点一个街景点，却看到天气面板，
体验混乱。

### 图层可发现性（本会话在交通拥堵功能上刚踩过的坑，这次绝不能再踩）

`LayerPanel.tsx` 的手动勾选框列表**不是**从 `LAYER_ZH` 生成的，是从后端
`GET /map/layers` 的 `overlays` 数组生成的（`LAYER_ZH` 只提供已经在这个目录
里的图层的中文名/说明）。Mapillary 覆盖层是"用户主动勾选打开"的被动图层
（不像 Sentinel-2/CBERS-4A/Vantor/全球公交那样由 Analysis 面板搜索按钮驱动，
那几个是程序化 `toggleLayer()`，天然不需要这个目录），**必须**同时在：
1. `backend/app/api/v1/map.py` 的 `get_map_layers()` 里的 `overlays` 列表新增一项；
2. 前端 `LAYER_ZH`（显示名）；
3. `layerRequirements.ts`（前置条件提示）。

三处缺一个都会导致"功能全通但用户完全找不到入口"的静默失效。

---

## 二、密钥模式

`VITE_MAPILLARY_API_KEY`（客户端环境变量，前端直接用，同 MapTiler/OpenWeather
模式），支持逗号分隔多个 token 轮询——复用 `maptilerKeys.ts` 里已经抽出来的
通用 `createKeyRotator`/`KeyRotator`（不是 Maptiler 专属逻辑，只是恰好定义在
那个文件里），新建 `mapillaryKeys.ts` 走同样的实例化方式，独立的
sessionStorage key（`ggip-mapillary-key-idx`），不跟 MapTiler 的轮询状态混用。

`key_store.py` 额外登记一条 `mapillary`（同 MapTiler 的"双登记"模式：
真正的运行时用途是前端直接调用，这里只是为了"密钥"面板能统一测试+集中查看，
后端探针打一次 Entity API 验证 token 有效即可）：

```python
KeySource(
    "mapillary", "Mapillary 街景覆盖",
    (KeyField("api_key", "Access Token"),),
    "https://www.mapillary.com/dashboard/developers", ("mapillary_api_key",),
    "前端 VITE_MAPILLARY_API_KEY 独立使用（同 MapTiler 模式，token 设计为可在
    浏览器端直接暴露），此处仅用于后端探针与集中查看，不影响前端构建时变量。",
),
```
`_test_mapillary`：打一次 `https://graph.mapillary.com/image_ids?access_token=<v>&sequence_id=___probe___` 之类的轻量请求或直接查 `me` 端点验证 200/401。

---

## 三、前端设计

### 覆盖层组件 `MapillaryLayer.tsx`

- 图层 id（逻辑）：`osint-mapillary`（沿用 `osint-` 前缀，落入既有"OSINT"分组，
  不新建分组——这是众包街景数据，性质上与 OSM 社区数据同类）。
- MapLibre 三层：`ggip-mapillary-src`（vector，`tiles:[瓦片模板]`，
  `minzoom:0, maxzoom:14`）；
  `ggip-mapillary-overview`（circle，`source-layer:"overview"`，`maxzoom:6`）；
  `ggip-mapillary-sequence`（line，`source-layer:"sequence"`，`minzoom:6`）；
  `ggip-mapillary-image`（circle，`source-layer:"image"`，`minzoom:14`，
  含 active 高亮变体 `ggip-mapillary-image-active`，filter 按当前查看的
  image id）。配色避免与既有图层撞色，用本项目 CSS 变量
  `var(--accent-hi)` 系（具体色值在实现时看 `theme.css` 定义）。
- 导出 `MAPILLARY_PICK_LAYERS = [图层id...]`，供 `MapInteractions.tsx` 引入。
- 点击 `ggip-mapillary-image`/`ggip-mapillary-sequence`/`ggip-mapillary-overview`
  →（若命中，取最近要素的 `id`/`image_id`）→ `useStreetviewStore.getState().open(imageId)`。
- `minZoom` 未满足时的提示复用 `layerRequirements.ts` 机制（`osint-mapillary`
  没有强制 minZoom——三段式分层本身已经解决了"低缩放级别不该出图"的问题，
  不需要额外加一条 `minZoom` 硬限制）。

### 查看器面板 `StreetviewPanel.tsx`（悬浮面板，非侧栏 tab）

- 触发后出现在地图区域内的悬浮面板（参照本项目已有的悬浮结果面板惯例，如
  `SpatialQuery.tsx`/`SatelliteMosaicTool.tsx` 的结果面板定位方式），建议尺寸
  较大（例如宽 42vw、高 46vh，右下角或底部居中，具体以不遮挡左侧栏与顶部
  工具条为准），可关闭（× 按钮）。
- **`mapillary-js` 懒加载**：`import("mapillary-js")` 动态导入（连带
  `mapillary.css` 用动态 `<link>` 注入或 CSS 动态 import，视 Vite 处理方式
  定），只在用户第一次点开街景点时才拉取这个约 1MB 的库，不进入首屏 bundle
  ——本项目有 bundle 体积门禁，这个库比大多数已引入的库都大，必须懒加载。
- 面板打开后：`new Viewer({accessToken, container, imageId, component:{cover:false}})`，
  监听 `viewer.on('image', (e) => {...})`：
  - 更新 `ggip-mapillary-image-active` 的 filter 高亮当前点；
  - 更新/创建方向锥形 `maplibregl.Marker`（同官方示例的 SVG 扇形），
    `setLngLat`/`setRotation(e.image.compassAngle)`；
  - `map.flyTo({center:[...], zoom: Math.max(当前zoom,17), duration:600})`，
    但**面板刚打开的那一次不飞**（用户点哪就已经在哪，不需要再动镜头）。
- 关闭面板：`viewer.remove()`、移除锥形 marker、清空 active 高亮 filter。
- 面板内必须保留 MapillaryJS 默认的 attribution 控件（CC BY-SA 4.0 许可
  要求），不得通过 `component` 配置关掉它。

### Store `streetviewStore.ts`

```ts
interface StreetviewState {
  openImageId: string | null;
  open: (imageId: string) => void;
  close: () => void;
}
```

### 注册（三处，同交通拥堵那次的写法）

- `backend/app/api/v1/map.py` 的 `get_map_layers()` `overlays` 列表新增：
  `{"id": "osint-mapillary", "name": "Mapillary Street-Level Coverage", "description": "Crowd-sourced street imagery coverage (requires VITE_MAPILLARY_API_KEY)", "type": "vector", "enabled_by_default": False}`
- `LAYER_ZH`：`"osint-mapillary": { name: "Mapillary 街景覆盖", desc: "众包街景影像·点击查看·CC BY-SA 4.0·需 VITE_MAPILLARY_API_KEY" }`
- `layerRequirements.ts`：`EnvKey` 联合类型加 `"VITE_MAPILLARY_API_KEY"`，
  `"osint-mapillary": { requiresEnvKey: "VITE_MAPILLARY_API_KEY" }`
- `LegendBar.tsx`：图例段落（线路/点位配色说明 + "点击查看街景，需配置密钥"）
- `MapWorkspace.tsx` 挂载 `<MapillaryLayer />`；`StreetviewPanel` 挂载点
  （参照其它悬浮面板的挂载位置，通常与地图同级而非侧栏内）

---

## 四、必须守住的纪律

1. **点击路由必须走 `INTERACTIVE` 白名单机制**，不能假设"图层自己注册了
   click handler 就够了"——本文档第一节已经验证过这是本项目的强制要求。
2. **图层必须同时注册进后端 `/map/layers` 目录**，否则 LayerPanel 里完全
   找不到勾选框（本会话在交通拥堵功能上验证过这个坑的真实存在）。
3. **署名/Mapillary 标志不得关闭**——CC BY-SA 4.0 许可的硬性要求。
4. **`mapillary-js` 懒加载**，不进首屏 bundle。
5. **不生成/不主动申请 Mapillary token**——本会话没有真实 token，只能验证
   "未配置 VITE_MAPILLARY_API_KEY 时优雅降级"路径（图层面板提示 + 覆盖层
   不出瓦片但不报错崩溃）。用户在 `.env` 或需要时新增的界面里填入免费申请
   的 token 后，真实覆盖数据与查看器才会打通，需要用户自己或下次会话补验证。

---

## 五、实施顺序

1. 后端：`key_store.py` 登记 + `config.py`/`​.env.example` + `/map/layers`
   overlays 新增一项。
2. 前端：`mapillaryKeys.ts`（复用 `maptilerKeys.ts` 的 rotator）→
   `streetviewStore.ts` → `MapillaryLayer.tsx`（覆盖层 + 点击 → 触发 store）→
   `StreetviewPanel.tsx`（懒加载 mapillary-js + 方向锥形 + flyTo 同步）→
   `MapInteractions.tsx` 接入 `MAPILLARY_PICK_LAYERS` → 四处注册表。
3. 验证：未配置密钥时的优雅降级路径（真实可测）；`tsc`/`vitest`/`ruff`/
   `pytest` 全绿；浏览器实测图层开关、点击路由不冲突（点击覆盖层不弹出
   位置检查器）、面板打开/关闭生命周期正常。
