# GGIP 下一阶段稳定化与分析闭环实现计划

> **面向 AI 代理的工作者：** 必需子技能：使用 superpowers:subagent-driven-development（推荐）或 superpowers:executing-plans 逐任务实现此计划。步骤使用复选框（`- [ ]`）语法来跟踪进度。

**目标：** 在保留现有 90+ 图层与已完成 P0/P1 整改成果的前提下，先把当前未提交功能修到可合并状态，再补齐可验证部署、数据可信契约与平台级时间/证据工作流。

**架构：** 第一里程碑只处理当前工作树的正确性与安全边界，不继续增加信源。第二里程碑建立统一的缓存/单飞、API 契约、CI/PostGIS 和运行状态底座。第三里程碑以统一时间轴、案例证据和地理围栏告警完成最小分析闭环；高级 AI、知识图谱和更多图层后置。

**技术栈：** React 18、TypeScript、Vite、Vitest、MapLibre GL JS、Zustand、FastAPI、Pydantic、SQLAlchemy Async、PostgreSQL/PostGIS、Redis/Celery、Docker Compose、GitHub Actions（或等价 CI）。

---

## 1. 复审基线与结论

### 1.1 当前基线

- 分支：`fix/p0-p1-stabilization`
- HEAD：`3de7981`
- 相对 2026-08-22 审计基线 `9c602ed`：88 个提交、190 个文件发生变化，约新增 18,657 行、删除 1,612 行。
- 复审开始后工作区仍有并发开发写入；19:01 最终验证快照为 24 个已跟踪文件修改、17 个未跟踪路径。本计划将它们全部视为最新开发成果，不以最初状态覆盖后续内容。
- 当前未提交功能主要包括：共享单车、近期航天发射、CPA/TCPA 会遇提示、通视/视域分析、Landing 渐进模糊、香港/加州交通摄像头与公开直播摄像头面板。

### 1.2 已确认完成的改进

| 旧审计问题 | 当前状态 | 当前证据 |
|---|---|---|
| 地图返回首页崩溃 | 已修复 | `mapLifecycle.ts`、`MapNavigationLifecycle.test.tsx`；浏览器实测地图→首页正常 |
| 广播任意 URL SSRF | 已修复 | `broadcast.py:233-294` 只接受精确 Shoutcast URL、禁止重定向、限制 128 KiB |
| 航空统计按采样行计数 | 逻辑已修复 | `geo_service.py:76-124` 按每个 ICAO 最新行聚合 |
| 成功空快照不清旧飞机 | 已修复 | `useAircraft.ts:35-44`；有专门回归测试 |
| WeatherPoint WKB `.x/.y` | 已修复 | `weather.py:310` 使用 `to_shape()` |
| 最近天气无限距离/不优先最新 | 已修复 | `geo_service.py:128-155` 使用 `ST_DWithin` 与时间排序 |
| 天气模式 UI 可多选但只画一个 | 已修复 | `mapStore.test.ts` 覆盖 toggle、批量预设和持久化恢复 |
| 网格/详情乱序响应 | 大部分已修复 | trailing request、AbortController 与 selection cleanup 已落地 |
| 地图高频持久化 | 已修复 | move 时只更新瞬时高度，`moveend` 才保存 viewport |
| Landing reduce-motion/Save-Data | 已修复 | 不挂载 video source 的组件测试已存在 |
| Landing 与地图代码拆分 | 已修复 | `App.tsx:9` lazy-load MapWorkspace；初始 JS 224.7 KiB |
| 搜索竞态、键盘与区域定位 | 已修复 | SearchBox 组件测试覆盖 debounce、取消、键盘和 bbox |
| 预设覆盖用户组合 | 已修复 | 支持替换/叠加和撤销 |
| Alembic 与 init SQL 双权威 | 已修复 | Compose 只初始化扩展，启动时 `alembic upgrade head` |
| Celery 无实际重试/天气不清理 | 已修复 | `autoretry_for` 与 Beat cleanup 已配置 |
| `make clean` 删除数据卷 | 已修复 | `clean` 与 `destroy-data` 已分离 |
| 生产 source map 公开 | 已修复 | Vite `sourcemap: false`，bundle gate 拒绝 `.map` |

### 1.3 仍未闭环或新发现的问题

