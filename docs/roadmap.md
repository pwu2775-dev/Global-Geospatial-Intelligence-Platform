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
12a. **灾害图层四缺陷的全库同类排查**（2026-08-30）— 按「geometry-type 过滤器漏
    Multi\* / 取数拿 isStyleLoaded() 当门 / bbox 浮点尾数撞后端硬限 / 慢上游单槽
    信号量堆积」四类模式扫全库，结论与修复：
    ① 过滤器：其余使用点要么已含 Multi\*（ConflictLayer 的 match 写法），要么数据源
    不可能产出 Multi 几何（自绘测量/经纬网/Overpass 后端归一化只产出 Point/Line/
    Polygon），无同类问题；
    ② 响应时样式门（同类主缺陷）：HumanitarianLayers（ACLED/ReliefWeb/WHO 三子层）
    与 OsintFeedLayers（地震）都在 .then() 里内联建图层、以响应那一刻的
    isStyleLoaded() 为门——图层开关持久化的页面在样式就绪前挂载时数据被静默丢弃
    且无事件补救，HumanitarianLayers 还没接 useReconcile（切底图后图层不重建）。
    两者均重写为「取数只写 ref + ensure() 幂等挂载交给 useReconcile」的项目约定
    模式，点击处理器保留与图层创建解耦的一次性注册；
    ③ bbox 浮点尾数：OverpassPanel 已用 toFixed(5) 量化安全；/osint/overpass 校验器
    补 1e-6 容差（与 /humanitarian/osm-disaster 一致）；
    12b. **侧栏抖动第二次修复（用户录屏取证）**（2026-08-30）— 首轮修复后用户录屏
    显示图层列表仍在剧烈跳动：逐帧监测（zustand 订阅 + scrollHeight 记录，95s 零
    误报）确认抖动源是 **empty↔ok 状态提示行以轮询周期翻转**（航班/输电网等轮询
    图层的「无要素/正常」提示反复出现消失，行高随之变化）——首轮只粘滞了 error，
    empty↔ok 未堵。修复：① empty 同样 8s 粘滞（lastEmptyAt，ok 在窗口内被拒）；
    ② error/empty 可见时 markLoading 不回落 loading（loading 无提示行，会让提示
    行闪没再闪回）；③ 「无要素」不再内联展示（信息保留在状态点悬停提示），只有
    error 内联（红/可操作，本身有粘滞）。另：/transport 三层加 10s 自动重试
    （5xx/网络错误，4xx 不重试）——PortWatch 上游间歇 502 时曾挂红不恢复。
    ④ 信号量堆积：仅 disaster 端点构成（自动重试 × 慢镜像），已单飞；aircraft
    （6 槽快速上游）与用户手动 Overpass（无自动重询循环）不构成，不改。
12. **左侧边栏上下闪烁**（2026-08-29）— 三个叠加机制，逐一修复：
    ① 图层状态 `error↔ok` 秒级翻转（瓦片源"部分成功部分失败"时，如本地代理间歇拦截、
    GIBS 超出 maxzoom 的 404），图层面板的状态提示行不停出现/消失、列表整体跳动 →
    `layerStatusStore` 引入 8 秒错误粘滞窗口（旁路时间表持续刷新，持续失败期间保持
    error；`clear` 解除），MapDiagnostics/axios 拦截器两条路径统一收口，附回归测试；
    ② 侧栏内容区滚动条在内容高度临界时出现/消失引发回流跳动 → `scrollbar-gutter: stable`；
    ③ Sidebar/LayerPanel/BaseMapSwitcher/StatusBar/useMapLayers 整库订阅 store →
    精确选择器，cursor（每次鼠标移动）等瞬时字段不再触发侧栏全树 60Hz 重渲染
    （审计 P1-FE-02 在侧栏的遗留清零）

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
- [x] **交通实时信源三图层**（2026-08-30，新路由 `/transport`）— 按调研结论接入：
      ① `transport-ports` 港口在港船舶（PortWatch/IMF 免费开源，卫星 AIS 口径，
      全球 ~1400 港，日级估算，12h 缓存；注意 GeoJSON 分页标志在 properties 下）；
      ② `transit-nl` 荷兰全国列车/地铁/电车/公交实时位置（OVapi GTFS-RT protobuf，
      **2014 版字段号 FeedEntity.vehicle=4**，自带最小 wire-format 解码器避免引
      protobuf 依赖，30s 可见性感知轮询）；③ `trains-fi` 芬兰列车实时位置
      （Digitraffic/Fintraffic，来自行车控制系统，免密钥，30s 轮询）。
      本轮只做图层；分析面板与独立数据面板待后续。机场通行率：FAA 源在本网络
      直连/代理均不可达、AviationStack 免费层限额不可用——**待接入**；
      中国高铁/地铁实时位置无合法公开信源（12306/亿通行均为逆向或合作渠道）。
      信源可达性实测：本网络代理白名单放行了 services9.arcgis.com、gtfs.ovapi.nl、
      rata.digitraffic.fi；overpass/FAA/其他 GTFS-RT 源均被拦。
