# 性能优化追踪（Performance Optimizations）

> 本文档是 GGIP 性能优化的**唯一追踪入口**：每次优化记录一个问题条目，包含
> 基线（以上一条记录的"优化后"数值为基准）、改动内容、复测结果与结论。
> 测量方法保持一致以保证可比性；方法论变更时必须在记录中注明。

## 测量方法（自 OPT-001 起固定）

- **环境**：真实有头 Chrome（GPU 渲染，独立 profile，1600×900 viewport）；
  启动参数禁用后台节流/遮挡检测（`--disable-backgrounding-occluded-windows`
  `--disable-renderer-backgrounding` `--disable-background-timer-throttling`
  `--disable-features=CalculateNativeWinOcclusion`），避免测量被窗口遮挡污染。
- **负载**：同时启用 **50+ 个图层**（三维地形、山体阴影、经纬网、MGRS 分区、
  晨昏线、风场/海流粒子、温度/降水/云量/气压栅格、MODIS 卫星、地表覆盖 10m、
  人口密度、夜光、地质图、公共摄像头、Telegram、地震/火山/火点、各事件层、
  机场/港口/边界/管网等，清单见 `output/perf/measure2.mjs` 的 LAYERS），
  视图 = 法兰克福 z11.5（矢量暗色底层）。
- **交互相位**（每相位 ≥5s 持续真实输入事件流）：
  `idle`（无输入）→ `pan`（左键拖拽平移）→ `zoomRight`（右键拖拽缩放，本项目自定义）
  → `pitchMiddle`（中键拖拽俯仰/旋转）→ `wheel`（滚轮缩放）。
- **指标**：rAF 帧率（fps）、帧间隔 p95（ms）、longtask（次数 / 最长 ms）、
  store 写入计数（setCursor / setCameraAltitude / setViewport，运行时包装 zustand action）、
  MapLibre render 帧数与其 p95 间隔。
- **脚本**：`output/perf/measure2.mjs`（结果 JSON：`output/perf/perf-<tag>.json`）；
  热点归因：`output/perf/profile.mjs`（CDP CPU Profiler，采样聚合到函数自耗时）。

---

## OPT-001 — 50+ 图层下的交互卡顿与 idle 长任务（2026-10-26）

**状态**：进行中（基线与热点归因已取得，优化实施后回填本节"结果"）。

### 基线（50+ 图层同开，`perf-baseline.json`）

| 相位 | FPS | 帧间隔 p95(ms) | longtask(次/最长ms) | render p95(ms) |
|---|---|---|---|---|
| idle | **13.1** | 33.4 | 6 / **6412** | 438.4 |
| pan | **10.2** | 172.3 | 74 / 3394 | 174.3 |
| zoomRight | **7.6** | 172.3 | 55 / 505 | 176.2 |
| pitchMiddle | **5.6** | 233.5 | 59 / 316 | 230.7 |
| wheel | **20.4** | 61.1 | 39 / 79 | 65.2 |

> store 写入：`setCameraAltitude` 每次交互相位 50–57 次（≈每渲染帧一次，触发
> StatusBar 每帧重渲染）；`setCursor` 因 MapView 在初始化时捕获了原始 action
> 引用，运行时包装计数不到——实际仍为每 mousemove 一帧一次。

### 热点归因（CDP CPU Profiler，`profile-idle.json` / `profile-pan.json`）

**idle（稳态无输入）**：
- `locationToScreenPoint` + `_projectSurfacePointToScreen` 合计 **36.8%** —— 风场/海流
  粒子层每帧对**全部历史轨迹点**（active×cnt ≈ 1.9 万点）做地形感知投影，而贴地轨迹点
  的地理坐标是不可变的：相机不动时这些投影是纯重复劳动（frameProjector 已缓存 DEM
  采样，贵的是投影曲面数学本身）。
- 粒子模拟（`particleSim.stepOnce`/`ParticleFieldLayer.frame`）≈ 3.7%；GC 1.8%。

**pan（拖拽平移）**：同一条地形投影链仍主导（`locationToScreenPoint` 6.7% +
`_projectSurfacePointToScreen` 8.4% + `_getTerrainCoordsForRegularTile` 5%——后者是
setTerrain 渲染自身的固有开销），加上 `frameProjector.fresh` 2.6% 与粒子 sim ~3.4%。

