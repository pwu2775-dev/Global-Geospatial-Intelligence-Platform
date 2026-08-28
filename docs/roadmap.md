# GGIP 功能路线图

> 基于 `global_geospatial_platform.md` 规划文档，以及对同类开源项目
> （OSIRIS、Crucix、Free-TV/IPTV）的调研比对整理。
> 更新日期：2026-07-29

---

## 工程质量 / 技术债务待办
> 更新日期：2026-08-03。与上方"功能路线图"（新功能）是两条独立的线——
> 这里是代码审计（全项目走查一遍）之后发现并陆续修复的缺陷与架构问题。
> 已用 git 管理（`git log` 可查完整改动历史），下表只记结论与状态。

### 已修复（按提交顺序）

1. **版本控制缺失** — `git init`，`.env`/`_reference/`（第三方参考仓库克隆）排除
2. **存储型 XSS** — 15 个图层里 14 个 `setHTML` 未转义外部数据（OSM/GDELT/NWS 等世界可写信源），
   统一收敛到 `utils/html.ts`（`esc`/`safeUrl`/`row`）
3. **图层加载失败完全静默** — 后端 33 处 `except` 返回 200+空集合改为 502/400；
   前端新增 `MapDiagnostics`（集中捕获 MapLibre `error` 事件）+ `layerStatusStore`
   （loading/ok/empty/error 四态，`empty` 与 `error` 严格区分）+ `ErrorBoundary`
4. **航空器三维渲染**（真实比例，非夸张）：真实气压高度悬浮、图标从点精灵改为
   局部切平面四边形（此前压低视角会"竖起来面向相机"）、地形贴合（`queryTerrainElevation`）+
   `POLYGON_OFFSET_FILL` 解决与地表共面的深度冲突
5. **轮询无视页面可见性** — 18 处 `setInterval` 收敛到 `usePolling`（隐藏时停表，
   回来若已过期立即补一次）；航班/船舶按视野取数补 `AbortController`（防止旧视野
   响应乱序覆盖新视野）
6. **图层时效性标注** — `utils/layerFreshness.ts` 区分"实时观测"与"人工汇编的静态清单"
   （14 个设施类图层），面板徽标 + 弹窗提示
7. **图层需反复开关才显示** — `styledata` 单独监听有竞态（开关瞬间 `isStyleLoaded()`
   恰为 false 会静默失败），根因排查后引入**中央 reconcile 调度器**
   （`utils/reconcileScheduler.ts` + `hooks/useReconcile.ts`）：全应用共用一对
   `styledata`/`idle` 监听器，rAF 合批。26/29 个图层组件已迁移（含 7 个原先混了
   `setData` 不敢用的，逐一拆分"建图层"与"写数据"两条路径）。剩 3 处未迁移，因为
   不是"图层增删"这类 reconcile（测量工具重绘 / 底图与投影同步 / `setTerrain`），
   刻意不强行并入
8. **多图层弹窗同屏重叠** — 16 处独立 `map.on("click", ...)` 各自开 `Popup`，
   同一次点击命中多个图层时全部触发。`utils/sharedPopup.ts` 全局单例
   （owner 标记防误关闭）+ `foregroundClickLayers.ts`（FIR/预警区两个"大面积底衬"
   图层命中更具体要素时主动让位）
9. **`INTERACTIVE` 数组遗漏 10 个图层 id** — 点击风电/科考站等设施会顺带误触发
   "点空白→天气面板"，改为直接复用 `FeatureLayers` 导出的完整清单
10. **图层面板搜索 + 折叠状态持久化** — `utils/layerSearch.ts`（纯函数，参数化
    避免依赖 76 项映射表本身）+ `localStorage` 持久化折叠状态
11. **三个小问题** — `OsintFeedLayers` 点击监听器累积（开关切换从不 `off` 旧的）；
    删除三个确认无引用的死组件（`InfoPopup`/`AircraftLayer`/`InfrastructureLayer`）；
    `uiStore.view` 补持久化（此前刷新即退回首页，而地图设置全都存了）

### 待修复（按优先级）