| 优先级 | 问题 | 结论 |
|---|---|---|
| P0 | 四处 single-flight 完成回调参数写错 | TTL 到期后仍复用第一次的已完成 Future，数据可永久陈旧；已用强制过期对照实证 |
| P0 | 航空 CPA/TCPA 忽略高度与垂直速度 | 不同高度层航空器也会被标成“冲突预警”，属于情报语义误报 |
| P1 | Viewshed 无总耗时/并发保护 | 单请求最多拆成约 30 批外部高程请求，并发调用可长期占用 API 与上游配额 |
| P1 | Viewshed 与单车前端仍有取消/迟到响应竞态 | 关闭功能或快速改目标后，旧结果仍可能重新写入/弹出错误 |
| P1 | 摄像头双通道存在错误优先级和可信状态问题 | `/cctv/live` 失败后，即使完整 `/cctv` 已成功包含直播项，直播页仍可能被旧错误遮住；“LIVE”缺少最近核验时间 |
| P1 | 新时区端点的当地时间带错误 UTC 标记 | 通过 UTC `datetime + offset` 后仍保留 `+00:00`；24h 缓存 offset 还可能跨夏令时边界 |
| P1 | Docker 环境变量与正式拓扑仍不一致 | 容器读不到根 `.env` 的多数密钥；base Compose 仍运行 Vite dev server |
| P1 | “数据库可选”与接口行为冲突 | 本机无 DB 时 `/aircraft/stats` 实测 500，Landing 因此 degraded |
| P2 | 主动取消请求仍被全局拦截器记录为错误 | 浏览器实测地图切换产生 `/aircraft/live canceled` error log，干扰真实故障诊断 |
| P1 | RECON SSL 防护有 DNS 校验—连接 TOCTOU | DoH 验证公网 IP 后仍按 hostname 重新解析连接；DNS rebinding 可绕过 |
| P1 | 当前生产依赖有已知漏洞 | `npm audit --omit=dev` 报 axios 1.17.0 / form-data 4.0.5 两项 high，均有可用修复 |
| P1 | Landing 仍使用原始 67/107 MiB 视频 | 优化版约 10 MiB 已存在却未引用；`dist` 仍约 197 MiB |
| P1 | 没有真正 CI，PostGIS 测试默认跳过 | 本地 143 后端测试中 9 项 DB 集成测试被跳过；实际 DB 断线问题未被门禁发现 |
| P2 | `npm run lint` 只是 typecheck | 没有 ESLint/React Hooks/a11y 静态规则，名称会误导维护者 |
| P2 | 130 个路由中 120 个没有 `response_model` | 前后端类型、错误与 freshness 契约仍主要靠手工同步 |
| P2 | 大量进程内缓存仍无容量上限 | transport/space/humanitarian/weather/aircraft 等用户可控 key 会持续增长 |
| P2 | WebSocket listener 生命周期仍不完整 | 广播遍历共享 set，listener 未 supervisor/reconnect/cancel-gather |
| P2 | health/Nginx/Prometheus 路径仍不一致 | `/health` 与 `/metrics` 没有对应可用后端实现；现 health 不检查依赖 |
| P2 | 底部“在线/离线”仍只代表航空 WS | Header 已改善，StatusBar 仍使用模糊的全局语义 |
| P2 | 图层元数据分散在多份手工注册表 | 103 个底图/图层 ID 需在 map.py、LayerPanel、Legend、requirements、endpoint map、preset 多处同步 |
| P2 | 大文件继续膨胀 | `osint.py` 1871 行、DetailPanel 1207 行、Sidebar 810 行、TransportLayers 751 行、recon.py 817 行 |
| 产品 P0 | 平台级时序回放仍缺失 | roadmap 已承认这是从“看当前”到“复盘态势”的最大能力缺口 |
| 产品 P1 | Case/证据/报告与用户告警仍缺失 | 当前仍以临时地图状态和图层展示为主，未形成分析交付闭环 |

## 2. 当前验证基线

实施任何任务前先保存以下基线，后续每个里程碑必须全部不回退：

```text
前端：34 files / 255 tests passed
后端：154 passed / 9 skipped / 1 warning
Ruff：All checks passed
前端构建：2036 modules，成功
初始 JS：224.7 KiB，MapWorkspace lazy-loaded
MapWorkspace：1626.64 kB raw / 466.29 kB gzip
dist 总体积：约 197.09 MiB（主要为 Landing 原始视频）
Compose base + dev override：config --quiet 通过
```

当前限制：9 个 PostGIS 测试因未设置 `GGIP_TEST_DATABASE_URL` 被跳过；不能据此声称数据库集成通过。

---

## 3. 里程碑 M0：把当前未提交功能修到可合并（1–3 天）

### 任务 1：修复四处 single-flight 永久陈旧缺陷

**文件：**
- 修改：`backend/app/api/v1/space.py:155-169`
- 修改：`backend/app/api/v1/transport.py:642-655`
- 修改：`backend/app/api/v1/humanitarian.py:438-449`
- 修改：`backend/app/api/v1/humanitarian.py:620-634`
- 测试：`backend/tests/test_space_launches.py`
- 测试：`backend/tests/test_transport_bikeshare_route.py`
- 测试：`backend/tests/test_humanitarian_sentinel2.py`
- 测试：`backend/tests/test_humanitarian_disaster.py`

- [ ] **步骤 1：为完成后释放 inflight 写失败测试**

测试必须在第一次请求完成后让事件循环再运行一轮，然后断言 key 已被移除：

```python
await launches(days=14)
await asyncio.sleep(0)
assert space._LAUNCH_CACHE_KEY not in space._launch_inflight
```

四个 inflight 表都要覆盖，不能只测并发时上游调用一次。

- [ ] **步骤 2：为 TTL 过期后重新抓取写失败测试**

```python
await launches(days=14)
_, cached = space._cache[space._LAUNCH_CACHE_KEY]
space._cache[space._LAUNCH_CACHE_KEY] = (
    time.time() - space._LAUNCH_TTL - 1,
    cached,
)
await launches(days=14)
assert calls == 2
```

CityBikes、Sentinel scenes 和 disaster query 使用各自 TTL 做同等测试。