- [x] **右栏位置详情扩展：气象增量 + 水文 + 多层地质**（2026-08-30）— 新聚合端点
      `/weather/location-detail`（各块独立降级，15min 缓存）：① 气象扩展——露点/降水
      概率/能见度/UV 指数/雷暴能量 CAPE/日出日落/昼长/今日极值（Open-Meteo hourly+
      daily，取当前时步）；② **水文**——GloFAS 河流流量（过去3天+预报5天序列、当前
      流量、近3日均值、集合预报峰值 + 迷你趋势条形与涨水提示文案，flood-api.open-
      meteo.com 免密钥）；③ 地质升级为**最多 3 层地质单元**（表层+下伏，含岩性/年代/
      描述）+ Macrostrat 地图深链。右栏 WeatherView 已切换到该端点（旧
      /osint/point-terrain 端点保留未删）。
      **地层柱升级（2026-08-30）**：地质区块从平面列表改为分层柱状图——Macrostrat
      map 单元本身按地表→深部堆叠且自带标准地质配色（color 字段），后端截断
      3→8 层并下发 color；前端每层一条色带（带高按年代跨度加权 26–60px），
      由新到老堆叠、首层标「表层」，口径注明按地质年代堆叠非精确米深。
      实测：堪萨斯 3 层/香港 1 层均正常。
      **全球地质图叠加层（2026-08-30）**：点位的 Macrostrat 覆盖有边界（香港仅 1 个
      制图单元，depth/scale 参数实测均无更多数据），补了区域视角——新图层
      `geology-macrostrat`：Macrostrat 全球地质矢量瓦片（tiles.macrostrat.org/
      v2/carto/{z}/{x}/{y}，MVT 无扩展名，compilation=carto|maps），source-layer
      "units"，要素自带 color（标准地质配色）直接 fill；压在地名标注之下，
      maxzoom 12 由 MapLibre 过缩放；刻意纯视觉无点击（面覆盖全部陆地，注册
      点击会破坏空白点击→位置检查器）。路径发现的捷径：故意打错 compilation
      让 FastAPI 422 回显合法枚举值。
      **右栏天文与观星区块（2026-08-30）**：① 月相（本地历算：月龄/照亮%/八相，
      合朔邻近线性模型残差归零处理）；② 晨昏蒙影三级（民用/航海/天文，Wikipedia
      日出方程标准实现，±2 分钟级，高纬极昼自动隐藏）；③ 光污染点位（NASA
      Black Marble 夜光瓦片 PIL 采样 5×5 p50，实测标定阈值分级 ≈B1–9，30 天缓存
      ——两个标定坑：GIBS URL 是 {z}/{y}/{x} 而非 {z}/{x}/{y}；点采样会落在
      水面须区域中位数）；④ 观星评估（月照×光污染组合文案）。新增 utils/
      astronomy.ts（月相+NOAA 太阳算法，6 项测试）与 night-lights 夜光叠加图层
      （环境天象组）。精确点位 Bortle 属估算口径，已在面板注明。
      **天文图层 + 分析面板融入（2026-08-30 续）**：① `astro-subpoints` 天体星下点
      图层（太阳/月亮正下位置实时标记，纯本地历算 60s 刷新——月亮用「太阳黄经+
      360×相位比例」复用已验证组件，避开 Meeus 月球级数；**坑：天文摄动系数是
      度值，与弧度制的 q/g 混用会把黄经甩出 25°**——第一版系数忘乘 RAD）；
      ② 分析面板新增「天文与光污染分析」区块（AstroSection）：视野中心光污染
      等级（Black Marble 点位估算，30d 缓存）、今晚天文暗窗时长、未来 30 天月照
      曲线（暗色=新月窗）、未来主相位日期、观星指数（Bortle×月照加权 1–5）与
      观星建议文案；视野移动 800ms 防抖自动重算 + 120s 轮询。实测青藏点 B3–4
      与香港 B8–9 对照正确。
      **lucide-react 专业图标库引入（2026-08-30）**：npm registry 本网络可达
      （lucide-react 1.37.0，树摇 ESM，ISC 许可）。落地：① 侧栏 12 个标签图标
      （Layers/Search/Map/Plane/Ship/CloudSun/RadioTower/TrendingUp/Shield/
      FlaskConical/Activity/Palette，替换手绘 svgPath，15px stroke 1.5 与原
      视觉尺寸对齐，absoluteStrokeWidth 保持视觉线宽）；② 分析面板五个区块
      标题小图标（LayoutGrid/Radar/Network/TrainFront/MoonStar）；③ 首页按钮
      Home。lucide 按图标 tree-shake，初始 bundle 无增长（224.1 KiB 持平），
      bundle 门禁通过。实测巴黎点位：塞纳河 1.32 m³/s（近3日均值
      2.03、集合峰值 5.89）、3 层地质单元、全气象扩展字段有值。
      **第二批接入（2026-08-30，五项并行落地）**：
      ① 咽喉要道日度通行（`/transport/chokepoints/daily`，PortWatch
      Daily_Chokepoints_Data×数据库按 portid join，28 要冲、日级滞后约 7 天、
      容量利用率=n_total/capacity）——ChokepointLayer 弹窗增强（按名 join，
      后端随附 name_zh 中文别名，9/10 配对；Dover vs 丹麦海峡地理存疑不强行配）；
      ② `road-tms` 道路交通传感器层（Digitraffic TMS，503 站车速/流量，
      `/transport/road/tms`，120s 轮询，按均速分档着色）——新增「道路交通」分组；
      ③ `transport-disruptions` 港口中断事件层（PortWatch disruptions_database，
      132 事件 Polygon 影响面按警报级别着色，DESC 取 300）；
      ④ 机场到离港（`/aircraft/airport-flights`，OpenSky OAuth2 client_credentials
      ——**匿名已 403，需免费注册 OAuth2 应用填 OPENSKY_CLIENT_ID/SECRET**，
      未配置时优雅降级显示申请指引；昨日 UTC 窗口，arrivals+departures）；
      ⑤ 飞机详情增强（`/aircraft/{icao24}/adsbdb`，7 天缓存，404=unknown 不缓存）：
      照片 + 机型全称 + 注册运营方。子代理分工：1 侦察 + 2 实现（后端/前端文件集
      不相交）+ 主代理集成验证。
      **右栏详情面板可拖拽调宽（2026-08-30）**：与左侧边栏同款交互——左缘 6px
      拖拽手柄（向左拖=变宽，300–640px 钳制，拖拽时禁用宽度过渡），单一宽度
      localStorage 持久化（ggip-detail-w），未设置时按类别默认（气象/位置 344、
      实体详情 300），--right-panel-w 照常发布供地图控件避让；右栏背景同步改
      实色去 backdrop-filter（与左侧防抖一致）。实测合成拖拽 344→464 精确跟随。
      备注：Meteogram 气象图仍为固定宽（面板加宽后左对齐留白，可后续改自适应）。
      **图例核对与更新（2026-08-30）**：LegendBar 补齐 12 个缺失区块（冲突与人道事件/
      冲突态势/灾害范围/交通实时/道路交通/港口中断/网络情报/空气质量/机场港口/
      卫星栅格叠加/天气预警与潮汐/行政区划），全部使用图层实现里的真实配色（逐个
      从组件 paint 定义核实，栅格叠加类只列来源不编造色阶）；全平台 84 图层与前后端
      实现逐一对照审计——零孤儿条目。机场到离港说明：OpenSky 该端点强制 OAuth2
      （匿名 403），.env 填 OPENSKY_CLIENT_ID/SECRET（免费注册）后即出数据。坑：OVapi/TMS 的 `/data` 404 陷阱（正确路径
      `stations/data`）；PortWatch 日度层 geometry 全 null 须 join 主表（geojson
      分页标志在 properties 下）；chokepoints_database 的 outFields 用 `lon` 非
      `long`（后者上游 400）；OpenSky flights 仅 OAuth2。      统计面板：「分析」面板新增「交通实时」区块（components/Analysis/TransportSection.tsx，
      纯统计在 utils/transportStats.ts 配 5 项测试）——港口通行（KPI + 船舶数分档 +
      Top10 港口排行可点击 flyTo）、荷兰公交（运营方分布条形）、芬兰列车（速度分布
      分档），30s 可见性感知轮询、与图层开关互不依赖；数据面板（独立侧栏页）不做，
      已有统计口径经弹窗+分析面板覆盖。
