# GGIP — 全球地理信息情报平台

**Global Geospatial Intelligence Platform**

基于全球开放数据源的地理空间态势感知与可视化平台。以近黑色军工级界面呈现实时航空、海事、交通、气象海洋、能源基础设施、太空、开源情报（OSINT）、网络情报（RECON）与广播电视等多域信息，全部叠加于统一的 2D/3D 地球底图之上。

---

## 概述

GGIP 是一个自托管的 Web 应用，聚合数十个公开数据源，在一张可交互的全球地图（支持球面投影，类 Google Earth 操作）上实时呈现多域态势。后端以 FastAPI 提供带缓存的数据代理与空间查询，前端以 MapLibre GL JS 5（含原生自定义 WebGL 图层）渲染 100+ 动态图层，并提供与之互斥的 **Cesium 三维工作区（原型）**（见下文）。界面为纯中文、军工/情报系统风格，无第三方账号即可运行核心功能（部分高级图层需免费 API 密钥）。

- 前端：`http://localhost:5173`
- 后端 API 与文档：`http://localhost:8000/docs`

---

## 功能特性

**登录页**
- 无登录功能的态势简报式首页；「数据源与覆盖」子页面按领域分类列出本项目实际接入的
  全部公开数据源及其覆盖范围/授权要求/已知限制（内容与本文档「数据源」一节保持一致，
  不重复编写），品牌标沿用项目现有官方图标（`public/ggip-favicon.svg`）

**底图与地图交互**
- 列表显示实际产品名称、提供方与来源链接；有 MapTiler 密钥时矢量项对应 MapTiler Streets / Voyager，无密钥时对应 CARTO。Esri World Imagery 始终可选。
- **全球高清卫星 · EOX + Esri（MapLibre）**：远景采用 Sentinel-2 cloudless 2024 无云合成，6～9 级渐入 Esri World Imagery，9 级起近景完整显示 Esri；真实清晰度和拍摄日期随地区变化。EOX 2024 为 CC BY-NC-SA 4.0，来源与许可随底图署名显示。
- MapLibre 与 Cesium 的 Esri 卫星请求均让缺失瓦片返回 404，而非灰色占位图片；两种引擎自动加载有效父级瓦片，继续放大时显示已有影像，不伪造更高分辨率细节。
- 多底图切换：CARTO 暗色 / Positron、ESRI 卫星影像、ESRI 地形、OSM 标准，
  以及两个免密钥高质量卫星源——**Sentinel-2 无云合成**（EOX，~10m 分辨率，非商用）与
  **NASA GIBS 近实时真彩**（含真实云层，逐日更新）；有 MapTiler 密钥时另有 HD 卫星/地形
  （支持配置多个密钥逗号分隔轮询，单个失效/额度耗尽自动切换下一个或降级为免费底图）；
  **Bing Maps 卫星影像**（Microsoft，需免费密钥，后端代理转换 quadkey 瓦片地址）
- **历史卫星影像**（Esri Wayback，约 195+ 历史发布批次，可逐格标注真实拍摄日期）
- 2D 平面与 3D 球面（globe）投影；类 Google Earth 导航（右键拖动缩放、按住中键旋转/俯仰）
- **一键「谷歌地球模式」**：三维地球 + 卫星影像 + 三维地形 + 大气辉光/星空/晨昏线组合；
  大气辉光、星空（银河带走向/色温/闪烁）与晨昏暮光带在「外观 → 三维视效」均有独立开关
- **Cesium 三维工作区（原型，实验性，仍很粗糙，不建议用于正式场景）**：目前只是验证"二维 + 三维双引擎"路线可行的毛坯，
  **未达到日常可用的完成度**。已知的突出问题：交互手感仍明显不如谷歌地球（用户反馈"手感糟糕"，具体动作待定位）；航空器图标是始终正对镜头的
  广告牌，倾斜视角下像"贴在镜头前"，真实三维模型/平放图标方案未做；高程基准与地形的修复（见下）尚未经用户在真实场景验收；底图放大先糊后清。
  侧栏「视图模式」→「三维 Cesium（原型）」进入，与 MapLibre 工作区**互斥**（同一时刻只挂一个引擎，
  刷新后回到 MapLibre；顶部「返回二维」切回，视角双向交接，倾斜/方位一并带走）。CesiumJS 固定 1.146.0，不使用 Cesium ion。
  已接入：底图（Esri 深/浅灰、街道、卫星与 OSM；CARTO 栅格瓦片现仅返回占位图，故三维里用 Esri 近似）、**三维地形**（Terrarium 高程经纬度瓦片，
  源数据 Mapterhorn z12，覆盖两极）、**PLATEAU / OSM2World 3D Tiles**、**航空器**（真实高度 + 竖直线，点击沿用右侧详情）、**在轨航天器**（SGP4 推算 + 选中轨迹）。
  高度统一为椭球高：地形与飞机的海拔加 EGM96 大地水准面起伏（东京约 +37 m），否则建筑会悬空。星空对标 NASA Eyes on the Solar System，**不用任何星空图片**：
  真实 HYG 星表（约 10 万颗，其中不暗于 7.5 等的 2.6 万颗按星等/色指数画成锐利的点，银河弥散光由星表密度算出，没有暗尘带）；
  远景**云层**（EUMETSAT 卫星数据的全球云图，每 3 小时更新，缩小到全球视角才显示、放大渐隐，对标谷歌地球）与**太阳天体**各有开关。
  太阳位置默认随现实时间移动；场景使用系统时钟，前台静止视角约每 30 秒刷新一次天体位置，从后台恢复时直接同步当前时间。
  太阳采用紧凑的亮白圆盘与轻微光晕，关闭额外泛光，减少偏黄绿光团和夸张星芒。
  Cesium 与 MapLibre 底图分别保存；首次进入三维时初始化三维选择，之后三维切换底图不会覆盖二维底图。
  交互与二维 MapLibre「三维地球模式」对齐：滚轮缩放按谷歌地球实测（每格 ×0.8、约 145 ms 趋近、光标下地点不动、视角不歪）、
  **双击放大一级 / Shift+双击缩小**、键盘（方向键平移，Shift+方向键旋转/调俯仰，+/- 缩放）、**右键点击弹出同一个右键菜单**
  （三维里隐藏地图图层依赖的图钉/附近要素/雨滴流向）、右键拖动缩放、中键倾斜。三维内有独立的「三维图层与底图」面板，**其余图层仅在二维可用**。
  已知限制：栅格底图放大时会先糊后清（谷歌地球用矢量，不糊）；气压高度未按当地气压修正；两极影像为 Natural Earth II / 纯色垫底，与底图有接缝；
  中键倾斜与 Shift+左键环视未经自动化验证，惯性未与谷歌地球校准；二维分析工具（测量/框选统计/推演等）不在三维内。三维性能未做系统对照，不宣称优于二维。
- 真实太阳位置晨昏线（夜半球变暗，含晨昏蒙影带）、**太阳直射点**（此刻太阳位于天顶的位置，含未来 24 小时日下点
  轨迹，点击查看赤纬与距回归线距离；客户端天文计算，精度约 0.1°，每 30 秒更新）、经纬网 / UTM / MGRS 军用格网
- **雨滴流向**（图层「地形」组）：地图上右键任意陆地位置 →「雨滴流向何处」，一滴雨沿 DEM 最陡下降方向（D8，洼地按最低鞍点穿越）
  一路流到海或内陆盆地；碰到 OSM 河道（≤80 m）就吸附上去、沿河道下游一路走（参考 USGS River Runner 的「下坡入河网再顺网下行」思路），
  平原河网里不再被 DEM 甩到岸上，入海用 5 km 内 OSM 海岸线核实。演算带**进度条**（取高程 → 追踪流路 → 河流湖库 → 行政区，追踪时地图上实时生长流路），完成后弹出
  **分析浮窗**：流程/落差/平均与最陡坡度/曲折度、沿程高程剖面（悬停联动地图）、**流经水体**（OSM 命名河流/溪/运河与
  湖/水库/池塘，含流程区间与汇流顺序）、经过行政区（Nominatim）、坡度分级与海拔带占比、**水文特征**（沿途 GloFAS 河流流量/近 3 天均值/预报峰值，入海口海表温度；河流水温无开放全球数据，不提供），可一键存为标绘路径。
  DEM 默认 AWS Terrarium（约 30 m）；落点有 Mapterhorn 高精度覆盖（探测 z13 瓦片，日本/欧洲/美国部分地区）时用它（512 px，约 10 m 或更细），走出覆盖范围自动退回 AWS 并注明，中国境内两者同为约 30 m 无提升，不含城区管网/水渠/大坝，仅作示意；水体按就近命名要素推断，大型湖泊(多边形关系)未纳入
- **分层设色地形**（图层「地形」组）：按海拔着色的色带（经典地形 / 灰度 / 高对比三套配色，可选给海底上色，
  透明度可调），MapLibre 原生 `color-relief` + 高程源：默认 AWS Terrain Tiles，视野内有 **Mapterhorn** 高精度覆盖（日本/欧洲/美国部分地区，缩放 ≥ 11）时自动换用，面板可切「仅 AWS」。与地表覆盖 / 10 m 地表覆盖 / NDVI / 卫星真彩 /
  静止卫星云图**互斥**（整幅着色互相遮盖，开一个自动关另一批；恢复保存的图层状态时同样生效），与地形阴影 / 三维地形 /
  等高线互补可同开
- **顶栏关注城市（MapLibre）**：可选 52 个国内外城市，最多关注 8 个；显示当地实时时钟与最新天气，点击定位、悬停下滑查看详细天气。卡片采用对应城市的真实地标照片与深色渐变，统一等比例铺满、不平移留黑边；照片仅在展开时加载，[作者、来源与许可清单](frontend/public/media/cities/PHOTO-CREDITS.md)随项目保留。支持搜索、取消关注和隐藏，选择保存在本机。时钟每秒更新并处理夏令时，天气每 5 分钟刷新，后台暂停天气轮询，不改变地图图层设置。
- **位置检查器在线照片（MapLibre）**：点击地图后可展开与 OsmAnd 同源的 Wikipedia/Wikimedia Commons 照片，按 2/5/20 km 的附近范围或关联地点浏览，默认最多显示 60 张；支持缩略图/左右键切图、图片缩放与拖动、原图下载、作者/许可来源信息，以及可独立拖动和调整大小的图库浮窗。关闭右侧栏或点击其他位置后，图库仍保留原地点。照片可能是历史影像或示意图，不代表当前现场；原图代理上限 32 MB，更大的图片可从来源页获取。
- **时区功能**：点击任意点位查看当地实时时间卡片；时区区划图层（按 UTC 偏移着色）；
  日期变更线