- [ ] **步骤 3：运行定向测试确认失败**

```powershell
cd backend
python -m pytest tests/test_space_launches.py tests/test_transport_bikeshare_route.py tests/test_humanitarian_sentinel2.py tests/test_humanitarian_disaster.py -q
```

预期：新增的“完成释放”和“过期重取”断言失败。

- [ ] **步骤 4：修正 done callback 签名**

所有 callback 必须接收 asyncio 传入的 Future，业务 key 放在第二个带默认值参数：

```python
future.add_done_callback(
    lambda _done, _key=key: inflight.pop(_key, None)
)
```

不要写 `lambda _key=key`；Future 会覆盖这个位置参数。

- [ ] **步骤 5：验证定向测试和强制过期行为**

预期：四组 inflight 在完成后为空；强制过期后上游调用计数为 2。

- [ ] **步骤 6：提交**

```bash
git add backend/app/api/v1/space.py backend/app/api/v1/transport.py backend/app/api/v1/humanitarian.py backend/tests
git commit -m "fix(缓存): 正确释放单飞任务并恢复过期刷新"
```

### 任务 2：把航空“冲突预警”改成有垂直维度的会遇提示

**文件：**
- 修改：`frontend/src/utils/conflictAnalysis.ts`
- 修改：`frontend/src/utils/conflictAnalysis.test.ts`
- 修改：`frontend/src/components/MapView/ConflictWarningLayer.tsx`
- 修改：`frontend/src/components/Analysis/AnalysisPanel.tsx`
- 修改：`frontend/src/store/analysisStore.ts`
- 修改：`frontend/src/api/client.ts`

- [ ] **步骤 1：写不同高度层不应报警的失败测试**

扩展 `ConflictTarget`：

```ts
altitudeM?: number | null;
verticalRateMs?: number | null;
```

新增测试：两个水平航迹相交，但在 TCPA 时垂直间隔大于 300 m，不应进入航空风险结果。

- [ ] **步骤 2：写垂直收敛后的冲突测试**

当前高度不同但根据 `verticalRateMs` 外推到 TCPA 时小于阈值的目标，应保留，并返回 `verticalSeparationMeters`。

- [ ] **步骤 3：写反经线测试**

经度 `179.99` 与 `-179.99` 必须按最短经差计算，不能被当作相隔 359.98°；定位 midpoint 也必须落在 ±180° 附近。

- [ ] **步骤 4：运行测试确认失败**

```powershell
cd frontend
npx vitest run src/utils/conflictAnalysis.test.ts
```

- [ ] **步骤 5：实现三维过滤与经度归一化**

核心规则：

```ts
const deltaLon = ((b.lon - a.lon + 540) % 360) - 180;
const predictedAltA = a.altitudeM == null ? null
  : a.altitudeM + (a.verticalRateMs ?? 0) * tcpa;
const predictedAltB = b.altitudeM == null ? null
  : b.altitudeM + (b.verticalRateMs ?? 0) * tcpa;
```

航空域默认水平阈值可继续使用 5 NM，但必须增加可见的垂直阈值（建议默认约 300 m），并把名称改为“预测会遇提示”或“水平/垂直间隔提示”。缺少高度时标记 `verticalUnknown`，不能等价于确认冲突。

- [ ] **步骤 6：更新 UI 口径**

弹窗和列表显示：水平 CPA、预测垂直间隔、TCPA、数据观测时间、算法假设。船舶域不显示垂直字段。

- [ ] **步骤 7：提交**

```bash
git add frontend/src/utils/conflictAnalysis* frontend/src/components/MapView/ConflictWarningLayer.tsx frontend/src/components/Analysis/AnalysisPanel.tsx frontend/src/store/analysisStore.ts
git commit -m "fix(分析): 为航空会遇提示加入垂直间隔与反经线处理"
```

### 任务 3：为 Viewshed 增加参数、总预算、并发与结果可信度边界

**文件：**
- 修改：`backend/app/api/v1/osint.py:1146-1310`
- 修改：`backend/tests/test_viewshed.py`
- 修改：`frontend/src/types/index.ts`
- 修改：`frontend/src/components/Analysis/AnalysisPanel.tsx`

- [ ] **步骤 1：补路由级参数测试**

必须通过 TestClient/ASGI client 请求真实路由，而不是直接调用 Python 函数，以确认 FastAPI Query 验证生效。覆盖纬度 >90、经度 >180、NaN/Infinity、样本乘积超限。

- [ ] **步骤 2：增加总耗时和并发失败测试**

mock `_fetch_elevation_batch` 为慢协程，验证最多同时执行 2 个 Viewshed 计算，且总预算超时返回 504/结构化错误，不无限等待。

- [ ] **步骤 3：实现明确 Query 约束**

```python
lat: float = Query(..., ge=-90, le=90)
lon: float = Query(..., ge=-180, le=180)
```

并拒绝非有限浮点。

- [ ] **步骤 4：增加服务端保护**

```python
_viewshed_slots = asyncio.Semaphore(2)

async with _viewshed_slots:
    async with asyncio.timeout(45):
        elevs = await _fetch_elevation_batch(flat_lats, flat_lons)
```