- [x] **灾害事件同步与影像时效语义**（2026-08-29）— 起因：2026-08-26 中尼边境泥石流
      灾害未能在平台同步灾情与灾后影像（OSM 社区已标注 `damage:*` 关系，但平台只做了
      搜索定位；底图把多日期镶嵌/年度合成统称"卫星影像"）。本轮落地：
      ① `osint-disaster-extents` 图层——OSM 社区灾情范围（受控 Overpass 查询，
      bbox 跨度 ≤3°，免密钥），面/受损路段/标记点三类渲染；
      ② 点击弹出灾害事件卡片——固定声明"社区制图范围，非官方灾情边界"，附
      范围内已加载建筑暴露参考（非损毁清单）与 OSM 要素链接；
      ③ 底图切换器逐源标注产品类别与时效（多日期镶嵌 / Sentinel-2 2025 年度合成
      属灾前参考 / GIBS 近实时仅 z9 / Wayback 历史批次，发布日期≠拍摄日期）。
      新增后端端点 `/humanitarian/osm-disaster`。端到端实测（2026-08-30）：中尼泥石流
      relation 21288070 的 MultiPolygon 范围与 1700+ 受损路段/设施可正确返回。
      网络实况：本项目常见网络环境下 overpass-api.de / kumi 镜像均不可达，仅
      maps.mail.ru 镜像可达但慢（3° bbox 30-60 秒）且间歇 504——后端已做多镜像
      容错（记住可用镜像）+ 75s 超时 + 上游失败 502 标红；前端拉取 120s 超时、
      加载态、平移不中断进行中的查询、空结果显示"信源正常，暂无标注"。
      首日联调修复的四个隐蔽缺陷（2026-08-30）：① 图层渲染过滤器只写了
      Polygon/LineString，而灾害关系是 MultiPolygon/MultiLineString，主范围整个
      被滤掉；② 取数以 isStyleLoaded() 为门——图层开关持久化恢复时组件在样式
      就绪前挂载，早退后无事件再触发，永远不取数；③ 视口中心 ±1.5° 的 bbox 带
      浮点尾数（跨度 3.0000000000000036）被后端 3° 硬限拒成 400 → 前端取整到
      0.01°、后端加 1e-6 容差；④ 慢镜像下同一 bbox 的并发请求各自排队跑完整
      查询，把单槽信号量堵死（前端 120s 超时必死）→ 后端同 key 单飞合并。
      附调试句柄 `window.__ggipMap`（控制台可直接检查源/图层状态）。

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
- [x] DNS 查询（A/AAAA/MX/NS/TXT/CNAME/SOA）— 2026-08-30，DoH JSON API（dns.google 主
      /cloudflare-dns.com 兜底，记住可用镜像）。**不走本地解析器**：本机代理 fake-ip 模式下
      系统解析返回 198.18.0.0/15，不能用于定位（dnspython 实测踩坑后改 DoH）
