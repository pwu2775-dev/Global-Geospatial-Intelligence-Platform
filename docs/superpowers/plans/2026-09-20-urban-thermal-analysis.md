# 城市热环境分析 实现计划

> **面向 AI 代理的工作者：** 每个任务由独立子代理执行，互不共享文件。先读设计文档
> `docs/urban-thermal-analysis-design.md`（公式、系数、数据契约的唯一权威来源），再读本计划中你的任务书。

**目标：** 在「分析」面板新增城市热环境分析：24 小时温度分布 + 热力环流，结合实时/历史气象与人口、交通、
工业、土地利用、海陆河、地形；地图动画 + 浮动看板多图表联动 + 假设情景滑块。

**架构：** 后端只拼装真实输入（土地利用/OSM/气象/海温/DEM）；前端纯 TS 模型实时求值；
所有共享类型见 `frontend/src/utils/urbanThermal/types.ts`。

**技术栈：** FastAPI + numpy/Pillow/scipy/shapely；React + zustand + MapLibre + 手写 SVG；pytest / vitest。

---

## 一、已就绪的共享契约（主控已写完，任务不得修改其**签名/字段名**）

| 文件 | 内容 |
|---|---|
| `frontend/src/utils/urbanThermal/types.ts` | `ThermalInputs / ThermalResult / ScenarioParams / DEFAULT_SCENARIO / emptyResult` 与全部约定（行优先、row0=北、u=东 v=北） |
| `frontend/src/utils/urbanThermal/fixtures.ts` | `makeSyntheticInputs(cols,rows)` 合成夹具（仅开发/测试，勿进产品界面） |
| `frontend/src/utils/urbanThermal/gridGeometry.ts` | `cellIndexAt / cellCenter / cellBounds`（已实现） |
| `frontend/src/store/urbanThermalStore.ts` | 全部状态与 `load()/recompute()`（已实现；如需新增字段找主控） |
| `frontend/src/utils/urbanThermal/model.ts` | **占位** `computeThermal(inputs, scenario)`（T2 实现） |
| `frontend/src/utils/urbanThermal/transect.ts` | **占位** `sampleTransect / sampleField`（T5b 实现） |
| `frontend/src/components/Analysis/urbanThermal/Dashboard.tsx` | **占位** 默认导出无参组件（T4 实现） |
| `backend/app/services/terrarium.py` | **占位** 5 个纯函数签名（T5a 实现） |

## 二、任务与文件归属（无重叠）

| 任务 | 执行者 | 创建 | 修改 |
|---|---|---|---|
| T1 后端输入拼装 | Claude 子代理（sonnet） | `backend/app/services/urban_thermal_inputs.py`、`backend/app/api/v1/urban_thermal.py`、`backend/tests/test_urban_thermal.py` | `backend/app/api/router.py`（+2 行）、`backend/requirements.txt`（+numpy/Pillow/scipy） |
| T2 温度与环流模型 | Claude 子代理（sonnet） | `frontend/src/utils/urbanThermal/model.test.ts`、可选 `coefficients.ts` | `frontend/src/utils/urbanThermal/model.ts` |
| T3 侧栏分区 + 地图层 | Claude 子代理（sonnet） | `components/Analysis/UrbanThermalSection.tsx`、`components/MapView/UrbanThermalLayer.tsx`、`utils/urbanThermal/mapGeometry.ts` + `.test.ts` | `components/Analysis/AnalysisPanel.tsx`（+import +`<UrbanThermalSection />` 加在 `<AstroSection />` 之后）、`components/MapView/MapWorkspace.tsx`（挂载 `<UrbanThermalLayer />` 与 `<UrbanThermalDashboard />`） |
| T4 看板与图表 | Claude 子代理（sonnet） | `components/Analysis/urbanThermal/charts/*.tsx`、`utils/urbanThermal/chartScales.ts` + `.test.ts` | `components/Analysis/urbanThermal/Dashboard.tsx`（替换占位） |
| T5a DEM 纯函数 | **本地模型**（opencode + Ollama qwen3.6:35b-a3b） | `backend/tests/test_terrarium.py` | `backend/app/services/terrarium.py` |
| T5b 剖面采样纯函数 | **本地模型**（同上，与 T5a 串行） | `frontend/src/utils/urbanThermal/transect.test.ts` | `frontend/src/utils/urbanThermal/transect.ts` |

