# 第三方组件、素材与数据声明

本项目的源代码协议见 `LICENSE`。项目协议**只覆盖本项目作者编写的代码**。下列第三方组件、素材与数据保留各自的许可，不因收录在本仓库而改变。

## 一、软件依赖

完整清单与版本见 `frontend/package.json`（含 `package-lock.json`）、`backend/requirements.txt`、`mcp_server/requirements.txt`。按许可归类（2026-11-27 统计）：

| 许可 | 主要组件 |
|---|---|
| Apache-2.0 | CesiumJS、hls.js、asyncpg、pytest-asyncio |
| BSD-3-Clause | MapLibre GL JS、PMTiles、@protomaps/basemaps、Celery、httpx、uvicorn、websockets、shapely、SciPy、NumPy（含 0BSD / MIT / Zlib 部分） |
| MIT | React、deck.gl、loaders.gl、Zustand、axios、milsymbol、satellite.js、mgrs、mapillary-js、FastAPI、Pydantic、SQLAlchemy、GeoAlchemy2、Alembic、redis-py、skyfield、mcp |
| ISC | lucide-react |
| MIT-CMU | Pillow |
| Apache-2.0 或 BSD-3-Clause | cryptography |
| MPL-2.0 或 Apache-2.0 | DOMPurify |
| MIT 或 GPL-3.0 | JSZip（按 MIT 使用） |
| LGPL（含例外） | psycopg2-binary（可选，PostgreSQL 驱动，动态链接） |
| SIL OFL 1.1 | Noto Sans SC / Noto Sans JP / Noto Serif SC 可变字体（@fontsource-variable） |

## 二、仓库内收录的素材与数据