- [x] WHOIS 查询（域名/IP 注册信息）— 2026-08-30，RDAP（rdap.org，跟随重定向）为主，
      原生 43 端口 whois 兜底（IANA bootstrap + 常见 TLD 表）；RDAP 注册人字段大量被
      注册局脱敏，仅注册商/日期/NS 可靠（面板注明）
- [x] SSL/TLS 证书链检查 — 2026-08-30，直连 443/8443（端口白名单）取真实证书链，
      cryptography 解析 leaf+链；先标准验证、失败换不验证上下文重取并回传原因；
      过期/临期/自签名/主机名不匹配出 warnings
- [x] IP 情报（地理位置/ASN/ISP）— 2026-08-30，ipwho.is 主 / ip-api.com（免费层仅 http）
      兜底；城市级估算口径
- [x] CVE 漏洞查询（NVD API 2.0 keywordSearch）— 2026-08-30，免密钥滑动窗限流
      5 次/30s（429 提示），可配 NVD_API_KEY 解除；cvssV3Severity 服务端过滤
- [x] 加密钱包追踪（BTC via blockstream.info、ETH via Blockscout，均免密钥）
      + 自动比对 OFAC 制裁地址列表 — 2026-08-30，清单取 0xB10C lists 分支
      （jsDelivr 双镜像，24h 缓存），命中红牌标注
- [ ] （可选、需谨慎）端口扫描 — 本轮明确不做：主动探测类需要成熟的用途声明与
      确认流，单独设计；SSRF 防护口子（RECON_ALLOW_PRIVATE）已为自有资产 SSL 检查预留
- [x] **地图可视化集成（本轮硬性要求）** — 2026-08-30，新侧栏「情报」页
      （components/Recon/ReconPanel.tsx，与制裁面板同设计语言）+ 查询产生的有坐标
      结果「定位」打到 `osint-recon` 图层（ReconLayers.tsx，安全模式）：IP 情报/DNS
      A·AAAA 城市级（青/绿实心点）、WHOIS 注册国国家级（紫空心环），点击弹窗注明
      估算口径；首个 pin 自动激活图层；CVE/钱包无地理属性不编造坐标。设计规格：
      docs/superpowers/specs/2026-08-30-recon-toolbox-design.md；端到端实测：
      DNS(github.com→真实 A 记录)/IP 情报(GitHub·法兰克福·AS36459)/RDAP(MarkMonitor)/
      SSL(Sectigo·31 天)/NVD/BTC(创世地址 57.43 BTC)/ETH(vitalik)/SSRF 拦截 400 全通过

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
- [x] 区域画像 / 跨源邻近：选区内当前渲染要素的类型多样性、重心离散、四象限、面状设施代表点和 25km 邻近关系 — 2026-08-29，`SpatialQuery.tsx`
- [ ] 时空关联分析（跨源关联：某时空窗口内共现的船/机/事件）
- [x] 会遇冲突预警（CPA/TCPA）：按当前航向/航速线性外推，找出正在收敛、将在
      阈值时间内进入危险距离的同域目标对（航班-航班/船舶-船舶），纯本地计算
      不需新信源 — 2026-09-03，`conflictAnalysis.ts`、`ConflictWarningLayer.tsx`
