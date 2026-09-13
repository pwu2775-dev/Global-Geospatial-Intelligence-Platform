# 三维模型信源接入设计：3DMR / PLATEAU / OSM2World

2026-09-13。目标：为平台接入三个开放三维建筑/模型信源。本文所有端点、字段、
体积、覆盖范围均为**本次用 curl / loaders.gl 实测所得**，不是照抄文档。

---

## 一、调研实测结论

### 1. 3D Model Repository（3dmr.eu，FOSSGIS 运营）

OSM 社区的众包三维模型库，模型可关联 OSM tag。

| 项 | 实测值 |
|---|---|
| `POST /api/search/full` | body `{lat,lon,range,format:["id","latitude","longitude","title"]}` → `[[4,48.858093,2.294694,"Eiffel Tower"]]` |
| `GET /api/info/<id>` | `{id,revision,title,lat,lon,license,desc,author,date,tags{},categories[]}` |
| `GET /api/model/<id>` | `Content-Type: model/gltf-binary`，magic `glTF`，**埃菲尔铁塔 10.7 MB** |
| CORS | `Access-Control-Allow-Origin: *` |
| 密钥 | 不需要 |
| 覆盖 | 全球稀疏众包，单点地标模型（非连续建筑群） |

**性能红线**：单模型可达 10 MB 量级。绝不能"进入视野就把范围内模型全下下来"。
设计为：只批量取**元数据**（`search/full` 一次几十字节一条），地图上先画点位标记，
**用户点击某个点位才下载该模型的 glb**。

### 2. PLATEAU（日本国土交通省 Project PLATEAU）

| 项 | 实测值 |
|---|---|
| 目录 API | `GET https://api.plateauview.mlit.go.jp/datacatalog/plateau-datasets` → **9.1 MB** JSON，CORS `*` |
| 顶层键 | `datasets`(7776) / `latest_datasets`(2736) / `composite_tilesets`(1126) / `citygml`(307) |
| 数据集字段 | `id,name,pref,pref_code,city,city_code,ward,type,type_en,url,file_size,year,spec,format,lod,texture` |
| 分类 | fld 2555 / urf 2080 / **bldg 1065** / tran 402 / rfld 295 / luse 290 / lsld 252 … |
| 格式 | 3D Tiles 4615 条、MVT 3161 条 |
| 覆盖 | 45 都道府县、306 市町村 |
| CORS | `*` |

**composite_tilesets 是最佳接入点**：按都道府县聚合，一个 URL 覆盖全县建筑，
例：`{id:"01-bldg-lod1-2020", url:"https://api.plateauview.mlit.go.jp/datacatalog/3dtiles/01-bldg-lod1-2020/tileset.json", pref:"北海道", pref_code:"01", type_en:"bldg", lod:1, year:"2020"}`。
实测该 URL 返回标准 3D Tiles 1.0（root + children 引用各区 tileset，`boundingVolume.region` 为弧度制）。

**9.1 MB 目录不可让前端每次全量拉** → 后端代理，只吐 `composite_tilesets` 中
`type_en=="bldg"` 的精简字段并缓存，响应可压到几十 KB。

### 3. OSM2World（tordanik/OSM2World）

| 项 | 实测值 |
|---|---|
| 瓦片服务 | `https://tiles.osm2world.org/glb/tileset.json` → 3D Tiles **1.1**，CORS `*` |
| 目录结构 | `/glb/{tileset.json, lod1/, lod3/, index/, textures/}`，`lod1/15/` 下 1216 个 x 目录 |
| 覆盖范围 | root `boundingVolume.region` 换算 = **约 5.6°–16.9°E, 45.1°–55.8°N（德国及中欧）**，非全球 |
| 官方口径 | demo 页自述 "This demo currently only shows a few example areas" |
| Web 库 | 另有 ECMAScript 模块可在浏览器端把 OSM 转 3D，但官方注明 "best used for smaller data sets due to the performance implications" |

**取舍**：不采用 Web 库实时转换（官方自己不推荐用于大数据集，且会把 OSM 抓取、
样式配置、几何生成全压进浏览器）。采用现成的 `/glb/tileset.json` 瓦片服务，
并**如实标注覆盖范围仅为中欧**，不谎称全球。