**中：**
- 后端内存缓存无界增长 —— 除 `aircraft.py` 外，其余模块的 `_cache` 字典只写不删，
  长期运行的后端进程会持续吃内存

**低：**
- CSS token 体系重复 —— `--text` 系与 `--text-1` 系两套别名并存指向同一批值，
  新代码不知道该用哪套；612 处内联 `style={{}}` 与 235 行的 `index.css` 明显失衡
- 响应式布局 —— `@media` 查询全项目为 0，小屏幕下地图可视区域被压缩
- 可访问性 —— `aria-`/`role=` 全项目仅 2 处
- 导航手势缺乏应用内说明 —— 右键=缩放、中键=旋转，和 MapLibre 默认相反，
  应用内没有任何提示（首次使用体验差）
- DB/Celery/Redis 定位不清 —— 维护三套基础设施配置，但前端几乎不从中取值
  （只在 3 个文件里用到）；要么补上真实用途（历史轨迹回放正好需要它，见上方
  功能路线图 P0 第 1 项），要么砍掉，需要一次明确决策
- 16 个共享弹窗处理器里，除 FIR/预警区两个"底衬"图层外，其余互相之间仍是
  "后注册的 handler 赢"——两个点状要素精确重合在同一像素这种极小概率场景，
  显示哪个取决于组件挂载顺序而非真正的图层层级；真正修好需要类似
  `MapInteractions` 那样的全量 `queryRenderedFeatures` 统一裁决，工作量较大
- UI 组件本身（面板/侧栏等）依然零测试——这一路新增的测试都是纯逻辑模块
  （`utils/*`、`hooks/*`），组件级测试尚未建立

---

## 已完成（本轮）

- [x] **HF 短波接收站网络（KiwiSDR）** — 约 800 台在线接收机，地图图层 + 广电面板「短波」标签，
      频率速查表（时间信号/国际广播/航空 HF/海事/业余/特殊信号）→ 选站远程调谐
- [x] **Free-TV/IPTV 补充源** — 1628 个可播放 HLS，与 iptv-org 跨源去重后净增 1055 个频道，
      合计约 1.16 万频道 / 179 国，多镜像（jsDelivr）容错
- [x] **人道主义 / 冲突事件**（原 P1 第 3 项）— 三个独立图层：
      ACLED 武装冲突事件、ReliefWeb（UN OCHA）灾害通报、WHO 疾病暴发通报
- [x] **经济 / 金融指标**（原 P3）— 独立「经济」侧栏面板：
      美国财政部、世界银行、UN Comtrade（均免密钥）+ FRED、EIA（需免费密钥）
- [x] **更多高质量卫星底图** — Sentinel-2 无云合成（EOX，免密钥）、
      NASA GIBS 近实时真彩（免密钥）、Bing Maps 卫星影像（需免费密钥，后端代理）。
      Google / Apple 地图评估后判定不可行，见下方备忘。
- [x] **历史卫星影像**（2026-08-27）— Esri World Imagery Wayback（免密钥，约 195+ 历史发布批次）+
      逐格标注真实拍摄日期（发布日期≠拍摄日期）+「启用更大缩放等级」开关（默认上限修正为
      Esri 系真实分辨率上限 z19，可选放宽到 z22）
- [x] **地表覆盖类图层扩充**（2026-08-27）— NDVI 植被指数（NASA GIBS）、10m 高精度地表覆盖
      含农作物分类（Esri/Impact Observatory/Microsoft Sentinel-2）
- [x] **密度分析 / 设施覆盖分析**（2026-08-27，见下方 P2 第 2/4 项）— 独立「分析」侧栏面板

---

## 待办清单

按「性价比 = 价值 / 工作量」排序。每项标注价值、成本与依赖。

### P0 — 最高优先级

#### 1. 历史轨迹回放 / 时序回放
> 规划文档 3.4 明列，且是当前最大的能力缺口。

- **价值**：高。文档反复强调；后端 `track_recorder.py` 已在记录航迹，`/aircraft/{icao24}/track`
  已可取历史点，**只差前端**。是"态势感知"向"态势复盘"跨越的关键。
- **成本**：中。
- **现状**：后端数据已具备，前端零实现。