- **行政区划参考图层**（默认关闭）：国家边界 / 省州界（Natural Earth）；南海争议声索线
  （中立参考·经典九段线，标注声索方而非官方边界认定，暂缺 2023 年新增台湾以东段）；
  天地图官方边界注记（国家基础地理信息中心现行口径，非中立参考，需服务端配置密钥）；
  海上边界（专属经济区 EEZ 边界线，Marine Regions/VLIZ，CC BY 4.0，免密钥）
- **Cesium 交互反馈**：悬停地球显示抓手，拖动显示握紧抓手；中键按住时显示地表旋转支点圆环，松开消失。右上角提供放大、缩小、朝北与俯视；图层面板可滚动并按组折叠。滚轮、键盘和导航按钮共用可取消动画，鼠标按下立即接管，反向滚动不再先消耗旧方向余量；近地缩放采用本次操作开始时的可见地表高度作为稳定参考。
- **服务状态与拓扑**：状态菜单新增 54 项公共信源探测与 18 类鉴权信源登记，覆盖 GeoNames、在线照片、地形、云图、航海/铁路/电网、交通摄像头、能源和影像检索等现有功能；未配置/停用/尚未接收的数据源以灰色状态显示，不混入中断统计。本地 ADS-B/AIS 状态只读取既有快照。完整拓扑支持双向悬停与键盘聚焦：高亮关联信源、消费方及全部连线，弱化无关项。正常公共新增探测缓存 5 分钟、正常鉴权探测缓存 10 分钟以控制配额。见 [信源状态说明](docs/status-source-coverage-2026-10-13.md)。
- **Cesium 现实昼夜**：默认按系统当前时间计算太阳光照、晨昏边界与昼夜区域，静止视角每 30 秒更新；默认仅夜侧显示 NASA Black Marble（2016 历史合成影像，不代表实时灯光）。可独立关闭夜侧夜光或现实昼夜；非现实模式保留原有相机左上方展示光照与大气暗边，并提供「边缘阴影」开关。设置独立持久化，不改变 MapLibre 底图或图层。云图通过同源代理加载（失败回退源站），固定源代理缓存 2 小时，前端每 3 小时刷新；失败每分钟重试，面板显示加载状态。显隐更新提前到绘制指令生成前，避免按需渲染漏掉首帧；云材质不再重复叠加 Phong 光照。
- **Cesium 三维卫星底图**：远中景为 EOX「Sentinel-2 cloudless 2024」10 m 无云镶嵌（色调统一），相机高度从 400 km 降至 150 km 时逐渐叠入 Esri World Imagery（城区更锐利），远景不加载这层近景影像；EOX 2024 的许可为 CC BY-NC-SA 4.0，见 [官方说明](https://eox.at/2025/03/sentinel-2-cloudless-2024/)。
- **Cesium 三维可用图层**（仍是毛坯，仅部分图层接入）：航空器、船舶（AIS）、在轨航天器、地形与建筑、地震/火山/航空事故/海难/港口/机场点要素、国界线（贴地）、海上边界、活动火点/夜光/海冰影像、云层与太阳天体；点要素不做深度测试并按地平线剔除，避免被地形嵌入
- **航空 / 海事页**（侧栏原"航班""船舶"页更名并扩充）：航空页含实时航班、本地 SDR 接收机、全球通行量（OpenSky 汇总，覆盖不均）、机场浏览与检索（OurAirports：打开即列出全球前 50 座「热门」机场，可按类型/国家/定期航班/IATA 多维筛选并继续加载）、**航空气象**（各站实测飞行类别与在效 SIGMET 危险区，带落图开关）、航空事故检索；
  海事页含实时船舶、全球概览、海运要冲通行量与港口检索（PortWatch/IMF）、海难检索。事故记录来自 Wikidata 知名事故，非官方数据库，不代表全部事故；地图上有对应的
  "航空事故记录""海难记录"图层（默认关闭）
- **本地 SDR ADS-B / AIS 接收机**：在「航空 → 本地 SDR」「海事 → 本地 AIS」快捷添加局域网接收端，支持连接测试、刷新间隔、启停、来源状态与目标定位；Cesium 内也有复用现有浮窗的连接设置。读取 readsb/dump1090 `aircraft.json` 或 AIS `ships.json`，提供 Windows SBS/TCP、NMEA/UDP 桥接脚本与无硬件 DEMO。两个本地图层默认关闭，按 ICAO/MMSI 与公共数据去重，过期/断线目标移除；硬件接收尚未实测。见 [接收端部署与接口文档](docs/local-receivers.md)。
- **地图右键菜单**：任意地表点右键弹出——添加图钉（本机持久化标注，可删除）、查询该点
  气象、查询附近要素（固定半径统计当前渲染要素）、查看并复制经纬度（十进制度 / 度分秒 /
  MGRS / UTM 四种格式）、**搜索该位置**（悬停展开谷歌/必应/百度搜索该坐标）、
  **在其他地图中打开**（悬停展开谷歌地图/腾讯地图/百度地图；腾讯用 GCJ-02、百度用
  BD-09，已做坐标纠偏，不会像直接传 WGS84 那样偏移几十到几百米）；左键点击空白处则
  打开**位置检查器**（坐标、当地时间、查看气象、该地区广播电视）
- 精细专业比例尺、图例条、测量工具（距离 / 面积 / 人群密度估算 / 路线规划（驾车·步行·
  骑行） / 地形剖面）、空间范围查询（矩形/圆形/多边形）、密度/覆盖等分析工具
- **战术标绘**（工具栏最上方一颗按钮）：军标（APP-6 / MIL-STD-2525D，milsymbol 渲染，我方/敌方/中立/未知 ×
  17 种兵种/机种/舰艇，规模连到师）、带箭头/虚线路径、多边形选区（填充可调）、文字标注；选中后可改标签/
  备注/颜色，军标与文字可拖动，路径和选区的顶点可拖动移动、拖中点插入、双击删除；要素显隐/删除、本机持久化、
  GeoJSON 导入导出；测距/测面积/人群估算/路线规划/地形剖面的结果可在读数条上「存为标绘」一键保存
- **高分辨率影像拼接导出**：矩形拖拽或多边形点选（单击加顶点、双击完成）两种框选方式，
  按所选信源（Esri 卫星影像 / Esri 历史影像 Wayback / Bing 卫星影像 / Sentinel-2 无云
  合成 / 日本 GSI 航空写真）在其最大缩放级别下抓取覆盖选区的全部瓦片，纯前端拼接；
  多边形选区按形状裁切（PNG 透明、JPEG 填充背景色），矩形选区按框选范围精确裁切；
  单文件安全尺寸上限 8192×8192 像素，超过时自动按瓦片网格拆分为多块并打包成 ZIP
  下载（内部分块严丝合缝、只有四条外边缘按精确选区裁切，附带缩略预览图与一个可
  直接用浏览器打开、无缝拼接查看完整大图的静态 HTML 查看器），不再是"选区越大越
  导不出来"，也不会让用户拿到一堆散图无从下手；导出前给出瓦片数/输出像素/体积
  估算与分块数提示，仅瓦片总数过大（超 5 万片）时才拦截
- **区域数据导出**：与高分影像拼接同款矩形拖拽/多边形点选，导出该区域的专业 GIS
  文件——① 高程数据：Open-Meteo（SRTM 基础约 90m 分辨率）批量高程网格，导出为
  ESRI ASCII Grid（.asc），多边形选区按形状裁切（形状外网格点写为 NODATA）；
  ② 路网、③ 行政区划：均基于 OpenStreetMap（Overpass API，复用既有受限查询通道），
  导出为 GeoJSON + KML 双格式，标注要素数与文件大小；三类导出互不阻塞、可分别
  触发；选区跨度超过 3° 时拦截并提示缩小范围
- **AI Agent 接入（MCP）**：独立的 MCP 服务器进程（`mcp_server/`，stdio 传输），把平台
  数据能力暴露给外部 AI Agent 做跨域态势研判。刻意**不做"一个端点一个工具"的全量映射**
  （150 个工具会占满 Agent 上下文并显著劣化其工具选择准确率），而是收敛成少量语义工具 +
  动态能力目录：Agent 先调 `ggip_capabilities` 拿到 107 个图层的精简清单，再用
  `ggip_describe_layer` 按需读取单图层完整参数与已知限制，最后用 6 个取数工具
  （要素/冲突/灾害/气象/动目标/地名）按 `layer_id` 取数。共 **19 个工具**，`tools/list`
  序列化仅约 16 KB。除取数外还有：地形/路径/受限 OSM 查询、历史轨迹与回放、七类推演、
  跨域态势快照 `ggip_region_snapshot`（一次调用并发扇出多个数据域，**逐域披露
  ok/partial/failed/skipped 与原因**——"取数失败"绝不能被读成"该区域没有此类事件"）、
  危险源与暴露要素的几何邻近扫描 `ggip_risk_scan`、区域数据导出，以及**反向控制**
  `ggip_focus_map`：Agent 把研判结论推回平台地图（飞至区域、叠加标注），标注在
  「智能体」面板与地图上明确标记为"Agent 生成 · 非平台实测"。后端本身无鉴权，故令牌闸门、
  按令牌隔离的调用与外部信源配额、工具组授权（未授权的工具**根本不出现在 tools/list**）
  全部落在 MCP 层；所有返回走统一信封，如实披露数据来源、时效、截断与降级，并把
  含外部自由文本的信源标记为 `untrusted_external`
- **选区区域画像**：框选任意范围，统计当前渲染要素的类型多样性、空间离散度、四象限
  分布与跨信源邻近关系
- 地名搜索与逆地理编码（Nominatim 代理）
- 右键外部服务菜单：支持 Google / Bing / 百度 / Yandex / DuckDuckGo 搜索，以及 Google 地图、腾讯地图、百度地图、Apple 地图、Google Earth、OpenStreetMap 和 Yandex 地图定位；文字左侧使用对应服务原始图标，腾讯与百度跳转保留坐标转换，图标来源记录于 `frontend/public/media/services/`。
- **历史轨迹回放**：底部时间轴，回放航班（约 45 分钟滚动窗口）与船舶（约 1 小时）的
  历史位置——服务端内存录制，无需数据库；播放/暂停、1×/2×/8× 倍速、拖拽游标；
  两个信源各自的可回放范围取并集，回放期间实时轮询自动让位，退出后立即恢复

**航空**
- 实时航班（ADS-B / OpenSky），点击查看机型、航向、高度、速度；
  机型详情增强（adsbdb：照片 / 机型全称 / 注册运营方）
- **实测航空气象**（NOAA/NWS AWC，免密钥）：机场详情新增「航空气象（实测）」块——飞行类别
  （VFR/MVFR/IFR/LIFR）徽章、METAR 原始报文、温度/露点、风向风速、能见度、云层、海平面气压，
  并明确给出**观测时刻**（显示的是该站观测时间，不是请求时刻）与 TAF 原文；上游未给出类别的站
  只写「上游未给出飞行类别」，**不按能见度/云底自行推算**；该站不在报站清单与上游取数失败是
  两种不同提示，都不显示成「天气良好」。两个默认关闭的图层：**机场实测飞行类别**（全球约 5,200
  个 METAR 报站按类别着色，后端每 10 分钟拉一次 261 KB 全量快照，因此**任意缩放级别都完整**，
  未给类别的站不绘制）与**全球 SIGMET 危险区**（在效危险区多边形，按火山灰/雷暴/颠簸/积冰/
  热带气旋着色，上游未显式闭合的环由服务端补闭合点而非丢弃；原始签发权属报文中的各 FIR
  气象当局，AWC 只是聚合方）。**航空页「气象」子页**与分析面板「全球航空气象（实测）」是同一个组件
  的两处入口（面板内不再重复区块标题），都给出类别分布、未给类别计数、危险区类型分布与 IFR/LIFR
  机场清单（可点击定位；支持按报站代码或类别筛选，并**同时给出能见度与云底**——飞行类别由两者任一触发，只显示能见度时「IFR 且能见度 15 英里」看着像 bug，实测 241 座里 159 座其实是云底触发），并各带两个「在地图上显示…」开关，读数与图层开关互不依赖；
  **SIGMET 取数失败时计数显示为「—」并说明不是 0**，不显示成「当前没有危险区」
- **欧洲官方运行量**（EUROCONTROL AIU，公开 CSV、免密钥）：航空页「通行量」标签内给出欧洲约 377 座
  机场的**每日**航班量（起飞/到达/合计），可选年份（2016 年起）与日期闭区间，含日度趋势迷你图与
  机场排行。**IFR 口径只有部分机场提供**（2026 年 95/377 座），且 IFR 与总量**不是同一计量口径、
  不构成子集关系**（实测 13.9% 的行 IFR 反而大于总量）——界面把两句口径说明原样展示，
  **不做占比/差额计算**。按 EUROCONTROL 发布周期更新，非实时；可在「本地数据」面板按年下载以加速
- 机场到/离港航班列表（OpenSky OAuth2，需免费注册 client_credentials）
- 军机图层、机场与空域图层、航路网络与航线
- 服务端航迹录制（track recorder），支持轨迹查看
- ATC 空管板块：LiveATC 实时音频频道（并发探测机场 mount）+ VATSIM 在线管制席位（呼号/频率/ATIS 文本，可检索、点击试听）

**海事**
- 船舶 AIS 实时位置（AISStream，需密钥）
- 港口、航道咽喉要道（chokepoints）、海运航线、海图航标（seamarks）
- **UN/LOCODE 全球贸易地点代码检索**（UNECE，免密钥）：约 11.6 万条，含港口/机场/公路铁路场站/
  内陆枢纽/边境口岸/邮局/管道（8 位功能码）、坐标与 IATA 码，可按代码/名称/IATA 检索并按功能
  与国家筛选，带坐标的条目可一键定位。**约 8 成条目带坐标、机场类仅约三分之一带坐标**，
  界面如实标出「无坐标」且不提供定位（不猜坐标）；本表约 13 MB，可在「本地数据」面板下载

**交通实时**
- 全球港口在港船舶与中断事件（PortWatch/IMF）、咽喉要道日度通行
- 荷兰全国列车/地铁/有轨电车/公交实时位置（OVapi GTFS-RT，内置最小 protobuf 解码器）
- 芬兰铁路实时列车位置 + 公路 TMS 交通传感器（Digitraffic/Fintraffic）
- 全球共享单车网络与站点实时可用车位（CityBikes）
- **道路拥堵流量**（TomTom 矢量瓦片，需密钥）：按路段拥堵比着色，红→黄→绿
- **交通事故/施工/封路**（TomTom，需密钥，分析面板视口检索）：事件类型与延误等级中文标注，
  未配置密钥时明确提示"未配置"而非静默显示为"该区域无事故"
- **红绿灯位置**（OSM `highway=traffic_signals`，免密钥，z14+ 显示）：仅标注位置，
  界面明确声明非实时相位状态——全球范围内没有任何公开信源提供红绿灯实时配时数据
- **全球公交/地铁网络**（Transitland 聚合 GTFS，需密钥，分析面板检索）：按视口检索附近
  信源 → 选中后加载该城市静态路网（按 GTFS 线路类型着色）与站点，若信源发布了实时数据
  则同时叠加实时车辆位置（60 秒刷新）；覆盖范围取决于当地是否发布 GTFS 公开数据，
  不保证任意城市可查；每条线路仅展示一条代表性线形，不逐一区分交路变体
- **立体路网**：基于 deck.gl `MapboxOverlay` 与 MapLibre 原生图层交错叠加（interleaved），
  按 OSM 道路标签换算桥梁/隧道高度，呈现真实起伏的三维道路；缩放 ≥16 时可在图层设置里开关**车道线**
  （按 OSM `lanes` 总宽均分的虚线分隔与双向中线，缺标签时按道路等级估算，属示意而非实测标线）与
  **人行横道**（OSM `highway=crossing` 节点/`footway=crossing` 线，仅显示已标注路口）。路网各层不参与深度测试，
  按高度由低到高依次绘制，避免倾斜视角下与底图深度缓冲冲突而闪烁；Overpass 请求内置三镜像容错
- **船舶会遇预警**：基于实时 AIS 航向/航速推算最近会遇点（CPA/TCPA），临近阈值告警
- 分析面板「交通实时」统计：港口通行排行（可点击定位）、公交运营方分布、列车速度分布

**气象与海洋**
- 气象覆盖瓦片（云/降水/温度/气压，OpenWeatherMap）
- 风场粒子动画、海流粒子动画、波浪粒子动画：三者共用一套粒子引擎——固定 1/60 秒步长（流速、彗尾长度不再随显示器刷新率变化）、
  全页单 rAF 调度（地图在动时满帧、静止降到约 30 Hz）、按每帧耗时自适应粒子数；颜色/线宽/透明度随流速变化，色阶是固定物理量程（风 0–90 km/h、
  海流 0–2 m/s、浪高 0–5 m），图例与粒子同一套。**海流/海浪不会窜到陆地**（`/weather/land-mask`，Natural Earth 国家面栅格化的 0.25° 陆地位图，
  陆地占比 34.5 % 对真实约 29 %，海岸像素算作陆地，偏保守）。流场网格仍是后端固定 12×12 点，所以"够细"（对标 windy / earth.nullschool）需要换 GFS/HYCOM 数据源 + WebGL 粒子，尚未做
- 天气预警、气象图（Meteogram）、热力图
- **静止卫星云图**（图层「静止卫星云图」）：GOES-East / GOES-West / Himawari-9（葵花）的真彩色（GOES）、可见光、干净红外、
  空气质量合成（Air Mass）产品，最近 1/3/6 小时每 10 分钟一帧，可播放/暂停/逐帧/调速，未加载完的帧播放时等待而不跳空白；暂停时只加载当前帧及前后各一帧（点播放才预加载全部，少发请求、省带宽与内存）；
  数据取自 NASA GIBS（网络墨卡托 WMTS，免密钥，相对拍摄约 1 小时延迟，非实时；GIBS 无 Sandwich、水汽、Meteosat）
- 海冰范围（NASA GIBS）、潮汐站与实时潮位（NOAA CO-OPS）、气旋/台风路径（ArcGIS Active Hurricanes 主源，GDACS 回退）；
  **热带气旋详情面板**：所在海域与编号、首次观测/已持续、中心气压、24 小时强度变化（≥55 km/h 标「快速增强」）、
  移动方向与速度（由最近两个观测点推算，非官方值）、已观测/预报峰值、逐时效预报路径表、累计路径长度；上游未声明发布机构
  与风速平均时段，缺失字段如实显示「上游未提供」
- **右栏位置详情**（点击地图任意点）：气象增量（露点/UV/能见度/CAPE/日出日落等）、
  河流与洪水（GloFAS 流量序列 + 涨水提示）、分层地质柱（Macrostrat，按地质年代堆叠）、
  光污染等级（Black Marble 估算）与天文信息（月相/晨昏蒙影/观星指数）
- **48 小时气象图**：温度/体感、降水量与降水概率（各自独立刻度，不共用一段高度）、
  风速/阵风/风向、湿度、云量、气压六张子图共用一条悬停十字线，一次读出该小时全部数值；
  小时轴取自 Open-Meteo `timezone=auto` 返回的该经纬度真实本地时刻，不再把 UTC 小时误标成当地时间
- **历史气象参考**：同一位置逐年同日对比（最高温/最低温/降水/湿度/风速），默认今年 + 最近 15 年
  基线均值带，可自由添加更早年份叠加对比，标注"今天在 N 年记录中排第几高/百分位/相对基线偏差"；
  数据源 Open-Meteo Archive API（历史）+ Forecast API（当年实测续 16 天预报，图上标出预报起点）
- **模式探空预报（Skew-T log-P）**：地面 + 19 个标准等压面（1000→30 hPa）的温度/露点剖面曲线 +
  干绝热线网格（泊松方程直接求解，自动按可视范围收窄间距避免图顶挤成一团）+ 从地面抬升的
  干绝热参考线（高亮）+ 每层风羽（短划=5kt 长划=10kt 三角旗=50kt），悬停任意高度同时读出
  气压/海拔/温度/露点/风速风向（相邻两层间线性插值，读数与曲线折线段完全对应）；数据源
  Open-Meteo Forecast API 的 `current`(地面实况) + `hourly` 逐等压面场；不画湿绝热线、
  不算 LCL/CCL/CAPE 等衍生参数（需要完整气块抬升轨迹与环境曲线求交点，算错比不算更糟，
  留给后续版本）
- 「48 小时气象图」「模式探空预报」「历史气象参考」均支持**浮窗放大**（可拖动/可调整大小，
  Esc 或点击关闭；图表随浮窗竖向拉伸真正撑满而非留白），浮窗标注采样地点/经纬度/数据时间
- **「气候」侧栏面板**（原「气象」标签）：
  - 概览：温室气体（CO₂/CH₄/N₂O）、全球气温距平、ERA5 全球日均气温、OISST 海表温度、
    北极海冰、海洋热含量、全球碳排放共 9 张指标卡（含迷你趋势线与较 10 年前变化），
    海平面上升因暂无可靠公开数据源标注"暂无"而非编造数值
  - 趋势：逐年同日叠加图（默认今年 + 历史基线均值带，可勾选任意年份对比）、
    分国排放排名（总量/人均切换）
  - 大气：40 城 PM2.5/US AQI 排名，可在地图上显示为气泡图层（`osint-airquality`），
    另有卫星/气象图层快捷开关
  - 台风：现役台风列表 + **历史台风检索**（NOAA IBTrACS 1980 年至今约 4800 个风暴，
    按名称/年份/海盆/强度检索，选中后在地图上按强度分段着色显示完整路径）
- **「本地数据」侧栏标签**：按分组列出可下载数据集——**台风**（历史台风库等大体量数据集）、
  **气候**（各指标序列）、**基础数据**（国界/一级行政区、全球空域、国家元数据、时区区划、
  OSM 区域提取、**UN/LOCODE 代码表**、**AWC 全球气象站参考表**、**EUROCONTROL 逐年机场运行量**、
  **OWID 全球能源数据集**、**WRI 全球电厂清单**、**UCDP 武装冲突事件库**
  这些各面板反复向上游要的数据，下载后服务端优先读本地副本，省掉后端重启或缓存过期后的重下）、**区域数据**（按选区生成，见下）、**在线底图**（需密钥的 MapTiler 底图，
  只显示密钥配置状态与入口，**不提供下载**——瓦片按需逐块取，不存在整份下载）。
  每条显示体量/记录数/生成时间与更新检查（对比上游 ETag；拿不到上游版本时返回 null 并
  写明原因，**绝不显示成「已是最新」**），支持删除
- **按区域下载**（「本地数据」面板顶部）：用**地名搜索**（Nominatim，自动取该地 bbox）或
  **地图框选**（矩形/多边形，复用「区域数据导出」的选区）确定范围，把该区域的
  **行政区划边界 / 路网**（Overpass，GeoJSON）或**高程网格**（Open-Meteo，ESRI ASCII Grid，
  多边形选区按形状裁切、形状外写 NODATA）取到本地，落在「区域数据」分组统一管理。
  选区跨度上限 3°（与 Overpass / 高程接口一致），超限直接拦住并说明原因
  **路网按选区大小分级分块**：≤0.3° 取全部道路，≤1° 取机动车道路（去掉步行道/小径/服务路），更大只取主干道路；
  每块按 Overpass 8 MB 响应上限自动四分、失败重试、跨块按 way id 去重，降级/分块失败/总量截断都写进数据集的
  「注意」提示，不假装完整（原先一次查询，城市级选区必报「响应过大」，且默认只留前 8000 条）
- **本地基础数据原样服务**：国界/一级行政区/空域有本地副本时，接口直接返回文件字节并带 ETag/Cache-Control（304），
  不再每次读盘解析再编码（国界约 400 ms → 约 4 ms）；文件损坏自动回退上游；时区区划按「文件版本 + 当前小时」缓存
- 顶栏场景预设新增「气候」「监控」两项，「气象」「航海」「灾害」「能源」预设补充了新图层；
  图例新增监控画面、FIRMS 火点、海浪、海流、输电网电压、电厂燃料、实时电力等此前缺失的图例项

**能源与基础设施**
- 电网：输电线、变电站、发电厂（火/风/光），油气管线（OpenInfraMap 瓦片）
- 3D 建筑物（fill-extrusion，OSM/Overpass 视口拉取）
- 铁路、供水、电信、战略设施（海缆、数据中心、核设施、离岸平台、油气）

**开源情报（OSINT）图层**
- 火点、地震、火山、空气质量、人口、土地覆盖（含 NDVI 与 Sentinel-2 10m 农作物分类）
- GDELT 事件、冲突区与战线、雷达、网络威胁、断电、Telegram 信源
- **监控画面**（独立侧栏面板）：多国交通局静态快照聚合（约 14 个信源，含港澳/加州/
  澳洲新南威尔士/安大略 511/不列颠哥伦比亚 DriveBC/卡尔加里等）+
  人工核实的直播摄像头（YouTube 官方 iframe 嵌入播放），可筛选/检索/点击弹窗查看；
  **窗口化查看器**（地图弹窗与侧栏面板两处入口，复用项目浮窗外壳，可拖动/缩放；
  画面按比例自适配——`object-fit: contain`，窗口缩放时跟随且**不裁剪画面**，
  小尺寸来源也能放大铺满可用区域）支持
  **下载**与**历史影像**——图片一律经服务端代理取回（跨域直链加 `download` 会被浏览器
  忽略，且多数快照 CDN 不发 CORS 头），代理顺带承担「查看即留档」：每看一次就为该相机
  留存一帧，历史由此累积（取图返回后历史列表即时刷新，刚留档那帧立刻可见）。历史分两类并
  **在界面上如实分开标注**：本平台存档（用户实际查看/下载时留存）与上游原生历史——实测
  14 个源中**只有新加坡 LTA** 支持按时刻回溯（可回溯 ≥1 年），其余源的原图会被上游原地
  覆盖，界面明确说明“上游不提供历史”而不伪造时间轴。归档保留策略：每相机 200 帧 /
  30 天 / 全局 2 GB，先到先淘汰
- OONI 网络干预测量（国家级异常聚合，24h/7d/30d + ASN/趋势下钻）
- OSM 社区灾害范围（damage:* 标注，非官方边界口径），搜索命中灾害标注自动展开范围图层
- **Mapillary 街景覆盖**（需密钥，图层面板勾选）：众包街景影像，矢量瓦片按聚合点/
  拍摄序列/单张影像三级分层（z0-6/z6+/z14+，仿 Google Earth 低缩放合并显示、放大后
  细分为逐张点位，可在「外观」设置中关闭该细分显示，改为全程只显示精确点位）；
  点击覆盖点打开悬浮查看器——可自由拖动位置/拖角改变大小，也可一键切换为应用内
  全屏；查看器内转向时地图上同步显示方向锥形指示器+当前位置高亮圆点，右下角可
  选显示当前位置小地图，支持一键下载当前街景图片；可展开影像详情（拍摄者/拍摄
  时间/分辨率），并列出同一地点的历史拍摄日期供切换查看（按坐标邻近+同批次聚合
  还原，非官方直出接口）；CC BY-SA 4.0，查看器保留官方署名控件
- **三维建筑与模型**（三个免密钥信源，图层面板勾选，deck.gl 叠加于 MapLibre 同一
  WebGL 上下文）：
  - **PLATEAU 日本三维建筑**（国土交通省 Project PLATEAU）：3D Tiles，覆盖 45 都道府县
    /306 市町村；默认加载官方全国聚合数据集（LOD1 带纹理·最新年份），由 deck.gl 按
    视锥剔除只下载视野内瓦片。**仅日本**，LOD1 为无纹理体量而非实景
  - **OSM2World 三维瓦片**：由 OSM 数据生成的 glTF 三维瓦片。**覆盖范围仅中欧**
    （实测约 5.6–16.9°E, 45.1–55.8°N），不是全球
  - **3DMR 三维模型**（3dmr.eu，FOSSGIS 运营的 OSM 社区众包模型库）：按视野检索模型
    点位，**点击某个点位才下载该模型**（单个 glb 实测可达 10MB，故不做批量预载），
    加载期间有明确进度提示，并展示拍摄者/日期/许可证等元数据
- **灾害影像对照**（分析面板）：Sentinel-2 逐场景目录检索（按真实采集时刻与云量，非年度
  无云合成或历史发布批次），可分别选取灾前/灾后场景在地图上对照
- **CBERS-4A/WPM 逐场景目录**（分析面板）：中巴地球资源卫星，INPE Brazil Data Cube STAC，
  2m 分辨率，覆盖南美洲（非全球），免密钥；该 collection 无云量估计，如实展示为"—"
- **Vantor Open Data 灾害事件影像**（分析面板）：原 Maxar Open Data（2025 更名），策展式
  灾害事件目录（非任意范围检索），0.3~0.8m 分辨率，CC BY-NC 4.0 非商业授权；先列出与
  当前视口相交的已知灾害事件，选中后下钻显示该事件逐次采集的足迹与官方 STAC 链接
  （不含像素级预览，本项目未接 COG 瓦片渲染服务）
- **通视视域分析**：任意点位对周边地形的可视范围（射线扫描地形遮蔽）
- **城市热环境分析**（分析面板）：点选中心与半径（5–25 km），结合当天预报或任意历史日期的
  真实气象（Open-Meteo），叠加 10 m 土地利用、OSM 道路/工业/河流/海岸线、海温、DEM 地形，
  估算城区内部 24 小时温度分布与热力环流（温度梯度风、海/湖陆风、坡风、辐合上升气流）。
  地图上逐小时动画 + 风矢量，浮动看板含 24 h 温度曲线、土地利用×小时矩阵、环流曲线、
  逐格因子贡献分解、剖面线；绿化率/反照率/人为热/风速/水面/海温六个假设情景滑块即时重算。
  **这是「真实气象强迫 + 下垫面因子」的诊断降尺度估算，不是实测地表温度**（区域均值等于
  Open-Meteo 真实值，模型系数为经验取值、未经校准）；人口无栅格数据源，以建成区比例估算。
  分析范围可选「中心点+半径」，也可在地图上**手动框选矩形或多边形**（多边形外的格不参与任何统计）；
  地图上常驻状态条，可随时打开看板或一键退出分析
- 全球地质图（Macrostrat 基岩单元，标准地质配色）、夜光/光污染（Black Marble）、
  天体星下点（太阳/月亮正下位置，本地历算实时）

**经济 / 金融**（独立「经济」面板）
- 美国财政部：联邦债务总额与各期限国债平均利率（免密钥）
- 世界银行：主要经济体 GDP / 通胀 / 失业率 / 军费占比等横向对比（免密钥）
- UN Comtrade：战略商品（石油/钢铁/谷物/武器等 11 类）贸易流按需查询（免密钥）
- FRED：22 项美国宏观指标，按利率/通胀/就业/增长/货币/风险分组（需免费密钥）
- EIA：WTI / Brent 原油与亨利港天然气价格（需免费密钥）

**能源**（独立「能源」面板，四条腿；与「经济」的宏观价格口径区分——这里是运行与结构数据）
- **电力运行**：美国 EIA 精选 40 个平衡区域(BA)，逐小时实时负荷 + 分燃料发电构成，点击列表行
  或地图标注均可展开（需免费密钥，与经济面板共用 `EIA_API_KEY`）；英国 Carbon Intensity API
  全国口径实时碳强度 + 发电燃料构成（免密钥）；全球其余地区：Electricity Maps 免费层仅提供
  约 350 个电网分区名录（**无实时数值**），作为可搜索名录展示，不在地图上标注、不编造数值
- **油气与燃料**：EIA 美国天然气库存（周，BCF，Lower 48 工作气）、原油产量（月）、煤炭产量
  （年，short tons，US Total），各带迷你趋势；**美国原油进口来源国排行**只统计上游表里
  `originType=CTY` 的国家级行——该表同时混着 World / OPEC / Non-OPEC / "Canada (Region)"
  这类聚合层级，纳入会重复计数、占比之和超过 100%；原油与天然气价格沿用经济面板同一接口，
  不重复实现
- **全球能源结构（年度）**：EIA 国际能源统计（各国一次能源的生产/消费 + 五类构成，单位统一为
  quadrillion Btu）；OWID 全球能源数据集（1900–2024 各国能源与电力结构：可再生占比、人均、
  单位 GDP 能耗、电力碳强度；**已按 ISO 三字码排除 World / Europe / High-income 这类聚合实体**）；
  World Bank 三个能源指标（可再生发电占比、人均能源使用、可再生占最终能源消费）。
  **口径必须分开讲**：五类构成是 quadrillion Btu、一次能源总量是 MTOE，而上游对同一序列还会
  额外返回 TJ 变体，**三者不可互相换算**——本项目只取 MTOE，否则中国 2024 消费会被显示成
  1.8 亿而不是 4298
- **可再生资源（点位评估）**：NASA POWER（任意点位的太阳辐照、10/50 米风速、风向、气温）与
  Global Solar Atlas（PVOUT kWh/kWp、GHI/DNI/DIF、最佳倾角）。两者**都是模型/再分析推算值，
  不是现场实测**，且 NASA POWER 是 **2001–2020 的 20 年气候态**——界面原样标注方法与数据期；
  两个信源分别取数，一个失败不影响另一个，**失败不渲染成 0**

**网络情报（RECON，「情报」面板）**——全部被动查询、免密钥，可地理定位的结果一键落图
- DNS 解析（DoH，A/AAAA/MX/NS/TXT/CNAME/SOA）
- IP 情报（地理/ASN/运营方，城市级估算口径）
- WHOIS / RDAP（域名与 IP 注册信息，注册国可打国家级定位）
- SSL/TLS 证书链检查（有效期/SAN/自签名与主机名不匹配告警）
- CVE 漏洞检索（NVD API 2.0）
- 加密钱包追踪（BTC / ETH 余额与近期交易）+ OFAC 制裁地址自动比对
- 制裁名单检索面板（OpenSanctions OFAC SDN，按姓名/别名）

**台海周边军事活动**（图层「台海周边军事活动」，默认关闭）
- 台湾国防部每日通报示意图中的解放军军机/舰艇活动区域与气球轨迹（2024-09 起），叠加防空识别区、
  海峡中线；支持单日 / 区间（近 7/30/90 天）查看，区间合计架次、进入防空识别区架次、越过中线次数、
  解放军舰艇与公务船数，点击活动区域查看当日数字与国防部通报原文
- 数据由后端代理 [Median Monitor](https://medianmonitor.com/) 公开的静态文件（其把国防部示意图自动配准/矢量化），
  6 小时缓存，上游不可达时回退旧数据并标注。**图形是示意图、非实测航迹（位置不确定度约 60 km），可能有识别
  错误**；源数据依台湾《政府資料開放授權條款 第 1 版》（与 CC BY 4.0 兼容），署名为授权前提，图层面板/弹窗/
  图例均已标注，引用请署国防部而非 Median Monitor

**人道主义与冲突事件**
- ACLED 武装冲突事件（战斗/爆炸/针对平民的暴力/抗议/骚乱，按类型着色、按伤亡数缩放）
- ReliefWeb（UN OCHA）灾害与人道主义危机通报
- WHO 疾病暴发通报（免密钥；原始数据无地理字段，按标题国名解析至国家质心）
- **「动态」面板（变化增量引擎）**：以上三个信源按轮次比对，只呈现相对上一轮的
  新增 / 升级（如伤亡数上升、灾害状态转为警报）/ 降级 / 消失，而非整包刷新列表；
  按来源过滤、点击定位、首轮只建立基线不产生记录

**太空与科研**
- 卫星轨道（satellite.js 传播）、3D 卫星、发射场、极光带
- 航天发射事件（近期/计划中，运载火箭与任务信息）
- 天文台、极地科考站、射电研究站

**灾害与事件推演（模拟）**——独立「模拟」侧栏面板，对假设事件做后果建模：在地图上选取
作用点，接入该点的实时/历史气象、地形高程与周边人口/设施分布，按公开发表的效应模型
算出可落图的影响范围；任一外部信源不可用时核心计算仍照常返回，仅标注对应增强项已降级。
海啸/野火/核打击沉降三项支持**拖拽时间进度条**回看传播/蔓延/衰减过程（后端本来就按
多个时间点返回结果，进度条纯前端筛选，无需重新请求）；全部七项推演结果均支持
**导出完整 JSON**
- **核打击推演**：火球/冲击波超压环/热辐射烧伤/早期核辐射/放射性沉降羽流，
  内置真实弹头当量参考库；起爆方式可选空爆（高度可自定义，超出地形遮蔽自动降级为
  等效地爆）/ 接触地爆；综合评估暴露人口伤亡、政府/军事/警察/消防等关键设施毁伤等级
  （按地形通视遮蔽折算）、电力/供水/通信基础设施中断状态；范围文字显示可固化；
  沉降剂量率按 Way-Wigner 衰减规律随时间下降（拖拽进度条查看任意时刻），
  沉降环地理范围本身按 H+1 时刻反解、不随进度条变形（模型简化）
- **地震烈度推演**：震源参数 + 地表场地条件（GB/T 17742 烈度标度）推算等震圈与
  建筑易损性，内置历史地震参考库（唐山/汶川/东日本大地震等）
- **洪水淹没推演**：基于批量高程网格的静态阈值（bathtub）淹没模型，连通域淹没
  （被地形阻隔的低洼区不计入），推算淹没面积与受影响聚落/设施
- **海啸传播推演**：海底地震激发的浅水波传播到达时间圈与沿岸爬高/预警等级估算，
  内置历史海啸参考库（2004 印度洋、2011 东日本大地震等）
- **野火蔓延推演**：Alexander/Van Wagner 椭圆蔓延理论，风驱动多时间步火场几何
  （起火点为椭圆焦点），结合实时/历史风场与沿途聚落/设施影响
- **风暴影响推演**：简化风廓线模型 + Saffir-Simpson 分级，风圈（34/50/64kt）、
  风暴潮增水与降水估算，纯计算无外部依赖
- **人员疏散推演**：给定疏散起点与半径，估算域内待疏散人口，对人防设施/广场
  开阔地/火车站/机场/对外高速五类目的地各取最近候选，用 OSRM 真实路网路由算出
  耗时（结合实时/历史气象对步行/驾车速度的影响）；**疏散进度播放**——像导航软件
  一样，按各候选自己的耗时把路线切分为已走/未走两段动态高亮
- **灾害条件下的疏散**：疏散推演可挂接到上述任一灾害推演的结果上，在具体灾害条件下
  回答"往哪撤、来不来得及、哪条路不能走"。危险区**取自当前屏幕上的那份推演结果**
  （而非后端另算一遍），保证看到的即用到的；六个灾害面板出结果后可一键「以此灾害做
  疏散推演」。判定内容：① 目的地是否落在危险区内（安全/边缘/不安全，并给出具体原因
  如"位于 5 psi 冲击波环内"）；② 路线是否穿越危险区（没有真实路网几何时如实标为
  **未知**，绝不用"未穿越"冒充）；③ 时间窗——海啸到达时间圈、野火多时间步火场这类
  带时间维度的灾害会给出撤离窗口与富余量，且明确标注该窗口是"不晚于此刻被波及"的
  **上界**；冲击波/烈度这类瞬时效应则如实说明"危险已作用于起点，不存在撤离时间窗"
  （而不是笼统报成"来不及"）；④ 灾种专属建议（核爆沉降下就近掩蔽通常优于长距离外撤、
  海啸优先垂直疏散、风暴超阈值后应就地避险等）。最优候选改为**先按安全性分层、同层内
  才比耗时**，不安全候选一律保留并标注——"所有方向都不安全"本身就是重要结论
- 以上均基于公开发表的效应标度律/物理模型或真实路网路由，用于后果评估与防灾研究，
  不含任何武器设计信息，非官方预警产品

**广播电视与短波**
- 广播电台（Radio-Browser，多镜像容错）、Shoutcast
- 网络电视（iptv-org 为主 + Free-TV 补充源，跨源去重，约 1.1 万频道 / 179 国）
- 短波接收站（KiwiSDR 全球约 800 台在线接收机）：频率速查表 → 选站远程调谐
- 全局可拖拽/缩放/钉住的浮动播放器，HLS（hls.js）播放，收藏夹、播放时间线
- 地图广播电台图层与短波接收站图层，点击城市查看当地节目

**系统状态**（独立「状态」侧栏面板）
- 信源列表：全部外部数据源（42 项）实时可用性探测，SSE 渐进式加载逐项显示，
  避免整屏轮询闪烁
- 状态拓扑图：前端 → 后端 → 信源分类的可视化拓扑，可展开查看具体信源与其消费方
  （图层/面板/工具）之间的依赖关系；共享资源依赖表标注单点故障（如 MapTiler/Overpass/
  Open-Meteo）会牵连哪些功能及其降级方式

**密钥管理**（独立「密钥」侧栏面板）
- 集中登记全部需密钥的信源（FIRMS/NVD/FRED/EIA/Bing Maps/天地图/Shoutcast/ACLED/
  ReliefWeb/OpenSky（基础认证与 OAuth2 分开登记）/AISStream/MapTiler/OpenWeatherMap/
  TomTom（拥堵瓦片+事故检索）/Transitland（全球公交地铁）/Mapillary（街景，
  实际运行时由前端直连，此处仅集中测试/查看）共 17 项）：填写状态、
  健康检测（一键测试是否能正常调用）
- 支持在界面中直接手动填写/更改密钥（无需重启、无需改 `.env`），保存后不回显明文
- 同一信源可配置多个密钥，按额度耗尽/请求失败（401/403/429）自动轮询切换到下一个，
  可手动触发轮换或清空

**外观与个性化**
- 外观菜单：亮/暗主题、强调色（页面内取色器）、字体、页面缩放、一键恢复默认
- 亮色主题覆盖侧栏、位置检查器、城市照片卡片、独立图库、播放器、弹窗、图表及地图控件；文字与状态色使用高对比配色，自定义强调色会自动加深至可读颜色（保留保存的原色），切换主题不改变地图底图或业务图层。
- 三维视效开关：大气辉光、星空（独立开/关并持久化）；晨昏线为常规图层开关
- 弹窗淡入淡出动效开关：控制「关于」等居中弹窗展示/关闭时的过渡动画
- 街景覆盖低缩放合并显示开关：控制 Mapillary 覆盖层是否在低缩放级别合并为聚合点/序列线
- 侧栏「关于」：弹窗展示项目图标、简介与分类信源清单

---

## 技术栈

| 层级 | 技术 |
|------|------|
| 前端 | React 18 + TypeScript + Vite |
| 地图 | MapLibre GL JS 5（球面投影 + 原生自定义 WebGL 图层）+ deck.gl（立体路网叠加）+ milsymbol（战术标绘军标）+ satellite.js + mgrs |
| 三维（原型） | CesiumJS 1.146.0（精确锁版本，懒加载 chunk，不使用 ion；静态资源经 Vite 内联插件在 `/cesium/` 提供） |
| 播放 | hls.js（HLS/.m3u8 音视频流） |
| 图标 | lucide-react（树摇 ESM） |
| 状态 | Zustand（含 persist 持久化） |
| 后端 | Python 3.11+ + FastAPI + Uvicorn |
| 空间/数据 | SQLAlchemy(async) + GeoAlchemy2 + Shapely + httpx |
| 数据库 | PostgreSQL + PostGIS（可选） |
| 缓存/队列 | Redis + Celery（可选） |
| 部署 | Docker / Docker Compose（可选） |

> 说明：PostgreSQL/PostGIS、Redis、Celery 均为**可选**。缺失时后端会降级运行——绝大多数图层数据经由外部 API 实时代理并在内存中缓存，地图核心功能不依赖数据库。

---

## 目录结构

```
Global Geospatial Intelligence Platform/
├── start.ps1              一键启动（后端 + 前端）
├── stop.ps1              停止本地服务
├── README.md            本文档
├── .env / .env.example  环境变量与 API 密钥
├── backend/             FastAPI 后端
│   ├── app/
│   │   ├── main.py            应用入口（lifespan、CORS、路由挂载）
│   │   ├── config.py          配置（pydantic-settings，读取根 .env）
│   │   ├── api/
│   │   │   ├── router.py      路由聚合
│   │   │   ├── websocket.py   WebSocket + Redis pub/sub
│   │   │   └── v1/            aircraft/atc/broadcast/hfradio/weather/map/
│   │   │                     places/ships/routes_net/osint/space/transport/
│   │   │                     recon/economy/humanitarian/status/
│   │   │                     simulation（核打击）+ earthquake_simulation/
│   │   │                     flood_simulation/tsunami_simulation/
│   │   │                     wildfire_simulation/storm_simulation/
│   │   │                     evacuation_simulation + mcp_catalog（MCP 能力目录）
│   │   │                     + localdata（本地数据与区域数据集）
│   │   │                     …（v1 下共 38 个端点模块）
│   │   ├── services/          opensky/openmeteo/aisstream/nominatim/
│   │   │                     nuclear_effects/earthquake_effects/flood_effects/
│   │   │                     tsunami_effects/wildfire_effects/storm_effects/
│   │   │                     evacuation_effects/track_recorder
│   │   │                     local_data（固定清单数据集与本地优先读盘）/
│   │   │                     region_data（按选区派生的区域数据集）/
│   │   │                     camera_archive（监控快照归档与保留淘汰）/
│   │   │                     awc（NOAA/NWS 航空气象：全球 METAR 快照索引、SIGMET、TAF）
│   │   │                     …（共 42 个服务模块）
│   │   ├── models/ schemas/    SQLAlchemy 模型与 Pydantic schema
│   │   ├── core/              database / redis / celery_app
│   │   ├── tasks/             ingestion / cleanup（Celery）
│   │   └── scripts/           seed / keep_alive
│   ├── requirements.txt
│   └── alembic.ini            数据库迁移
├── mcp_server/          MCP 服务器（独立进程，供 AI Agent 接入）
│   ├── server.py              stdio 入口、令牌校验、工具注册
│   ├── guard.py               工具组授权 + 调用配额 + 统一错误信封
│   ├── context.py             共享上下文与能力目录缓存
│   ├── envelope.py            响应信封（契约见 docs/mcp-contract.md）
│   ├── backend_client.py      后端 HTTP 客户端与错误归一
│   ├── tokens.py quota.py     访问令牌持久化 / 滑动窗口配额
│   ├── calllog.py             工具调用上报（供「智能体」面板实时显示）
│   ├── exportformats.py       ASCII Grid / KML 生成（与前端实现交叉校验）
│   ├── geoutils.py            球面距离与代表点
│   └── tools/                 discovery / fetch / terrain / timeseries /
│                             simulation / analysis / presentation
├── frontend/            React + Vite 前端
│   └── src/
│       ├── App.tsx main.tsx
│       ├── components/
│       │   ├── MapView/       全部地图图层与交互（108 个组件，另有 10 个测试文件）
│       │   ├── Layout/        Sidebar（21 个面板）/Header/StatusBar/DetailPanel/
│       │   │                  CityWatchBar（关注城市）/AirportWeather（机场实测气象）/OnlinePhotos
│       │   ├── Simulation/    核打击 + 地震/洪水/海啸/野火/风暴/人员疏散推演面板
│       │   ├── Recon/         RECON 网络情报面板
│       │   ├── Analysis/      密度/覆盖/交通/天文/航空气象分析区块
│       │   ├── Activity/      「动态」变化增量面板
│       │   ├── LocalData/     「本地数据」面板 + 按区域下载区块
│       │   ├── Cesium/        三维工作区（原型）：CesiumWorkspace/场景/图层控制/飞机·卫星·地形·3D Tiles 图层
│       │   ├── Climate/ Power/ Keys/ Agent/ Space/ Surveillance/
│       │   ├── Broadcast/ Economy/ ATC/ Appearance/ Landing/ common/
│       ├── store/            mapStore/reconStore/dataStore/broadcastStore/
│       │                    analysisStore/appearanceStore/uiStore/feedStore/
│       │                    replayStore/simulationStore/earthquakeStore/floodStore/
│       │                    tsunamiStore/wildfireStore/stormStore/
│       │                    evacuationStore/evacuationProgressStore/
│       │                    plotStore/plotUiStore（战术标绘）/taiwanAdizStore（台海周边军事活动）/
│       │                    geoSatStore（静止卫星云图）/hypsoStore（分层设色地形）/
│       │                    rainPathStore（雨滴流向）/localDataStore（本地数据与区域数据集）/
│       │                    cameraViewerStore（监控画面查看器）/engineStore（MapLibre↔Cesium 引擎切换）
│       ├── utils/             particleSim/frameScheduler/flowScales/landMask（粒子引擎）、geoSat、polarCap、
│       │                    cesium/（相机换算、地形、底图、大地水准面、滚轮缩放等纯函数）
│       ├── api/ hooks/ styles/ types/
│       └── ...
├── database/            PostGIS 初始化 SQL
├── infra/              docker-compose 与运维配置
└── docs/               架构与数据源文档
```

---

## 快速开始（本地开发，推荐）

### 环境要求

- Python 3.11+
- Node.js 20+
- （可选）PostgreSQL + PostGIS、Redis —— 用于持久化与实时推送，缺失不影响地图核心功能

### 一键启动

在项目根目录打开 PowerShell：

```powershell
.\start.ps1
```

脚本会自动完成：环境自检 → 按需安装后端/前端依赖 → 分别在两个控制台窗口启动后端（uvicorn --reload，:8000）与前端（vite，:5173）。

常用参数：

```powershell
.\start.ps1 -Install       # 强制先执行 npm install
.\start.ps1 -NoFrontend    # 只启动后端
.\start.ps1 -NoBackend     # 只启动前端
.\start.ps1 -Port 8080     # 自定义后端端口
```

停止：关闭弹出的两个窗口，或运行 `.\stop.ps1`。

### 手动启动

```powershell
# 后端
cd backend
python -m pip install -r requirements.txt   # 首次
python -m uvicorn app.main:app --reload --port 8000

# 前端（另开一个终端）
cd frontend
npm install                                  # 首次
npm run dev
```

### 访问

- 前端界面：`http://localhost:5173`
- API 文档（Swagger）：`http://localhost:8000/docs`
- 健康检查：`http://localhost:8000/api/v1/health`

### 环境变量与 API 密钥

复制模板后按需填写（均为免费额度，留空则对应图层不可用，其余功能正常）：

```powershell
Copy-Item .env.example .env
```

> 也可以不改 `.env`，直接在侧栏「密钥」面板里手动填写/更改——支持同一信源配置多个
> 密钥并在额度耗尽时自动轮询切换，界面填写的密钥优先级高于 `.env` 中的静态配置。

| 变量 | 用途 | 申请 |
|------|------|------|
| `OPENWEATHER_API_KEY` / `VITE_OPENWEATHER_API_KEY` | 气象覆盖瓦片 | openweathermap.org/api |
| `VITE_MAPTILER_API_KEY` | 高质量卫星/地形/街道底图 | maptiler.com/cloud |
| `VITE_MAPILLARY_API_KEY` | 街景覆盖图层（客户端密钥，同 MapTiler 模式，支持逗号分隔多密钥轮询） | mapillary.com/dashboard/developers |
| `AISSTREAM_API_KEY` | 船舶 AIS 实时数据 | aisstream.io |
| `ACLED_USERNAME` / `ACLED_PASSWORD` | 武装冲突事件图层 | acleddata.com/register |
| `RELIEFWEB_APPNAME` | 人道主义危机图层（需审批） | apidoc.reliefweb.int |
| `FRED_API_KEY` | 经济面板的 22 项美国宏观指标 | fredaccount.stlouisfed.org/apikeys |
| `EIA_API_KEY` | 经济面板的原油 / 天然气价格 | eia.gov/opendata/register.php |
| `BING_MAPS_API_KEY` | Bing Maps 卫星影像底图 | bingmapsportal.com |
| `OPENSKY_USERNAME` / `OPENSKY_PASSWORD` | 提升航班数据限额（留空为匿名） | opensky-network.org |
| `OPENSKY_CLIENT_ID` / `OPENSKY_CLIENT_SECRET` | 机场到/离港航班列表（OAuth2，留空则该端点降级） | opensky-network.org/api |
| `GEONAMES_USERNAME` | GeoNames 地名搜索、附近居民点与地点详情；免费用户名需 CC BY 4.0 署名 | geonames.org/login |
| `NVD_API_KEY` | RECON 的 CVE 检索提额（免密钥限 5 次/30 秒） | nvd.nist.gov/developers/request-an-api-key |
| `FIRMS_MAP_KEY` | 活动火点（FIRMS，近实时热异常） | firms.modaps.eosdis.nasa.gov/api/map_key |
| `TIANDITU_API_KEY` | 官方边界注记图层（天地图，需后端代理转发） | console.tianditu.gov.cn |
| `TOMTOM_API_KEY` | 道路拥堵流量瓦片 + 交通事故检索 | developer.tomtom.com（免注册信用卡） |
| `TRANSITLAND_API_KEY` | 全球公交/地铁网络（静态路网 + 实时车辆位置） | transit.land/documentation/rest-api |
| `RECON_ALLOW_PRIVATE` | RECON 允许探测自有内网资产（默认拒绝私网） | —— |

---

## API 端点总览

所有业务接口位于 `/api/v1` 前缀下。完整交互式文档见 `http://localhost:8000/docs`。

| 分组 | 前缀 | 说明 |
|------|------|------|
| 航空 | `/api/v1/aircraft` | 实时航班、单机详情（含 adsbdb 机型）、历史轨迹、机场到/离港、统计 |
| 欧洲运行量 | `/api/v1/eurocontrol` | `/years`（可用年份与其中已下载到本地的年份）、`/traffic?year=&start=&end=&top=`（某年机场每日运行量汇总：日度序列、机场排行、总量，并附 `ifr_note` 与 `ifr_basis_note` 两句口径说明）。上游失败返回 502 |
| 地点代码 | `/api/v1/locode` | `/search?q=&function=&country=&limit=&offset=`（UN/LOCODE 检索，三条件至少给一个，否则返回空并说明；响应带功能 facet 与坐标覆盖率）、`/{code}`（按 5 位代码精确查找）。上游下载失败且无本地副本时返回 502 |
| 航空气象 | `/api/v1/aviation` | `/global-traffic`（OpenSky 汇总）、`/airports/search`（OurAirports 关键词检索）、`/airports/browse`（机场浏览：有关键词按相关度、否则按「热门」启发式给出前 N 座，支持类型/国家/定期航班/IATA 筛选与 offset 分页；响应带 `sort`、`popularity_note` 与国家 facet，**「热门」口径须原样展示，不得改写成客流排名**）、`/metar?ids=`（指定机场实测 METAR，读全球快照索引，0 次额外上游请求）、`/metar/global`（全量飞行类别点图层；**未给出类别的站不入要素集合**）、`/sigmets`（在效 SIGMET 危险区多边形，未显式闭合的环自动补闭合点）、`/taf?ids=`（TAF 原文）、`/summary`（类别分布 + 危险区类型分布 + IFR/LIFR 机场清单；SIGMET 单独失败时附 `sigmets_error`，不让整个端点失败）。上游不可用且无历史快照时返回 **502** 并说明原因，不返回空集合冒充「无气象」 |
| 空管 | `/api/v1/atc` | `/airport`（LiveATC 音频）、`/vatsim`（在线管制席位） |
| 广电 | `/api/v1/broadcast` | 电台搜索/附近/热门、Shoutcast、流解析、电视频道（iptv-org + Free-TV） |
| 短波 | `/api/v1/hf` | `/receivers`（KiwiSDR 接收站）、`/nearby`、`/bands`（频率速查表） |
| 人道 | `/api/v1/humanitarian` | `/acled`（武装冲突事件）、`/reliefweb`（灾害）、`/who`（疾病暴发）、`/osm-disaster`（OSM 灾情范围） |
| 经济 | `/api/v1/economy` | `/treasury`、`/worldbank`、`/trade`（免密钥）、`/fred`、`/energy`（需密钥） |
| 能源 | `/api/v1/power` | 电力：`/us/regions`、`/uk`、`/zones`（免密钥）、`/us?ba=`（需 EIA 密钥）。油气燃料：`/fuels/us`（天然气库存/原油产量/煤炭产量，单项上游失败不影响其余）、`/fuels/imports`（只统计国家级来源）。全球结构：`/world/countries`、`/world/energy`（五类构成 + 一次能源序列，**只取 MTOE，不混 TJ/QBTU**）、`/world/owid/{countries,series,compare}`、`/world/wb`。可再生资源：`/resource?lat=&lon=`（两信源分别取数，都失败才 502 并附各自原因）。电厂清单：`/plants`、`/plants/facets`（WRI 快照库，**非实时**，装机数据截至 2000–2019） |
| 海洋 | `/api/v1/ocean` | `/buoys`（NOAA NDBC 浮标/固定站：站表 + 最新**现场实测**观测，`types=` 过滤站型，约 10 分钟更新，免密钥） |
| Eurostat | `/api/v1/eurostat` | `/maritime-goods?country=&direct=`（港口货物吞吐，千吨）、`/aviation?country=&kind=`（客/货，`country` 必填；**官方统计，非实时，海运滞后约 10/16 个月**），免密钥 |
| UNCTADstat | `/api/v1/unctad` | `/lsci?country=`、`/plsci?port=`（班轮/港口连通性指数，季度，**2023 Q1 = 100 基准**；国家用 UN M49 数字码），免密钥 |
| 海洋观测 | `/api/v1/argo` | `/floats`（全球活跃 Argo 浮标最新位置，`lat/lon/radius_km/ocean` 过滤）、`/floats/{wmo}`（单浮标温/盐随深度剖面）；**非实时船位，约 10 天回传一次**，免密钥 |
| 生物多样性 | `/api/v1/gbif` | `/search?q=&taxon_key=&country=&lat=&lon=&radius_km=`（物种观测记录，`limit`≤300；**聚合库有采样偏差，不代表完整分布**）、`/species/{name}`（学名→分类 key），免密钥 |
| 水文 | `/api/v1/nwis` | `/current?sites=&parameter=`（美国实时流量/水位/水温，**仅美国**）、`/sites?huc=&parameter=`（按 HUC 分区列站点），免密钥 |
| 行政区划 | `/api/v1/gadm` | `/countries`（ISO3 清单）、`/{iso3}?level=0..3`（国/省/市/县边界 GeoJSON；**第三方整理，不构成官方领土主张**），免密钥 |
| 人口·世界 | `/api/v1/worldpop` | `/subtypes`、`/catalog?iso3=&subtype=`（各年份人口**栅格**目录：DOI/许可/下载链接；**不提供按点人口值，系模型估算**），免密钥 |
| 人口·美国 | `/api/v1/census` | `/states`、`/counties/{fips}`（2020 十年普查州/县总人口，**需免费 CENSUS_API_KEY**，未配置时返回 enabled=false） |
| 冲突事件 | `/api/v1/ucdp` | `/search?country=&year=&type=`（武装冲突事件，本地数据集）、`/summary`、`/facets`；**仅收录 ≥25 死亡/年的冲突，死亡数系 UCDP 估计可能修订，坐标随精度递减，覆盖 1989–2023** |
| 空气质量 | `/api/v1/openaq` | `/parameters`（污染物 id → name/units 参考表）、`/locations?lat=&lon=&radius=&iso=&parameters_id=&limit=`（监测站点检索）、`/locations/{id}/latest`（站点最新实测读数，已补污染物名/单位）；**全球实测站点聚合，覆盖随上报而异，查不到站点≠空气达标；不同污染物数值不可跨污染物换算 AQI；-9999 无数据填充值按缺失处理；需免费 OPENAQ_API_KEY，未配置时返回 enabled=false** |
| 地理编码 | `/api/v1/opencage` | `/forward?q=&limit=&language=&countrycode=`（地名→坐标）、`/reverse?lat=&lon=`（坐标→地名）；**第三方数据（OSM 等贡献者），不构成官方领土主张；confidence 是置信度(0~10)非精度米数；无结果(total_results=0)与上游失败是两回事；需免费 OPENCAGE_API_KEY（2500 次/天），未配置时返回 enabled=false** |
| GeoNames 地名 | `/api/v1/geonames` | `/search?q=&country=&featureClass=&limit=&startRow=`（地名/要素搜索）、`/nearby?lat=&lon=&radius_km=`（地图中心附近居民点）、`/features/{geoname_id}`（人口/海拔/时区等参考详情）；与 Nominatim 和 OpenCage 并列，不覆盖现有搜索；需在「密钥」面板配置 GeoNames 用户名，未配置时短路；额度 10,000 credits/日、1,000 credits/小时，nearbyPlaceName 每次 3 credits，其余本功能请求每次 1 credit；CC BY 4.0 署名 GeoNames |
| 城市热环境 | `/api/v1/urban-thermal` | `/inputs?lat=&lon=&radius_km=&date=` 或 `?bbox=w,s,e,n`（手动选区，二选一；免密钥，拼装土地利用/OSM/气象/海温/DEM 真实输入；冷启动可能需 30–60 秒） |
| 全球气候 | `/api/v1/climate` | `/overview`（CO2/CH4/N2O、全球温度距平、ERA5 气温、OISST 海温、北极海冰、海洋热含量、全球排放；海平面暂无可靠源，如实标注）、`/series/{id}`、`/emissions/top`、`/air-quality`（40 城 PM2.5/US AQI，Open-Meteo CAMS 模式值）；数据首次访问时缓存到 `backend/data/local/` |
| 历史台风 | `/api/v1/typhoons/history` | `/status` `/search` `/seasons` `/{sid}`；数据为 NOAA IBTrACS v04r01 1980 年至今（约 4800 个风暴），需先在「本地数据」标签下载并构建本地索引（约 144 MB，构建后约 35 MB） |
| 本地数据 | `/api/v1/localdata` | `/datasets`（固定清单 + 区域数据集汇总；每条带 `kind`=file/online 与 `group`）、`/datasets/{id}/download`（区域数据集即「重新生成」）、`/progress` `/check`（对比上游 ETag；派生数据拿不到上游版本时返回 null 并给出原因）、`DELETE /datasets/{id}`、`POST /regions`（按 `data_type`=admin/roads/elevation + `bbox`（+可选 `polygon`、`place`）创建区域数据集，跨度上限 3°）。在线底图资源（`kind=online`）的下载/检查/删除一律返回 400 并说明原因 |
| 气象 | `/api/v1/weather` | 当前/预报（`timezone=auto`，48 小时气象图小时轴为该经纬度真实本地时间）、海洋网格、海冰、潮汐、`/location-detail`（气象+水文+地质聚合）、`/light-pollution`、`/point-history`（该点逐年同日历史对比：15 年基线 + 当年实测续 16 天预报，Open-Meteo Archive/Forecast API，按经纬度缓存）、`/sounding`（模式探空 Skew-T：地面 + 19 个标准等压面的温度/露点/风速风向剖面，Open-Meteo Forecast API，按经纬度缓存 30 分钟） |
| 地图 | `/api/v1/map` | 图层元数据、底图样式、`/tile/traffic-flow`（TomTom 拥堵瓦片代理）、`/traffic-incidents`（TomTom 事故检索） |
| 地点 | `/api/v1/places` | 地名搜索、逆地理编码、附近 POI |
| 船舶 | `/api/v1/ships` | 实时 AIS 位置与详情；`/finland`（芬兰经济区实测船位，Digitraffic/Fintraffic，免密钥） |
| 航路 | `/api/v1/routes` | 航空/海运航线、咽喉要道 |
| 情报 | `/api/v1/osint` | 火点/地震/火山/建筑/电网/GDELT/冲突/OONI/制裁检索/区域高程网格导出/受限 Overpass 查询等；监控画面另有 `/cctv`（快照+直播合并）、`/cctv/live`（纯本地直播清单，秒开）、`/cctv/snapshot`（图片代理，附 `download=1` 直接落盘，并「查看即留档」）、`/cctv/history`（列出本平台存档帧 + 该源是否支持上游原生历史）、`/cctv/history/frame`（取存档帧）、`/cctv/history/upstream`（按时刻向上游回溯，目前仅新加坡 LTA）、`DELETE /cctv/history`（清空某相机存档）。图片代理有严格主机白名单（实测种子 + 实时相机清单自我维护），并禁止重定向到白名单外主机 |
| 雨滴流向 | `/api/v1/terrain` | `/rain-path`（一次性）、`/rain-path/stream`（NDJSON 进度流：progress → result → context）、`POST /rain-path/context`（沿途河流/湖库/行政区，Overpass + Nominatim） |
| 静止卫星云图 | `/api/v1/weather/geosat` | `/latest`（GIBS 各产品最新可用时刻，读 GetCapabilities 并缓存 10 分钟；瓦片由浏览器直连 GIBS） |
| 陆地掩膜 | `/api/v1/weather/land-mask` | 0.25° 全球陆地位图原始字节（1440×720，行主序、高位在前，第 0 行北纬 90°；ETag/304，`X-Mask-*` 头给尺寸），供海流/海浪粒子避陆；依赖本地基础数据 `ne_50m_admin_0_countries`，缺失时返回 503 并说明原因 |
| 台海活动 | `/api/v1/osint/taiwan-adiz` | `/meta`（可选日期+每日数字+署名声明）、`/reference`（防空识别区/中线）、`/activity?start=&end=`（活动区域/气球轨迹 + 区间合计，最长 366 天） |
| 交通 | `/api/v1/transport` | PortWatch 港口通行/咽喉日度/中断事件、荷兰公交、芬兰列车与道路传感器、`/transit/feeds` `/transit/network` `/transit/feed-vehicles`（Transitland 全球公交地铁：信源检索/静态路网/实时车辆） |
| 网络情报 | `/api/v1/recon` | DNS / IP 情报 / WHOIS / SSL / CVE / 钱包（BTC·ETH + OFAC 比对） |
| 太空 | `/api/v1/space` | 卫星、发射场、极光、发射事件 |
| 模拟 | `/api/v1/simulation` | 核打击推演 + `/earthquake` `/flood` `/tsunami` `/wildfire` `/storm` `/evacuation` 六类灾害/事件推演子路由 |
| 状态 | `/api/v1/status` | 服务健康、42 项外部数据源可用性探测 |
| 密钥 | `/api/v1/keys` | 信源密钥登记目录/填写状态、手动保存/清空、健康测试、轮换 |
| MCP | `/api/v1/mcp` | `/catalog`（AI Agent 能力目录：11 个数据域 / 107 个图层的机器可读声明）、`/tokens`（访问令牌签发/吊销）、`/calls`（调用审计日志）、`/focus`（Agent 回推的地图聚焦与标注）；实时推送见 `/ws/mcp/calls`、`/ws/mcp/focus` |
| 实时 | `/ws/*` | WebSocket 航班/天气推送（需 Redis） |

---

## 数据源

OpenStreetMap / Overpass、Geofabrik（OpenStreetMap 区域 .osm.pbf 提取）、Mapterhorn（© Mapterhorn，免费公共地形瓦片，无公开 SLA/限流条款，AWS 兜底）、各地交通局监控快照（TfL 伦敦 / WSDOT 华盛顿州 / 新加坡 LTA / 荷兰 RWS / 台湾公路局 THB / 新西兰 NZTA / 俄勒冈 ODOT / 密歇根 MiDrive / 香港运输署 / 加州 Caltrans / 澳洲 Live Traffic NSW / 安大略 511 / 不列颠哥伦比亚 DriveBC / 卡尔加里开放数据，共 14 个源）、OpenSky Network（含 OAuth2 机场航班）、NOAA/NWS Aviation Weather Center（AWC，免密钥：全球 METAR/TAF 实测、在效 SIGMET 与全球气象站参考表；SIGMET 原始签发权属各 FIR 气象当局）、UNECE UN/LOCODE（全球贸易运输地点代码表，免密钥）、EUROCONTROL AIU（欧洲机场每日运行量公开 CSV，免密钥；IFR 与总量非同一口径）、Eurostat（欧盟统计局：航空客货运、港口货物吞吐的官方 JSON-stat 统计，免密钥，非实时）、UNCTADstat（班轮/港口连通性指数 LSCI/PLSCI，季度，2023 Q1=100 基准，免密钥）、EIA Open Data（三个域：电力运行、油气煤燃料、国际能源统计；需免费密钥；**一次能源总额只取 MTOE，不混同序列的 TJ/QBTU 变体**）、Our World in Data 全球能源数据集（CC BY 4.0，1900–2024 各国能源与电力结构，本地数据集）、World Bank 能源指标（可再生发电占比等）、NASA POWER（任意点位可再生资源，免密钥，**2001–2020 气候态、非当前实测**）、Global Solar Atlas / Solargis（免密钥，**模型推算值**）、WRI 全球电厂清单（约 3.5 万座电厂的国别/容量/燃料/坐标，CC BY 4.0，本地数据集，**装机数据截至 2000–2019，非实时**）、Open-Meteo（含 marine、air-quality、GloFAS 洪水、elevation 高程）、NASA GIBS（含 Black Marble 夜光）、NASA FIRMS、NOAA CO-OPS、NOAA NDBC（浮标/固定站现场实测观测，免密钥）、Argo 全球海洋剖面浮标（经 EMODnet Physics ERDDAP，免密钥，水下温/盐剖面，非实时船位）、GBIF 全球生物多样性（物种观测记录聚合库，免密钥，CC BY/CC0；有采样偏差不代表完整分布）、GADM 全球行政区划（国/省/市/县边界 GeoJSON，免密钥；第三方整理不构成官方领土主张）、WorldPop（全球 100m 高分辨率人口**栅格**目录，免密钥；只给下载链接不提供取值，系模型估算）、GHSL 全球人居栅格（Copernicus，下载型数据，见「数据源与覆盖」页）、US Census（美国州/县官方人口普查，免费 key）、UCDP（乌普萨拉大学武装冲突事件库 GED，本地数据集，免密钥）、USGS NWIS（美国实时水位/流量/水温，免密钥，仅美国）、OpenAQ（全球实测空气质量站点聚合，需免费 OPENAQ_API_KEY；覆盖随上报而异，查不到站点≠空气达标，不同污染物数值不可跨污染物换算 AQI）、OpenCage（正反向地理编码，需免费 OPENCAGE_API_KEY；第三方数据来自 OSM 等贡献者，不构成官方领土主张）、RainViewer、USGS、GDELT、SWPC、DeepStateMap、OpenInfraMap、Natural Earth、dejurin/simplified-timezone-boundaries（时区区划）、VATSIM vatspy-data-project（空域边界）、天地图（国家基础地理信息中心，官方边界注记）、Marine Regions（VLIZ，海上边界 EEZ）、Macrostrat（地质）、PortWatch (IMF)、OVapi、Digitraffic / Fintraffic（列车/公路 TMS + 芬兰海事 AIS 实测船位，免密钥）、TomTom（道路拥堵瓦片/事故检索）、Transitland（全球公交/地铁 GTFS 聚合）、adsbdb、NVD、blockstream.info、Blockscout、OpenSanctions / OFAC、OONI、abuse.ch、IODA、AWS Terrain Tiles、PROJ 数据 CDN（EGM96 大地水准面起伏网格，三维高程基准换算）、CesiumJS 自带的 Natural Earth II 全球影像（三维两极垫底）、Esri Canvas 深/浅灰与 World Street Map（三维底图）、Esri Wayback、mledoze/countries、Radio-Browser、iptv-org、Free-TV/IPTV、KiwiSDR、Shoutcast、LiveATC、VATSIM、AISStream、Nominatim、OpenCage、GeoNames、ACLED、ReliefWeb (UN OCHA)、WHO、U.S. Treasury FiscalData、World Bank、UN Comtrade、FRED、EIA、CityBikes、CelesTrak / The Space Devs（航天）、Element 84 Earth Search（Sentinel-2 场景目录）、INPE Brazil Data Cube STAC（CBERS-4A/WPM 场景目录）、Vantor Open Data Program（原 Maxar Open Data，灾害事件影像目录）、OSRM（人员疏散推演与路线规划的道路网络路由，project-osrm.org 公共演示服务器）、Mapillary（众包街景影像，CC BY-SA 4.0）、Project PLATEAU / 国土交通省（日本三维城市模型 3D Tiles）、OSM2World（OSM 生成的三维瓦片，覆盖中欧）、3D Model Repository / 3dmr.eu（FOSSGIS 运营的 OSM 社区众包三维模型）、中華民國國防部每日通报（air.mnd.gov.tw，经 Median Monitor 配准整理，台海周边军事活动）、NASA GIBS 静止卫星产品（GOES-R ABI / Himawari-9 AHI，静止卫星云图）、milsymbol（军标渲染库，MIT）、CARTO / ESRI / MapTiler / Bing 底图等。灾害推演模块中核打击/地震/洪水/海啸/野火/风暴基于公开发表的效应标度律自行计算，外部数据源全部是增强项而非前置条件；人员疏散推演额外依赖 OSRM 路网路由与 Overpass 疏散目的地检索。各数据源遵循其自身许可，使用前请自行确认。

---

## 常见问题

- **天气预报 / 行政区划偶发无法加载**：多为本地网络代理（如 fake-IP / Clash/Surge 规则）未能正确路由 `api.open-meteo.com`、`raw.githubusercontent.com` 等域名所致，与代码无关。后端已尽量改用 jsDelivr 镜像并加入重试；如仍异常请检查代理分流规则。
- **广播电台加载失败**：Radio-Browser 主机偶发不可用，后端竞速请求 de2/de1 镜像，总等待预算 8 秒；全部失败返回明确故障，不把失败缓存成空列表。面板区分加载失败与真实无结果，支持重试。本地开发请使用 `http://localhost:5173`；若前端配置直连 `http://localhost:8000`，改用 `127.0.0.1:5173` 会与默认 CORS 允许来源不符。
- **ATC 席位点击无声**：VATSIM 席位为语音网络（AFV），本身无音频流；点击时会尝试匹配该机场的 LiveATC 音频，LiveATC 以美国及主要机场覆盖为主，其余仅提供频率与 ATIS 文本。
- **数据库相关报错**：PostGIS/Redis 未启动时后端会降级运行，地图核心功能不受影响。
- **三维 Cesium 里建筑悬空 / 地形像融化**：判断前者是高程基准不一致（建筑椭球高 vs 地形海拔），已改用 EGM96 统一；后者判断为 AWS 地形 z13 级噪声，已把源数据封顶在 Mapterhorn z12。**这两项修复仅通过单元测试与数据比对，尚未经真实场景完整验收**，若仍异常请反馈具体位置。需要「三维地形」已开。浏览器窗口被遮挡时 Cesium 不渲染（rAF 暂停），切回前台即可。
- **三维地球看不到星空/大气**：在侧栏「外观 → 三维视效」确认大气辉光与星空开关已开启；星空仅球面投影可见，且需要视野中有球面之外的天区（缩小视图）。晨昏线在「图层 → 环境天象 → 晨昏线」。「谷歌地球模式」会自动打开全套组合。

---

## 许可

项目代码采用 MIT License。各数据源与底图服务遵循各自许可协议，请在使用前确认合规。