超时应映射为 504；上游 429 要保留 retry-after/限流语义；排队过长应快速拒绝，不把无限请求留在内存里。

- [ ] **步骤 5：补结果元数据**

返回 `generated_at`、DEM source、采样间距、算法版本、曲率/折射参数、缺失高程点数、`partial`。任何高程缺失不得静默替换成观察点地面高程后继续标成可信结果。

- [ ] **步骤 6：验证**

```powershell
cd backend
python -m pytest tests/test_viewshed.py -q
python -m ruff check app/api/v1/osint.py tests/test_viewshed.py
```

- [ ] **步骤 7：提交**

```bash
git add backend/app/api/v1/osint.py backend/tests/test_viewshed.py frontend/src/types/index.ts frontend/src/components/Analysis/AnalysisPanel.tsx
git commit -m "fix(视域): 限制计算预算并披露高程结果质量"
```

### 任务 4：修复 Viewshed 与 CityBikes 的前端迟到响应

**文件：**
- 创建：`frontend/src/api/viewshed.ts`
- 创建：`frontend/src/components/Analysis/ViewshedSection.tsx`
- 创建：`frontend/src/components/Analysis/ViewshedSection.test.tsx`
- 创建：`frontend/src/components/MapView/BikeshareLayer.tsx`
- 创建：`frontend/src/components/MapView/BikeshareLayer.test.tsx`
- 修改：`frontend/src/components/Analysis/AnalysisPanel.tsx`
- 修改：`frontend/src/components/MapView/TransportLayers.tsx`
- 修改：`frontend/src/store/analysisStore.ts`

- [ ] **步骤 1：写 Viewshed 旧结果倒灌测试**

请求 A 发出后改变中心/参数并发出 B，让 B 先返回；最终 store 只能保留 B。关闭功能时必须 abort，并清空 loading/result/error。

- [ ] **步骤 2：写 CityBikes 快速切换测试**

点击网络 A 后立即点击 B，A 的 abort 不得清空 B 的站点，不得重新打开 A 的错误 popup；关闭图层后迟到响应不得写 source 或弹窗。

- [ ] **步骤 3：实现 AbortController + generation key**

```ts
const generation = ++generationRef.current;
controllerRef.current?.abort();
controllerRef.current = new AbortController();
const data = await request(controllerRef.current.signal);
if (generation !== generationRef.current || controllerRef.current.signal.aborted) return;
```

取消与真实错误必须分开返回，不能都折叠为 `null`。

全局 Axios error interceptor 先用 `axios.isCancel(error)` / `ERR_CANCELED` 判断主动取消；取消请求不得标红图层或写 `console.error`，但仍向调用方 reject 以结束控制流。

- [ ] **步骤 4：拆分大组件**

将 Viewshed 和 Bikeshare 从 547/751 行宿主文件中提取；新组件只负责单一领域，保留现有视觉，不做无关重构。

- [ ] **步骤 5：运行测试与类型检查**

```powershell
cd frontend
npx vitest run src/components/Analysis/ViewshedSection.test.tsx src/components/MapView/BikeshareLayer.test.tsx
npm run typecheck
```

- [ ] **步骤 6：提交**

```bash
git add frontend/src/api/viewshed.ts frontend/src/components/Analysis frontend/src/components/MapView frontend/src/store/analysisStore.ts
git commit -m "fix(交互): 丢弃视域与单车下钻的迟到响应"
```

### 任务 5：修复依赖漏洞并扩展包体门禁

**文件：**
- 修改：`frontend/package.json`
- 修改：`frontend/package-lock.json`
- 修改：`frontend/scripts/check-bundle.mjs`

- [ ] **步骤 1：升级 Axios 到已修复版本**

```powershell
cd frontend
npm install axios@^1.20.0
```

当前证据为 axios 1.17.0 / form-data 4.0.5；升级后必须由新的 lockfile 实际解析到修复版本。

- [ ] **步骤 2：让 bundle gate 拒绝生产 localhost**

扫描所有 `dist/assets/*.js`，若出现 `localhost:8000`、`127.0.0.1:8000` 或明文开发 WS 地址则失败。生产 build 必须默认使用相对 `/api/v1` 与 `/ws`；开发地址放 `.env.development`，不能从根 `.env` 意外固化。

- [ ] **步骤 3：把媒体纳入预算**

当前 optimized WebM/MP4 各约 10 MiB，但页面仍引用 67.20/107.03 MiB 原文件，导致 dist 197.09 MiB。门禁至少检查：被 Landing 引用的视频单文件不超过 15 MiB，未引用的原始成片不得进入 dist。

- [ ] **步骤 4：切换 Landing 到优化媒体并归档原片**

`LandingPage.tsx` 引用 optimized 文件；原始 67/107 MiB 从 `public/` 移到不参与构建的归档/对象存储，或从仓库删除并保留可重现编码 manifest。不要同时把原版和优化版复制到生产镜像。

- [ ] **步骤 5：验证**

```powershell
cd frontend
npm audit --omit=dev
npm test
npm run build
npm run check:bundle
```

预期：生产漏洞 0；JS 中无 localhost；dist 显著低于 50 MiB；reduce-motion/Save-Data 测试继续通过。

- [ ] **步骤 6：提交**