### 改动（3 项）

1. **粒子轨迹屏幕坐标缓存**（`ParticleFieldLayer.tsx`）：每轨迹槽缓存 (sx,sy) + 投影时的
   相机纪元（`map.on("move")` 递增）。相机未动 → 历史点 100% 命中缓存，只投影本帧新增点；
   相机移动 → 按预算（6000 点/帧 ≈ 15ms）**从最新点往旧点**重投影，预算用尽跳过最旧淡尾段
   （`alphaOf` 下透明度最低，运动中临时缩短最不显眼）；`moveend` 强制整帧全量重投影消除
   累积误差。**视觉保真取舍（用户明确要求）**：不复用过期屏幕坐标（那会让轨迹脱离地面），
   宁可尾段临时缩短；相机静止时渲染输出与优化前逐位一致。
2. **`setCursor` 限频 ~12Hz**（`MapView.tsx`）：坐标读数不需要 60Hz，此前每 mousemove
   一帧都写 store 并重渲染 Header 光标叶子组件。
3. **`writeCameraAltitude` 限频 ~10Hz**：视高读数同理，StatusBar 此前每 move 帧重渲染。
   另：MapView 移除对 longitude/latitude/zoom 的整库订阅（仅初始化使用，改 getState 读取），
   不再随每次 moveend 重渲染整个组件。

### 结果（同脚本 `measure2.mjs after` 复测，50+ 图层不变）

