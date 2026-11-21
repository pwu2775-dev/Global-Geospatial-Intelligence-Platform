# 日球层空间天气 实现计划

> 规格：`docs/superpowers/specs/2026-11-21-heliosphere-space-weather-design.md`。本会话内联执行，按任务提交。

**目标：** 太阳系工作区加入 CME 锥体、帕克螺旋、耀斑/SEP 源点与专题面板，并与地球地图双向联动。

**架构：** 后端归一化 DONKI/OMNI/SWPC；前端纯函数做坐标、DBM、帕克螺旋、验证统计与地球效应公式；Cesium 层只负责按时间更新几何。

**技术栈：** FastAPI + httpx（复用 `services/solar.py`）、React + zustand、Cesium、MapLibre、vitest、pytest。

## 关键约定（各任务共用）

- 场景坐标：ICRF 日心，单位 AU × `SCALE`（1e8）。
- HEEQ：Z = 太阳自转轴（IAU：RA 286.13°，Dec 63.87°，ICRF）；X = 日地连线在太阳赤道面上的投影；Y = Z × X。
- 地球日心位置用低精度太阳历（Meeus，精度约 0.01°）算出，不依赖场景，以便对任意时刻（CME 发射时刻）定 HEEQ。
- DBM：r(t) = ±(1/γ)·ln[1 ± γ(v0 − w)t] + w·t + r0，γ 默认 0.2×10⁻⁷ km⁻¹，r0 = 21.5 R☉，w = 发射时实测风速（缺测 400 km/s）。前沿为以太阳为心的球冠；目标与 CME 方向夹角 > 半角视为不命中。
- 帕克螺旋：太阳赤道惯性系中 φ(r) = φ_obs + Ω(r_obs − r)/V，Ω = 2π/25.38 d，纬度不变。
- D-RAP：f = 10·log₁₀(Ix) + 65 MHz（日下点），其余位置乘 cos^0.75(χ)，χ ≥ 90° 为 0。
- 极光赤道向边界（地磁纬度）≈ 66° − 2°·Kp（Starkov 近似，标注为估算）。

## 任务

### 任务 1：后端 `services/heliosphere.py` + `api/v1/heliosphere.py`
- 文件：创建 `backend/app/services/heliosphere.py`、`backend/app/api/v1/heliosphere.py`、`backend/tests/test_heliosphere.py`；修改 `backend/app/api/router.py`。
- 纯函数：`normalize_cme(raw)`（取 isMostAccurate，缺则取最后一条；ENLIL 选该分析的首条模拟）、`normalize_flare`、`normalize_sep`、`normalize_ips`、`link_chains(events)`、`approx_xray(flares, at)`、`merge_conditions(omni_rows, swpc_rows)`。
- 接口：`/space/solar-system/heliosphere/events`、`/conditions`、`/xray`。
- 测试：离线样本覆盖最准分析、缺几何参数、ENLIL 逐目标、连链、X 射线等级换算（X1 = 1e-4 W/m²）、窗口上限 60 天的 400。

### 任务 2：前端纯函数（`components/SolarSystem/helio*.ts`、`utils/spaceWeatherEffects.ts`）
- `helioCoords.ts`：`earthHelioIcrf(ms)`、`heeqBasis(ms)`、`heeqToIcrf(lonDeg, latDeg, ms)`、`icrfToHeeq(v, ms)`、`parseSourceLocation("S12W45")`。
- `helioDbm.ts`：`dbmDistanceKm(tSec, v0, w, gamma)`、`dbmSpeed(...)`、`dbmArrival(cme, targetDistKm, sepDeg)`。
- `helioParker.ts`：`parkerLine(obsIcrf, V, ms, n)`、`footpointHeeqLon(obsIcrf, V, ms)`、`lonSeparation(a, b)`。
- `helioVerify.ts`：`verify(errorsHours[])` → `{n, bias, mae, sd, hitRate}`。
- `utils/spaceWeatherEffects.ts`：`drapHaf(fluxWm2, zenithDeg)`、`flareClassToFlux("X1.2")`、`auroraBoundaryMlat(kp)`、`rScale(flux)`、`sScale(pfu)`、`gScale(kp)`。
- 测试：规格第 7 节所列数值。

### 任务 3：`store/spaceWeatherStore.ts`
- 按 30 天对齐窗口取 `/events` 与 `/conditions`，缓存多个窗口；`ensureWindow(ms)`；当前 R/S/G（SWPC 实时）。

### 任务 4：Cesium 层 `SolarSystem/solarHelioLayer.ts` + 工作区接入
- `installHelioLayer(viewer, opts)` → `{ setEvents, setConditions, setVisible, setParker, setSelected, update(ms), destroy }`。
- CME：EllipsoidGraphics 球冠（minimumCone 0、maximumCone 半角、radii 随 r(t)），加 6 条母线；耀斑源点为太阳表面点；帕克螺旋为 PolylineCollection（每 30 模拟分钟重算）。
- `SolarTools.tsx` 的图层加「空间天气」组：`helio`、`parker`。

### 任务 5：专题面板 `SolarSystem/HelioPanel.tsx`
- 事件链、到达预报表、验证统计、SEP 连通；按钮「在地球视图查看影响」「全量事件表（太阳活动）」。

### 任务 6：地球侧联动
- `solarLinkStore` 加 `epochMs`、`eventId` 与反向 `earthImpact` 请求。
- `MapView/HfAbsorptionLayer.tsx`（新图层 `space-hf-absorption`）；极光图层历史模式（`space-aurora` 弹出层与面板提示）；`Aviation/SpaceWeatherCard.tsx`；「太阳活动」事件表、航空卡、极光弹窗的「在太阳系中查看来源」。

### 任务 7：README、交接文档、验证
- README 加空间天气章节与署名；全量 vitest、pytest 相关、tsc；提交。
