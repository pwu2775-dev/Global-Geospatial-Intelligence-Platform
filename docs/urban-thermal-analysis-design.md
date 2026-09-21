# 城市热环境分析（24 小时温度分布 + 热力环流）设计

2026-09-20。需求：在「分析」面板新增分析功能，结合当地实时/历史气象，以及人口、交通、
工业、土地利用、海陆河等要素，分析城市内部从早到晚 24 小时的温度分布与热力环流分布；
要求数据可视化演示、图表可读、可交互。

## 一、性质声明（必须在界面常驻标注）

**没有任何免费接口能给出城市内部的真实逐时温度**（实测：Open-Meteo 原生网格 2–11 km，
整座城区基本落在同一个格点）。因此本功能是「真实气象强迫 + 下垫面因子」的
**诊断降尺度估算，不是实测地表温度**。约束：

- 区域平均温度 ≡ Open-Meteo 真实值（模型只分配空间差异，不整体加热/降温，异常量守恒）。
- 所有模型系数是经验取值，不宣称已校准；面板常驻标签"诊断降尺度估算，非实测地表温度"。
- 某个数据源缺失时如实标灰并说明后果，不静默降级、不用假数据凑。

## 二、范围

**做**：点选中心 + 半径 5/10/15/25 km；今天预报或任意历史日期；温度格网 24 小时动画；
热力环流（局地风、辐合上升气流）；土地利用、道路、工业、人口估算、海/湖/河、地形要素；
假设情景滑块；浮动分析看板（多图表联动）；剖面线。

**不做**：真实卫星地表温度（LST）；建筑级 3D 街谷模型（辐射、遮挡）；云与降水的动态
反馈；大于 25 km 的区域；科里奥利力（25 km 内可忽略）。

## 三、架构（方案 C：后端拼装真实输入，前端模型实时求值）

```
backend/app/api/v1/urban_thermal.py     GET /api/v1/urban-thermal/inputs  （拼装 + 缓存，不含模型）
backend/app/services/urban_thermal_inputs.py   栅格解析/光栅化/距离场（纯函数，可单测）
backend/tests/test_urban_thermal.py

frontend/src/utils/urbanThermal/model.ts       纯 TS 模型（温度 + 环流），无 DOM/网络依赖
frontend/src/utils/urbanThermal/model.test.ts
frontend/src/utils/urbanThermal/types.ts
frontend/src/store/urbanThermalStore.ts        不持久化
frontend/src/components/Analysis/UrbanThermalSection.tsx   侧栏分区：控制项 + 摘要读数
frontend/src/components/Analysis/urbanThermal/Dashboard.tsx  可拖动缩放的浮动看板
frontend/src/components/Analysis/urbanThermal/charts/*.tsx   手写 SVG 图表
frontend/src/components/MapView/UrbanThermalLayer.tsx        格网/风矢量/上升气流/剖面线
```

模型与图表所在模块随「分析」面板懒加载，不进入初始包（`scripts/check-bundle.mjs` 预算不变）。
依赖补充：`requirements.txt` 声明 `numpy`、`Pillow`、`scipy`（`weather.py` 已在用
numpy/PIL 却未声明，属既有隐性缺口，一并补上）。

## 四、后端数据契约

`GET /api/v1/urban-thermal/inputs?lat=&lon=&radius_km=&date=`

- `radius_km` ∈ [5, 25]；`date` 缺省 = 今天（forecast），过去日期走 archive；
  越界参数返回 422。缓存键 = (中心点 0.01° 取整, 半径, 日期)，TTL 1 小时。
- 格网：`R` 以 km 计，`cell_m = max(250, 50·R)`（米；R=5 → 250 m，R=25 → 1250 m），
  `cols = rows = ceil(2000·R / cell_m)`（≤ 40），
  行优先，**row 0 = 最北，col 0 = 最西**。