- [x] 通视/视域分析（Viewshed/Line-of-Sight）：以地图中心为观察点，按角度环扫
      判定周边地形逐点可见性（Open-Meteo 免密钥高程 + 地球曲率/折射修正
      k=0.13），不考虑建筑/植被/大气遮挡 — 2026-09-03，`osint.py`(`/osint/
      viewshed`)、`ViewshedLayer.tsx`、`AnalysisPanel.tsx`
- [x] 设施覆盖分析（电网/通信设施服务半径评估）— 2026-08-27，`CoverageBuffers.tsx`
- [x] 灾后遥感判读：公开 Sentinel-2 场景目录接入（按采集日期/云量检索灾后场景，
      灾前/灾后同区域对照）——无云合成与 Wayback 批次均不能替代逐场景影像 — 2026-08-31，`humanitarian.py`、`Sentinel2SceneLayer.tsx`、`AnalysisPanel.tsx`
- [x] 搜索命中灾害事件 → 自动展开灾害范围图层并展示事件卡片（当前需手动开图层） — 2026-08-31，`nominatim.py`、`places.py`、`SearchBox.tsx`

### P2.5 — 网络安全 / 空间分析扩展
> 已完成点名信源核查：Digital Attack Map 未提供开放 API/再分发许可；Kaspersky
> Cyberthreat Live Map 只明确提供 Widget，未提供开放数据 API；GSMA Coverage 未确认
> 有免费且允许第三方再展示的官方接口。因此三者不抓取内部接口、不接入原生图层。
> 已有 `osint-cyber`（abuse.ch Feodo C2）和 `osint-outages`（IODA 中断）继续保留。

- [x] OONI 网络干预测量：国家异常率聚合图、24h/7d/30d、网站/即时通信/规避工具、ASN/测试类型/趋势下钻 — 2026-08-28
- [x] OONI 方法学与许可披露：异常≠确认封锁、低样本不着色、CC BY-NC-SA 4.0 署名 — 2026-08-28
- [ ] OONI 与 IODA 中断事件时空关联（后续分析能力）
- [ ] 网络覆盖/速率图层（改查 Ookla Open Data / M-Lab 等可合法调用信源，并评估数据处理管线）

### P2.6 — 竞品调研后新增图层
> 调研 God's Eye View / Lemuriant / IntelMapper 三个同类产品后确认的可借鉴项
> （Lemuriant 因反爬机制无法调研，仅信源方向可推测，未落地）。

- [x] 全球共享单车实时站点（CityBikes 聚合 800+ 运营商，免密钥；网络中心点一次性加载，
      点击下钻到具体运营商的实时车辆/空位）— 2026-09-03，`transport.py`、`TransportLayers.tsx`
- [x] 近期航天发射计划（Launch Library 2，未来 N 天发射事件时间线，与既有静态
      `space-launch` 发射场清单互补）— 2026-09-03，`space.py`、`FeatureLayers.tsx`
- [x] 监控画面（图层 `osint-cctv` 扩展）：交通局静态快照（原有 8 源）与经核实的
      全球公开直播摄像头（11 个，YouTube 官方 iframe 嵌入，`kind` 字段区分
      snapshot/live）合并为一个图层；直播源逐个通过 YouTube oEmbed API 核实
      当前仍可正常嵌入且标题相符（发现并排除了 3 个已失效/内容不符/来源不稳定
      的候选，含 SkylineWebcams 静默替换为"已录制回放"的坑）；不采用 Insecam
      一类未经同意公开的私人摄像头聚合站 — 2026-09-03，`osint_data.py`
      （`LIVE_CAMERAS`）、`osint.py`（`/osint/cctv`）、`FeatureLayers.tsx`
- [x] 监控摄像头独立侧栏面板（图层之外新增侧栏标签"监控"）：汇总全部快照+
      直播摄像头，支持类型/来源分类、检索、点击定位并弹出图钉、内嵌预览
      （快照缩略图/直播视频）；快照数据量大（5000+），列表限显前 200 条并提示
      收窄检索。直播摄像头单独拆出 `GET /osint/cctv/live`（零网络请求的快速
      通道），避免"直播"分类被同一响应里 10 个交通局上游的可用性拖慢/卡住
      — 2026-09-03，`CctvPanel.tsx`、`cameraFilter.ts`、`Sidebar.tsx`
- [x] 新增两个交通局快照信源，参考 OSIRIS(github.com/simplifaisoul/osiris)
      开源实现移植：香港运输署 CCTV（data.gov.hk 静态 XML 索引，~1000 路，
      免密钥）、加州 Caltrans CCTV（ArcGIS FeatureServer 查询接口，免密钥，
      单次查询上限 2000 路，与 OSIRIS 参考实现一致未做分页）— 2026-09-03，
      `osint.py`（`_cctv_hongkong`/`_cctv_caltrans`）