任务拆解：
- [ ] 底部时间轴组件（拖拽游标、播放/暂停、倍速 1x/2x/8x、时间范围选择）
- [ ] 新建 `replayStore`（播放状态、当前时间戳、速率、缓冲数据）
- [ ] "按时间戳重建地图状态"渲染逻辑：图层从实时源切换为回放源
- [ ] 航班回放（复用现有 track 接口）
- [ ] 船舶轨迹记录（后端需新增 AIS 轨迹录制，对齐 `track_recorder` 模式）
- [ ] 回放模式下禁用/降级实时轮询，避免与回放状态冲突

#### 2. 网络情报工具箱（RECON）
> 借鉴 OSIRIS，是唯一真正的**新功能品类**而非数据源叠加。

- **价值**：高。与现有「制裁检索」面板同一设计语言（独立检索工具，不挂地图），
  可自然扩展为一个「网络情报」标签页。
- **成本**：中。全部为免费/无密钥接口。
- **注意**：端口扫描属主动探测，**仅对用户自有资产开放**并在 UI 明确声明用途，
  默认关闭或加显式确认，避免被当作攻击工具。

任务拆解：
- [ ] DNS 查询（A/AAAA/MX/NS/TXT/CNAME）— 免密钥
- [ ] WHOIS 查询（域名/IP 注册信息）
- [ ] SSL/TLS 证书链检查
- [ ] IP 情报（地理位置/ASN/信誉）
- [ ] CVE 漏洞查询（NVD API，免密钥）
- [ ] 加密钱包追踪（BTC via blockstream.info、ETH via Blockscout，均免密钥）
      + 自动比对 OFAC 制裁地址列表（`0xB10C/ofac-sanctioned-digital-currency-addresses`）
- [ ] （可选、需谨慎）端口扫描 — 仅限自有资产，需显式确认

### P1 — 高价值补充

#### 3. 限制区域 / 地理围栏告警
> 规划文档 3.3 明列「限制区域告警」，当前仅有气象预警。

- **价值**：中高。让平台从"看"进化到"盯"。
- **成本**：中。
- [ ] 用户自定义围栏（在地图上画多边形/圆）
- [ ] 实体进出围栏判定（飞机/船舶）
- [ ] 告警面板 + 状态栏提示（延续无 emoji 的军工风格）
- [ ] 禁飞区/管制空域进入提示（复用现有空域图层数据）

#### 4. "变化增量"引擎（Sweep Delta）
> 借鉴 Crucix 的**设计模式**，而非数据源。

- **价值**：中高。当前 OSINT/GDELT/冲突图层是全量刷新，信噪比低。
  改为"只呈现相对上一轮的新增/升级/降级"能显著降噪。
- **成本**：中。
- [ ] 抓取结果快照存储 + 轮次对比
- [ ] 变化分级（新增 / 升级 / 降级 / 消失）
- [ ] 侧栏「动态」面板呈现增量，而非全量列表

### P2 — 分析能力补全
> 规划文档 3.4 中尚未实现的部分。已有：最近点/半径/多边形查询、热力图。

- [ ] 轨迹速度分析（沿航迹的速度剖面图）
- [x] 密度分析（船舶/航班密度网格，非气象类）— 2026-08-27，`DensityGrid.tsx`
- [ ] 时空关联分析（跨源关联：某时空窗口内共现的船/机/事件）
- [x] 设施覆盖分析（电网/通信设施服务半径评估）— 2026-08-27，`CoverageBuffers.tsx`

### P2.5 — 网络安全 / 空间分析扩展
> 已完成点名信源核查：Digital Attack Map 未提供开放 API/再分发许可；Kaspersky
> Cyberthreat Live Map 只明确提供 Widget，未提供开放数据 API；GSMA Coverage 未确认
> 有免费且允许第三方再展示的官方接口。因此三者不抓取内部接口、不接入原生图层。
> 已有 `osint-cyber`（abuse.ch Feodo C2）和 `osint-outages`（IODA 中断）继续保留。