**并行期间的共同规则（每个任务书都要遵守）**

1. 只碰自己名下的文件；共享契约文件只读。需要改契约就在报告里说明，由主控裁决。
2. 项目其余代码在并行期间会变化：类型/测试报错若来自**别人名下的文件**，忽略，只保证自己的文件干净。
3. **不要 git 提交/暂存/回滚任何东西**（主控统一提交）。
4. 中文界面文案；不用 emoji；样式用现有 CSS 变量（`var(--text-1)`、`var(--accent)` 等，参考 `AstroSection.tsx`）；
   外部字符串进 HTML 一律走 `utils/html.ts` 的 `esc()`；新地图图层不得用 `isStyleLoaded()` 当门，使用 `hooks/useReconcile.ts`。
5. 数据诚实性：任何数据缺失/降级必须在界面或响应里显式体现，不得静默用假数据或 0 值冒充。
6. 完成后报告：改动/新增文件清单、验证命令的真实输出摘要、与设计文档的任何偏差及理由。

## 三、任务书

### T1 后端输入拼装（设计文档 §四）

实现 `GET /api/v1/urban-thermal/inputs?lat=&lon=&radius_km=&date=`，响应字段名/结构与
`types.ts` 的 `ThermalInputs` **逐字一致**（`grid / factors / meteo / sources / notes`）。

- 纯函数放 `urban_thermal_inputs.py` 并各自单测：`grid_spec(lat, lon, radius_km)`（`cell_m = max(250, 50·R)`，
  `cols=rows=ceil(2000R/cell_m)`，bbox 用 `dlat = R/111.32`、`dlon = R/(111.32·cos(lat))`）；
  `parse_landcover_tiff(bytes)`（Pillow，U8 类别）；`landcover_fractions(class_grid, cols, rows)`（每格取其 4×4 子格的类别比例；
  类别 1 水/2 树/4 淹没植被并入 tree/5 农田+11 草地→grass_crop/7 建成→impervious/8 裸地；9、10 缺测按其余类别比例填充；
  逐格比例之和为 1）；线/面光栅化（shapely，亚格比例）；`large_water_fields(...)`（scipy `label` + `distance_transform_edt(return_indices=True)`，
  ≥5 km² 为大水体；与海岸线 ≤3 km 或相连为海(1)，否则湖(2)）；Terrarium 海拔通过 `app.services.terrarium` 的
  `pick_zoom / tiles_for_bbox / decode_terrarium / sample_elevation` 调用（**该模块正由别的任务实现，你的测试里用 monkeypatch 替身**）。
- 土地利用：Esri `exportImage`（`format=tiff&pixelType=U8&interpolation=RSP_NearestNeighbor`），
  栅格尺寸 `(cols·4, rows·4)`（≤160）。**先用 curl 实测 `bboxSR=4326&imageSR=4326` 是否可用**（格在经纬度上等间距，直接用 4326 最省事）；
  不可用则在 3857 下请求并按纬度重采样。上下文栅格：范围外扩 `max(10 km, 0.5R)`，96×96 粗栅格。
- OSM：一次 Overpass 查询（必须带 `User-Agent: GGIP/1.0`，否则 406）取 `waterway=river|canal`、`natural=water`、`natural=coastline`、
  `landuse=industrial`、主干道路（motorway/trunk/primary/secondary/tertiary）。河宽取 `width` 标签，缺省 river 60 m / canal 20 m；≥100 m 标 `river_corridor`。
- 气象：Open-Meteo（forecast 用 `past_days=3`；`date` 为过去日期走 archive，起点前推 3 天），`wind_speed_unit=ms`，
  变量 `temperature_2m,relative_humidity_2m,wind_speed_10m,wind_direction_10m,shortwave_radiation,cloud_cover`，
  `air_mean_24h / air_mean_72h` = 目标日 00:00 之前 24/72 小时窗口的气温均值；`cloud` 由 % 转 0..1。海温：Open-Meteo marine
  `sea_surface_temperature`，仅当域内/上下文内存在海时请求；请求失败 → `sst=null`、`sources.sst="unavailable"`；不存在海 → `sst=null`、`sources.sst="ok"`。