- [x] 位置检查器新增"当地时间"卡片：点击地图任意位置显示该点的 IANA 时区、
      UTC 偏移、每秒滴答的当地时间与日期（星期）。新增 `GET /osint/timezone`，
      借用 Open-Meteo `timezone=auto` 的时区解析能力（免密钥，不请求任何天气
      变量）；只缓存时区解析结果，具体时刻由前端用 `Intl.DateTimeFormat` +
      IANA 时区名现算并每秒刷新（比后端下发一次性时间戳更准，自动处理夏令时）
      — 2026-09-03，`osint.py`（`/osint/timezone`）、`DetailPanel.tsx`
      （`LocalClock`）、`timezoneFormat.ts`
- [x] 时区区划图层（`grid-timezones`，归入"坐标参考系"分组，与经纬网/UTM/MGRS
      并列）：全球 406 个 IANA 时区边界，面填色按当前 UTC 偏移量分色（渐变
      UTC-12→UTC+14，`zoneinfo` 现算，随夏令时变化）+ 国际日期变更线（人工
      整理的近似路径：白令海峡绕开俄罗斯楚科奇半岛、阿留申群岛绕开阿拉斯加
      西端、赤道附近东偏绕开基里巴斯全境，非权威法律边界，图层说明与图例均
      标注"近似路径"）。边界数据来自 dejurin/simplified-timezone-boundaries
      （基于 timezone-boundary-builder 简化，MIT，332KB，jsDelivr 镜像+7天
      缓存）— 2026-09-03，`osint.py`（`/osint/timezones`）、`TimezoneLayer.tsx`
- [x] 三维地球"高级视觉效果"开关（外观面板 → 三维视效，默认关闭，独立于既有的
      大气辉光/星空开关）：开启后星空从 2200 点增至 6000 点（含 1800 点银河带，
      沿固定倾斜大圆聚集）、恒星按黑体色温随机着色（冷蓝→纯白→暖橙）、随时间
      正弦调制的闪烁（`triggerRepaint` 轮询驱动重绘，页面不可见自动暂停）；
      大气 sky 配置换用更细腻的多级 `atmosphere-blend` 插值与更饱和的球缘配色；
      晨昏线在几何硬边界之外叠加民用/航海/天文暮光带（太阳高度角 -6°/-12°/-18°），
      夜半球呈渐变而非一条硬线——**2026-09-04 修复（四轮排查，详见 memory
      globe-advanced-fx）**：最初按方程精确求解每条经线的边界纬度，在两极附近有
      分支歧义画出自相交尖劈（黑色扇形，用户两次截图报告）；"整体平移"近似没解决
      根本问题；改二分法又漏了"春秋分附近深阈值球冠可能完全不含任何一极"的前提；
      最终方案：先判定球冠是否包含最近的极点（对日点到最近极角距离=90°−|centerLat|
      是否小于半径），包含则复用原始验证过稳定的"经度 -180 扫到 180、±180°收口"
      结构（求边界纬度换成二分法，无分支歧义），不包含则用方位角扫描生成不含
      极点顶点的简单闭合圆环；回归测试改为断言"每个边界点到日下点/对日点的真实
      角距离=目标半径"，比"相邻点纬度差不能突变"这种启发式更贴合物理意义
      — 2026-09-03/04，`mapStore.ts`（`globeAdvancedFx`）、`GlobeFX.tsx`、
      `starfieldGen.ts`、`mapSky.ts`、`terminatorBands.ts`、`TerminatorLayer.tsx`、
      `AppearancePanel.tsx`
- [ ] **新发现的独立 bug（非本次改动引入，排查晨昏线时意外发现）**：三维地形
      （`terrain-3d`）在两极附近会出现放射状山脊/山谷伪影——DEM 高程栅格瓦片
      在 Web Mercator 投影下两极数据严重退化，3D 地形拿这些退化数据做顶点位移
      即产生伪影，与晨昏线无关。用户未报告，暂未修复。
- [x] **立体路网**（`infrastructure-roads-3d`，"基础设施"分组，minzoom 13）：
      调研开源三维路网方案（OSM2World/deck.gl+MapLibre叠加/CesiumJS）后，用户
      选定 deck.gl 叠加在现有 MapLibre 之上——项目首次引入 deck.gl，用官方支持
      的 `MapboxOverlay(interleaved:true)` 渲染进 MapLibre 同一个 WebGL2 上下文
      （与 5.24.0 官方兼容，要求 MapLibre>3）。后端 `GET /osint/roads3d?bbox=`
      （结构照搬既有 `/buildings` 端点：bbox 校验/0.08°面积上限/1小时缓存）
      查询 Overpass 主干道路，从 `layer`/`bridge`/`tunnel` 标签换算示意性高度
      （非真实测绘高程，每层 6 米近似）。前端 `PathLayer` 原生支持每个顶点
      `[lon,lat,elevation]` 三维坐标，立交桥/高架真正按高度立体穿插，不是
      `fill-extrusion` 挤多边形的近似效果；deck.gl 体积不小，只在图层首次开启
      时动态 import，不进主 bundle。后端 18 测试 + 前端 7 测试全绿。
      **用户实测反馈"不生效"→ 定位到真正原因**：三藩市 I-280/US-101 立交实测，
      图层面板"立体路网"和既有"建筑物(三维)"都标红"请求超时"——前端 axios
      全局默认超时 15s，后端对 Overpass 的 httpx 客户端给了 60s 耐心，信息
      密集的真实城区 Overpass 常需 15~40s 才回，前端先于后端把请求掐断。给
      这两个请求单独传 `{timeout: 45000}`（不改全局默认值，其它端点 15s 仍合理）
      — 2026-09-04，`osint.py`（`/roads3d`）、`road3dPath.ts`、
      `Road3DLayer.tsx`、`BuildingsLayer.tsx`、`map.py`、`layerRegistry.ts`、
      `layerRequirements.ts`、`LayerPanel.tsx`