```jsonc
{
  "grid": {"cols":N, "rows":N, "cell_m":..., "bbox":[w,s,e,n], "center":[lon,lat]},
  "factors": {            // 每项长度 N*N 的数组，0..1 除非注明，保留 3 位小数
    "impervious", "tree", "grass_crop", "bare",        // 土地利用比例（Esri 10 m 类别，4×4 子格聚合）
    "water_sea", "water_lake", "water_river",          // 水面比例（海 / 湖与池塘 / 河与运河）
    "road_density",       // 主干道路长度密度，按域内 P95 归一化到 0..1
    "industrial",         // OSM landuse=industrial 面积比例
    "pop_index",          // 人口强度估算 0..1（见下）
    "dist_water_km",      // 到最近「大水体」的距离（km，未归一化）
    "bearing_to_water_deg",// 指向最近大水体的方位（0=北，顺时针）
    "water_kind_nearest", // 0=无, 1=海, 2=湖（大水体判定见下）
    "river_corridor",     // 0/1：邻接宽河（宽度 ≥ 100 m）的格
    "elev_m"              // 海拔（m），Terrarium DEM 重采样
  },
  "meteo": {              // 长度 24，本地时间；另含滞后均值所需的前 72 小时气温
    "time":[...24 iso], "utc_offset_s":..., "mode":"forecast"|"archive",
    "temperature_2m":[...], "humidity":[...], "wind_speed":[...m/s], "wind_dir":[...deg],
    "shortwave":[...W/m²], "cloud":[...0..1],
    "sst":[...24]|null,   // 海温（Open-Meteo marine）；无海或缺失为 null
    "air_mean_24h": x, "air_mean_72h": y   // 河/湖水温的滞后均值
  },
  "sources": {"landcover":"ok|unavailable", "osm":..., "weather":..., "sst":..., "dem":..., "coast":...},
  "notes": ["人口强度为建成区比例估算", "..."]
}
```

**拼装规则与降级**

- **土地利用**：Esri `exportImage`（format=tiff、pixelType=U8、最近邻）一次请求；类别
  1 水 / 2 树 / 5 农田 / 7 建成 / 8 裸地 / 11 草地；4=淹没植被并入 tree，
  9/10（雪/云）视为缺测并按域内其余比例填充。**不可用 → 整体拒绝（503），不拿假数据。**
- **上下文栅格**：分析范围外扩 `max(10 km, 0.5R)` 取 96×96 粗栅格，用于判定大水体：
  `scipy.ndimage.label` 连通域面积 ≥ 5 km² 为大水体；与 OSM `natural=coastline`
  距离 ≤ 3 km 或与之相连判为海，否则为湖。`dist_water_km / bearing_to_water_deg /
  water_kind_nearest` 由 `distance_transform_edt(return_indices=True)` 得到。
- **OSM（Overpass 一次查询，带 `User-Agent: GGIP/1.0`）**：`waterway=river|canal`（线，
  宽度取 `width` 标签，缺省 river 60 m / canal 20 m，光栅化为亚格水面比例，≥100 m 标
  `river_corridor`）、`natural=water`（面）、`natural=coastline`（线）、`landuse=industrial`（面）、
  `highway=motorway|trunk|primary|secondary|tertiary`（线，长度密度）。shapely 光栅化。
  **不可用 → 道路/工业置零、河与海岸线缺失，`sources.osm="unavailable"`，`notes` 注明"人为热项
  缺失，结果偏保守"。**
- **人口强度 `pop_index`**：项目内只有主要城市点位、没有人口栅格，因此
  `pop_index = impervious`，再以域内最大值归一；`notes` 恒含"人口强度为建成区比例估算"。
- **海温**：Open-Meteo marine `sea_surface_temperature` 取水域最近点；缺失 → `sst=null`，
  海水温退回 `air_mean_72h`，`sources.sst="unavailable"` 并标注。
- **DEM**：AWS Terrarium 瓦片（免密钥），Pillow 解码 `h = R*256 + G + B/256 − 32768`，
  最近邻/双线性重采样到格网。不可用 → `elev_m` 全 0，地形项失效并标注。
- **气象**：中心点一次请求（forecast 用 `past_days=3`，archive 起点前推 3 天），
  `wind_speed_unit=ms`。**不可用 → 503。**

## 五、模型（`model.ts`，浏览器实时求值）