```bash
git add frontend/package.json frontend/package-lock.json frontend/scripts/check-bundle.mjs frontend/src/components/Landing/LandingPage.tsx frontend/public/media
git commit -m "fix(供应链): 更新请求库并收紧生产资源门禁"
```

### 任务 5A：收束摄像头双通道状态与直播可信度

**文件：**
- 修改：`backend/app/api/v1/osint.py`
- 修改：`backend/app/api/v1/osint_data.py`
- 修改：`backend/tests/test_live_cameras.py`
- 修改：`frontend/src/components/Surveillance/CctvPanel.tsx`
- 创建：`frontend/src/components/Surveillance/CctvPanel.test.tsx`
- 修改：`frontend/src/utils/cameraFilter.ts`

- [ ] **步骤 1：写 quick channel 失败、full channel 成功的失败测试**

当 `/osint/cctv/live` 失败但 `/osint/cctv` 成功且包含 `kind=live` 时，直播列表必须显示 full channel 的结果，不能继续显示旧 `liveError`。

- [ ] **步骤 2：写卸载与重试测试**

两条请求都使用 AbortController；切换侧栏卸载时取消；错误态提供重试。迟到响应不得重新放置 search marker 或展开旧卡片。

- [ ] **步骤 3：修正权威状态选择**

状态应与当前选用的数据源绑定：`fullCameras !== null` 后，full channel 同时成为列表和错误语义的权威来源；quick channel 的失败不能遮挡 full 成功。

- [ ] **步骤 4：给直播记录增加核验元数据**

每条固定直播至少包含 `verified_at`、`source_url`/channel、`embed_platform` 与许可/嵌入说明。UI 将 `LIVE` 改为“直播源”或根据最近自动探活结果显示“已核验”，不能仅凭硬编码 video ID 宣称当前正在直播。

- [ ] **步骤 5：披露合并端点的部分失败**

`/osint/cctv` 返回 per-source status、`partial`、成功/失败来源数和 `generated_at`；十个交通局中部分失败时不能返回一个看似完整的普通成功集合。

- [ ] **步骤 6：修复列表语义**

摄像头列表项当前为 `onClick` div；改用 button/disclosure，支持 Enter/Space、可见焦点、`aria-expanded`，iframe 标题保留。

- [ ] **步骤 7：验证并提交**

```powershell
cd frontend
npx vitest run src/components/Surveillance/CctvPanel.test.tsx src/utils/cameraFilter.test.ts
cd ../backend
python -m pytest tests/test_live_cameras.py -q
```

```bash
git add backend/app/api/v1/osint.py backend/app/api/v1/osint_data.py backend/tests/test_live_cameras.py frontend/src/components/Surveillance frontend/src/utils/cameraFilter*
git commit -m "fix(摄像头): 统一双通道状态并披露直播核验时间"
```

### 任务 5B：修正时区端点的 IANA/DST 语义

**文件：**
- 修改：`backend/app/api/v1/osint.py:1182-1204`
- 修改：`backend/tests/test_timezone.py`
- 修改：`backend/requirements.txt`（仅当目标 Windows/Python 环境缺少 IANA 数据时增加 `tzdata`）

- [ ] **步骤 1：写带 UTC offset 的失败测试**

`Asia/Shanghai` 返回的 `local_time` 必须是 `+08:00`，不能是把时钟加 8 小时却仍标 `+00:00`。增加纽约冬/夏两组 fixture，验证 offset 随目标时刻变化。

- [ ] **步骤 2：拒绝把缓存 offset 当长期时区规则**

只缓存 IANA timezone ID；当前当地时间用 `zoneinfo.ZoneInfo(tz_name)` 现算。若保留 `utc_offset_seconds`，它必须来自同一 `local_time` 的 `utcoffset()`，并返回 `generated_at`。

- [ ] **步骤 3：修正缓存 key 与容量**

当前把坐标四舍五入到 0.01°，边界附近不同地点可共享错误时区。至少提高精度并接入 M2 的有界 cache；更稳妥的是缓存“上游返回的 timezone ID → ZoneInfo”，不缓存可能跨时区边界的粗坐标结果。

- [ ] **步骤 4：验证并提交**

```powershell
cd backend
python -m pytest tests/test_timezone.py -q
python -m ruff check app/api/v1/osint.py tests/test_timezone.py
```

```bash
git add backend/app/api/v1/osint.py backend/tests/test_timezone.py backend/requirements.txt
git commit -m "fix(时区): 使用 IANA 规则生成带正确偏移的当地时间"
```

### M0 出口标准

- 当前未提交功能对应的新测试全部进入正式测试套件。
- 前端 255 项、后端 154 项基线不回退，新增测试全部通过。
- single-flight 强制过期后确认重新请求上游。
- 航空会遇提示不再把高度充分分离的目标称作冲突。
- Viewshed 有总耗时、并发和缺失高程语义。
- 摄像头 quick/full 任一路失败时，成功数据仍可用且 partial/verified 状态准确。
- `npm audit --omit=dev` 无 production vulnerability。
- build 产物没有 localhost，dist 不再携带两套原始大视频。

---

## 4. 里程碑 M1：建立可验证运行底座（1–2 周）