- 降级：土地利用或气象不可用 → **503**（`detail` 说明原因，不给任何替代数据）；OSM 不可用 → 道路/工业/河/海岸线置零，`sources.osm/coast="unavailable"`，
  `notes` 含"人为热项缺失，结果偏保守"；DEM 不可用 → `elev_m` 全 0，`sources.dem="unavailable"`。`notes` 恒含"人口强度为建成区比例估算"。
  `pop_index = impervious / max(impervious)`。
- 参数：`radius_km ∈ [5,25]`、`lat ∈ [−90,90]`、`lon ∈ [−180,180]`、`date` 为 `YYYY-MM-DD`；越界 422。缓存键 `(round(lat,2), round(lon,2), radius_km, date)`，TTL 1 h（仿 `power.py` 的 `_cache`）。数值保留 3 位小数。
- 依赖：`requirements.txt` 补 `numpy`、`Pillow`、`scipy`；`router.py` 注册。
- **测试（httpx `AsyncClient.get/post` monkeypatch，仿 `backend/tests/test_power.py`）**：格网规格；类别映射与比例和为 1；9/10 缺测填充；河流光栅化与 `river_corridor`；
  大水体判定与海/湖区分、距离/方位场；各源降级（含 503 分支）；参数越界 422；缓存命中不重复请求；响应键集合与 `types.ts` 一致。
- 验收：`cd backend && python -m pytest -q` 全绿，`python -m ruff check app tests` 通过；并对真实上游手工跑一次北京（39.909, 116.397, R=10）验证响应形状（贴出摘要，勿贴巨量数组）。

### T2 温度与环流模型（设计文档 §五）

替换 `model.ts` 的函数体，签名与返回形状严格遵守 `types.ts`（`ThermalResult` 注释里的每条约定都是测试点）。
系数集中放一张常量表（`coefficients.ts` 或 model.ts 顶部），并在注释里写明"经验取值，未校准"。

- 实现顺序：情景应用（`green_delta` 转移规则、`water_mult` 缩放后重新归一：水面比例乘倍数并封顶总和 ≤1，陆地各类按 `(1−水)/原陆地和` 等比缩放；`albedo_delta`）→
  逐类一阶滞后（两遍预热取第二遍，`sm(h)=sm(h−1)+(s(h)−sm(h−1))·(1−exp(−1/τ))`）→ 响应/水体/人为热/地形 → 分量各自减域内均值 → 合成 `anom`、`temp=ta+anom` →
  环流（3×3 [1 2 1]/4 可分离平滑；中心差分梯度，边缘单侧；row0=北，故 `∂/∂north = (T[r−1]−T[r+1])/(2Δ)`）。
- 方位约定：`bearing_to_water_deg`=指向水的方位，指向水的单位向量 `(sinθ, cosθ)`（东,北），向岸风方向取其反向；`wind_dir` 是来向，环境风 `u=−speed·sin(dir)`、`v=−speed·cos(dir)`（先乘 `wind_mult`）。
  `pbl(h)` 为 `s(h)` 的 3 小时环形滑动平均。坡风方向沿 `∇z` 的（东,北）分量。
- 输出全部字段：`ta / temp / anom / windU / windV / localU / localV / updraft / contrib.* / uhi / circulation / classMean / summary`。
  `contrib.surface+water+anthro+terrain === anom`；`classMean.water` 用三类水面比例之和加权。
- **测试（`model.test.ts`，用 `makeSyntheticInputs`，需要海/湖时在测试里就地改夹具因子）**，对应设计文档 §八 模型 10 项：
  (1) 每小时 `anom` 逐格均值 ≈ 0 且 `contrib` 四项之和 = `anom`；(2) 晴朗静风夜 impervious 格 > tree 格；(3) 正午 tree 格 < impervious 格；
  (4) `wind_mult` 增大 → 夜间热岛强度下降；(5) 每个情景参数单调（`green_delta↑`→热岛↓、`albedo_delta↑`→热岛↓、`anthro_mult↑`→热岛↑、`water_mult↑`→水面格白天更凉、`sst_delta↑`→海岸格更暖）；
  (6) 温度梯度风指向暖侧、`anom` 全 0（构造均匀输入）时局地风与上升气流为 0；(7) 水体白天比硬化格凉、夜间比硬化格暖，`sst` 数组变化能改变结果；
  (8) 海风：向岸风随 `dist_water_km` 衰减；环境离岸风 >5 m/s 时被抑制为 0；(9) 河岸廊道格的热岛更弱；(10) 高海拔格更凉。另测：不修改输入对象、40×40 全量计算 < 200 ms。