记号：`h` 为小时，`i` 为格；`s(h) = clamp(shortwave/900, 0, 1)`；夜间指示
`n(h) = clamp(1 − 3·s(h), 0, 1)`；`u(h)` 为风速（m/s，乘情景 `wind_mult`）；`c(h)` 为云量。
通风衰减 `V(h) = exp(−u(h)/4) · (1 − 0.4·c(h))`。所有滞后量（一阶滞后）均先用同一天强迫
预热一遍再取第二遍结果，保证日变化周期闭合。

**(1) 各地表类响应** `R_k(h) = a_k·sm_k(h) − e_k·ET(h) − b_k·(1−c(h))·n(h)`，
其中 `sm_k` 是 `s` 的一阶滞后（时间常数 `τ_k` 小时），
`ET(h) = s(h)·(1 − 0.5·RH/100)`。系数（经验值）：

| 类 | a (°C) | τ (h) | e (°C) | b (°C) |
|---|---|---|---|---|
| impervious | 9.0 | 5.0 | 0 | 1.0 |
| tree | 3.0 | 2.5 | 3.0 | 1.8 |
| grass_crop | 5.0 | 2.0 | 2.0 | 2.6 |
| bare | 10.0 | 3.0 | 0 | 2.6 |

格点地表响应 `R_i = Σ_k f_k,i · R_k`（f 为该类比例；水面不在此表，见 (2)）。
情景 `albedo_delta` 使 `a_impervious ← a_impervious·(1 − albedo_delta/0.85)`。
情景 `green_delta`（−0.5…+0.5）把每格 impervious 比例按 `green_delta` 比例转给 tree（负值反向）。

**(2) 水体** `W_i(h) = Σ_j k_j·f_j,i·(Tw_j(h) − Ta(h))`，`j ∈ {sea, lake, river}`，
`k_sea = 0.6, k_lake = 0.6, k_river = 0.4`（乘情景 `water_mult` 到 `f`）；
`Tw_sea = sst(h) + sst_delta`（sst 缺失取 `air_mean_72h`）、`Tw_lake = air_mean_72h`、
`Tw_river = air_mean_24h`。白天水面偏凉、夜间偏暖，幅度取决于真实海温与气温之差。

**(3) 人为热** `Q_i(h) = anthro_mult · V(h) · (1.2·road_i·traf(h) + 1.8·ind_i·indp(h) + 1.0·pop_i·hum(h))`，
`traf = 0.25 + exp(−((h−8)/2)²) + exp(−((h−18)/2)²)`，
`indp = 0.4 + 0.6·smoothstep(7,9,h)·(1 − smoothstep(17,19,h))`，
`hum = 0.3 + 0.7·max(0, sin(π·(h−6)/18))`（h∈[6,24]）。

**(3b) 河岸通风廊道**：`V` 是闷热系数（静风=1，风越大越小），κ_eff 与人为热均正比于它。
廊道格（`river_corridor=1`）取 `V_i = V·(1 − 0.3·corridor)`，即热岛放大被削弱 30%（经验取值，未校准）；
水体项与地形项不受影响。注意：夜间河水（取 24 h 气温均值）比气温暖，廊道格夜间可能反而更暖，
这是水体热惯性的物理结果，不是缺陷。

**(4) 地形** `Z_i(h) = −0.0065·(z_i − z̄) − 1.5·n(h)·V(h)·clamp((z̄ − z_i)/100, 0, 1)`
（海拔递减率 + 夜间冷池，`z̄` 为域内平均海拔）。

**(5) 合成与守恒** `anom_i(h) = κ_eff(h)·R_i(h) + W_i(h) + Q_i(h) + Z_i(h)`，
`κ_eff(h) = 0.35·(0.4 + 0.6·V(h))`；`T'_i(h) = anom_i(h) − mean_i(anom(h))`；
`T_i(h) = Ta(h) + T'_i(h)`。热岛强度 `ΔT_u−r(h)` = 高硬化格（impervious>0.6）均值 −
低硬化格（impervious<0.15）均值；任一类不存在则不给出并标注"无对照"。

**(6) 热力环流**（三种来源相加，再叠加真实环境风 `U_amb(h)`）