### 任务 6：建立真实 CI 与 PostGIS 集成门禁

**文件：**
- 创建：`.github/workflows/ci.yml`（若实际托管平台不是 GitHub，创建等价流水线）
- 创建：`backend/requirements-dev.txt`
- 修改：`backend/pyproject.toml`
- 修改：`Makefile`
- 修改：`backend/tests/conftest.py`

- [ ] 定义开发依赖：pytest、pytest-asyncio、ruff、pip-audit；不要依赖机器全局环境。
- [ ] CI frontend job：`npm ci → typecheck → test → build → check:bundle → npm audit --omit=dev`。
- [ ] CI backend unit job：安装 prod + dev requirements，执行 Ruff、154+ unit tests、pip-audit。
- [ ] CI PostGIS job：使用 `postgis/postgis:16-3.4` service，执行 `alembic upgrade head`，设置 `GGIP_TEST_DATABASE_URL`，确保当前 9 个 skipped 全部实际运行。
- [ ] 增加 migration smoke：空库 upgrade、再次 upgrade 幂等、schema/index 断言。
- [ ] 修复 `places.py:177` 的 FastAPI `regex` deprecation，使用 `pattern`。
- [ ] 更新 `make help`：当前仍写“clean removes volumes”，必须与实际 `clean` 行为一致。
- [ ] 验证：CI 中不得出现 skipped PostGIS 测试；本地无 DB 时仍允许明确跳过。

### 任务 7：兑现“数据库可选”契约并实现 readiness

**文件：**
- 创建：`backend/app/schemas/health.py`
- 创建：`backend/app/services/runtime_health.py`
- 创建：`backend/tests/test_health.py`
- 修改：`backend/app/main.py`
- 修改：`backend/app/api/v1/aircraft.py`
- 修改：`frontend/src/components/Landing/LandingPage.tsx`
- 修改：`frontend/src/components/Layout/StatusBar.tsx`

- [ ] 先定义 liveness：进程可响应即可 200。
- [ ] 定义 readiness：分别报告 database、redis、external ingestion；区分 required/optional。
- [ ] `/aircraft/stats` 无 DB 时不得抛未处理 500；返回明确的 503/available=false 契约，由 Landing 显示“统计不可用”，不伪装为零。
- [ ] 全局异常响应必须带 CORS 和 `request_id`，浏览器不能再把后端 500误报成纯 Network Error。
- [ ] StatusBar 将“● 在线”改为“实时通道已连接/轮询模式”，与 Header 使用同一状态组件。
- [ ] 验证：关闭 DB、Redis、外部源三种场景分别有确定的状态和 HTTP 语义。

### 任务 8：修复 WebSocket/Redis listener 生命周期

**文件：**
- 修改：`backend/app/api/websocket.py`
- 修改：`backend/app/main.py`
- 创建：`backend/tests/test_websocket_lifecycle.py`

- [ ] `broadcast()` 迭代连接快照，避免 await 期间 set 被修改。
- [ ] 单客户端发送增加超时，慢连接不能阻塞全频道。
- [ ] listener 使用 supervisor/TaskGroup，Redis 短断后指数退避重连。
- [ ] shutdown 顺序：先 cancel/gather listeners，再关闭 pubsub/Redis。
- [ ] 测试广播中断开、Redis 短断恢复、重复 startup/shutdown、慢客户端。

### 任务 9：封闭 RECON SSL 的 DNS rebinding 与私网探测口子

**文件：**
- 修改：`backend/app/api/v1/recon.py:142-162,522-599`
- 修改：`backend/tests/test_recon.py`
- 可选创建：`backend/app/scripts/recon_private.py`

- [ ] `_require_public_host()` 返回已批准的具体 IP 集合。
- [ ] TCP 必须连接批准 IP，TLS `server_hostname` 仍使用原 hostname；禁止再次交给系统 DNS 决定目标。
- [ ] 测试 DoH 返回公网、系统 DNS 返回私网时，实际 connect 仍只使用批准公网 IP。
- [ ] 不允许通过公开无鉴权 API 使用全局 `RECON_ALLOW_PRIVATE=1`。自有内网排查应迁移为本地 CLI，或在有身份/权限/审计后才开放。
- [ ] 对 SSL/WHOIS/CVE/Viewshed/Overpass 加身份或部署级限速；至少在非 localhost 部署默认拒绝匿名高成本调用。

### 任务 10：拆分 dev 与 production 部署

**文件：**
- 修改：`infra/docker-compose.yml`
- 修改：`infra/docker-compose.dev.yml`
- 创建：`infra/docker-compose.prod.yml`
- 修改：`infra/nginx/nginx.conf`
- 修改：`frontend/nginx.conf`
- 修改：`backend/app/config.py`
- 修改：`.env.example`
- 修改：`README.md`

- [ ] base 仅定义公共依赖，不把 Vite dev server 当 production frontend。
- [ ] dev override 保留源码卷、reload 和 5173/8000 环回端口。
- [ ] prod 使用 frontend Dockerfile final Nginx stage；只暴露 80/443；backend/postgres/redis 不发布宿主端口。
- [ ] 显式 `env_file` 或 secrets 注入所有后端配置；容器不能依赖 `/.env`。
- [ ] production 缺少强密码/API token 时 fail fast；不允许 `ggip_secret`。
- [ ] 修正 `/health` 到真实 liveness/readiness；删除虚假的 `/metrics` 抓取配置或实现真实指标。
- [ ] 增加 backend/frontend healthcheck 与 production smoke。
- [ ] 提供 `pg_dump`/`pg_restore` 和迁移前备份说明；写一次恢复演练测试记录。