### 架构统一点

PLATEAU 与 OSM2World **都是 3D Tiles**，可共用同一个 `Tile3DLayer` 组件，
只是 tileset URL 不同；3DMR 是单点 glb，用 `ScenegraphLayer`。

---

## 二、依赖与既有模式复用

已装（本次新增，版本与现有 deck.gl 9.3.11 / loaders.gl 4.4.5 严格对齐）：

- `@deck.gl/geo-layers@9.3.11`（`Tile3DLayer`）
- `@deck.gl/mesh-layers@9.3.11`（`ScenegraphLayer`）
- `@loaders.gl/3d-tiles@4.4.5`、`@loaders.gl/tiles@4.4.5`、`@loaders.gl/gltf@4.4.5`

> 安装时 npm 默认解析出 4.5.1，与项目已有的 `@loaders.gl/core@4.4.5` 跨版本错配
> （4.5.1 的 tiles 声明 peer `core@~4.5.0-alpha.2`），已显式钉回 4.4.5 对齐。

**渲染方式复用 `Road3DLayer.tsx` 的既有模式**，不另起一套：
`MapboxOverlay({interleaved:true})` 叠加 MapLibre（同一 WebGL 上下文、共享相机与
深度缓冲），overlay 实例只建一次、开关切换只改 `layers`，deck.gl 全部**动态
`import()`**，不进首屏 bundle。

已用 node + `Tiles3DLoader` 实测：PLATEAU 东京 `13-bldg-lod1-2020` 与 OSM2World
`/glb/tileset.json` 均成功解析（`type=TILES3D`）。

---

## 三、后端契约

新增文件 `backend/app/api/v1/models3d.py`，挂在 `/api/v1/models3d` 前缀下。
**该前缀此前不存在，不与任何既有路由重名。**

### `GET /models3d/plateau/catalog`

代理 + 精简 + 缓存 PLATEAU 目录（上游 9.1 MB，缓存 6 小时）。

查询参数：`type_en`（默认 `bldg`）。

```json
{
  "tilesets": [
    {"id": "13-bldg-lod1-2020", "url": "https://api.plateauview.mlit.go.jp/datacatalog/3dtiles/13-bldg-lod1-2020/tileset.json",
     "pref": "東京都", "pref_code": "13", "type_en": "bldg", "lod": 1, "year": "2020"}
  ],
  "meta": {"count": 47, "type_en": "bldg", "source": "PLATEAU / 国土交通省", "cached": true}
}
```

失败时走本项目既有的 `upstream_error(...)` 优雅降级（返回空列表 + error 文案 +
502），**不得**把上游故障伪装成"该地区无数据"。

3DMR 与 OSM2World **不做后端代理**（CORS 均为 `*`，前端直连即可），与
Mapillary 的客户端直连模式一致。

---

## 四、前端图层

三个新图层 id（均为新名，不与既有图层撞名）：

| 逻辑图层 id | 名称 | 数据 | 渲染 |
|---|---|---|---|
| `osint-3dmr` | 3DMR 三维模型 | 3dmr.eu `search/full` 点位 + 点击加载 glb | ScenegraphLayer + 点位标记 |
| `osint-plateau` | PLATEAU 日本三维建筑 | 后端 catalog → 按视野所在都道府县选 tileset | Tile3DLayer |
| `osint-osm2world` | OSM2World 三维瓦片 | `tiles.osm2world.org/glb/tileset.json` | Tile3DLayer |

### 必须完成的三处注册（本项目的强制机制，交通拥堵功能上漏过一次）

1. 后端 `backend/app/api/v1/map.py` 的 `get_map_layers()` → `overlays` 数组
   （**图层面板勾选框由它驱动，不是 LAYER_ZH**，漏了就是"功能全通但用户找不到入口"）
2. 前端 `LayerPanel.tsx` 的 `LAYER_ZH`（中文名+说明）
3. 前端 `utils/layerRequirements.ts`（本批无需密钥，按需登记 minzoom 等约束）

### 点击路由

3DMR 点位可点击 → 必须导出 `MODELS3D_PICK_LAYERS` 并 spread 进
`MapInteractions.tsx` 的 `INTERACTIVE` 数组，否则点击会同时弹出模型面板与位置检查器。