- **温度梯度风**：`T'` 先做 3×3 高斯平滑，中心差分得 `∇T'`（°C/km，指向暖侧）；
  `u_th = clamp(2.0·∇T', ≤3.0 m/s) · (0.4 + 0.6·pbl(h)) · exp(−u/6)`，
  `pbl(h)` 为 `s` 的 1 小时滑动平滑。
- **海/湖陆风**：`ΔT_lw(h) = Ta(h) − Tw_nearest(h)`；`v_sb = clamp(0.5·ΔT_lw, −1.5, 4.0)·exp(−d_i/L)`，
  `L = 15 km`（海）/ `5 km`（湖）；`n̂_onshore` 为 `bearing_to_water` 反向；正值向岸。
  抑制判据：`e = U_amb·n̂_onshore`，当 `v_sb>0 且 e<0` 时乘 `clamp(1 + e/5, 0, 1)`。
- **坡风**：`v_sl = 1.5·min(|∇z|/0.1, 1)·(s(h) − 0.6·n(h))·exp(−u/6)`，方向沿 `∇z`
  （正=上坡，白天上坡、夜间下坡）。
- **辐合与上升气流**：`div = ∂u/∂x + ∂v/∂y`（仅取局地风分量 `u_th+u_sb+u_sl`），
  `H_pbl(h) = 200 + 1000·pbl(h)`（m），`w = −div·H_pbl`（cm/s 显示，>0 上升）。
  另输出逐小时环流强度指数（域内局地风速均值、最大上升速度）。

**(7) 情景滑块**：`green_delta`、`albedo_delta`、`anthro_mult`(0–2)、`wind_mult`(0.25–3)、
`water_mult`(0–2)、`sst_delta`(−3…+3 °C)，全部即时联动；重置按钮回到基线。

## 六、可视化与交互

- **侧栏「城市热环境」分区**：中心点（地图点选或当前视野中心）、半径、日期、情景滑块、时间轴 +
  播放（2 h/s）、"打开分析看板"按钮；摘要读数：热岛强度峰值及时刻、最热/最冷格与温差、
  区域均值日较差、环流强度峰值。常驻"诊断降尺度估算，非实测地表温度"和各数据源状态点。
- **地图层**（`UrbanThermalLayer`，原生 GeoJSON 格网，遵守既有"地理锚定"教训）：温度格网
  （切换"绝对温度 / 相对区域均值"）、风矢量箭头（symbol 图层，旋转+按风速着色）、
  上升气流热力层（辐合/辐散双色）、剖面线；随时间滑块变化；点击格 → 选中并联动看板。
- **浮动分析看板**（复用街景查看器的拖动/缩放/全屏交互）：
  1. **24 h 曲线**：区域均值、最热格、最冷格、乡村基准（`Ta`），悬停十字准线与地图时间联动。
  2. **土地利用 × 小时 热力矩阵**：行=地表类（含水体分类型），列=小时，色=类均温相对区域均值。
  3. **环流曲线**：环流强度指数与最大上升速度随时间变化。
  4. **因子贡献分解**（点选格）：`κR_i`、水体、人为热、地形各项的堆叠/发散条，说明"这一格为什么热"。
  5. **剖面**：沿画出的线取样，上图温度沿程、下图水平风矢与上升/下沉箭头；图中标注
     "垂直结构为诊断推断，非探空实测"。
- **图表规范**：手写 SVG（沿用 `OoniTrendChart` 做法）；先经 dataviz 校验器验证色弱可分辨；
  ≥2 系列常驻图例；每图提供"数据表"视图；亮/暗模式各自选色；悬停命中区大于标记；
  日夜以底色带区分（日出/日落由 `shortwave` 阈值推得）。

## 七、错误处理与数据诚实性

- 气象、土地利用不可用：不出结果，明确提示"无法估算"。
- OSM/海温/DEM 不可用：对应项置零并在侧栏状态点、看板脚注、`notes` 三处标明后果。
- 范围内无水体/无山地：对应项不显示，而不是显示 0 值图表冒充"已分析"。
- 缓存的历史日期与实时日期在读数里分别标注"预报 / 再分析"。
- 弹窗、看板中所有外部字符串（城市名等）走 `utils/html.esc`。

## 八、测试与验证