### 任务 11：让启停脚本只管理自己启动的进程

**文件：**
- 修改：`start.ps1`
- 修改：`stop.ps1`
- 创建：`.ggip-run/.gitkeep` 或使用系统临时目录（运行时 PID 文件必须 gitignore）
- 修改：`.gitignore`

- [ ] Start-Process 保存 PID、命令、工作目录和端口。
- [ ] stop 前核验 PID 命令行和仓库路径；不再结束任何恰好占用 8000/5173 的第三方进程。
- [ ] 启动后轮询 readiness，再显示“已启动”。
- [ ] 支持自定义 frontend/backend 端口，并确保 CORS/代理同步。

### M1 出口标准

- 每个 PR 都有自动 CI；PostGIS 测试不再 skipped。
- 关闭 DB 不产生未处理 500；关闭 Redis 后 WS 能降级并恢复。
- production bundle 使用相对 API/WS，不含本机地址。
- production 仅暴露预期入口，无默认密码，无 reload/debug。
- Nginx health 与真实应用状态一致；备份可恢复。

---

## 5. 里程碑 M2：统一数据与图层架构（2–4 周）

### 任务 12：建立有界 TTL cache + 正确 single-flight 基元

**文件：**
- 创建：`backend/app/core/cache.py`
- 创建：`backend/tests/test_cache.py`
- 迁移：`backend/app/api/v1/{aircraft,broadcast,humanitarian,osint,space,transport,weather}.py`
- 迁移：`backend/app/services/ooni.py`

接口至少提供：`maxsize`、TTL、命中/未命中、过期删除、single-flight、异常不缓存、取消一个 waiter 不取消共享任务、指标。优先迁移用户可控 key：ICAO、搜索词、bbox、坐标、network id；固定单 key 缓存后迁。

验收：10,000 个唯一 key 压测后容量不超过配置；TTL 后重新抓取；同 key 100 并发只打一次上游；异常后下一次可重试。

### 任务 13：分阶段建立 API 契约

**文件：**
- 创建/扩展：`backend/app/schemas/common.py`
- 创建：`backend/app/schemas/transport.py`
- 创建：`backend/app/schemas/space.py`
- 创建：`backend/app/schemas/analysis.py`
- 修改：对应 router 的 `response_model`
- 创建：`frontend/src/api/generated/` 或 schema 校验脚本

当前 130 个路由只有 10 个 response_model。不要一次重写全部；按以下顺序迁移：

1. live 航空/船舶与 stats；
2. Viewshed、空间分析、CPA 输入输出；
3. transport/space/humanitarian；
4. weather/recon/broadcast；
5. 其余静态图层。

所有准实时响应统一提供 `source`、`observed_at`、`retrieved_at`、`generated_at`、`coverage`、`stale`、`partial`、`warnings`。错误统一为 `code/message/details/request_id/retryable`。OpenAPI 在 CI 中生成/校验前端类型。

### 任务 14：建立单一图层目录并消除手工漂移

**文件：**
- 创建：`frontend/src/config/layerCatalog.ts`
- 创建：`frontend/src/config/layerCatalog.test.ts`
- 修改：`frontend/src/components/MapView/LayerPanel.tsx`
- 修改：`frontend/src/components/MapView/LegendBar.tsx`
- 修改：`frontend/src/utils/layerRegistry.ts`
- 修改：`frontend/src/utils/layerRequirements.ts`
- 修改：`frontend/src/utils/layerFreshness.ts`
- 修改：`frontend/src/components/Layout/PresetSwitcher.tsx`
- 修改：`backend/app/api/v1/map.py`

目录条目统一声明 id、中文名、分组、说明、数据类型、端点、刷新/时效、地域覆盖、要求、互斥组、图例、静态/观测/预测口径。渲染组件仍保持独立，不把所有 paint 逻辑塞进 manifest。

测试必须断言：后端返回的 overlay ID 全部存在目录；目录每项有渲染 owner 或明确 external raster；preset/legend/endpoint 不引用孤儿 ID；新图层只需在一个目录登记元数据。

### 任务 15：拆分维护热点文件

仅在对应领域发生改动时拆分，禁止一次性全仓搬家：

- `osint.py` → hazards、overpass、terrain、geology、feeds routers；
- `DetailPanel.tsx` → Aircraft/Ship/Weather/Location/Broadcast detail；
- `Sidebar.tsx` → shell + domain panels；
- `TransportLayers.tsx` → 每类 transport layer 单文件；
- `recon.py` → dns/ip/whois/tls/cve/wallet services；
- `AnalysisPanel.tsx` → 每项分析独立 section。

每次拆分前后运行同一测试，路由 path 和 UI 行为不得改变；单文件目标控制在约 300–500 行，但不为数字强拆共享逻辑。

### M2 出口标准