- [x] **「模拟」子菜单 + 核打击推演**（侧栏新增第 13 个标签「模拟」）：对假设事件
      做后果建模的新面板族，第一项落地核打击推演。物理层
      `app/services/nuclear_effects.py` 是**纯计算模块**（无 I/O 无框架依赖，
      46 个测试全部断言物理量级正确性，对照广岛 15kt 与 1Mt 战略弹头两个公开
      锚点，而非"函数返回了一个数"），实现火球/冲击波超压(1/3/5/10/20 psi
      立方根标度)/热辐射烧伤(一~三度)/早期核辐射(100/500 rem)/弹坑/放射性沉降
      羽流/伤亡估算/次生火灾风险指数，另附 19 条公开当量参考库。模型依据
      Glasstone & Dolan《The Effects of Nuclear Weapons》(1977, 美国 DoD/DoE
      公开出版物) 与 OTA《The Effects of Nuclear War》(1979)，均为公开发行的
      **后果评估**资料，不含任何武器设计信息。API 层
      `app/api/v1/simulation.py`（`GET /simulation/weapons`、`GET /simulation/nuclear`）
      把物理层与本平台已有实时链路组合：Open-Meteo 实时/历史气象（风向风速拉伸
      沉降羽流、云量湿度降水反算热辐射大气透过率、气温湿度风速算火灾风险）、
      Open-Meteo 高程、Overpass OSM 聚落人口与关键设施。
      **设计要点**：① 三个外部源全部是增强项不是前置条件，任一失败时效应环
      照常算出、`meta.sources` 逐项标注、`meta.degraded` 置位——把这类数据源
      做成硬依赖会让完全可用的推演因一次限流整体不可用；② 人口暴露用
      "聚落还原成均匀密度圆盘 → 与各毁伤环求交按面积分摊"，而不是"城市中心点
      落在哪个环就算哪个环"（后者会把整座千万人口城市一次性算进最内环）；
      ③ 气象风向是"风从哪来"，羽流要指向"风吹到哪去"，差 180°，有专门的
      回归测试守着；④ 空爆与地爆的区分（地爆才有弹坑与局地沉降、同当量下
      冲击波半径反而更小）在模型与文案里都明确体现。前端
      `SimulationPanel`(子菜单) / `NuclearPanel`(控制与读数) /
      `NuclearBlastLayer`(单源多图层渲染，效应按半径降序保证内圈盖在外圈上) /
      `simulationStore` / `nuclearSim.ts`(纯格式化与配色，20 测试)。爆心支持
      地图点击取点，与 measure/query 用同一套"让位"机制。
      **踩坑**：`NuclearBlastLayer` 初版沿用了 `if (!map.isStyleLoaded()) return;`
      这道门，结果三维地形/卫星瓦片流式加载期该门长期为 false，事件驱动的重试
      被彻底饿死，图层永远挂不上（数据、面板读数全对，就是地图上什么都没有）。
      这个坑本项目已在 `GlobeFX.tsx` 与 `DisasterLayers.tsx` 里写过警告注释，
      新写图层时仍然踩了——改为幂等自愈：源已在位就跳过，样式真没就绪就让
      `addSource` 抛出、由下一次 styledata/idle 补挂。**新增图层组件一律不要
      再用 isStyleLoaded() 当门。** — 2026-09-04，后端 70 新测试 / 前端 20 新测试
      全绿（后端 247、前端 298、`tsc --noEmit` 干净），北京实测渲染确认

- [ ] 「模拟」面板其余推演（面板内已占位并标注"规划中"）：地震烈度、洪水淹没、
      海啸传播、野火蔓延、风暴影响——骨架与核推演一致（选点 → 接入该点地形/
      气象/人口/设施 → 按公开模型算影响范围并落图）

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