- **后端（pytest，httpx 与 TIFF 字节 mock）**：格网聚合、土地利用类别映射、河流光栅化与
  `river_corridor`、大水体判定与海/湖区分、距离/方位场、Terrarium 解码、各源降级、缓存命中、
  参数越界 422、`ruff` 通过。
- **模型（vitest）**：(1) `T'` 逐时均值为 0；(2) 晴朗静风夜里 impervious 格比 tree 格更暖；
  (3) 正午 tree 格比 impervious 格更凉；(4) 风速增大热岛强度下降；(5) 每个情景滑块单调；
  (6) 温度梯度风指向暖侧、异常量全 0 时风场为 0；(7) 水体白天凉、夜间暖，且与传入 SST 挂钩；
  (8) 海风随距离衰减、强离岸环境风下被抑制；(9) 河岸廊道格热岛更弱；(10) 高海拔格更凉。
- **真实浏览器**：平原城市（北京）、沿海（香港/上海）、山城（重庆）各走通全流程并截图；
  控制台无与本功能相关的报错；`tsc`、`vitest`、`npm run build` + `check-bundle.mjs` 全部通过。

## 九、风险

- Overpass 大范围查询慢或失败 → 单次查询 + 缓存 + 超时降级，如实标注。
- Open-Meteo 限流 → 每次分析仅 2–3 个请求（气象、海温）+ 缓存。
- 经验系数不可信的风险 → 首版明确不宣称校准；模型模块把系数集中在一张表，后续可对照
  真实站点数据调参。

## 十、实现与设计的偏差记录（2026-09-20 实现完成时）

- **河岸通风廊道公式**：§五(3b) 是实现时补入的。设计初稿曾把 `V` 当作"通风系数"，方向写反
  （`V` 是闷热系数，静风=1）。已按 `V_i = V·(1 − 0.3·corridor)` 实现并写入文档。
- **不透水面分类**：热岛的高/低硬化格按输入的**基线** `impervious` 分类，不用情景改写后的值，
  这样各情景对比的是同一批格。
- **后端**：缓存键取 0.01° 取整，同键内命中缓存时返回首次请求的 `grid.center/bbox`，前端以响应里的
  `grid` 为准；无大水体时 `dist_water_km=999`、`bearing_to_water_deg=0`、`water_kind_nearest=0`
  （模型据 kind=0 忽略前两项）；`date` 限定 1940-01-01 至未来 15 天，越界 422；OSM 依次尝试
  overpass-api.de 与 kumi.systems 两个镜像。
- **性能**：冷启动（首次分析某个位置）取决于 Overpass，实测 6–60 秒不等，界面显示加载态，
  store 超时 120 秒；同一位置 1 小时内命中后端缓存。
- **前端**：分析完成后自动 `fitBounds` 到分析范围（否则 20 km 的格网在全国视图里不可见）；
  选点/画线的那一次点击通过 `clickGuard` 屏蔽既有的「位置检查器」与悬停光标覆盖。
- **看板**：`ta` 与区域均值在模型里同源（异常量零均值），两线重合是设计使然，图下已注脚说明。

## 十一、已知局限（诚实说明）

- 系数全部为经验取值，未对照实测站点校准；`bare` 的日振幅、人为热在 `anthro_mult=2` 时的量级、
  海风 `sbMax` 上限、温度梯度风幅度都可能偏大，需要对照真实数据调参。
- 高硬化格/低硬化格对比要求域内两类都存在，否则热岛强度为 null（界面标注"无对照"）。
- 因子分解里的分量是**相对域内均值**的：没有水面的格在水体项上可能为正（因为域内大片海面把均值拉低），
  这是中心化的数学结果，不代表该格"有水体加热"。
- 剖面的垂直结构是诊断推断，不是探空。

## 十二、手动选区（2026-09-20 增补）

**需求**：除「中心点 + 半径」外，用户可在地图上手动框选分析范围。

**范围类型**（`areaMode`）：
- `circle`：既有方式，中心点 + 半径（外接正方形格网，行为不变）。
- `rect`：矩形选区，地图上依次点击两个对角点。
- `polygon`：多边形选区，逐点点击顶点（≥3 个），点"完成"闭合；可撤销上一个顶点、可取消。

