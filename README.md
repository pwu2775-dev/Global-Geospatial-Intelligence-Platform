# GGIP — 全球地理信息情报平台

**Global Geospatial Intelligence Platform**

基于全球开放数据源的地理空间态势感知与可视化平台。以近黑色军工级界面呈现实时航空、海事、气象、能源基础设施、太空、开源情报（OSINT）与广播电视等多域信息，全部叠加于统一的 2D/3D 地球底图之上。

---

## 概述

GGIP 是一个自托管的 Web 应用，聚合数十个公开数据源，在一张可交互的全球地图（支持球面投影，类 Google Earth 操作）上实时呈现多域态势。后端以 FastAPI 提供带缓存的数据代理与空间查询，前端以 MapLibre GL + deck.gl 渲染大量动态图层。界面为纯中文、军工/情报系统风格，无第三方账号即可运行核心功能（部分高级图层需免费 API 密钥）。

- 前端：`http://localhost:5173`
- 后端 API 与文档：`http://localhost:8000/docs`

---

## 功能特性

**底图与地图交互**
- 多底图切换：CARTO 暗色 / Positron、ESRI 卫星影像、ESRI 地形、OSM 标准，
  以及两个免密钥高质量卫星源——**Sentinel-2 无云合成**（EOX，~10m 分辨率，非商用）与
  **NASA GIBS 近实时真彩**（含真实云层，逐日更新）；有 MapTiler 密钥时另有 HD 卫星/地形；
  **Bing Maps 卫星影像**（Microsoft，需免费密钥，后端代理转换 quadkey 瓦片地址）
- 2D 平面与 3D 球面（globe）投影；类 Google Earth 导航（右键拖动缩放、按住中键旋转/俯仰）
- 场景化星空、晨昏线（终结线）、经纬网 / UTM / MGRS 军用格网
- 精细专业比例尺、图例条、测量工具（距离/面积）、空间范围查询
- 地名搜索与逆地理编码（Nominatim 代理）

**航空**
- 实时航班（ADS-B / OpenSky），点击查看机型、航向、高度、速度
- 军机图层、机场与空域图层、航路网络与航线
- 服务端航迹录制（track recorder），支持轨迹查看
- ATC 空管板块：LiveATC 实时音频频道（并发探测机场 mount）+ VATSIM 在线管制席位（呼号/频率/ATIS 文本，可检索、点击试听）

**海事**
- 船舶 AIS 实时位置（AISStream，需密钥）
- 港口、航道咽喉要道（chokepoints）、海运航线、海图航标（seamarks）

**气象与海洋**
- 气象覆盖瓦片（云/降水/温度/气压，OpenWeatherMap）
- 风场粒子动画、海流粒子动画、波浪粒子动画
- 天气预警、气象图（Meteogram）、热力图
- 海冰范围（NASA GIBS）、潮汐站与实时潮位（NOAA CO-OPS）、气旋/台风路径

**能源与基础设施**
- 电网：输电线、变电站、发电厂（火/风/光），油气管线（OpenInfraMap 瓦片）
- 3D 建筑物（fill-extrusion，OSM/Overpass 视口拉取）
- 铁路、供水、电信、战略设施（海缆、数据中心、核设施、离岸平台、油气）

**开源情报（OSINT）图层**
- 火点、地震、火山、空气质量、人口、土地覆盖
- GDELT 事件、冲突区与战线、雷达、CCTV、网络威胁、断电、Telegram 信源

**经济 / 金融**（独立「经济」面板）
- 美国财政部：联邦债务总额与各期限国债平均利率（免密钥）
- 世界银行：主要经济体 GDP / 通胀 / 失业率 / 军费占比等横向对比（免密钥）
- UN Comtrade：战略商品（石油/钢铁/谷物/武器等 11 类）贸易流按需查询（免密钥）
- FRED：22 项美国宏观指标，按利率/通胀/就业/增长/货币/风险分组（需免费密钥）
- EIA：WTI / Brent 原油与亨利港天然气价格（需免费密钥）

**人道主义与冲突事件**
- ACLED 武装冲突事件（战斗/爆炸/针对平民的暴力/抗议/骚乱，按类型着色、按伤亡数缩放）
- ReliefWeb（UN OCHA）灾害与人道主义危机通报
- WHO 疾病暴发通报（免密钥；原始数据无地理字段，按标题国名解析至国家质心）

**太空与科研**
- 卫星轨道（satellite.js 传播）、3D 卫星、发射场、极光带
- 天文台、极地科考站、射电研究站

**广播电视与短波**
- 广播电台（Radio-Browser，多镜像容错）、Shoutcast
- 网络电视（iptv-org 为主 + Free-TV 补充源，跨源去重，约 1.1 万频道 / 179 国）
- 短波接收站（KiwiSDR 全球约 800 台在线接收机）：频率速查表 → 选站远程调谐
- 全局可拖拽/缩放/钉住的浮动播放器，HLS（hls.js）播放，收藏夹、播放时间线
- 地图广播电台图层与短波接收站图层，点击城市查看当地节目

**外观与个性化**
- 外观菜单：亮/暗主题、强调色（页面内取色器）、字体、页面缩放、一键恢复默认

---

## 技术栈

