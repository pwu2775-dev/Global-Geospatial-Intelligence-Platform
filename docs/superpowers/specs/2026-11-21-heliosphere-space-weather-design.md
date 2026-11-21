# 太阳系工作区：日球层空间天气（子项目 B）设计

日期：2026-11-21 · 状态：已确认，进入实现

太阳系科研功能拆成四块：A 天体动力学、B 日球层空间天气、C 磁层与辐射带、D 引力场。本文只覆盖 **B**。C 将复用本期的太阳风数据。

## 1. 目标与范围

在太阳系（Cesium）工作区里把 CME、帕克螺旋、耀斑/SEP 源点画进三维场景，**跟随工作区时间轴，可回放 2010 年至今的历史事件**；配一个专题面板做事件链、到达预报、预报验证与 SEP 磁连通分析；并与地球地图（MapLibre）工作区双向联动。

全量事件表格与太阳风历史曲线留在现有的「太阳活动」工作区（`components/Space/SolarWorkspace.tsx`），本期只链接过去，不重复。

### 参考项目（联网调研结论）

| 项目 | 借鉴点 |
|---|---|
| Solar-MACH（Gieseler et al. 2023，BSD-3） | 帕克螺旋公式（曲率由实测太阳风速决定）、观测者足点与耀斑源的角距离 = SEP 磁连通分析 |
| CCMC DBM（Vršnak et al. 2013 阻力模型） | CME 传播的解析解，可算到任意位置的到达时间 |
| ELEvoHI（Rollett et al. 2016） | CME 前沿用圆弧（冰淇淋锥）而不是尖锥 |
| CCMC CME Scoreboard（Riley 2018、Kay 2024） | 验证口径：偏差、平均绝对误差、标准差；基准：最好模型 MAE ≈ 13 h、SD 15–17 h |
| H3lioViz、PyThea | 不直接复用；确认「DONKI 参数进可交互三维太阳系场景」尚无现成实现 |

DONKI 的 CME 方向为 **HEEQ** 经纬度（相对日地连线），经度误差可达 ±20°，NASA 标注为初步研究产品。

## 2. 场景元素（太阳系工作区）

1. **CME 前沿**：取 DONKI「isMostAccurate」那条分析的方向、半角、速度、`time21_5`；圆弧前沿锥体，用 DBM 按工作区时间推进；从 21.5 R☉ 显示到约 5 AU；按速度着色。
2. **帕克螺旋**：每颗行星与航天器一条场线（可开关），风速取该时刻实测（OMNI/SWPC）；在太阳表面标出足点。
3. **耀斑 / SEP 源点**：解析 DONKI `sourceLocation`（如 `S12W45`）为日面 HEEQ 点；SEP 通过 linkedEvents 挂到源。

图层面板里只放一行开关；统计、图表放独立专题面板（沿用火星沙尘的做法：面板在左侧，图例在左下角）。

## 3. 专题面板 `HelioPanel`

- **事件链**：耀斑 → CME → 行星际激波（IPS）/ SEP 的时间线；点击拨时间轴并飞到目标。
- **到达预报表**：每个 CME × 每个目标（行星、航天器）：我们的 DBM 估计、官方 ENLIL 预报（`enlilList.impactList`、`estimatedShockArrivalTime`）、IPS 实测，及误差。
- **预报验证统计**：选定时段内，ENLIL 与 DBM 各自的偏差、MAE、SD、命中率（|误差| < 30 h，同 CCMC 2010–2016 验证），与 Scoreboard 基准对照。
- **SEP 磁连通**：各观测者足点与耀斑源的经度角距离，按小到大排序。

## 4. 与地球地图（MapLibre）联动

扩展现有 `store/solarLinkStore.ts`，跳转请求带上时间与事件 id。

| 事件 | 对地球的影响 | 地球侧 |
|---|---|---|
| 耀斑（X 射线） | 日面一侧短波通信中断（R 级） | **新图层 `space-hf-absorption`**：实时用 SWPC D-RAP；历史按 D-RAP 公式（受影响最高频率 f = 10·log₁₀(Ix) + 65 MHz，按 cos^0.75 天顶角缩放）由 X 射线通量计算，复用太阳直射点算法 |
| CME 到达 / 地磁暴（G 级、Kp） | 极光向低纬扩展 | 现有极光带图层加 **历史模式**：按 Kp 估算极光赤道向边界（地磁坐标），标注「估算」 |
| SEP（S 级） | 极盖吸收、极区航路辐射与短波 | **航空 → 气象加「空间天气」卡**：当前 R/S/G、影响说明、极盖吸收范围 |