**后端**：`GET /api/v1/urban-thermal/inputs` 增加 `bbox=west,south,east,north` 参数，与 `lat/lon/radius_km`
**互斥**（两者都给或都不给 → 422）。bbox 模式下：
- 尺寸校验：最长边 ≤ 50 km、最短边 ≥ 1 km（东西宽取中纬度处 `(e−w)·111.32·cos(midLat)`，南北高 `(n−s)·111.32`），越界 422，
  `detail` 说明原因（与前端 `validateAreaBBox` 的文案一致）。
- 格网：`cell_m = max(250, 最长边_m / 40)`，`cols = ceil(width_m / cell_m)`，`rows = ceil(height_m / cell_m)`，各 ≤ 40，**cols 与 rows 可不同**；
  `grid.center` = bbox 中心；其余（行优先、row0=北、bbox 字段）不变。
- 上下文栅格外扩量沿用 `max(10 km, 0.5·R_eq)`，`R_eq = 最长边/2`。土地利用栅格尺寸 `(cols·4, rows·4)`（各 ≤ 160）。
- 缓存键：`(round(w,3), round(s,3), round(e,3), round(n,3), date)`。
- 后端**不感知多边形**，只认包围盒。

**掩膜（前端）**：`maskFromRing(grid, ring)` 逐格判断格心是否在多边形内，附到 `ThermalInputs.mask`。掩膜外的格：
- **不参与任何域统计**：异常量中心化均值（所以选区内的区域均值仍严格等于 Open-Meteo 真实值）、平均海拔 `z̄`、
  类面积与 `classMean`、热岛的高/低硬化格分组、最热/最冷格、环流指数（域内局地风速均值、最大上升速度）、`summary`；
- 物理场仍在整个包围盒上计算（梯度、辐合看得到相邻格）；结果数组保持全长；掩膜外格的 `anom` 相对选区内均值给出，仅供上下文，
  **不得出现在任何读数与图表统计里**。
- 图层不绘制掩膜外的格，选区边界描边；点击掩膜外的格不选中、不开看板。

**交互**：侧栏「分析范围」三选一（圆形 / 矩形 / 多边形）；矩形与多边形绘制中显示草稿（顶点、橡皮筋线）与已选范围尺寸
（宽×高 km、面积 km²），越界时红字提示且禁用"开始分析"；绘制/选点/画剖面互斥；已完成的选区可重画、清除。
选区完成后不自动请求，仍由用户点"开始分析"；分析完成后 `fitBounds` 到选区。

**不做**：多个不相交选区；带洞多边形；导入 GeoJSON/行政区边界（可作为后续扩展，`AnalysisArea.ring` 已能承载）。

### 十二·补 实现记录与用户反馈修正（2026-09-20）

- **点击让位改为按位置判断**：最初只在选点/画线/框选模式下让位，点击已显示的格子时没有"模式"，
  `MapInteractions` 先执行就会同时弹出位置检查器与气象侧栏（用户实测反馈）。现在 `thermalClickClaimed(lngLat)`
  额外判断点击是否落在正在显示、且在掩膜内的格子上，**与事件执行顺序无关**；悬停光标只用模式判断，
  格网不会把悬停光标变成十字。掩膜外（包围盒内、多边形外）的点击按普通地图点击处理。
- **退出入口**：地图上常驻状态条（有结果或加载中时显示，不依赖当前侧栏标签），含"打开/收起看板""退出分析"；
  侧栏也有"退出分析（清除格网）"。**退出 = 清掉地图上属于分析的一切可见内容**（格网、看板、选区边框、圆形范围、
  剖面线、绘制草稿，并取消进行中的加载），仅保留半径/日期/情景等偏好。初版只清结果、保留选区边框，
  用户会觉得功能没退干净，已改。
- **尺寸限制**：手动选区最长边 ≤ 50 km、最短边 ≥ 1 km，前后端文案逐字一致。
- **已知**：Overpass 冷启动不稳定（实测连续几次 55 秒仍未返回），此时 OSM/海岸线/海温三项如实标"不可用"，
  结果偏保守，界面与 `notes` 均说明。