### 挂载纪律

新图层**不得**用 `map.isStyleLoaded()` 当挂载门（本项目已四次踩坑，最近一次是
Mapillary 覆盖层在浏览器里复现 20–30 秒 `styleLoaded` 持续为 false）。
用 `hooks/useReconcile.ts` + try/catch 幂等自愈式补建。

---

## 五、诚实性要求（本项目既有纪律）

- OSM2World 覆盖仅中欧，图层说明与图例必须写明，不得暗示全球可用
- PLATEAU 仅日本，且 LOD1 为无纹理块状体量，不是实景
- 3DMR 为众包稀疏点位，"附近没有模型"与"检索失败"必须给不同文案
- 单个 3DMR 模型可达 10 MB，下载期间要有明确进度/加载态，不能静默卡住

---

## 六、真实浏览器实测暴露的四个问题（均已修复）

单测全绿、curl 全通，仍然有四个问题只有在真实浏览器里点开才暴露：

1. **3DMR 的 POST 请求被 CORS 预检挡死**。`Content-Type: application/json` 会触发
   预检 OPTIONS，而 `3dmr.eu` 不响应 OPTIONS，浏览器直接 `Failed to fetch`。改用
   `text/plain`（属 CORS 简单请求、不触发预检），服务端照样按 JSON 解析请求体，
   实测返回 200 与正确数据。**curl 不受 CORS 约束，所以这个问题 curl 永远测不出来。**

2. **3DMR 的 glb 模型横躺在地上**。glTF 约定 Y 轴朝上，deck.gl 地理坐标是 Z 轴
   朝上，`getOrientation` 必须取 `[0,0,90]`；用 `[0,0,0]` 模型会整个躺平。
   另实测该模型 POSITION 包围盒高 301，与埃菲尔铁塔真实 300m 吻合，说明 3DMR 的
   模型单位本来就是米，`sizeScale` 保持 1 即可，不需要按模型猜缩放。

3. **PLATEAU 目录逐条挂载会把同一栋楼渲染多遍**（见第一节），改用
   `all-bldg-lod1-texture-latest` 单一聚合 tileset。

4. **一张地图上不能有多个 interleaved MapboxOverlay**。两个组件各建一个时，它们
   争抢 style 里同一个 `deck-layer-group-*` 层位，其中一个的 deck 虽然 props 收到
   了 layers，layerManager 却永远停在 0 层、GPU 占用恒为 0，且不抛任何错误。已抽出
   `frontend/src/utils/deckOverlay.ts` 统一管理唯一的共享 overlay。

### 调试环境的坑：Browser pane 后台标签页不跑 requestAnimationFrame

排查上述问题时绕了很大弯路，根子在测试环境而非代码：Browser pane 的标签页
`document.visibilityState === "hidden"`，浏览器暂停 rAF（实测 2 秒内 rAF 回调
**0 次**），于是 MapLibre 的渲染循环整个不跑 —— deck 的 custom layer 虽然在
`style._order` 里且位置正确，它的 `render()` 从不被调用，`map.isStyleLoaded()`
也长期为 false。表现为"图层开了、props 也对，但什么都不渲染且毫无报错"。

**结论：验证 deck.gl/MapLibre 渲染时，必须用 screenshot 强制驱动渲染帧，再去读
状态**；否则读到的全是假象（本仓库 [[competitor-research-new-layers]] 记过同款坑）。

## 七、已知风险（如实登记，不在本次修复）

本次新装依赖引入 2 条上游漏洞根因（均为**解析恶意构造文件时的 DoS**，非 RCE/XSS）：

- `image-size`（high，ICNS 解析无限循环）← texture-compressor ← @loaders.gl/textures ← @loaders.gl/gltf
- `fflate`（moderate，unzipSync 畸形 ZIP 无限循环）← @loaders.gl/compression ← @loaders.gl/3d-tiles

本平台三个数据源均为官方/FOSSGIS 可信来源且非用户上传，风险可接受；修复需等上游
loaders.gl 升级，非本项目可单方面解决。其余 19 条（含 maplibre-gl CVSS 10 XSS）
经核实为**既有依赖，非本次引入**。