反方向：航空空间天气卡、「太阳活动」工作区事件表、极光弹窗都加「在太阳系中查看来源」。

共享状态 `store/spaceWeatherStore.ts`：事件缓存与当前 R/S/G，两个引擎共用。

本期不做：电网地磁感应电流风险、低轨卫星大气阻力。

## 5. 架构

### 后端（`services/heliosphere.py` + `api/v1/heliosphere.py`，前缀 `/space/solar-system/heliosphere`）

复用 `services/solar.py` 的 `fetch`/`cached`（并发限制、大小上限）与 OMNI 逐小时年文件。

| 接口 | 内容 | 来源与缓存 |
|---|---|---|
| `GET /events?start&end`（≤ 60 天） | 归一化事件：CME（最准分析 + ENLIL 逐目标到达 + kp_90）、FLR（等级、begin/peak/end、源位置）、SEP、IPS（地点、时刻）；按 linkedEvents 连成链 | DONKI；已结束时段 1 天、含今天 10 分钟 |
| `GET /conditions?start&end` | 逐小时太阳风速与 Kp | 一周以前 OMNI，最近 7 天 SWPC 实时；每条带 `source` |
| `GET /xray?at` | 该时刻 X 射线通量 | 7 天内 SWPC GOES；更早由 DONKI 耀斑等级与起止时间重建近似曲线，带 `approx: true` |

### 前端纯计算（可单测，不依赖 Cesium）

- `helioCoords.ts`：HEEQ ↔ 黄道（用当时地球位置定 X 轴）、`S12W45` → HEEQ。
- `helioDbm.ts`：DBM 位置/速度解析解、对任意目标的到达时间（目标在锥外不算命中）。
- `helioParker.ts`：螺旋折线、足点经度、与源的角距离。
- `helioVerify.ts`：偏差、MAE、SD、命中率。
- `spaceWeatherEffects.ts`：D-RAP 频率、按 Kp 的极光边界纬度、NOAA R/S/G 分级。

### 前端渲染与界面

- `SolarSystem/solarHelioLayer.ts`：Cesium 几何，每帧只按时间更新，事件数据变化才重建。
- `SolarSystem/HelioPanel.tsx`：专题面板（图表沿用 `ChartFrame` 规范）。
- 地球侧：`MapView/HfAbsorptionLayer.tsx`、极光图层历史模式、`Aviation/SpaceWeatherCard.tsx`。

## 6. 错误处理与口径

- 上游失败返回 502 并保留响应体（`upstream_error`）；界面写明「取数失败，不代表没有事件」，图层面板标红。
- 风速取不到时帕克螺旋用 400 km/s 典型值，并在面板与图例注明。
- CME 缺方向或半角：列入事件链，标「无几何参数」，不画、不算到达，不编造。
- 时间早于 2010（DONKI 起点）：提示无数据。
- 必须写在界面上的口径：DONKI 为初步研究产品、经度误差可达 ±20°；DBM 为一维简化模型，仅作对照；X 射线重建与 Kp 极光边界均为近似；署名 NASA CCMC DONKI、NASA OMNIWeb、NOAA SWPC。

## 7. 测试

- 后端 pytest（离线样本）：事件归一化（最准分析、ENLIL 逐目标、缺字段）、连链、风速来源切换、X 射线近似、502 路径。
- 前端 vitest：DBM 解析解与已知算例；400 km/s 下 1 AU 处螺旋偏转约 61°（Ω·r/V，恒星自转周期 25.38 天）；`S12W45` → HEEQ；D-RAP 在 X1、直射时约 25 MHz；极光边界随 Kp 单调；误差统计与手算一致。
- 组件：事件链、到达表渲染；双向跳转请求带对时间与事件 id。
- 真实浏览器：回放 2024-05-10 加农地磁暴（用户自测）。
- 完成后更新 README：空间天气功能、新接口、数据署名。
