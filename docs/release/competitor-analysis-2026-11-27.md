# GGIP 竞品调研报告（开源前定位与风险评估）

- 被调研对象：GGIP（Global Geospatial Intelligence Platform / 全球地理信息情报平台）。GGIP 自身的能力描述来自用户提供的 README（下称“GGIP README”），本文没有逐项实测。
- **访问日期：本文全部链接都在 2026-11-27 访问。** GitHub 星标数、许可证和最近推送时间（`pushed_at`）都取自 GitHub 公共 API（`https://api.github.com/repos/<owner>/<repo>`），取数时间是 2026-11-27 美东时间凌晨 4 点左右。`pushed_at` 按原始 UTC 记录。
- 凡标 **「未查到」** 的，都是今天在公开来源里没有核实到，不代表该功能不存在。价格只能从第三方页面读到的，会注明“第三方整理”。
- 图例：✓ = 有；部分 = 有限或只覆盖局部；✗ = 官方资料明确显示没有，或产品性质决定没有；未 = 未查到。

---

## 1. 竞品对比总表

### 1A. 核心元信息

| # | 类别 | 竞品 | 链接 | 开源 / 许可证（LICENSE 文件） | GitHub ★ / 最近推送（UTC） | 定价与免费层 | 形态 | 账号 |
|---|---|---|---|---|---|---|---|---|
| 0 | — | **GGIP（我们）** | — | 计划 GPL-3.0（README 已写 GPLv3）或 AGPL-3.0 | 未发布 | 免费 | 自托管 Web；Windows 安装包（Electron + Python） | 核心功能不需要，部分图层要免费 Key |
| 1 | OSINT | World Monitor | [repo](https://github.com/koala73/worldmonitor) · [site](https://www.worldmonitor.app) | ✓ AGPL-3.0-only，另有商业授权（[docs](https://www.worldmonitor.app/docs/documentation)） | **91,243** / 2026-11-27 07:54 | Free $0 不需注册；Pro $39.99/月；Pro Business $49.99/月；API Starter $99.99/月；API Business $299.99/月；Enterprise 定制（[pricing](https://www.worldmonitor.app/docs/pricing)） | Web（6 个变体站）、Docker 自托管、Tauri 桌面版（Win/mac/Linux）、终端 TUI、CLI/SDK | 免费层不需要 |
| 2 | OSINT | ShadowBroker | [repo](https://github.com/BigBodyCobain/Shadowbroker) · [site](https://shadowbroker.dev) | ✓ AGPL-3.0 | **11,638** / 2026-11-26 07:31 | 免费；公网地图只是只读预览（[README](https://github.com/BigBodyCobain/Shadowbroker)） | 自托管（Next.js + FastAPI）、Tauri 桌面版（Win 安装包 75 MB / MSI 119 MB，[release v0.9.84](https://github.com/BigBodyCobain/Shadowbroker/releases/latest)） | 本地运行不需要；OpenSky、AISStream 需要 Key |
| 3 | OSINT | God's Eye View | [repo](https://github.com/bilawalsidhu/gods-eye-view) · [site](https://godseyeview.ai) | ✓ MIT（API 显示 NOASSERTION，[LICENSE](https://github.com/bilawalsidhu/gods-eye-view/blob/main/LICENSE) 是 MIT；名称是注册商标） | **67,105** / 2026-11-27 09:27 | 免费；托管版目前只有候补名单（[README](https://github.com/bilawalsidhu/gods-eye-view)） | 本地 Web（npm / Pinokio 一键安装） | 多数图层不需要；Cesium ion、Google、AISStream 等需要 Key |
| 4 | OSINT | Liveuamap | [site](https://liveuamap.com) | ✗ 闭源商业（GitHub 上的 [liveuamap/liveuamap](https://github.com/liveuamap/liveuamap) 是 Apache-2.0 旧仓库，63★，2018-05-30 后再无推送，不是现在的产品） | — | Free（含广告）；去广告 $9.54/半年；Pro 起价 $7/月；API $150/月起，Enterprise $1,000/月起（[plans](https://me.liveuamap.com/welcome?lang=en) · [API](https://liveuamap.com/promo/api)） | Web、iOS、Android | Pro 需要 |
| 5 | OSINT | ARGOS ATLAS | [site](https://argosatlas.com) | ✗ 闭源商业 | — | 实时地图免费但要账号；OUTPOST €15.99、DISTRICT €56.99、DIVISION €199/月；AGENCY €4,399/月（唯一带 API 与 MCP 的档位）（[pricing](https://argosatlas.com/en/pricing/)） | Web | 需要（免费账号） |
| 6 | 3D 地球 | Google Earth（Web / Pro） | [versions](https://www.google.com/earth/about/versions/) | ✗ 闭源 | — | 免费；**Earth Pro 桌面版 2027-06-25 起停止新下载**（[官方页](https://www.google.com/earth/about/versions/) · [TechRadar](https://www.techradar.com/computing/the-impact-to-thousands-of-companies-across-industries-will-be-huge-google-earth-pro-for-desktop-is-being-discontinued-and-some-users-are-furious)） | Web、移动端、桌面版（Pro） | 浏览不需要；保存项目需要 Google 账号（未逐项核实） |
| 7 | 3D 地球 | NASA Eyes on the Solar System | [app](https://eyes.nasa.gov/apps/solar-system/) | ✗ 未开源（未查到源码） | — | 免费 | 浏览器（旧的下载版已停止支持，[FAQ](https://science.nasa.gov/eyes/faq/)） | 不需要 |
| 8 | 3D 地球 | CesiumJS / Cesium ion | [repo](https://github.com/CesiumGS/cesium) · [ion pricing](https://cesium.com/platform/cesium-ion/pricing/) | CesiumJS：✓ Apache-2.0；ion：商业 SaaS | **15,992** / 2026-11-26 01:56 | ion Community 免费（仅限个人和非商业用途）；Commercial $149/月（个人）或 $524/月（团队）；Premium $499 / $874 | JS 库 + 云服务；ion 可另购自托管版 | ion 需要 |
| 9 | 3D 地球 | TerriaJS | [repo](https://github.com/TerriaJS/terriajs) | ✓ Apache-2.0 | **1,409** / 2026-11-27 00:32 | 框架免费 | Web 框架（自托管） | 不需要 |
| 10 | 3D 地球 | kepler.gl | [repo](https://github.com/keplergl/kepler.gl) | ✓ MIT | **12,114** / 2026-11-27 05:54 | 免费 | Web 应用 / React 组件 | 不需要 |
| 11 | 3D 地球 | OpenSpace | [repo](https://github.com/OpenSpace/OpenSpace) | ✓ MIT（API 显示 NOASSERTION，[LICENSE.md](https://github.com/OpenSpace/OpenSpace/blob/master/LICENSE.md) 是 MIT） | **1,321** / 2026-11-26 20:55 | 免费 | 桌面版（Windows / Linux，可驱动球幕） | 不需要 |
| 12 | 单域 | Flightradar24 | [premium](https://www.flightradar24.com/premium) | ✗ 闭源 | — | Free（7 天历史、3D 视图限 3 次）；Silver $14.99/年、Gold $34.99/年、Business $499.99/年（第三方整理：[ARGOS](https://argosatlas.com/en/blog/is-flightradar24-free/)、[GodsView](https://godsviewai.com/blog/is-flightradar24-free)；官方页抓取时未显示金额）；API 另售 | Web、iOS、Android | 付费档需要 |
| 13 | 单域 | ADS-B Exchange（附 tar1090 / adsb.lol） | [ADSBx](https://www.adsbexchange.com/data-products/) · [tar1090](https://github.com/wiedehopf/tar1090) · [adsb.lol API](https://github.com/adsblol/api) | ADSBx：✗ 商业（2023 年被 JETNET 收购）；tar1090：✓ GPL-2.0-or-later；adsb.lol API：✓ BSD-3-Clause | tar1090 **1,985** / 2026-11-21 15:12；adsb.lol/api **85** / 2026-08-21 | 去广告 $2.99/月或 $29.95/年（[月付](https://store.adsbexchange.com/products/monthly-ad-free-adsbexchange-subscription) · [年付](https://store.adsbexchange.com/products/annual-ad-free-adsbexchange-subscription)）；个人 API $10/月起（[RapidAPI](https://rapidapi.com/adsbx/api/adsbexchange-com1/pricing)） | Web、App（Tailvision）、可自建接收站 | 浏览不需要 |
| 14 | 单域 | MarineTraffic（Kpler） | [plans](https://www.marinetraffic.com/en/online-services/plans) | ✗ 闭源 | — | Free（只显示近岸、关注 5 艘、回放 1 天）；Mobile Pro $4.99、Basic $10、Essential $100/月；Enterprise 询价（第三方整理：[ARGOS](https://argosatlas.com/en/blog/is-marinetraffic-free/)；官方页今天返回 500） | Web、iOS、Android | 付费需要 |
| 15 | 单域 | Windy | [windy.com](https://www.windy.com) | ✗ 闭源（有 API） | — | 免费；Premium 在 US App Store 为 $24.99/年，也可一次买断一年 $29.99（第三方整理：[iosapplists](https://iosapplists.com/windy-com-review/) · [scoredapps](https://scoredapps.com/apps/windy-com/)） | Web、iOS、Android | Premium 需要 |
| 16 | 单域 | Zoom Earth | [zoom.earth](https://zoom.earth) | ✗ 闭源 | — | 免费（含广告）；Pro 在 US App Store 为 $1.99 和 $11.99 两档（[App Store](https://apps.apple.com/us/app/zoom-earth-weather-forecast/id1531561063)） | Web、iOS、Android | Pro 需要 |
| 17 | 单域 | Open Infrastructure Map | [repo](https://github.com/openinframap/openinframap) · [about](https://openinframap.org/about) | ✓ BSD-3-Clause | **709** / 2026-11-24 11:03 | 免费；商业 GIS 导出由 Infrageomatics 提供 | Web | 不需要 |
| 18 | 单域 | Electricity Maps | [contrib repo](https://github.com/electricitymaps/electricitymaps-contrib) · [pricing](https://help.electricitymaps.com/en/articles/13169258-pricing-and-custom-options) | 部分开源：数据解析器 AGPL-3.0（v1.5.0 起，之前是 MIT）；仓库现在只含 parsers | **4,057** / 2026-11-27 09:12 | App 免费；商业 API 每个信号 €4,500–6,000/年，可免费试用 14 天 | Web、iOS、Android | API 需要 |
| 19 | 桌面 GIS | QGIS | [repo](https://github.com/qgis/QGIS) | ✓ GPL-2.0-or-later | **14,899** / 2026-11-26 23:57 | 免费 | 桌面版（跨平台） | 不需要 |
| 20 | 专业 | ArcGIS Earth | [overview](https://www.esri.com/en-us/arcgis/products/arcgis-earth/overview) | ✗ 闭源 | — | 免费，所有 ArcGIS 用户类型都包含 | 桌面版、移动端 | 浏览不需要；接入组织数据需要 ArcGIS 账号 |
| 21 | 专业 | ArcGIS Pro | [buy](https://www.esri.com/en-us/arcgis/products/arcgis-pro/buy) | ✗ 闭源 | — | 按用户类型年订阅（官方页没写金额）；第三方整理：Creator $700/年，Professional $2,200/年（[terra-lab](https://terra-lab.ai/blog/arcgis-pro-pricing)） | 桌面版（Windows） | 需要 |
| 22 | 专业 | Palantir Gotham | [gotham](https://www.palantir.com/platforms/gotham/) | ✗ 闭源 | — | 未查到（不公开报价） | 企业 / 政府部署 | 需要 |
| 23 | 专业 | TAK（ATAK-CIV） | [repo](https://github.com/deptofdefense/AndroidTacticalAssaultKit-CIV) | ✓ GPL-3.0（[LICENSE.md](https://github.com/deptofdefense/AndroidTacticalAssaultKit-CIV/blob/main/LICENSE.md)） | **502** / 2024-10-18（**仓库已归档**） | 免费 | Android | 未查到 |

### 1B. 数据域覆盖（对照 GGIP 的 11 个数据域）

> 数据域判断依据见各行“主要数据来源”栏的链接。第 4 类是通用 GIS 和情报平台，覆盖范围取决于接入的数据，统一标“通用”。

| 竞品 | 航空 | 船舶 | 交通 | 气象 | 能源电网 | 经济 | 生物多样性 | 航天 | 网络情报 | 冲突事件 | 广播 / 监控 | 主要数据来源（核实出处） |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| **GGIP** | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | OpenSky、社区 ADS-B、AISStream、NWS、FIRMS、WRI、EIA、World Bank、GBIF/OBIS/iNaturalist、OONI、IODA、CISA KEV、ACLED/UCDP、GDELT、Shoutcast 等（GGIP README） |
| World Monitor | ✓ | ✓ | 未 | ✓ | ✓ | ✓ | 未 | 部分（卫星、航天发射场、Orbital Watch） | ✓ | ✓ | ✓ | ACLED、UCDP、GDELT、adsb.lol、Wingbits、OpenSky、CelesTrak、FRED、World Bank、EIA、abuse.ch、Cloudflare Radar、CISA KEV/NVD、NWS、直播电视、网络摄像头（[Data Sources](https://www.worldmonitor.app/docs/data-sources)） |
| ShadowBroker | ✓ | ✓ | 部分（火车、交通 CCTV） | 部分（NWS 预警、FIRMS、火山、空气质量） | 部分（WRI 电厂、数据中心） | 部分（HN 评论里贴出的依赖清单有 yfinance，[HN](https://news.ycombinator.com/item?id=47300102)） | 未 | ✓（CelesTrak、SatNOGS、SWPC） | ✓（Shodan、Feodo、CISA KEV、IODA） | ✓（GDELT、DeepState、LiveUAMap） | ✓（CCTV、OpenMHZ 警用扫描、KiwiSDR） | [README 数据源表](https://github.com/BigBodyCobain/Shadowbroker) |
| God's Eye View | ✓ | ✓ | ✓（公交、铁路、共享单车、TomTom） | ✓（GFS/ECMWF 风场、nowCOAST、NHC） | 未 | 未 | 部分（野生动物目击） | ✓（约 1,300 个在轨目标、Launch Library 2） | 未 | 部分（GDELT） | ✓（CCTV、Radio Browser） | [README 图层表](https://github.com/bilawalsidhu/gods-eye-view) |
| Liveuamap | 未 | 未 | 未 | 部分（火灾、风暴、洪水等灾害区） | 未 | 未 | 未 | 未 | 未 | ✓ | 未 | 社交媒体与新闻地理定位（[App Store](https://apps.apple.com/us/app/liveuamap/id1003808504) · [FAQ](https://me.liveuamap.com/welcome?lang=en)） |
| ARGOS ATLAS | ✓ | ✓ | 未 | 未 | 部分（34,936 座电厂） | 部分（15,583 项金融资产） | 未 | 部分（三维卫星，DISTRICT 档起） | 未 | ✓ | ✓（20 万+ 摄像头） | [pricing 页统计](https://argosatlas.com/en/pricing/) |
| Google Earth | ✗ | ✗ | ✗ | 未 | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | 卫星影像、三维地形与建筑、街景（[versions](https://www.google.com/earth/about/versions/)） |
| NASA Eyes | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✓（126+ 个航天任务，1949–2049） | ✗ | ✗ | ✗ | JPL 任务数据（[JPL](https://www.jpl.nasa.gov/news/explore-the-solar-system-with-nasas-new-and-improved-3d-eyes/)） |
| CesiumJS / ion | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | 框架；ion 提供全球影像、地形、建筑和 Google 3D Tiles |
| TerriaJS | ✗ | ✗ | 部分（支持 GTFS） | ✗ | ✗ | 部分（支持 SDMX） | ✗ | ✗ | ✗ | ✗ | ✗ | 数据目录框架，接 WMS/WFS/3D Tiles 等（[README](https://github.com/TerriaJS/terriajs)） |
| kepler.gl | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | 用户自带数据 |
| OpenSpace | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✓（天文与航天任务） | ✗ | ✗ | ✗ | [README](https://github.com/OpenSpace/OpenSpace) |
| Flightradar24 | ✓ | ✗ | ✗ | 部分（Gold 档有云层等气象图层） | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ADS-B 志愿者网络 + 官方数据 |
| ADS-B Exchange / tar1090 | ✓ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | 志愿者 ADS-B 接收站（不做过滤，[WIRED](https://www.wired.com/story/ads-b-exchange-jetnet-sale/)） |
| MarineTraffic | ✗ | ✓ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | 岸基与卫星 AIS |
| Windy | ✗ | ✗ | ✗ | ✓ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | 部分（Windy Webcams，见 [ShadowBroker 数据源表](https://github.com/BigBodyCobain/Shadowbroker)） | ECMWF、GFS 等数值模式 |
| Zoom Earth | ✗ | ✗ | ✗ | ✓ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ICON、GFS、GOES/Meteosat/Himawari、NASA GIBS、FIRMS（[zoom.earth](https://zoom.earth/pro/)） |
| OpenInfraMap | ✗ | ✗ | ✗ | ✗ | ✓ | ✗ | ✗ | ✗ | 部分（通信基础设施） | ✗ | ✗ | OpenStreetMap（[about](https://openinframap.org/about)） |
| Electricity Maps | ✗ | ✗ | ✗ | ✗ | ✓ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | 官方电网和输电运营商数据（[README](https://github.com/electricitymaps/electricitymaps-contrib)） |
| QGIS / ArcGIS Earth / ArcGIS Pro / Gotham / TAK | 通用 | 通用 | 通用 | 通用 | 通用 | 通用 | 通用 | 通用 | 通用 | 通用 | 通用 | 取决于接入的数据；ArcGIS 系列可接 Living Atlas |

### 1C. 能力与技术栈

| 竞品 | 2D / 3D / 太阳系 | 分析与推演 | AI / MCP / API | 中文 / 日文 | 技术栈 |
|---|---|---|---|---|---|
| **GGIP** | ✓ / ✓ / ✓（DE440，约 100 个天体） | 核打击、地震、洪水、海啸、野火、风暴、疏散推演；坡度、坡向、挖填方；视域；雨滴流向；城市热环境 | 内置 MCP（20 个工具） | ✓ / ✓ | React、TS、Vite、MapLibre 5、CesiumJS、deck.gl；FastAPI；Electron |
| World Monitor | ✓ / ✓（globe.gl）/ ✗ | Scenario Engine（冲突、天气、制裁、关税冲击）、Route Explorer、国家不稳定指数（CII） | ✓ MCP（OAuth 或 Key，Pro 每天 50 次）、REST/OpenAPI、SDK、CLI；可接本地 Ollama | ✓ zh / zh-TW / ✓ ja（共 29 个 locale 文件，[locales](https://github.com/koala73/worldmonitor/tree/main/src/locales)） | Vanilla TS、Vite、globe.gl + Three.js、deck.gl + MapLibre；Tauri 2；Vercel Edge；Redis（[README](https://github.com/koala73/worldmonitor)） |
| ShadowBroker | ✓ / 未 / ✗ | 用 NAC-P 推算 GPS 干扰区、实体关联、侦察工具 | Agent HTTP API（HMAC 签名，单次最多批量 20 条命令，权限分级）；标准 MCP 未查到 | ✓ zh-CN / ✗ ja（[zh-CN.json](https://github.com/BigBodyCobain/Shadowbroker/blob/main/frontend/src/i18n/translations/zh-CN.json)） | Next.js + MapLibre；FastAPI；Tauri |
| God's Eye View | 未 / ✓（Cesium + Google 写实 3D）/ ✗ | FLIR 视觉模式、OSRM 路线；物理推演未查到 | ✓ MCP（Claude、Codex、ChatGPT 桌面端）、OpenAI Realtime 语音 | ✓ zh-CN、zh-Hant / ✓ ja（[locales](https://github.com/bilawalsidhu/gods-eye-view/tree/main/src/i18n/locales)） | Vue 3、Pinia、CesiumJS、Vite |
| Liveuamap | ✓ / ✗ / ✗ | 未查到 | 付费 API（GeoJSON） | App Store 只列英文；网页语言未查到 | 未查到 |
| ARGOS ATLAS | ✓ / ✓（DISTRICT 档起）/ ✗ | 地理围栏、AI 分析师模式 | API 和 MCP 只在 AGENCY 档提供 | 未查到 | 未查到 |
| Google Earth | ✓ / ✓ / ✗ | 测量；Pro 版可导入导出 GIS 数据、看历史影像 | 未查到公开 API | 未查到（App Store 元数据只列 EN） | C++ 引擎编译为 WebAssembly + WebGL（[web.dev](https://web.dev/case-studies/earth-webassembly)） |
| NASA Eyes | ✗ / ✓ / ✓ | 时间穿越、天体并列对比 | 未查到 | 未查到 | 未查到（官方只说明基于浏览器） |
| CesiumJS / ion | ✓ / ✓ / ✗ | ion 提供 Reality Modeling 和 Reality Analysis；ion 有 REST API | 官方 [cesium-ai-integrations](https://github.com/CesiumGS/cesium-ai-integrations)（95★）；社区 [cesium-mcp](https://github.com/gaopengbin/cesium-mcp)（154★） | 未查到 | JavaScript、WebGL |
| TerriaJS | ✓（Leaflet）/ ✓（Cesium）/ ✗ | 数据目录与时序 | 未查到 | ✓ zh_Hans / ✓ ja（[Weblate](https://hosted.weblate.org/engage/terriajs/)） | TypeScript、Cesium、Leaflet |
| kepler.gl | ✓ / ✓（2.5D）/ ✗ | 大规模点、轨迹可视分析 | ✓ MCP（本地桥接，[README](https://github.com/keplergl/kepler.gl)） | 未查到 | React/Redux、MapLibre、deck.gl |
| OpenSpace | 部分 / ✓ / ✓ | 太空天气等科学可视化 | Lua、JS、Python 脚本接口 | 未查到 | C++ |
| Flightradar24 | ✓ / ✓（3D 视图）/ ✗ | 历史回放 | API 另售 | ✓ / ✓（[App Store](https://apps.apple.com/us/app/flightradar24-flight-tracker/id382233851)） | 未查到 |
| ADSBx / tar1090 | ✓ / ✗ / ✗ | 历史、热力图 | RapidAPI | 未查到 | tar1090：JavaScript |
| MarineTraffic | ✓ / ✗ / ✗ | Enterprise 档有制裁筛查和暗船对接（STS）检测 | 付费 API | App Store 只列 EN | 未查到 |
| Windy | ✓ / ✗ / ✗ | 多模式对比 | [API](https://api.windy.com/) | ✓ / ✓ | 未查到 |
| Zoom Earth | ✓ / ✗ / ✗ | 台风路径 | 未查到 | ✓ / ✓ | 未查到 |
| OpenInfraMap | ✓ / ✗ / ✗ | ✗ | 无（官方建议用 Overpass） | ✓ zh-Hans、zh-Hant / ✓ ja | PostGIS、Imposm3、Tegola、MapLibre |
| Electricity Maps | ✓ / ✗ / ✗ | 碳强度、潮流追踪 | 商业 API | 未查到 | 解析器：Python |
| QGIS | ✓ / ✓ / ✗ | 完整 GIS 处理工具 | Python / C++ API；社区 [qgis_mcp](https://github.com/jjsantos01/qgis_mcp)（1,164★） | 未逐项核实 | C++、Python |
| ArcGIS Earth | ✓ / ✓ / ✗ | 通视、视域、高程剖面、军标符号 | Automation API | App Store 列有 JA | 未查到 |
| ArcGIS Pro | ✓ / ✓ / ✗ | 专业 GIS | ArcPy 等（未逐项核实） | 未逐项核实 | 未查到 |
| Palantir Gotham | 未 / ✓（混合现实）/ ✗ | AI 杀伤链、传感器自主调度 | 未查到 | 未查到 | 未查到 |
| ATAK-CIV | ✓ / 未 / ✗ | 战术协同 | 插件 | 未查到 | Java（Android） |

### 1D. 用户评价里反复出现的优点与抱怨（只列查到出处的）

| 竞品 | 优点 | 抱怨 |
|---|---|---|
| World Monitor | 星标 91k，增长极快（[API](https://api.github.com/repos/koala73/worldmonitor)） | 有人质疑“成千上万个类似项目，凭什么选你”，也有人批评 GPL 类传染式许可（[HN](https://news.ycombinator.com/item?id=47124040)）；有人嫌信息量太大、看着累，于是另写了一个 TUI（[HN Algolia 摘要](https://hn.algolia.com/?q=worldmonitor)）；桌面版有面板不工作的反馈（[#75](https://github.com/koala73/worldmonitor/issues/75)） |
| ShadowBroker | 曾登 HN 首页（312 分）；用 NAC-P 推算 GPS 干扰区被评价为“brilliant”（[HN](https://news.ycombinator.com/item?id=47300102)） | Windows 和 Mac 上跑不起来，缺 Key 时界面直接空白；首个提交把 `.env` 泄露进了 zip；被批评“vibe coded”；评论建议给每个数据源标“最后更新”时间（同一 HN 帖）；Windows 11 启动报错（[#10](https://github.com/BigBodyCobain/Shadowbroker/issues/10)、[#319](https://github.com/BigBodyCobain/Shadowbroker/issues/319)），Docker 版启动不了（[#150](https://github.com/BigBodyCobain/Shadowbroker/issues/150)） |
| God's Eye View | 登上 GitHub Trending 第 1、Product Hunt 当日第 8（[README](https://github.com/bilawalsidhu/gods-eye-view)） | 欧盟 / EEA 地区用不了 Google 3D Tiles（[#71](https://github.com/bilawalsidhu/gods-eye-view/issues/71)） |
| Liveuamap | — | App Store 评分 2.9 / 5（237 个评分）（[App Store](https://apps.apple.com/us/app/liveuamap/id1003808504)） |
| Google Earth | — | Web 版“对任何严肃项目都没用”（顶点上限 25 万），Pro 停止新下载“影响成千上万家公司”（[TechRadar 引述论坛和 Reddit](https://www.techradar.com/computing/the-impact-to-thousands-of-companies-across-industries-will-be-huge-google-earth-pro-for-desktop-is-being-discontinued-and-some-users-are-furious)）；iOS 评分 4.0（[App Store](https://apps.apple.com/us/app/google-earth/id293622097)） |
| kepler.gl | 被当作 CARTO 的免费替代（“CARTO 销售差、定价贵且不透明”）（[HN](https://news.ycombinator.com/item?id=44464641)） | “真正的决策并不依赖这些漂亮图”（同一帖） |
| Flightradar24 | iOS 4.83（68.9 万个评分）（[App Store](https://apps.apple.com/us/app/flightradar24-flight-tracker/id382233851)） | 免费版广告明显变多（[Reddit](https://www.reddit.com/r/flightradar24/comments/11qxirp/ads_on_fr24/)）；网页 30 分钟超时，有专门的油猴脚本绕过（[Greasy Fork](https://greasyfork.org/en/scripts/440720-flightradar24-bypass-timeout)） |
| ADS-B Exchange | 不过滤、抗审查（[WIRED](https://www.wired.com/story/ads-b-exchange-jetnet-sale/)） | 被私募收购后大量接收站断开（[HN](https://news.ycombinator.com/item?id=34520355)）；Tailvision App 评分 3.07（[App Store](https://apps.apple.com/us/app/tailvision-by-ads-b-exchange/id6781873162)） |
| MarineTraffic | iOS 4.74（6.5 万个评分）（[App Store](https://apps.apple.com/us/app/marinetraffic-ship-tracking/id563910324)） | 希望有“零限制”的社区或政府服务，不满“社区接收站被商业化利用”（[HN](https://news.ycombinator.com/item?id=20207623)） |
| Windy | 被称为“最喜欢的 App”，体验胜过其他天气站（[HN](https://news.ycombinator.com/item?id=37187760)）；iOS 4.82（[App Store](https://apps.apple.com/us/app/windy-com-weather-radar/id1161387262)） | 有人怀疑本地预报准确度（同一 HN 帖） |
| Zoom Earth | iOS 4.85（[App Store](https://apps.apple.com/us/app/zoom-earth-weather-forecast/id1531561063)） | 放大后影像并非实时，部分地区是旧图（[HN](https://news.ycombinator.com/item?id=23901252)） |
| OpenInfraMap | 用户觉得电网、海缆的连接关系“很迷人”（[HN](https://news.ycombinator.com/item?id=46536866)） | 有人担心战时安全、被恐怖分子利用；新西兰等地数据陈旧（同一帖） |
| Electricity Maps | “实时世界地图是互联网上最酷的东西之一”（[HN](https://news.ycombinator.com/item?id=37197903)） | 有人质疑准确性，例如希腊燃煤比例显示为 0%（同一帖） |
| QGIS | 企业选型时有人推荐 QGIS 而不是 ArcGIS；能流畅显示数 GB 的 TIFF（[HN](https://news.ycombinator.com/item?id=45224156)） | 界面亟需大改；macOS 安装包长期过时（同一帖） |
| ArcGIS Earth | — | iOS 3.51（45 个评分）（[App Store](https://apps.apple.com/us/app/arcgis-earth/id1442724282)） |
| TerriaJS / OpenSpace / NASA Eyes / Gotham / TAK | 未查到有代表性的公开评价 | 未查到 |

---

## 2. 四类竞品总结

**第 1 类：OSINT / 态势感知仪表盘。** 这一类在 2026 年非常拥挤：World Monitor 9.1 万星，God's Eye View 6.7 万星，ShadowBroker 1.2 万星，HN 上甚至有人说“我需要一个 OSINT 仪表盘的仪表盘”（[HN](https://news.ycombinator.com/item?id=47300102)）。共同强项是多源聚合、暗色“情报风”界面、自带 AI 和 Agent 接口。World Monitor 和 God's Eye View 都已经有 MCP，ARGOS 也在最贵的一档卖 MCP。共同短板有三个：数据上游依赖免费 Key，缺 Key 时会静默失败；安装与运维脆弱（ShadowBroker 的 issue 集中在这里）；分析深度停留在“聚合 + 新闻关联”，几乎没有基于物理模型的推演。商业产品（Liveuamap、ARGOS）走“免费地图 + 订阅解锁”的模式，体验和口碑差别很大。

**第 2 类：三维地球与可视化框架。** Google Earth 和 NASA Eyes 在影像、三维城市和航天叙事上近乎垄断。CesiumJS、kepler.gl、TerriaJS 是成熟的开源底座，许可证宽松（Apache-2.0 或 MIT），社区稳定。共同短板是它们只做“画布”，不带实时多域数据。Google 在收缩桌面端，Earth Pro 2027 年起停止新下载，这给“桌面三维地球”留出了空档。太阳系方向只有 NASA Eyes（Web、闭源）和 OpenSpace（C++ 桌面、MIT）在做，没有和地球态势打通。

**第 3 类：单域实时追踪平台。** 每家都在自己那一个域做深：FR24 有 68.9 万个评分，MarineTraffic 有卫星 AIS，Windy 有多模式气象，Electricity Maps 有官方电网数据。护城河是自建接收网络或数据授权，以及移动端体验。共同短板是只覆盖单一域，核心数据和历史都在付费墙后面（FR24 免费版只给 7 天历史，MarineTraffic 免费版只显示近岸），而且大多闭源，开源的只有 tar1090、adsb.lol、OpenInfraMap 和 Electricity Maps 的解析器。

**第 4 类：桌面 GIS 与专业情报平台。** QGIS 和 ArcGIS 系列提供完整的 GIS 分析能力，ArcGIS Earth 免费就带通视、视域和军标。Palantir Gotham 代表政府和军方级别的决策系统。它们的门槛在于学习成本（QGIS 的界面被诟病）、价格（ArcGIS Pro 按年订阅）和合规（Gotham 在德国涉及违宪判决）。这类产品本身不提供开箱即用的实时全球态势。

---

## 3. GGIP 的差异化

> 前提：GGIP 的能力来自 README，未经第三方验证。下面是“与公开资料对照后”的判断。

### 3.1 相对第 1 类（OSINT 仪表盘）

**独有或明显更强：**
1. **太阳系工作区（DE440、约 100 个天体）和地球态势在同一个应用里切换视角。** World Monitor、ShadowBroker、God's Eye View 的公开资料里都没有太阳系视图（见 1C 表）。
2. **基于效应标度律的物理推演**：核打击、地震、洪水、海啸、野火、风暴、疏散，并能叠加实时 ADS-B、AIS 和机场数据。World Monitor 的 Scenario Engine 偏供应链和制裁，属于经济冲击类（[docs](https://www.worldmonitor.app/docs/documentation)）；其他几家只做到“聚合 + 关联”。
3. **地形与场地分析**：坡度、坡向、挖填方、视域、雨滴流向、城市热环境。这几家 OSINT 仪表盘的 README 都没有。
4. **数据域完整度**：生物多样性（GBIF、OBIS）和经济宏观在 World Monitor、ShadowBroker、God's Eye View 里都没有完整覆盖（见 1B 表）。

**不是独有、不要宣传成卖点的：**
- MCP：World Monitor 和 God's Eye View 都有。
- 中日双语：World Monitor 和 God's Eye View 都有 zh 与 ja。
- 军工风界面：ShadowBroker 就是这个风格。
- 数据口径诚实：World Monitor 有新鲜度追踪器，会报告“情报缺口”（[Data Sources](https://www.worldmonitor.app/docs/data-sources)）。

**明显落后、开源后最可能被拿来比较的：**
1. **分发和平台**：World Monitor 提供 Win、mac、Linux 三平台 Tauri 安装包（Windows setup.exe 44 MB）、Docker 一键脚本和线上 Demo（[release v2.11.8](https://github.com/koala73/worldmonitor/releases/latest)）。GGIP 只有 Windows，而且是 Electron + 内置 Python，体积和维护成本会被直接拿来对比。
2. **AI 体验**：World Monitor 有每日 AI 简报、本地 Ollama 和 SDK 生态；God's Eye View 有语音和写实 3D。GGIP 的 20 个 MCP 工具在数量和体验上都不占优。
3. **渲染性能**：GGIP 已知每帧约 5.5k 次 draw call。ShadowBroker 作者在 HN 上专门讲过 3 万个要素导致浏览器崩溃、后来做了视口裁剪和压缩（[HN](https://news.ycombinator.com/item?id=47300102)），用户会拿同样的标准来测。
4. **品牌和社区**：GGIP 从 0 星起步，这一类已经极度拥挤，HN 上已有“凭什么选你”的质疑（[HN](https://news.ycombinator.com/item?id=47124040)）。

### 3.2 相对第 2 类（三维地球与框架）

**更强：** 实时多域数据、推演和太阳系在一个应用里，这是“开箱即用的态势应用”，而 Cesium、Terria、kepler 都只是框架。Google Earth 不带实时层，桌面 Pro 也在收缩。

**落后：**
1. 影像和三维城市质量比不上 Google 写实 3D。God's Eye View 已经接入 Google 3D，但受 EEA 限制（[Google EEA](https://developers.google.com/maps/comms/eea/map-tiles)）。
2. 太阳系的科学精度和任务覆盖很难追上 NASA Eyes（126+ 个任务，1949–2049）和 OpenSpace（有学术论文支撑）。
3. GGIP 同时用 MapLibre、Cesium 和 deck.gl 三套引擎，维护负担比单引擎项目重。

### 3.3 相对第 3 类（单域追踪）

**更强：** 跨域叠加和联动，例如推演结果直接作用到实时航迹和船舶上；不需要账号；没有付费墙。

**落后（用户一定会比）：**
1. 数据深度：没有自建接收网，也没有卫星 AIS，历史回放和覆盖率比不上 FR24、MarineTraffic。
2. 稳定性：依赖公网免 Key 的上游，会被限流或中断。OpenSky 明确要求“在线运营使用”必须先取得书面许可（[OpenSky ToU](https://opensky-network.org/about/terms-of-use)）。
3. 移动端：单域产品的移动 App 评分都在 4.7 以上，GGIP 没有移动端。

### 3.4 相对第 4 类（GIS 与专业平台）

**更强：** 零学习成本的态势总览，自带大量公开数据，免费。

**落后：** 分析不具备专业 GIS 的严谨性（坐标系、精度、可审计性）。推演只是“公开标度律估算”，不能宣传成决策级工具，否则会被专业用户质疑科学边界。

---

## 4. 开源与发布建议（可执行）

1. **README 采用“30 秒能看懂”的结构**，参照 World Monitor 和 God's Eye View：一句话定位 → Hero 截图或 GIF → 在线 Demo 按钮 → 各平台下载按钮 → Quick Start（一条命令）→ 功能表 → 数据源与 Key 表（标出哪些免费、哪些要 Key、哪些需要授权，God's Eye View 用 🟢🟡🔴 标注，[README](https://github.com/bilawalsidhu/gods-eye-view)）→ 支持状态表（World Monitor 的 Support Status）→ 许可证与第三方声明。同时提供 README.zh-CN 和 README.ja-JP，World Monitor 首行就是语言切换（[README](https://github.com/koala73/worldmonitor)）。
2. **上线一个只读 Demo**，参照 ShadowBroker 的 look-only 预览，并写清“预览版和完整版的区别”（[README](https://github.com/BigBodyCobain/Shadowbroker)）。Demo 默认关闭需要授权的图层（见第 5 节）。再配三段 30–60 秒的短视频：三工作区视角切换、推演叠加实时航迹、MCP 调用演示。
3. **许可证建议选 AGPL-3.0（如需保留商业空间，可选 AGPL + 商业双授权），而不是 GPL-3.0。**
   - 同类项目的情况：World Monitor 用 AGPL-3.0-only 并另售商业授权（[docs](https://www.worldmonitor.app/docs/documentation)）；ShadowBroker 用 AGPL-3.0；Electricity Maps 从 v1.5.0 起由 MIT 改为 AGPL-3.0（[README](https://github.com/electricitymaps/electricitymaps-contrib)）；Ushahidi 用 AGPL-3.0-or-later（[LICENSE](https://github.com/ushahidi/platform/blob/develop/LICENSE.md)，734★）；QGIS 用 GPL-2.0+；ATAK-CIV 用 GPL-3.0。
   - 理由：GGIP 主要以“自托管 Web 服务”的形态运行。GPL 只在“分发”时触发开源义务，别人把它套壳成 SaaS 不需要公开修改。AGPL 第 13 条要求通过网络提供服务的修改版向用户提供源码（[AGPL 原文](https://www.gnu.org/licenses/agpl-3.0.txt)）。
   - 代价：有人会因为 copyleft 而拒用（[HN 例子](https://news.ycombinator.com/item?id=47124040)）。
   - 注意：CC BY-NC-SA 素材不能混进代码许可证里，见第 5 节。
4. **Windows 分发组合**：
   - GitHub Releases 附 SHA256SUMS 和签名文件（ShadowBroker 附了 `.sig` 和 `SHA256SUMS.txt`，[release](https://github.com/BigBodyCobain/Shadowbroker/releases/latest)）；
   - 提交到 winget-pkgs，并注意二进制会被扫描，被判为 PUA 就会被拒（[winget 文档](https://learn.microsoft.com/en-us/windows/package-manager/package/repository)）；
   - 可选上 Scoop；
   - 代码签名可用 Azure Artifact Signing（$9.99/月起），或申请 SignPath 的开源免费签名（[SignPath](https://about.signpath.io/product/open-source)）。EV 证书已经不能绕过 SmartScreen，信誉要靠下载量积累，所以要提前告知早期用户可能看到警告（[Microsoft](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/smartscreen-reputation)）；
   - 如果 Python 后端用 PyInstaller 打包，按官方建议自行编译 bootloader，降低杀毒软件误报（[PyInstaller](https://pyinstaller.org/en/stable/bootloader-building.html)、[#8164](https://github.com/pyinstaller/pyinstaller/issues/8164)）。
5. **评估从 Electron 换到 Tauri，或者至少公开安装包体积目标。** 同类的 World Monitor 和 ShadowBroker 都用 Tauri，Windows 安装包分别是 44 MB 和 75 MB。安装包体积会被直接比较。
6. **把数据源状态透明化做成功能**：每个图层显示上游、更新时间、Key 状态和许可类别（非商业、需要授权、开放）；缺 Key 时不能静默空白（ShadowBroker 在 HN 上的教训）。另外发布 `docs/OUTBOUND_DATA.md`，列出会访问哪些第三方（参照 ShadowBroker）。
7. **MCP 按许可分级**：参照 World Monitor “OpenSky 数据只用于显示，不出现在 API、MCP 输出里”的做法（[pricing](https://www.worldmonitor.app/docs/pricing)），把 ACLED、OpenSky 等受限数据从 MCP 工具的输出中排除，或者默认关闭。
8. **社区运营**：用 Weblate 托管翻译（TerriaJS 和 OpenInfraMap 都这么做，[Terria Weblate](https://hosted.weblate.org/engage/terriajs/)）；开 Discussions 或 Discord；设 `good first issue` 和“数据源适配器”贡献模板（参照 Electricity Maps 社区写 parser 的模式）。
9. **性能先做基线再发布**：公开 draw call 和 FPS 基准页，以及“低配模式”（合并图层、按视口裁剪、静态层改用矢量瓦片，HN 上有人推荐 PMTiles 和 Martin，[HN](https://news.ycombinator.com/item?id=47300102)），先把“跑不动”的声音挡在前面。
10. **定位措辞克制**：推演写成“公开标度律估算，非工程或决策级”；不用“full-spectrum GEOINT”这种容易被专业人士纠正的说法（[HN 例子](https://news.ycombinator.com/item?id=47300102)）。

---

## 5. 风险提示（附真实案例）

### 5.1 数据源条款与许可证冲突

| 风险点 | 条款事实 | 对 GGIP 的影响与建议 |
|---|---|---|
| **EOX Sentinel-2 cloudless 2024（CC BY-NC-SA 4.0）** | 2018 年及以后的年份是 CC BY-NC-SA 4.0，任何商业用途都要买授权（Viewing Ready 往年版本每个年份 €5,000，2025 年版 €6,000）；**商业生产应用禁止调用公共 WMS/WMTS**；政府内部使用、免费增值或付费 App 都不算非商业；截图和视频必须嵌入署名（[EOX FAQ](https://cloudless.eox.at/documentation/faq)） | GNU 认为 CC NC 系列“不算自由许可”（[GNU license list](https://www.gnu.org/licenses/license-list.html)），所以 **不能把这些瓦片或派生物打包进 GPL/AGPL 发行物**。建议：只作为运行时可选图层，默认关闭或标注“仅非商业”；导出功能自动加署名；商业部署默认改用 2016 年版（CC BY 4.0，可商用）。 |
| **Esri World Imagery / Wayback** | 不用 Esri 软件的应用要购买 ArcGIS Online 订阅；不得系统性抓取、再分发或自托管瓦片；Living Atlas 内容不得用于商业产品（[Esri ToU 摘要](https://www.esri.com/content/dam/arcgisonline/docs/tou_summary.pdf)）；必须显示“Powered by Esri”和数据提供方署名（[Esri 署名](https://developers.arcgis.com/documentation/esri-and-data-attribution/interactive-maps/)） | GGIP 默认把 Esri 影像和 EOX 叠加、内置 195+ 个 Wayback 版本，这在法律上有风险。建议改成用户自填 ArcGIS Key，并禁止任何预取或缓存打包。 |
| **ACLED** | 2026-11-01 版 EULA：商业实体必须先取得企业许可；对外发布的材料必须是“转化性”的，不能被反推出原始数据；**不得提供对原始内容的直接访问**；第 7 节禁止 AI、Agent 或机器人绕过官方 API 访问，禁止把内容用作模型的知识库输入（[ACLED EULA](https://acleddata.com/eula)） | GGIP 的 MCP 如果把 ACLED 原始事件交给 AI 智能体，很可能违约。建议从 MCP 输出中排除 ACLED，界面只展示聚合结果，并按 [Attribution Policy](https://acleddata.com/contentusage) 署名。 |
| **OpenSky** | 只授权非营利研究和教育用途；**在线产品或自动化系统里运营性使用 REST API 需要书面许可，非营利机构也一样**；发表时要引用并告知 OpenSky（[OpenSky ToU](https://opensky-network.org/about/terms-of-use)） | 公共 Demo 和默认开启的轮询都可能构成“运营性使用”。建议默认接社区 ADS-B（adsb.lol 的数据按 ODbL，见 [World Monitor](https://www.worldmonitor.app/docs/data-sources)），OpenSky 由用户自己的账号开启。 |
| **AISStream** | 官网没有公开 ToS；GitHub 上关于商业使用的 issue 一直没有答复（[#16](https://github.com/aisstream/aisstream/issues/16)、[#44](https://github.com/aisstream/aisstream/issues/44)） | 商用、公开展示和再分发都处于灰色地带。建议标“条款未明”，只连服务端，不再分发原始数据流。 |
| **ADS-B Exchange 历史争议** | 2023 年被 JETNET（私募背景）收购，接收站从 11,000 个几小时内降到 9,500 个，社区出走到 adsb.fi、adsb.lol、airplanes.live（[WIRED](https://www.wired.com/story/ads-b-exchange-jetnet-sale/)、[Airplanes.live](https://airplanes.live/history-and-moving-forward/)） | 社区数据源的所有权和条款可能突然变化。建议在数据层抽象出“ADS-B 提供方”，可以随时切换。 |
| **Blitzortung、iNaturalist 等非商业源** | GGIP README 自己写明 Blitzortung 仅限非商业使用 | 和 EOX 一样，放进“非商业图层”分组，商业模式下自动禁用。 |

### 5.2 地图服务商 ToS

- **OSM 官方瓦片**：必须带可识别的 User-Agent 和 Referer；**禁止批量下载、预取或“离线下载”功能**；违规可能被直接封禁，商业服务要做好随时被断开的准备（[OSMF Tile Policy](https://operations.osmfoundation.org/policies/tiles/)）。Electron 里的 Python 后端如果用 `python-requests` 的默认 UA，会被直接封掉。
- **Google**：从 2025-07-08 起，EEA 计费项目调用 Map Tiles API 的写实 3D Tiles 会返回 403（[Google EEA](https://developers.google.com/maps/comms/eea/map-tiles)），God's Eye View 已有用户受影响（[#71](https://github.com/bilawalsidhu/gods-eye-view/issues/71)）。
- **Bing**：Bing Maps for Enterprise 的 Basic 和免费账号已在 2025-06-30 停用（[Bing Blog](https://blogs.bing.com/maps/2025/6/Bing-Maps-for-Enterprise-Basic-Account-shutdown-June-30%2C2025/)）。GGIP 的“可选 Bing”需要确认是否还能用。
- **Cesium ion**：Community 版只限个人和非商业用途；年收入或融资超过 $5 万、政府项目、有资助的教育研究都要付费（[Cesium pricing](https://cesium.com/platform/cesium-ion/pricing/)）。
- **CARTO 底图**：今天没有核实其 basemap 条款（未查到），发布前要单独确认。

### 5.3 出口管制、敏感地区标注、军事追踪争议

1. **中国大陆的地图审核**：向社会公开的地图原则上要送审、取得审图号，并在页面上标注；国界要按标准样图绘制，错绘国界、漏绘岛屿、未经审核就公开都算“问题地图”（[地图审核管理规定](https://www.gov.cn/zhengce/2019-08/13/content_5711407.htm)、[地图管理条例](https://www.gov.cn/zhengce/zhengceku/2015-12/14/content_10403.htm)、[公开地图内容表示规范](https://www.gov.cn/gongbao/content/2023/content_5752310.htm)、[App 登载地图的通知](https://www.gov.cn/zhengce/zhengceku/202405/content_6950568.htm)）。GGIP 默认使用境外底图，又内置中华民国国防部的台海军事活动图层，如果作者在大陆公开发布或运营 Demo，风险很高。建议先咨询当地法律意见，Demo 托管在境外，默认关闭敏感图层。
2. **中国对 ADS-B 的整治**：2021 年央视报道没收数百台 ADS-B 设备，两天后 Flightradar24 从中国应用商店下架（[SCMP](https://www.scmp.com/tech/policy/article/3155895/chinas-crackdown-flight-tracking-devices-leaves-companies-and-hobbyists)）；国安部后来也警告过航空爱好者（[BBC 中文](https://www.bbc.com/zhongwen/simp/chinese-news-67931646)）。GGIP 支持“本地 ADS-B/AIS 接收站”，需要在文档里提示当地法规。
3. **军事目标追踪和打码**：FR24 应要求屏蔽部分军方和政府航空器（[FR24](https://support.fr24.com/support/solutions/articles/3000117426-why-is-some-aircraft-information-limited-or-not-visible-)），FAA 也有 LADD 计划（[FAA](https://www.faa.gov/pilots/ladd)）。乌克兰 2022 年刑法新增第 114-2 条，战时擅自公开军队位置可判 5–8 年（[Rada 法律文本](https://zakon.rada.gov.ua/laws/show/2160-20)）。2018 年 Strava 热力图暴露了军事基地（[Guardian](https://www.theguardian.com/world/2018/jan/28/fitness-tracking-app-gives-away-location-of-secret-us-army-bases)）。OpenInfraMap 也被 HN 用户质疑“战时不安全”（[HN](https://news.ycombinator.com/item?id=46536866)）。建议在 README 写明可接受用途，并提供“敏感图层延迟显示或模糊”的选项。
4. **个人行踪争议**：2022 年 12 月 Twitter 以“实时位置”规则封禁 @ElonJet 和报道此事的记者（[AP](https://apnews.com/article/elon-musk-technology-business-social-media-13119e8cc9bbc15a886369263b29087a)）。追踪私人飞机或船只会招来平台和法律压力。
5. **地名和边界的本地化**：Google 按用户所在国家显示不同的名称和边界，例如“Gulf of America”（[DW](https://www.dw.com/en/gulf-of-america-how-google-maps-handles-controversial-geography/a-71432971)、[Google 帮助](https://support.google.com/maps/answer/3145721)）。GGIP 的三语界面会遇到同样的问题，建议做成可配置的“边界视角”，并加免责声明。
6. **审查与封锁**：Liveuamap 自己维护了一张被各国封锁的地图，2026-11-27 当天就发布了在土耳其流量骤降、疑似再次被封的通告（[Liveuamap](https://isblocked.liveuamap.com/)）。
7. **美国出口管制**：BIS 在 2020 年把“用深度卷积神经网络自动分析地理影像”的软件列入 0D521 临时管制，该管制在 2023-01-06 到期失效（[Federal Register](https://www.federalregister.gov/documents/2020/01/06/2019-27649/addition-of-software-specially-designed-to-automate-the-analysis-of-geospatial-imagery-to-the-export)）。公开发布、不限制传播的开源代码通常不受 EAR 管辖（[15 CFR 734.7](https://www.ecfr.gov/current/title-15/subtitle-B/chapter-VII/subchapter-C/part-734/section-734.7)、[Linux Foundation](https://bestpractices.linuxfoundation.org/regulatory/export/ear-oss.html)）。GGIP 目前不做影像 AI 识别，风险较低；以后如果加入，需要重新评估。
8. **情报平台的合规先例**：德国联邦宪法法院 2023-02-16 裁定，黑森州和汉堡州允许警方自动化数据分析的条款违宪；黑森州使用的就是基于 Palantir Gotham 的 hessenDATA（[BVerfG](https://www.bundesverfassungsgericht.de/SharedDocs/Pressemitteilungen/EN/2023/bvg23-018.html)）。“情报”定位的产品会面临隐私审视。

---

## 6. 来源清单（访问日期都是 2026-11-27）

**GitHub API / 仓库**
1. https://api.github.com/repos/koala73/worldmonitor · https://github.com/koala73/worldmonitor
2. https://api.github.com/repos/BigBodyCobain/Shadowbroker · https://github.com/BigBodyCobain/Shadowbroker · https://github.com/BigBodyCobain/Shadowbroker/releases/latest
3. https://api.github.com/repos/bilawalsidhu/gods-eye-view · https://github.com/bilawalsidhu/gods-eye-view/blob/main/LICENSE · https://github.com/bilawalsidhu/gods-eye-view/tree/main/src/i18n/locales
4. https://api.github.com/repos/CesiumGS/cesium · https://github.com/CesiumGS/cesium-ai-integrations · https://github.com/gaopengbin/cesium-mcp
5. https://api.github.com/repos/TerriaJS/terriajs · https://hosted.weblate.org/engage/terriajs/
6. https://api.github.com/repos/keplergl/kepler.gl
7. https://api.github.com/repos/OpenSpace/OpenSpace · https://github.com/OpenSpace/OpenSpace/blob/master/LICENSE.md
8. https://api.github.com/repos/wiedehopf/tar1090 · https://api.github.com/repos/adsblol/api
9. https://api.github.com/repos/openinframap/openinframap · https://openinframap.org/about
10. https://api.github.com/repos/electricitymaps/electricitymaps-contrib
11. https://api.github.com/repos/qgis/QGIS · https://github.com/jjsantos01/qgis_mcp
12. https://api.github.com/repos/deptofdefense/AndroidTacticalAssaultKit-CIV
13. https://api.github.com/repos/ushahidi/platform · https://github.com/liveuamap/liveuamap
14. https://github.com/koala73/worldmonitor/releases/latest · https://github.com/koala73/worldmonitor/tree/main/src/locales
15. GitHub Issues：worldmonitor [#75](https://github.com/koala73/worldmonitor/issues/75)；Shadowbroker [#10](https://github.com/BigBodyCobain/Shadowbroker/issues/10) [#150](https://github.com/BigBodyCobain/Shadowbroker/issues/150) [#319](https://github.com/BigBodyCobain/Shadowbroker/issues/319)；gods-eye-view [#71](https://github.com/bilawalsidhu/gods-eye-view/issues/71)；aisstream [#16](https://github.com/aisstream/aisstream/issues/16) [#44](https://github.com/aisstream/aisstream/issues/44)；pyinstaller [#8164](https://github.com/pyinstaller/pyinstaller/issues/8164)

**官方产品、定价与条款**
16. https://www.worldmonitor.app/docs/documentation · https://www.worldmonitor.app/docs/pricing · https://www.worldmonitor.app/docs/data-sources
17. https://me.liveuamap.com/welcome?lang=en · https://liveuamap.com/promo/api · https://isblocked.liveuamap.com/
18. https://argosatlas.com/en/pricing/
19. https://www.google.com/earth/about/versions/ · https://web.dev/case-studies/earth-webassembly
20. https://eyes.nasa.gov/apps/solar-system/ · https://science.nasa.gov/eyes/faq/ · https://www.jpl.nasa.gov/news/explore-the-solar-system-with-nasas-new-and-improved-3d-eyes/
21. https://cesium.com/platform/cesium-ion/pricing/
22. https://www.flightradar24.com/premium · https://support.fr24.com/support/solutions/articles/3000117426-why-is-some-aircraft-information-limited-or-not-visible-
23. https://www.adsbexchange.com/data-products/ · https://store.adsbexchange.com/products/monthly-ad-free-adsbexchange-subscription · https://store.adsbexchange.com/products/annual-ad-free-adsbexchange-subscription · https://rapidapi.com/adsbx/api/adsbexchange-com1/pricing
24. https://www.marinetraffic.com/en/online-services/plans（今天返回 500）
25. https://zoom.earth/pro/ · https://api.windy.com/
26. https://help.electricitymaps.com/en/articles/13169258-pricing-and-custom-options
27. https://www.esri.com/en-us/arcgis/products/arcgis-earth/overview · https://www.esri.com/en-us/arcgis/products/arcgis-pro/buy · https://www.esri.com/content/dam/arcgisonline/docs/tou_summary.pdf · https://developers.arcgis.com/documentation/esri-and-data-attribution/interactive-maps/
28. https://www.palantir.com/platforms/gotham/
29. https://cloudless.eox.at/documentation/faq
30. https://opensky-network.org/about/terms-of-use
31. https://acleddata.com/eula · https://acleddata.com/contentusage
32. https://operations.osmfoundation.org/policies/tiles/
33. https://developers.google.com/maps/comms/eea/map-tiles · https://support.google.com/maps/answer/3145721
34. https://blogs.bing.com/maps/2025/6/Bing-Maps-for-Enterprise-Basic-Account-shutdown-June-30%2C2025/
35. https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/smartscreen-reputation · https://learn.microsoft.com/en-us/windows/package-manager/package/repository · https://about.signpath.io/product/open-source · https://pyinstaller.org/en/stable/bootloader-building.html
36. https://www.gnu.org/licenses/agpl-3.0.txt · https://www.gnu.org/licenses/license-list.html
37. https://www.faa.gov/pilots/ladd

**应用商店（iTunes Search/Lookup API 与商店页）**
38. https://apps.apple.com/us/app/flightradar24-flight-tracker/id382233851 · https://apps.apple.com/us/app/marinetraffic-ship-tracking/id563910324 · https://apps.apple.com/us/app/windy-com-weather-radar/id1161387262 · https://apps.apple.com/us/app/zoom-earth-weather-forecast/id1531561063 · https://apps.apple.com/us/app/google-earth/id293622097 · https://apps.apple.com/us/app/liveuamap/id1003808504 · https://apps.apple.com/us/app/tailvision-by-ads-b-exchange/id6781873162 · https://apps.apple.com/us/app/arcgis-earth/id1442724282

**社区评价**
39. HN：https://news.ycombinator.com/item?id=47300102 · https://news.ycombinator.com/item?id=47124040 · https://hn.algolia.com/?q=worldmonitor · https://news.ycombinator.com/item?id=44464641 · https://news.ycombinator.com/item?id=45224156 · https://news.ycombinator.com/item?id=23901252 · https://news.ycombinator.com/item?id=20207623 · https://news.ycombinator.com/item?id=37187760 · https://news.ycombinator.com/item?id=34520355 · https://news.ycombinator.com/item?id=46536866 · https://news.ycombinator.com/item?id=37197903
40. Reddit：https://www.reddit.com/r/flightradar24/comments/11qxirp/ads_on_fr24/ ；Greasy Fork：https://greasyfork.org/en/scripts/440720-flightradar24-bypass-timeout

**第三方整理（价格等，非官方）**
41. https://argosatlas.com/en/blog/is-flightradar24-free/ · https://godsviewai.com/blog/is-flightradar24-free · https://argosatlas.com/en/blog/is-marinetraffic-free/ · https://iosapplists.com/windy-com-review/ · https://scoredapps.com/apps/windy-com/ · https://terra-lab.ai/blog/arcgis-pro-pricing （注：ARGOS ATLAS 和 GodsView 自己就是 OSINT 地图竞品，其比较文章有立场）

**新闻、法规与案例**
42. https://www.wired.com/story/ads-b-exchange-jetnet-sale/ · https://airplanes.live/history-and-moving-forward/
43. https://www.techradar.com/computing/the-impact-to-thousands-of-companies-across-industries-will-be-huge-google-earth-pro-for-desktop-is-being-discontinued-and-some-users-are-furious
44. https://www.scmp.com/tech/policy/article/3155895/chinas-crackdown-flight-tracking-devices-leaves-companies-and-hobbyists · https://www.bbc.com/zhongwen/simp/chinese-news-67931646
45. https://www.gov.cn/zhengce/2019-08/13/content_5711407.htm · https://www.gov.cn/zhengce/zhengceku/2015-12/14/content_10403.htm · https://www.gov.cn/gongbao/content/2023/content_5752310.htm · https://www.gov.cn/zhengce/zhengceku/202405/content_6950568.htm
46. https://zakon.rada.gov.ua/laws/show/2160-20
47. https://www.theguardian.com/world/2018/jan/28/fitness-tracking-app-gives-away-location-of-secret-us-army-bases
48. https://apnews.com/article/elon-musk-technology-business-social-media-13119e8cc9bbc15a886369263b29087a
49. https://www.dw.com/en/gulf-of-america-how-google-maps-handles-controversial-geography/a-71432971
50. https://www.federalregister.gov/documents/2020/01/06/2019-27649/addition-of-software-specially-designed-to-automate-the-analysis-of-geospatial-imagery-to-the-export · https://www.ecfr.gov/current/title-15/subtitle-B/chapter-VII/subchapter-C/part-734/section-734.7 · https://bestpractices.linuxfoundation.org/regulatory/export/ear-oss.html
51. https://www.bundesverfassungsgericht.de/SharedDocs/Pressemitteilungen/EN/2023/bvg23-018.html

---
*说明：GGIP 自身的能力（三工作区、MCP 20 个工具、每帧约 5.5k draw call 等）来自用户提供的 README，未独立验证。本文不构成法律意见；第 5 节涉及的许可、地图审核和出口管制问题，发布前建议咨询专业律师。*