- [x] OONI 网络干预测量：国家异常率聚合图、24h/7d/30d、网站/即时通信/规避工具、ASN/测试类型/趋势下钻 — 2026-08-28
- [x] OONI 方法学与许可披露：异常≠确认封锁、低样本不着色、CC BY-NC-SA 4.0 署名 — 2026-08-28
- [ ] OONI 与 IODA 中断事件时空关联（后续分析能力）
- [ ] 网络覆盖/速率图层（改查 Ookla Open Data / M-Lab 等可合法调用信源，并评估数据处理管线）

### P3 — 地缘经济延伸（基础已完成，可继续深化）
> 「经济」面板已落地，以下为可选的进一步整合。

- [ ] 能源价格与现有能源/管线图层联动（点击管线 → 关联 EIA 价格走势）
- [ ] 贸易流上图（Comtrade 双边流向 → 地图弧线，需改用双边 partnerCode 查询）
- [ ] 指标历史走势图（当前仅呈现最新值 + 环比变化，可加 sparkline）
- [ ] 扩充世界银行指标与国家范围（当前 6 指标 × 10 国）

### P4 — 长期 / 低优先

- [ ] WebSocket 推送覆盖面扩展（当前广电/ATC/船舶仍以轮询为主）
- [ ] 自建 ADS-B / AIS 接收站接入（规划文档 4.3/4.4 标注为可选远期项）
- [ ] 社交情绪（Bluesky / Reddit）— 信噪比一般，优先级低

---

## 调研结论备忘

| 项目 | 与 GGIP 的关系 | 可借鉴点 |
|------|---------------|---------|
| **OSIRIS** | 高度同源（电网图层已借鉴） | RECON 工具箱是唯一全新品类；其余数据源基本已覆盖 |
| **Crucix** | 纯聚合型情报终端（27 源） | KiwiSDR（已引入）、ACLED/ReliefWeb/WHO、经济指标；**Sweep Delta 增量模式**最值得学 |
| **Free-TV/IPTV** | 同类 M3U 播放列表 | 已作为 iptv-org 的补充/兜底源引入 |

### 技术备忘

- **KiwiSDR 无普通 HTTP 音频流** — 音频经各站自身 WebSocket 客户端（OpenWebRX 协议）传输，
  故无法接入内置播放器，采用"新标签页打开并按 `?f=<kHz><mode>` 自动调谐"的方式。
- **ReliefWeb 已不再免密钥**（早期调研有误）— v1 接口已下线（410），v2 要求**经审批的 appname**，
  任意 appname 一律 403。需免费申请后填入 `RELIEFWEB_APPNAME`。
- **ACLED 认证细节** — `POST https://acleddata.com/oauth/token`，**form 编码**，
  `grant_type=password & client_id=acled & username & password`；
  取得 token 后以 `Authorization: Bearer` 调 `/api/acled/read`。
- **WHO DON 无地理字段** — 国名嵌在标题中，需按国名词典（mledoze/countries，含别名与质心）
  做地名解析。注意**长名优先匹配**（否则 "Congo" 会抢占 "Democratic Republic of the Congo"），
  且**国家质心纬度可能为 0**（刚果金为 `[0, 25]`），判空必须用 `!= null` 而非真值判断。
- **外部信源文本进入 popup 前必须转义**，防止 HTML 注入。
- **经济类信源的认证现状**（实测）：FRED、EIA 均需免费密钥；
  **US Treasury FiscalData、World Bank、UN Comtrade public preview 三者免密钥**，
  故「经济」面板在零配置下即有真实内容。
- **World Bank 取最新值用 `mrv=1`**（`mrnev=1` 会返回 400，且错误页是带 BOM 的 XML，
  直接 `.json()` 会抛 JSONDecodeError 而非 HTTPStatusError）。
- **EIA 无密钥时对任何路径（含故意写错的）一律返回 403**，因此无法在未配置密钥的情况下
  验证路由正确性；当前实现依据官方 v2 文档，首次配置密钥后建议对照核实。
- **UN Comtrade preview 不返回名称字段**（reporterDesc / cmdDesc 均为 null），需自备
  代码→名称映射；且有速率限制，10 国串行查询约 30-60 秒（服务端缓存 24h，前端做按需加载）。