**2026-08-30 二次对照（用户提交 OSIRIS 仓库与 doboku-map 链接后的增量落地）**：
逐源核对 OSIRIS（~8.1k 星，MIT，Next.js+MapLibre）数据面后确认与 GGIP 重叠度 ~95%
（OpenSky/USGS/SWPC/NVD/OpenSanctions/blockstream/Blockscout/0xB10C 制裁地址/
Telegram/GDACS/新闻流/冲突区/广电流 均已有等价实现）。本轮实际新增：
- **NASA EONET v3** 自然事件图层（osint-eonet，open 事件免密钥，Point 取最新几何、
  Polygon 取 bbox 中点为代表点，按类别着色 + 中文弹窗 + 来源链接）
- **CCTV 扩源 +4400 摄像头**：台湾 THB（快照=页面地址+/snapshot）、新西兰 NZTA
  （XML，位置取 journey 起点）、俄勒冈 ODOT（Esri JSON，快照=RoadCams/cams/<filename>）、
  密歇根 MiDrive（坐标藏在 county 字段链接里正则提取，需浏览器 UA）；合计 8 机构
  实测 5315 路。香港 data.gov.hk 在本网络不可达（000）未接
- **NASA FIRMS 活动火点**（osint-firms，VIIRS_SNPP_NRT，视口感知 60s 轮询，
  需免费 FIRMS_MAP_KEY，未配置时 enabled=false + 申请指引；无密钥环境未能实测，
  首配密钥后建议对照核实——与 EIA 同款注意事项）
- **国土地理院 GSI 日本底图**（gsi-pale 淡色地図 / gsi-photo 航空写真，免密钥需署名，
  maxzoom 18）——doboku-map 的合法可用部分
- **不接入**：doboku-map（日本土木项目进度图）本身——人工整编数据、无 API、无明示
  再分发许可；其底层为 MLIT/各事业者公开资料，若日后做日本基建专题应从一次资料自建
- OSIRIS 独有的端口扫描（SCANNER_URL/KEY）维持不做（主动探测合规边界，同 RECON 决策）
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
- **三维地球视效增强（2026-08-30）**：① 星空在暗色矢量底图下不可见——星层此前插在
  样式最底层，而 carto 系样式的 `background` 图层是全屏纯色底，直接把星点盖掉
  （卫星底图无 background 层故 GE 模式不受影响）；改为插到第一个非 background
  图层之前。② 星星加亮加密（1200→2200，亮度/尺寸上调）。③ 谷歌地球模式一键
  组合加入晨昏线（env-terminator，夜半球变暗+金色晨昏线），配合卫星影像与
  大气辉光，全球视角接近 Google Earth 观感（无头 Chrome 截图对照验证）。
  官方大气示例只设 atmosphere-blend、其余默认的姿势与我们的自定义配色在
  低缩放下观感等同，配色维持现状。④ 用户要求独立开关：新增「外观 → 三维视效」
  （大气辉光/星空两个持久化开关，mapStore.globeAtmosphere/globeStarfield，
  关=深空黑幕无辉光；GlobeFX 按开关门控），晨昏线本就有图层开关
  （图层 → 环境天象 → 晨昏线），面板附指引。无头验证：OFF 无辉光无星、
  UI 实时开启 1s 内生效并持久化。
- **球面投影高倾角的水平条纹伪影（2026-08-30 已修）**：sky 未设置时 MapLibre
  内置默认大气的地平线梯度在高倾角球面下出现明显横向条纹；而应用自己的天空
  配置（GlobeFX setSky）被 `isStyleLoaded()` 门饿死——栅格底图 `setStyle`
  会清掉 sky，重设又赶不上卫星瓦片流式加载期间该门长期为 false。修复三层：
  ① 新增 `utils/mapSky.ts` 共享配置；② MapView 构造器的初始内联样式与栅格
  底图 `setStyle` spec 均直接注入 sky（URL 矢量样式构造后立即 setSky 尝试）；
  ③ GlobeFX 的 applySky 改为幂等自愈（比较 sky-color 不一致才 setSky，
  无 isStyleLoaded 门）+ `usePolling` 1s 兜底收敛。无头 Chrome 对照实验定因：
  sky=null 必现条纹，`triggerRepaint` 不清除，任意显式 setSky 即消失。
  排除项：地形、自定义 WebGL 图层（星空/卫星/航空器）均与条纹无关。
  另：**调试浏览器面板折叠 → 页面 document.hidden → rAF 全局暂停 → MapLibre
  冻结**，症状与样式加载失败几乎一致，远程验证前先查 document.hidden。
- **GUI 自动化验证的大坑：浏览器面板折叠 = 页面 document.hidden → Chromium 暂停
  requestAnimationFrame** → MapLibre 渲染循环冻结（isStyleLoaded 永 false、
  styledata/idle 零事件、canvas 停在残帧），图层的 useReconcile 兜底全部失效，
  症状极像样式加载失败/调度器损坏。2026-08-30 RECON 验证时为此空转了近半小时：
  「地图坏了」其实是「页签被隐藏」。以后浏览器验证前先查 `document.hidden`，
  面板不可见时一切渲染结论无效。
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