- 用户可控缓存有明确容量和指标。
- 核心 live/analysis API 有 Pydantic 契约与生成类型。
- 新增图层不会要求手动修改 5–7 份元数据表。
- 高频维护文件按领域拆分，测试定位更直接。

---

## 6. 里程碑 M3：从地图展示迈向分析闭环（4–8 周）

### 任务 16：统一时间轴与航空回放 MVP

**先写设计规格：** `docs/superpowers/specs/2026-09-03-replay-timeline-design.md`

**预计文件：**
- 创建：`frontend/src/store/replayStore.ts`
- 创建：`frontend/src/components/Timeline/ReplayTimeline.tsx`
- 创建：`frontend/src/api/replay.ts`
- 创建：`backend/app/schemas/replay.py`
- 修改：`backend/app/api/v1/aircraft.py`
- 修改：`frontend/src/components/MapView/MapWorkspace.tsx`
- 修改：`frontend/src/hooks/useAircraft.ts`

MVP 只做航空，不同时承诺所有图层：

- 后端提供 bbox + 时间范围/快照查询，按每架飞机最近记录重建某时刻状态。
- 前端有“实时/回放”明确模式、时间范围、游标、播放/暂停、1x/2x/8x、回到现在。
- 回放时暂停实时轮询和 WS invalidate；不支持历史的图层明确标“当前/静态”，不能混成同一历史画面。
- 结果记录时区、数据缺口、采样间隔、coverage 与 source。
- 性能验收：6 小时窗口可交互；拖动游标不会每像素请求；缓存和预取有上限。

### 任务 17：案例工作区与证据包 MVP

**先写设计规格：** `docs/superpowers/specs/2026-09-03-case-evidence-design.md`

MVP 数据模型：Case、SavedView、EvidenceItem、AnalystNote。EvidenceItem 必须保存原始来源引用、获取/观测时间、几何、对象摘要、请求参数和内容 hash。

第一版支持：创建案例；保存地图视角/图层/时间；把对象、区域查询结果和截图说明加入证据；恢复案例；导出 JSON/HTML 证据包。多人评论/RBAC/PDF 后置。

验收场景：分析员从航班异常发现开始，保存两个跨源对象和一个区域查询，写结论，关闭浏览器后重新打开并复现视图，导出的报告能追溯每条证据。

### 任务 18：地理围栏告警 MVP

**先写设计规格：** `docs/superpowers/specs/2026-09-03-geofence-alerts-design.md`

第一版只做航空/船舶进入、离开和停留；规则包含 geometry、目标过滤、事件类型、冷却时间、enabled。告警包含 rule version、目标、触发时间、证据快照、ack/closed 状态。

必须有去重、冷却、重启恢复、迟到数据和 stale 数据策略；从告警可跳回对应地图时刻。邮件/短信/外部通知和 AI 研判不进入第一版。

### M3 出口标准

- 用户可以“发现 → 回放 → 保存证据 → 导出可复核结果”。
- 告警不是闪烁装饰，而是有规则、快照、确认和关闭记录的事件。
- 每个历史/告警结论都能回答来源、时间、覆盖和数据缺口。

---

## 7. 明确不进入下一阶段的事项

在 M0–M2 完成前不继续增加普通展示图层；以下能力后置：

- 生成式 AI 自动研判和无引用摘要；
- 知识图谱/自动实体归并；
- 主动端口扫描；
- 数字孪生和复杂预测；
- 跨所有 90+ 图层的一次性历史回放；
- 为“看起来更专业”而添加不影响判断的动画。

原因：当前瓶颈是可信、可验证、可复现，不是可见图层数量。

## 8. 每个 PR 的统一 Definition of Done

- [ ] 先有能复现问题的失败测试，或明确说明为何只能做集成/人工测试。
- [ ] 单元、集成、前端构建、bundle gate 全部通过。
- [ ] 涉及数据库时 PostGIS job 实际运行，不接受 skipped 作为通过。
- [ ] 涉及实时数据时覆盖 success-empty、error-with-stale、partial、out-of-order。
- [ ] 涉及外部请求时覆盖 timeout、429、5xx、大响应、取消和并发。
- [ ] 涉及地图图层时验证 style reload、关闭/重开、地图→首页→地图。
- [ ] 更新来源、时效、覆盖、许可和局限说明。
- [ ] 给出运行证据、迁移/回滚方案和已知限制。
- [ ] Commit/PR 不添加任何 Codex、Claude 或 AI attribution 元数据。

## 9. 推荐执行顺序

```text
M0-1 single-flight
→ M0-2 航空会遇语义
→ M0-3 Viewshed 服务端预算
→ M0-4 前端迟到响应
→ M0-5 依赖与媒体门禁
→ M1 CI/PostGIS
→ M1 optional DB/readiness/WS/security/deployment
→ M2 cache/API/layer catalog/模块拆分
→ M3 时间轴
→ M3 Case/证据
→ M3 围栏告警
```

最重要的项目决策：**下一轮先停止扩充数据源。** 只有当当前未提交功能进入可靠基线、CI 能跑真实 PostGIS、部署与 freshness 契约可信后，才开始时间轴与证据工作区。这样可以避免继续把新能力堆叠在无法持续验证的基础上。