| 层级 | 技术 |
|------|------|
| 前端 | React 18 + TypeScript + Vite |
| 地图 | MapLibre GL JS 5 + deck.gl 9 + satellite.js + mgrs |
| 播放 | hls.js（HLS/.m3u8 音视频流） |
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
│   │   │   └── v1/            aircraft/atc/broadcast/weather/map/
│   │   │                     places/ships/routes/osint/space/status
│   │   ├── services/          opensky/openmeteo/aisstream/nominatim/
│   │   │                     track_recorder ...
│   │   ├── models/ schemas/    SQLAlchemy 模型与 Pydantic schema
│   │   ├── core/              database / redis / celery_app
│   │   ├── tasks/             ingestion / cleanup（Celery）
│   │   └── scripts/           seed / keep_alive
│   ├── requirements.txt
│   └── alembic.ini            数据库迁移
├── frontend/            React + Vite 前端
│   └── src/
│       ├── App.tsx main.tsx
│       ├── components/
│       │   ├── MapView/       全部地图图层与交互（40+ 组件）
│       │   ├── Layout/        Header/Sidebar/StatusBar/DetailPanel ...
│       │   ├── Broadcast/     广电面板与浮动播放器
│       │   ├── ATC/ Appearance/ Landing/ common/
│       ├── store/            mapStore/dataStore/broadcastStore/
│       │                    appearanceStore/uiStore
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

| 变量 | 用途 | 申请 |
|------|------|------|
| `OPENWEATHER_API_KEY` / `VITE_OPENWEATHER_API_KEY` | 气象覆盖瓦片 | openweathermap.org/api |
| `VITE_MAPTILER_API_KEY` | 高质量卫星/地形/街道底图 | maptiler.com/cloud |
| `AISSTREAM_API_KEY` | 船舶 AIS 实时数据 | aisstream.io |
| `ACLED_USERNAME` / `ACLED_PASSWORD` | 武装冲突事件图层 | acleddata.com/register |
| `RELIEFWEB_APPNAME` | 人道主义危机图层（需审批） | apidoc.reliefweb.int |
| `FRED_API_KEY` | 经济面板的 22 项美国宏观指标 | fredaccount.stlouisfed.org/apikeys |
| `EIA_API_KEY` | 经济面板的原油 / 天然气价格 | eia.gov/opendata/register.php |
| `BING_MAPS_API_KEY` | Bing Maps 卫星影像底图 | bingmapsportal.com |
| `OPENSKY_USERNAME` / `OPENSKY_PASSWORD` | 提升航班数据限额（留空为匿名） | opensky-network.org |

---

## API 端点总览

所有业务接口位于 `/api/v1` 前缀下。完整交互式文档见 `http://localhost:8000/docs`。

| 分组 | 前缀 | 说明 |
|------|------|------|
| 航空 | `/api/v1/aircraft` | 实时航班、单机详情、历史轨迹、统计 |
| 空管 | `/api/v1/atc` | `/airport`（LiveATC 音频）、`/vatsim`（在线管制席位） |
| 广电 | `/api/v1/broadcast` | 电台搜索/附近/热门、Shoutcast、流解析、电视频道（iptv-org + Free-TV） |
| 短波 | `/api/v1/hf` | `/receivers`（KiwiSDR 接收站）、`/nearby`、`/bands`（频率速查表） |
| 人道 | `/api/v1/humanitarian` | `/acled`（武装冲突事件）、`/reliefweb`（灾害）、`/who`（疾病暴发） |
| 经济 | `/api/v1/economy` | `/treasury`、`/worldbank`、`/trade`（免密钥）、`/fred`、`/energy`（需密钥） |
| 气象 | `/api/v1/weather` | 当前/预报、海洋网格、海冰、潮汐站与潮位、图层 |
| 地图 | `/api/v1/map` | 图层元数据、底图样式 |
| 地点 | `/api/v1/places` | 地名搜索、逆地理编码、附近 POI |
| 船舶 | `/api/v1/ships` | 实时 AIS 位置与详情 |
| 航路 | `/api/v1/routes` | 航空/海运航线、咽喉要道 |
| 情报 | `/api/v1/osint` | 火点/地震/火山/建筑/电网/GDELT/冲突等 |
| 太空 | `/api/v1/space` | 卫星、发射场、极光 |
| 状态 | `/api/v1/status` | 服务健康、外部数据源可用性 |
| 实时 | `/ws/*` | WebSocket 航班/天气推送（需 Redis） |

---

## 数据源

OpenStreetMap / Overpass、OpenSky Network、Open-Meteo（含 marine、air-quality）、NASA GIBS、NOAA CO-OPS、RainViewer、USGS、GDELT、SWPC、DeepStateMap、OpenInfraMap、Natural Earth、Radio-Browser、iptv-org、Free-TV/IPTV、KiwiSDR、Shoutcast、LiveATC、VATSIM、AISStream、Nominatim、ACLED、ReliefWeb (UN OCHA)、WHO、U.S. Treasury FiscalData、World Bank、UN Comtrade、FRED、EIA、CARTO / ESRI 底图等。各数据源遵循其自身许可，使用前请自行确认。

---

## 常见问题

- **天气预报 / 行政区划偶发无法加载**：多为本地网络代理（如 fake-IP / Clash/Surge 规则）未能正确路由 `api.open-meteo.com`、`raw.githubusercontent.com` 等域名所致，与代码无关。后端已尽量改用 jsDelivr 镜像并加入重试；如仍异常请检查代理分流规则。
- **广播电台“no available server”**：Radio-Browser 主机偶发不可用，后端已内置多镜像（de2/de1/fr1/nl1/at1）容错。
- **ATC 席位点击无声**：VATSIM 席位为语音网络（AFV），本身无音频流；点击时会尝试匹配该机场的 LiveATC 音频，LiveATC 以美国及主要机场覆盖为主，其余仅提供频率与 ATIS 文本。
- **数据库相关报错**：PostGIS/Redis 未启动时后端会降级运行，地图核心功能不受影响。

---

## 许可

项目代码采用 MIT License。各数据源与底图服务遵循各自许可协议，请在使用前确认合规。
