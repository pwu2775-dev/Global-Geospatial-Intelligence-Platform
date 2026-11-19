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