| 相位 | FPS（前→后） | 帧间隔 p95（前→后） | longtask（前→后） |
|---|---|---|---|
| idle | 13.1 → **162.3**（12.4×） | 33.4 → **5.7**ms | 6 次/最长 **6412ms** → **0 次** |
| pan | 10.2 → **22.0**（2.2×） | 172.3 → **66.7**ms | 74 次/最长 **3394ms** → 24 次/**74ms** |
| zoomRight | 7.6 → **14.6**（1.9×） | 172.3 → **100**ms | 55/505 → 34/154 |
| pitchMiddle | 5.6 → **12.3**（2.2×） | 233.5 → **138.9**ms | 59/316 → 53/**116** |
| wheel | 20.4 → **25.9**（1.3×） | 61.1 → **50**ms | 39/79 → 4/76 |

- **多秒级冻结彻底消失**：全场景最长任务从 6.4s → 116ms。
- 视觉回归检查：基线/优化后截图对比（`output/perf/final-*.png`），底图、地形着色、
  温度热力、粒子轨迹均正常；截图中的"Zoom Level Not Supported"瓦片在**基线同样存在**，
  属 MapTiler 密钥档位的既有环境问题，与本次改动无关（另行排查）。
- 遗留：交互 FPS 仍受 50+ 图层下 MapLibre 渲染（含 setTerrain 的地形投影管线）制约，
  归因显示 `_getTerrainCoordsForRegularTile` 为引擎固有成本；如需进一步抬升，需在
  "三维地形开着时降低粒子投影精度"或引擎级 LOD 上做文章（留给后续条目）。

### 下一次基准

**OPT-002 的基线 = 本条"结果"列**（`output/perf/perf-after.json`）。

---

## OPT-002 — 20+ 图层下拖拽/缩放/俯仰的残余卡顿（2026-11-20）

**状态**：已完成。

### 测量方法变更（自本条起）

- 脚本换为 `output/perf/measure3.mjs <tag> [full|25]`：在 OPT-001 的相位基础上分两个视图测
  （`city` = 法兰克福 z11.5；`region` = 中国/东南亚 z3.6，大量全球数据层同时在屏），
  并新增**加载耗时**相位（`load.*`：jumpTo 到新区域后直到 `areTilesLoaded()`），
  用来守住"优化不能让新视野加载变慢"。结果 `output/perf/perf3-<tag>.json`。
- 热点归因：`output/perf/profile4.mjs`（CDP Profiler，含全栈包含耗时与热点调用链）。
- Firefox（GPU，WebDriver BiDi，独立 profile）：`output/perf/measureFF.mjs`；Firefox 没有
  longtask API，只看 FPS / 帧间隔。
- 单次运行的波动很大（后台实时数据、网络），同一代码两次之间 FPS 可差 ±20%；
  `load.*` 基本由网络决定，只用于发现量级上的回退。

### 热点归因（Chrome，优化前）

| 交互 | 主要来源 | 占主线程 |
|---|---|---|
| 中键俯仰 / 右键缩放（region） | **悬停命中查询**：委托事件 `map.on("mouseenter"/"mouseleave"/"mousemove", layerId)` 与 OONI 的普通 mousemove 每次都同步 `queryRenderedFeatures`；开着三维地形时 `tilesIn → terrain.pointCoordinate` 对每个数据源的查询框角点做一次**同步 GPU readPixels**（管线停顿），拖拽中也照做 | 俯仰 ~37%，缩放 ~50% |
| 平移（city） | 粒子轨迹投影 `locationToScreenPoint` 通用路径（每点分配 LngLat/MercatorCoordinate/展开数组/Point）+ 高程缓存三次 Map 查表 | ~26% |
| 右键/中键拖拽 | 自定义拖拽每帧 `jumpTo`，**每帧发一次完整 movestart/moveend**：所有 moveend 监听者（船舶、气象网格、粒子网格、面板 viewport 写回）逐帧触发；同时 `map.isMoving()` 帧间为假，粒子画布按静止降到 30Hz、跟不上底图 | — |
| 手势结束 | 图层面板（数百行）订阅原始 `zoom`，每次 moveend 整面板重渲染 | ~3–9%（集中在手势结束帧） |

### 改动

1. **内联投影**（`utils/frameProjector.ts`）：直接取当前相机矩阵
   （三维地球 `_globeViewProjMatrixNoCorrection`；平面 `_pixelMatrix3D`/`_pixelMatrix`），
   逐项复刻 MapLibre 5.24 的 `locationToScreenPoint`，无对象分配；返回复用对象。
   高程缓存改为单次 `Map.get` 取 `[值, 过期]`。内部字段缺失（MapLibre 升级改名）时自动退回原生实现。
   **逐像素校验**：真实页面、三维地形开启，平面/三维地球 × 城市/喜马拉雅倾斜 60°/区域视图各 400 点，
   与原生 `locationToScreenPoint` 最大误差 **0 px**（`output/perf/verify-proj-exact.mjs`）。
2. **悬停查询不再进拖拽**（新 `utils/layerHover.ts`）：替代委托 mouseenter/mouseleave/mousemove——
   一个普通 mousemove，按着鼠标键或相机在动时不查询，静止时 rAF 合并（每帧至多一次）。
   改造：太阳直射点、潮汐、台海活动区、历史台风、OONI、场地分析；标绘层悬停加拖拽闸门。
   真实页面验证：OONI 悬停弹窗与指针光标正常；30 步中键拖拽期间查询 ≤1 次（松手前已排队的那次）。
3. **自定义拖拽事件合并**（新 `utils/cameraGesture.ts`，MapView 接入）：手势中每种 *start 只放行
   第一次、*end 暂扣，松手时按 zoomend/rotateend/pitchend/moveend 各补发一次——与原生左键平移一致；
   逐帧 move/zoom/rotate/pitch 照发。`isCameraBusy(map)` 供粒子调度与悬停判断"相机正被操作"
   （粒子在右键/中键拖拽中恢复满帧，不再落后底图）。**刻意不覆盖 `map.isMoving()`**：那会让 MapLibre
   在拖拽中限流栅格瓦片请求，违背"加载不能变差"。
4. **图层面板订阅阈值分档**（`layerRequirements.ts` 的 `requirementZoomBucket`/`requirementDisplayZoom`）：
   面板只在跨越某个 minZoom 阈值时重渲染；"需放大到 N 级（当前 x.x）"的读数由提示行自己订阅。

### 结果（Chrome，`perf3-base.json` → `perf3-opt3.json`；括号内为同代码另一次 `opt2` 运行）

| 相位 | FPS 前→后 | longtask 总时长 ms 前→后 | 最长 ms 前→后 |
|---|---|---|---|
| city.pan | 17.3 → **29.0**（35.3） | 5731 → **274** | 95 → 64 |
| city.zoomRight | 17.0 → **23.0**（26.6） | 1314 → 473 | 79 → 125 |
| city.pitchMiddle | 15.9 → 18.5（17.8） | 2739 → 2525 | 95 → 98 |
| city.wheel | 26.1 → **32.1**（35.8） | 232 → 122 | 66 → 69 |
| region.pan | 22.6 → 26.5（28.3） | 3573 → **54** | 95 → 54 |
| region.zoomRight | 8.9 → **15.8**（18.1） | 4535 → 1230 | **584 → 99** |
| region.pitchMiddle | 8.5 → **13.4**（13.5） | 5883 → 3887 | 169 → 93 |
| region.wheel | 17.6 → 20.7（27.3） | 4267 → 3154 | 82 → 94 |
| load.zoomOutTo5 / jumpToTokyo9 | 19.8s / 13.0s → 14.0s / 6.8s | — | — |

- 视觉：优化前后同视图截图逐处对照无差异（`shot-base-city.png` / `shot-opt3-city.png`）。
- 加载：瓦片加载由 MapLibre 渲染循环驱动，本条不改变其请求时机；`load.*` 数值属网络波动范围。
- **Firefox**（`perfff-ffbase.json` → `perfff-ffopt.json`）：基线本就明显好于 Chrome（Firefox 的 readPixels
  不是 Chrome/ANGLE 那种同步管线停顿），前后差异在单次运行噪声内（例：city.pan 45 → 37~54，
  region.pitchMiddle 22 → 20）——本条的收益主要在 Chrome/Edge。右键/中键拖拽中粒子恢复满帧会多一些绘制，
  这是修正"粒子跟不上底图"的代价。
- 剩余：俯仰时主线程 ~50% 在 MapLibre 自身渲染（`_updateSources` 的 covering tiles/frustum、符号放置、
  逐图层 draw），属于引擎 × 图层数的固有成本；粒子三层 ~15%。

### 下一次基准

**OPT-003 的基线 = `output/perf/perf3-opt3.json`（Chrome）与 `perfff-ffopt.json`（Firefox）。**

---

## OPT-003 — 太阳系工作区开启新增科研图层后的卡顿（2026-11-22）

**状态**：已完成。**范围**：太阳系工作区（Cesium），不是 MapLibre；与 OPT-001/002 的数值不可比。

### 测量方法（太阳系工作区，自本条起）

- 脚本 `output/perf/measureSolar.mjs <tag> [相位名|attrib|polyaudit]`：真实有头 Chrome、GPU 渲染、同 OPT-001 的四个防节流参数，
  **视口 1920×1080（16:9）**，独立 profile `chrome-profile-solar`。结果 `output/perf/perf-solar-<tag>.json`，并存全景 / 奥尔特云截图。
- 负载：本轮新增的 7 个图层全开——小行星带、柯伊伯带、奥尔特云、哈雷彗星、拉格朗日点与希尔球、地球磁层与辐射带、日球层空间天气。
- 相位（各 6 s）：`idle` 全景静止 → `orbit` 左键环绕 → `wheel` 滚轮来回 → `play1d` 播放 1 天/秒 → `play30d` 30 天/秒
  → `inner` 内太阳系视角 + 1 天/秒 → `oort` 拉到 25 万 AU 静止。
- 指标：rAF FPS、帧间隔 p95、longtask（次数 / 总 ms / 最长）、**Cesium 每帧 CPU**（`scene.preUpdate → postRender`，p50/p95）。
- 归因工具：`attrib` = 全关后逐个只开一个图层测静止 CPU；`polyaudit` = 包住 `PolylineCollection.prototype.update` 按集合统计耗时 / 重建次数；
  第二参数为相位名时对该相位采 CDP CPU profile（自耗时 + 「最近的项目源码帧」归因）。
- 本机显示器高刷，静止相位 FPS 上限约 150–180；同一代码两次运行播放相位 FPS 可差 ±25%（例：`play1d` 82 ~ 111）。

### 基线（`perf-solar-base.json`）与逐图层归因（`perf-solar-base-attrib.json`）

| 相位 | FPS | 帧 p95 ms | longtask 总 ms | Cesium CPU p50 / p95 ms |
|---|---|---|---|---|
| idle | 1.8 | 533 | 6141 | 507 / 522 |
| orbit | 2.0 | 550 | 8886 | 470 / 537 |
| wheel | 2.0 | 561 | 7868 | 479 / 546 |
| play1d | 1.8 | 572 | 5902 | 505 / 544 |
| play30d | 8.3 | 178 | 5875 | 41 / 110 |
| inner | 9.8 | 117 | 5798 | 24 / 37 |
| oort | 2.0 | 506 | 6426 | 444 / 491 |

单开一个图层的静止 CPU p50：日球层空间天气 **425 ms**；哈雷彗星、拉格朗日点约 23 ms；其余 2–3 ms。

### 热点归因

| 来源 | 机制 | 量级 |
|---|---|---|
| 日球层空间天气的 CME 球冠 | `Entity.ellipsoid` 的半径是 `CallbackProperty` → Cesium 当动态几何，**每帧同步重建整个椭球几何**（`EllipsoidGeometry.createGeometry`、`computeTriangleAttributes`、`splitLongitudeTriangles`…）；当前 30 天窗口里同时在途的快速 CME 多个 | 每帧 ~400 ms |
| 改 `PolylineCollection.modelMatrix` | **Cesium 的 `updateMode` 只要 modelMatrix 不等就置 `_createVertexArray`，整组顶点在 CPU 上重写**（`EncodedCartesian3.fromCartesian` + `PolylineBucket.write`）。项目里多处以为「用 modelMatrix 平移不重建」：行星卫星轨道环、轨道器轨道、月球地心轨道、CME 前沿圆环、希尔圆，都每帧跟着母星挪一点 → 每帧整组重写 | 合计每帧 ~5 ms |
| 轨道器轨道线 show 抖动（既有） | `compute()` 每帧先把所有线置 `show=false` 再逐条置回 `true`，每条线每帧被标脏；聚焦地球时 76 条 × 221 点每帧重写 | 每帧 ~3.5 ms |
| 轨道器轨道线重建（既有，播放时） | 过期阈值 min(0.2 周期, 30 分钟)，1 天/秒播放时每帧全部过期：76 条 × 221 次 SGP4 ≈ 1.7 万次/帧（GEO 走深空分支 `dspace` 更贵） | play1d 时占 CPU 28% |
| 小行星 / TNO 传播（新） | 3.3 万颗每天重算：每颗 6 个三角函数 + pow + 冷启动解开普勒方程；快速播放时每帧都过期，还要每帧重写 3.3 万个点的顶点 | play30d 时 ~25% |
| 哈雷彗星 / 拉格朗日点（新） | `Entity` + `CallbackProperty`（位置、大小、颜色、距离显示条件、彗尾折线）每帧求值、动态折线每帧重写 | 各几 ms，p95 尖峰 |

### 改动

1. **CME 球冠与圆环改为单位几何 + modelMatrix 缩放**（`solarHelioLayer.ts`）：球冠是 `Primitive(EllipsoidGeometry 单位半径, maximumCone)`，
   前沿圆环与母线是局部坐标系（z = CME 轴）的单位 `PolylineCollection`；每帧只改缩放与显隐。球冠**按需创建**（只有 ≥ 1000 km/s 或选中的 CME 才画，
   2024-05-10 窗口 129 个 CME 只建 3 个）。
2. **亚像素跟随节流**（新 `solarFollow.ts`）：`follow(viewer, collection, state, pos, scale, q)` 把位置 / 缩放变化折算成屏幕像素，
   **不到 0.3 px 不改 modelMatrix**。接入：行星卫星轨道环（`solarElementBodies.ts`，且只在有圆环可见时）、轨道器轨道（`solarOrbitalSats.ts`）、
   月球地心轨道（工作区）、CME 前沿、希尔圆（`solarLagrangeLayer.ts`）。实时 1× 下全景里几乎从不触发；拉近跟随时累积到阈值才更新，无可见滞后。
3. **轨道器轨道线**（`solarOrbitalSats.ts`）：先算出本帧要显示的集合，只改变化了的 `show`；过期线**每帧至多重建 2 条**（按最旧优先），新线照常立即建。
4. **批量开普勒传播器**（`beltsMath.ts` 的 `KeplerBatch`）：每个天体的 P、Q 基向量（已转 ICRF）、b、n、M₀ 预计算，
   偏近点角用上次结果热启动牛顿迭代；与逐个传播逐位一致（单测，含大跳）。点位改写至多每 40 ms 一次，密度光晕重撒至多每秒一次。
5. **拉格朗日点、哈雷彗星改图元**：`PointPrimitiveCollection` / `LabelCollection` / 单位圆 `PolylineCollection`，只在位置（超过亚像素阈值）或选中状态变化时改写。

### 结果（`perf-solar-base.json` → `perf-solar-final.json`；括号内为同代码另一次运行 `perf-solar-opt3/opt2.json`）

| 相位 | FPS 前→后 | 帧 p95 ms 前→后 | longtask 总 ms 前→后 | Cesium CPU p50 ms 前→后 |
|---|---|---|---|---|
| idle | 1.8 → **157** | 533 → 11 | 6141 → **0** | 507 → **3.2** |
| orbit | 2.0 → **164** | 550 → 11 | 8886 → **0** | 470 → **3.1** |
| wheel | 2.0 → **171** | 561 → 6 | 7868 → **0** | 479 → **3.1** |
| play1d | 1.8 → **82**（111） | 572 → 22 | 5902 → 145 | 505 → **6.6** |
| play30d | 8.3 → **71**（72） | 178 → 28 | 5875 → 646 | 41 → **6.5** |
| inner | 9.8 → **69**（70） | 117 → 28 | 5798 → 100 | 24 → **11.7** |
| oort | 2.0 → **140** | 506 → 11 | 6426 → **0** | 444 → **3.2** |

- 逐图层归因（`perf-solar-opt-attrib.json`）：每个图层单开静止 CPU p50 都在 2.0–2.8 ms（基线空间天气 425 ms、哈雷 / 拉格朗日 ~23 ms）。
- 视觉：前后全景截图（`solar-base-overview.png` / `solar-final-overview.png`）三维内容一致；2024-05-10 加农暴窗口的 CME 球冠、前沿圆环、帕克螺旋
  在内置浏览器里逐处对照正常。
- 剩余：`play30d` 仍有约 6 次 longtask（最长 ~140 ms），来自每秒一次的密度光晕重撒（512² 撒点 + 3 遍模糊 + 贴图上传）与轨道器 SGP4；
  `inner` 视角 CPU 11.7 ms 主要是 Cesium 自身渲染（大量标签 / 点）。地球磁层图层仍每帧改 3 个折线集合的 modelMatrix
  （只在相机离地球 0.03 AU 内显示，全景不受影响），后续可接入 `solarFollow`。

### 下一次基准

**太阳系工作区的下一条基线 = `output/perf/perf-solar-final.json`**（MapLibre 工作区仍以 OPT-002 的 `perf3-opt3.json` 为准）。

---

## OPT-004 — 后端采集、缓存与大数据请求优化（2026-11-25）

**状态**：已实现并通过本地回归。**范围**：FastAPI、Redis/WebSocket、Celery、MCP 和部署配置。代码提交 `7f4b55e`。

### 基线与复测方法

本条采用后端协程耗时、模拟上游回归及部署配置验证。前面条目的浏览器帧率测试继续适用于各自工作区。

| 项目 | 优化前 | 优化后 |
|---|---|---|
| 20 城天气采集，每个请求模拟等待 50 ms | 串行，1.24 s | 最多并发 5 个，0.25 s，结果一致 |
| 航空快照写入 | 每 500 条提交一次，后续批次失败时可能留下部分记录 | 每批最多 500 条，整次采集只提交一次 |
| GTFS 路网首次加载 | 下载完成后才检查大小，并在请求事件循环内解析 | 边下载边检查大小，同源并发请求共用任务，解析和缓存读写交给工作线程 |

天气采集的约 **5 倍**提升来自本机模拟。实际耗时仍取决于上游延迟和限流。其余项目通过回归用例验证行为，生产流量下的延迟与吞吐量待测。

### 改动

- **实时链路与采集**：Redis 启动时不可用或中途断开，订阅会自动重试。WebSocket 并发发送更新，单连接写入超时为 2 秒，关停时先结束订阅再关闭 Redis 连接池。Celery 在任务所用的事件循环内释放数据库、Redis 和 HTTP 连接，数据库提交后的 Redis 通知失败不会触发重写。见 [实时推送](../backend/app/api/websocket.py)、[任务执行](../backend/app/core/celery_app.py)和[采集任务](../backend/app/tasks/ingestion.py)。
- **缓存与回放**：航天发射、交通事故、Sentinel-2、CBERS-4A、灾害和 CityBikes 查询会清理已完成的请求，缓存到期或上游恢复后可重新取数。TomTom 交通瓦片纳入有界缓存，正常缓存 60 秒，上游断线时最多回退到 5 分钟内的瓦片。静止飞机持续上报时每 15 秒保留一个回放点，单机最多保留 180 点。摄像头同秒抓拍保留独立文件，容量淘汰会同步清理索引。见 [地图接口](../backend/app/api/v1/map.py)、[飞机回放](../backend/app/services/track_recorder.py)和[摄像头归档](../backend/app/services/camera_archive.py)。
- **下载与地形分析**：GTFS 压缩下载上限为 80 MiB，路网解析涉及的表解压上限合计 256 MiB。缓存文件原子替换。本地数据的自动和手动下载按数据集共用任务，下载或构建期间删除返回 HTTP 409。雨滴流向按完整路径与入海标记缓存，最多保留 128 条。连接断开时取消剩余分析，已在线程里执行的单个计算块可运行至该块结束。见 [GTFS 路网](../backend/app/api/v1/transport.py)、[本地数据](../backend/app/services/local_data.py)和[雨滴流向](../backend/app/api/v1/rainpath.py)。
- **MCP 与部署**：令牌更新通过跨进程文件锁保护，吊销在下一次调用生效。高程导出使用长超时并保证输出文件完整，区域快照会标出上游返回的空数据错误。Alembic 消除重复创建的空间索引，开发 Compose 在启动 API 前运行迁移，Nginx 的 `/health` 转发至实际健康接口。见 [MCP 令牌](../mcp_server/tokens.py)、[初始迁移](../backend/migrations/versions/001_initial.py)和 [Nginx 配置](../infra/nginx/nginx.conf)。

### 验证结果与后续基准

- 后端全量测试 2,053 项通过、9 项跳过。最后补充 GTFS 解压限制与并发合并后，交通相关定向测试 23 项通过。MCP 全量测试 112 项通过。
- 健康接口、OpenAPI、WebSocket 握手、心跳及退出清理通过冒烟验证。Alembic 离线 SQL 生成 17 个不重复的索引，Compose 配置校验通过。全量 Ruff 仍有 73 项既有告警。
- 9 项 PostGIS 集成测试需要独立数据库。实际 Docker 启动、在线数据源负载及生产延迟尚未验证。下一次后端对比可复用 20 城模拟条件，并单独采集真实环境的请求 p95、事件循环延迟和内存峰值。

---

## 图层负载面板（2026-11-20，观测工具，非优化项）

为回答"哪些图层最贵"而加的**实时**观测入口，不改变渲染行为：

- 状态栏右侧「图层 已开启/总数」，悬停弹出逐图层列表（按类型着色、逐层耗时、P95、占整帧百分比）；
  侧栏「状态 → 性能」页是同一份数据的完整版（另有类型分布条）。
- 数据来源 `utils/layerCost.ts`：面板打开时给 `map.painter.renderLayer/render` 套计时（实例属性覆盖原型方法），
  关闭即还原，**平时零开销**；滚动保留最近 60 帧，约 2 次/秒刷新；地图静止时按 60ms 触发重绘以便有样本。
  样式图层 → 界面图层的归属表 `utils/layerOwnership.generated.json` 由
  `output/perf/calib-ownership.mjs`（真实页面逐个开图层，对比样式图层集合）+ `frontend/scripts/buildLayerOwnership.mjs` 生成；
  新增图层后需重新生成，未登记的样式图层归入「底图与其他」。
- 粒子图层（风场/海流/海浪）是独立 2D 画布，由 `ParticleFieldLayer` 通过 `reportAppCost` 上报每次回调耗时。
- **口径**：主线程提交绘制命令的 CPU 耗时，不含 GPU 实际执行（WebGL 异步，逐图层 GPU 计时不可靠）。
  纯 DOM/数据层没有独立绘制，显示「—」。分组（类型）与颜色见 `utils/layerGroups.ts`，与图层面板共用。