- 验收：`cd frontend && npx vitest run src/utils/urbanThermal` 全绿；`npx tsc --noEmit` 中与你的文件相关的报错为 0。

### T3 侧栏分区 + 地图层（设计文档 §六）

- `UrbanThermalSection.tsx`（模式参考 `AstroSection.tsx`/`TransportSection.tsx`）：常驻标签"诊断降尺度估算，非实测地表温度"；
  中心点（按钮"在地图上选点"→`setPickingCenter(true)`；"使用当前视野中心"）、半径（5/10/15/25 km）、日期（缺省"今天（预报）"，可选任意日期，`max`=今天+7 天）、
  "开始分析"（`load()`，加载中/错误/无中心点均有明确状态）；6 个情景滑块（范围见 `ScenarioParams` 注释）+ 重置；
  时间轴滑块（0–23）+ 播放/暂停（`setInterval` 每 500 ms 前进 1 小时，卸载/暂停时清理）；显示切换（绝对/相对温度、风矢量、上升气流）；
  "绘制剖面线"、"打开分析看板"；摘要读数（热岛峰值及时刻、最热/最冷格与所在小时、区域均值日较差、环流峰值时刻）；
  各数据源状态点（ok/unavailable）+ `inputs.notes` 逐条展示。
- `UrbanThermalLayer.tsx`：原生 MapLibre GeoJSON 图层（遵守 `map-overlay-geo-anchoring` 教训，不用 DOM 覆盖层），`useReconcile` 挂载，
  始终挂载、由 store 的 `result` 驱动。图层：温度格网（`relative` 用蓝-白-红发散色，量程取**全 24 小时**最大 |T'| 的对称范围以便动画可比；
  `absolute` 用单色相顺序色，量程取全天最小/最大温度）、风矢量（GeoJSON 线段箭头：杆 + 两条箭头短线，长度∝风速，每隔 k 格抽稀到 ≤250 个，**不使用图像图标**）、
  上升气流格网（辐合/辐散双色，透明度 0.55，受 `showUpdraft` 控制）、选中格描边、剖面线（两端点圆点 + 连线）、分析范围圆。
  交互：`pickingCenter` 时地图点击设置 `center` 并退出选点模式；`drawingTransect` 时连续两次点击写入 `transect`；否则点击格网选中格（`cellIndexAt`），并 `setDashboardOpen(true)`。
  选点/画线模式下光标为 crosshair，退出后恢复。
- `mapGeometry.ts`（纯函数 + 测试）：色阶函数、风箭头几何生成、格网 → FeatureCollection、分析范围圆多边形。测试覆盖：色阶端点/中点、箭头方向与长度、抽稀数量上限、圆多边形半径。
- 在 `AnalysisPanel.tsx`、`MapWorkspace.tsx` 完成挂载。
- 验收：`npx vitest run` 全绿、`npx tsc --noEmit` 中你的文件 0 报错；用 `makeSyntheticInputs` + 手工 `useUrbanThermalStore.setState` 灌入结果（T2 未完成时结果为全零，属正常）确认组件渲染不崩溃。

### T4 看板与图表（设计文档 §六）

- 先读 `dataviz` 技能（`Skill` 工具，name=`dataviz`）并按其流程选型与验色；若技能不可用，遵守：分类色固定顺序、≥2 系列常驻图例、线宽 2px、
  网格/坐标轴弱化、不用彩虹色、亮/暗模式各自选色、文字用文字色 token、每图带"数据表"视图切换。
- `Dashboard.tsx`：**可拖动缩放的浮动面板**，交互模式复用 `components/MapView/StreetviewPanel.tsx`（标题栏拖动、独立底部缩放条、CSS 全屏切换，不用原生 Fullscreen API）；
  `dashboardOpen` 控制显隐；无 `result` 时显示空态；顶部常驻性质声明与数据源状态；布局 2 列网格。
