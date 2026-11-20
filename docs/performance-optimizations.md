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