| 路径 | 内容 | 来源与许可 |
|---|---|---|
| `frontend/public/media/cities/` | 52 张城市地标照片 | Wikimedia Commons，各图作者与许可（CC BY / CC BY-SA / CC0 / 公有领域）逐张列在 `PHOTO-CREDITS.md` 与 `credits.json` |
| `frontend/public/media/macro/` | 国家与地区旗帜 SVG | flag-icons（MIT，见 `flag-icons-LICENSE.txt`）；国际组织旗帜与标志各自权属原组织，仅用于标识 |
| `frontend/public/media/services/` | 外部地图与搜索服务图标 | 各自官方来源，见 `README.md`；商标权属各提供方，仅用于标示外链指向的服务 |
| `frontend/public/media/landing-loop.*` | 首页循环背景视频（无音轨，2026-11-27 重剪） | 按出现顺序：NASA 国际空间站地球影像、Artemis II 发射、VAB 总装延时（公有领域）；Pexels：Henry（5538825、5396818，香港）、CityXcape（5729409，纽约）、K（34474542，布达佩斯）（Pexels 许可）；DVIDS 美国太空军 CSpOC、美舰 Carney 战情室，NASA 任务评估室（公有领域；使用 DVIDS 影像不代表美国国防部认可本项目）；“Night TimeLapse at Sheremetyevo airport (4K)” by Vnebelaynery（<https://www.youtube.com/watch?v=5RJBGGVm62A>），CC BY 3.0；Pexels：Cristian Manieri（28988998，格陵兰冰山）、Tomaž Rakovec（41130524，挪威雪山）（Pexels 许可）；ESO 拉西亚天文台银河延时（ESO，CC BY 4.0）。Pexels 素材仅以剪辑后的成片形式收录，不提供原片，也不随本项目协议再授权。逐段清单见 `docs/release/landing-video-credits.md` |
| `frontend/public/solar/models/` | 航天器三维模型（GLB，45 个） | 不适用 GPLv3，仍按原机构条款：5 个取自 NASA 3D Resources（NASA 声明免费、无版权，按 NASA 媒体使用指南不暗示背书、不使用 NASA 标志）；40 个取自 NASA Eyes on the Solar System（JPL 制作，按 [JPL 图像使用政策](https://jpl.nasa.gov/jpl-image-use-policy) 署名 Courtesy NASA/JPL-Caltech，不暗示 NASA/JPL/Caltech 背书）。ESA SciFleet 模型（贝皮可伦坡号、太阳轨道器）受 ESA 标准许可约束，**不随仓库发布** |
| `frontend/scripts/apollo_sm/` | 阿波罗服务舱模型及生成脚本 | 依据 NASA 公有领域参考照片程序化重建 |
| `frontend/src/components/SolarSystem/*Wire.json`、`*Mesh.json` | 卡西尼号、阿波罗指令舱、登月舱线框与网格 | NASA Eyes（卡西尼号）、Smithsonian NASM 阿波罗 11 号指令舱扫描（CC0）、NASA 3D Resources（登月舱、Apollo-Soyuz） |
| `frontend/public/solar/textures/moons/` | 卫星与矮行星表面镶嵌图 | USGS Astrogeology / NASA PDS（公有领域），逐个来源列在 `manifest.json` |
| `frontend/public/solar/textures/earth_night.jpg` | 地球夜光 | NASA Black Marble（公有领域） |
| `frontend/public/stars/hyg-star.bin` | 恒星星表（二进制转换） | HYG Database（David Nash / astronexus），CC BY-SA 4.0 |
| `frontend/public/geoid/egm96-30m.i16` | EGM96 大地水准面起伏网格 | 美国国家地理空间情报局（NGA）EGM96，公有领域；经 PROJ 数据仓库获取 |
| `backend/app/data/airline_routes.geojson` | 全球民航航线（运行时生成的缓存） | OpenFlights（ODbL） |
| `backend/app/data/space/` | 航天发射档案 | mcval.org 整理自 Launch Library 2（The Space Devs）、CelesTrak SATCAT、Jonathan McDowell GCAT（CC BY）与 Wikidata |

## 三、运行时访问的外部服务

项目在运行时直接或经后端代理访问数十个公开数据源与底图服务，完整列表见 `README.md`「数据源」一节与应用内「数据源与覆盖」页。这些数据**不随本仓库分发**，但使用者须自行遵守各服务的条款，其中包括：

- **非商业限制**：EOX Sentinel-2 cloudless（CC BY-NC-SA 4.0）、Blitzortung.org（仅限非商业使用）等；
- **需要署名**：OpenStreetMap（ODbL）、Mapillary（CC BY-SA 4.0）、Marine Regions（CC BY 4.0）、Our World in Data（CC BY 4.0）等；
- **需要自备密钥或账号**的服务，用量受各自免费额度与条款约束；
- **ACLED**：需用户自行注册账号，数据按 [ACLED EULA](https://acleddata.com/eula) 使用——只有 ACLED 可以分发原始数据，禁止通过 AI 工具让第三方访问或提取 ACLED 内容。本项目只在地图与宏观风险页用用户自己的账号显示，**不经 MCP 向 AI 智能体提供 ACLED 数据**。

### 实时新闻源目录（新闻面板与「新闻（按国家聚合）」图层）

新闻功能抓取 `backend/app/data/news_sources.json` 登记的约 100 家**出版方官方 RSS/Atom 源**（BBC、纽约时报、半岛电视台、NHK、韩联社、联合国新闻、BBC 中文、DW 中文、RFI 中文、中新网等），地址全部从出版方官网逐个找到并经 `backend/scripts/probe_news_sources.py` 实测确认。使用口径：

- **只引用标题、链接、发布时间、来源与不超过约 280 字的摘要**；不抓正文、不缓存全文；
- 界面上点击条目跳转**原文**并标明出处，**版权归各原出版方**；引用不构成出版方对本项目的认可；
- 各出版方的 RSS 条款不同（部分明确仅限个人非商用或禁止再分发全文），商业部署前请逐源核对其官方条款；Google News 搜索 RSS（`news.google.com/rss/search`）条款偏个人非商用，**默认关闭**；
- 信源按可信等级标注（1 通讯社或官方机构、2 主流媒体、3 专业/地区媒体或智库、4 聚合或博客），国家背景媒体另标「国家背景」提示注意报道立场——该分级是检索辅助，不代表事实断言；
- 经 MCP（`news.headlines`）向 AI 智能体只提供**标题、链接、来源、时间、国家与可信等级**，不提供摘要文本。

在商业场景中部署本项目前，请逐项确认所启用数据源的许可。