- 图表（`charts/*.tsx`，手写 SVG，风格参考 `components/Analysis/OoniTrendChart.tsx`）：
  1. `TemperatureCurveChart`：区域均值/最热格/最冷格/乡村基准（`ta`）四线 + 昼夜底色带（`shortwave` 阈值推得）+ 当前小时游标；悬停十字准线显示各系列值，**点击**写入 `setHour`；选中格时额外叠一条该格曲线。
  2. `LandUseHourMatrix`：行=5 个地表类，列=24 小时，色=`classMean`（相对区域均值，发散色），null 格显示斜线纹理并注明"该类在域内不存在"；悬停出数值。
  3. `CirculationChart`：环流强度指数与最大上升速度（双图叠放共享横轴，**不做双 Y 轴**，两条各自独立小图），当前小时游标。
  4. `FactorBreakdown`：选中格当前小时的 `contrib.*` 四项发散条（正右负左，带数值与说明"为什么热"），未选格时显示引导文案。
  5. `TransectSection`：使用 `sampleTransect / sampleField`（`transect.ts`，**由本地模型任务同时实现，未完成时会抛 "not implemented"——用 try/catch 显示"剖面采样未就绪"，不要自己另写一份**）取沿程温度与总风；下图水平风矢 + 上升/下沉箭头（`updraft`），图内标注"垂直结构为诊断推断，非探空实测"。
- `chartScales.ts`（纯函数 + 测试）：线性比例尺、刻度生成（nice ticks）、发散/顺序色阶、数值格式化。
- 全部图表：悬停命中区大于标记；亮/暗模式；`prefers-reduced-motion` 时关闭过渡；所有用户可见文案中文。
- 验收：`npx vitest run` 全绿、`npx tsc --noEmit` 中你的文件 0 报错；`dashboardOpen=true` + 合成结果渲染不崩溃。

### T5a DEM 纯函数（本地模型任务，见 §四）与 T5b 剖面采样（本地模型任务）

签名与文档字符串见 `terrarium.py`、`transect.ts`（任务书原文交给本地模型时会内联全部规格与测试要求）。

## 四、本地模型试验（T5a/T5b）

依据 `M:\Dev Ops\docs\opencode-offload-playbook.md`（模式 B 的"实现也卸载"，但 provider 换成本机 Ollama）：

- Provider：`ollama`（`@ai-sdk/openai-compatible`，`baseURL=http://localhost:11434/v1`，无需密钥）。
- 模型：`qwen3.6:35b-a3b-q4_K_M`，上下文 240k = 245760：Ollama 的 OpenAI 兼容端点不接受请求级 `num_ctx`，
  因此基于原模型建派生标签 `qwen3.6-35b-a3b-240k`（Modelfile `PARAMETER num_ctx 245760`，不改动原模型）；opencode 里给该模型登记 `limit.context=245760`。
- 调用方式：`cat 任务书.md | opencode run -m ollama/qwen3.6-35b-a3b-240k --auto --format json`，外层 `timeout` 包裹；
  **不让它跑任何 git 命令**（分页器卡死），两次调用严格串行（本地会话库锁）；UTF-8 文件。
- 上线前冒烟：连通性 + `--auto` 写盘（在临时目录）。产物由主控读代码 + 跑测试验收，未通过则记录问题并由主控接手，不无限重试。
- 记录：耗时、首 token 延迟、是否触发工具调用、测试通过情况、代码质量问题，作为本地模型试验结论汇报给用户。

## 五、集成与收尾（主控）

1. 全部任务完成后：`backend` `pytest -q` + `ruff`；`frontend` `tsc --noEmit`、`vitest run`、`npm run build` + `node scripts/check-bundle.mjs`（模型与看板须懒加载，初始包预算不变）。
2. 真实浏览器验证：平原（北京）、沿海（香港/上海）、山城（重庆）各走通全流程并截图，控制台无本功能相关报错；重点检查地图动画、风矢量、看板联动、情景滑块即时生效、数据源降级提示。
3. 更新 README（分析功能条目）、登录页能力条（增量）、记忆文件；用户确认后再提交/推送。