- **本地代理对部分域名存在间歇性路由失败**（表现为 `http=000` 或空响应，curl 直连正常）。
  外部拉取一律走带重试的封装（`economy._get_json` 默认 3 次），这是本项目既定做法。
- **Google / Apple 卫星底图不可行，未实现**：两者都没有对外开放独立卫星瓦片 API 供第三方
  地图库（MapLibre）调用；网传的 `mt0.google.com/vt` 一类地址是未授权抓取，违反服务条款
  （条款要求卫星图只能通过官方 JS SDK 渲染），Apple MapKit JS 同理且需 Apple Developer
  账号。评估后判定不做。
- **Bing Maps 走旧版 API（`dev.virtualearth.net`），未用 Azure Maps**：实测
  `atlas.microsoft.com`（Azure Maps 域名）在当前网络环境下连接失败（`http=000`，疑似被
  代理按 SNI 拦截），而 `dev.virtualearth.net` / `*.tiles.virtualearth.net` 连通正常，
  故采用仍在服务的 Bing Maps for Enterprise（Basic key 免费）。注意微软已宣布该产品线
  向 Azure Maps 迁移，未来若旧版下线需改接 Azure Maps（接口形态类似，替换端点即可）。
- **Bing 瓦片必须经后端代理**：Bing 瓦片地址基于 quadkey 编码（非标准 z/x/y），而
  MapLibre 的栅格 source 只支持 `{z}/{x}/{y}` 等固定占位符、没有自定义 URL 生成钩子，
  故无法像 Esri/MapTiler 那样把模板直接交给浏览器。后端 `/map/tile/bing/{z}/{x}/{y}.jpg`
  做 quadkey 转换 + 转发，顺带把密钥留在服务端不下发。quadkey 算法已用官方文档示例
  （z=3,x=3,y=5 → "213"）验证正确。
- **数据源多镜像容错** 已成为本项目既定模式（Radio-Browser 5 镜像、Free-TV 3 镜像、
  边界数据 jsDelivr 优先），新增外部源时应沿用。
- **三维卫星层从 deck.gl 重写为原生 MapLibre 自定义 WebGL 图层**（`Satellites3DLayer.tsx`）：
  按住中键调整俯仰/方位角时卫星相对地球表面漂移错位，根因是 deck.gl 的
  `MapboxOverlay`(interleaved) 对 globe 投影下"贴地表面(z=0)的点"处理正确，但对**带真实
  海拔的点**（卫星）未按"沿球心→该点径向方向偏移"修正，只是按平面地图的方式做垂直偏移，
  俯仰角越大越明显。改用 MapLibre v5 官方给自定义图层暴露的 globe 感知投影 API：渲染回调
  每帧提供 `shaderData.vertexShaderPrelude`（注入 `projectTile`/`projectTileFor3D` 着色器
  函数）与 `defaultProjectionData`（`mainMatrix`/`tileMercatorCoords`/`clippingPlane`/
  `projectionTransition`/`fallbackMatrix`，对应 uniform 名称固定，直接按名查找赋值即可），
  在着色器内用 `projectTileFor3D(mercatorXY, 海拔米)` 正确定位。要求 **WebGL2**
  （`#version 300 es`，MapLibre v5 默认上下文即满足）；官方为此专门给出了
  "Add a simple custom layer on a globe" 示例，本实现照此模式扩展为线(星下点连线)/
  圆点(光晕+主点)/贴图图标(角框 reticle)三个 draw pass。深度测试(`gl.enable(DEPTH_TEST)`)
  与地球表面共享深度缓冲，球背面的卫星按标准深度遮挡自然隐藏，不需要手写水平线裁剪。
  拾取(点击选中)未走精确的 GPU picking，改用 `map.project([lon,lat])` 取地面点屏幕坐标
  做近似命中测试(约 22px 容差)，忽略海拔的屏幕偏移——对"点一个小图标"的交互精度足够，
  避免了重新实现 MapLibre 内部 globe 投影数学的高风险。deck.gl 三个包
  (`@deck.gl/core`/`layers`/`mapbox`)已从依赖中移除(项目内无其余引用)。
