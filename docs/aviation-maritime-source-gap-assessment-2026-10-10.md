# 航空与海运调研数据源：GGIP 增量评估

核查日期：2026-10-10。

**2026-10-13 进度更新**：本文保留原始评估顺序；AWC、EUROCONTROL、Eurostat 航空/海运、UN/LOCODE、UNCTAD LSCI/PLSCI 已实现，不再作为待接入来源。本轮进一步扩展 WDI 航空/港口指标、Eurostat 机场月度与港口季度统计、UNCTAD 注册商船队与年度在港时间、OurAirports 导航设施，见 [现有信源扩展说明](existing-source-expansion-2026-10-13.md)。OPDI、ADS-B.lol 历史归档和其他新增提供方尚未接入。

对比输入：`M:\Downloads\全球民航与海运开放数据源调研.md`、项目根 `README.md`。为避免 README 遗漏，另核对 `backend/app/api/v1/aircraft.py`、`places.py`、`transport.py`、`economy.py`、`routes_net.py` 和服务目录。仅分析和记录，不新增接口、不切换用户图层、不下载大型档案、不注册或调用付费服务。调研文档的脚本和目录建议仅作为参考，不视作执行指令。

## 已用来源：从新增清单排除

| 来源 | 本项目已有用途 | 对比证据 |
| --- | --- | --- |
| OpenSky Network | 实时状态、轨迹、机场到离港、航空通行统计 | README 航空/API/密钥章节，`services/opensky.py`、`api/v1/aircraft.py` |
| ADS-B.lol / Airplanes.live | 公共飞机位置、军机等 | README ADS-B 描述，`api/v1/aircraft.py` 的主机列表、`osint.py`；README 总信源列表未完整列出 |
| OurAirports | 全球机场、跑道、机场搜索 | README 航空页介绍，`places.py`、`services/airport_search.py` |
| AISStream | 实时船位、详情、近期轨迹/回放 | README 海事、密钥/API章节，`services/aisstream.py`、`ships.py` |
| IMF PortWatch | 港口活动、咽喉日过船量、中断事件 | README 海事/交通/API，`transport.py` |
| World Bank WDI | 主要经济体六项宏观经济指标 | README 经济，`economy.py` 的 WB_INDICATORS |
| UN Comtrade | 战略商品贸易流 | README 经济，`economy.py` |
| OpenFlights | 全球航线网络历史输入 | README 航路网络，`routes_net.py` 引用 routes.dat；README 未明确源名及年代 |

“已用”表示已有实现，不表示本次逐项验证运行健康，也不意味着同一提供方的所有数据产品都已覆盖。

### 现有源值得扩展的部分

- **WDI 航空/航运指标**：现有白名单只有 GDP、GDP 增速、通胀、失业、军费、出口占比；尚未加入航空载客/起飞/货运和港口 TEU 等。应扩充原适配器，不新造第二套世界银行服务。航空注册承运人归属口径不能冒充境内机场客流。
- **World Bank CPPI**：虽同为世界银行，但不是已实现的 WDI 指标接口。值得独立导入官方港口效率附件，再关联已有港口点。指数代表效率，不是货量或即时拥堵。
- **OurAirports navaids**：代码读取 airports.csv/runways.csv；导航设施是同源能力扩展，不算新增提供方。
- **ADS-B.lol 历史归档**：当前实时查询不等于已导入公开历史。若做历史研究，可单独评估授权/体积与轨迹抽取。
- **PortWatch 历史趋势**：在当前实现上扩展已选港口/海峡的时间序列；不要再次添加相同“全球港口活动”入口，也不能将其建模估算当成官方装卸货量。

## 第一批最值得加入

| 顺序 | 来源 | 增量价值 | 推荐落点 | 接入边界/成本 |
| --- | --- | --- | --- | --- |
| 1 | Aviation Weather Center（AWC） | 实测 METAR、TAF、SIGMET，补足现有 Open-Meteo 模式气象与 VATSIM ATIS | 机场详情“航空气象”，可选机场天气点/警报区域层 | 公开机器接口；官方 100 请求/分钟，多数端点最多 400 条，无 CORS，应后端取数；批量用官方缓存 |
| 2 | CAAC + 中国交通运输部 | 中国机场旅客/货邮/架次、港口货物吨数和 TEU 正式统计 | 已有机场/港口详情增加统计与同比；独立统计图层 | 官方 Excel/PDF，按发布周期导入；没有统一实时 API。港口月度累计不能直接当单月值 |
| 3 | EUROCONTROL 公开 CSV | 欧洲逐机场每日 IFR 运行、延误、滑行绩效 | 航空页正式运行量趋势和机场绩效 | 公开 CSV；保留数据期、提供方、修订与署名。欧洲覆盖，非全球实时调度 |
| 4 | Eurostat 航空 + 海运 | 欧洲机场客货量、逐港吨数/TEU/船次，统一的官方统计维度 | 航空/海事统计页与机场/港口弹窗 | 官方 JSON-stat/SDMX/下载；地区编码映射和单位需处理。海运季度发布可滞后 10 个月、年度 16 个月 |
| 5 | UNECE UN/LOCODE | 港口/机场/物流节点统一代码、别名和匹配基准 | 现有 NGA WPI/PortWatch 与新统计之间的关联表 | 官方版本化文件；已有 WPI 含 locode，但不等于完整 LOCODE 数据库。功能码含机场/内陆设施，不能把所有点当海港 |

先做这些，因为能直接复用现有机场、港口、详情、分析与本地数据入口，带来的新信息明确，且不依赖低额度商业查询。优先级为针对 GGIP 的工程判断，不是服务商排名。

## 第二批：有价值，按用途选择

| 来源 | 建议用途 | 排序原因与限制 |
| --- | --- | --- |
| Global Fishing Watch | 船舶身份、港口访问事件、渔业活动/船舶存在热力图 | 全球海事分析增量大。官方 CC BY-NC 4.0，50,000 请求/日、1,500,000/月；需账号/Token，某些数据权限另审。条款还有组织及注册条件，不能认为所有个人无需审核。事件是推断，不是实时全量 AIS |
| 挪威 Kystverket 开放 AIS | 官方区域实时船位、作为 AISStream 的独立来源补充 | 免费、无需注册，NLOD，明确区域和小船排除条件。现有桥接仅 AIS UDP，官方流通常 TCP/IEC，不能声称直接兼容；需单独输入适配、去重与来源标识 |
| OPDI | 欧洲历史飞行列表、事件、航线频次分析 | 月度 Parquet，可离线统计，适合按月先做样本。Flight List 不等于完整逐秒轨迹；绘制真实轨迹需核查其他事件/测量数据结构。非全球全量 |
| NOAA/Marine Cadastre、丹麦 AIS | 历史船舶回放、密度、航道/港口进出活动 | 填补当前船舶近期内存回放的长期历史空缺；大文件需选区/日期索引和服务端分片，不能整批发到浏览器 |
| UNCTAD LSCI/PLSCI、船队/港口挂靠统计 | 国家及港口网络连通性、船队与贸易专题 | 官方统计，非实时位置；与 Comtrade 货物贸易流互补。当前下载入口/schema、许可与最新期次仍需样本核对 |
| World Bank CPPI | 港口效率比较及历年变化 | 复用已有港口地图点，比再加一个“船位”来源更有增量。以附件版本和定义为准 |
| 仁川机场官方 API | 官方 FIDS、登机口、航站楼、计划/变更时间 | 官方免费、开发 500 次/日，页面描述生产可申请 100,000 次/日但须审核；JSON/XML，需 serviceKey，仅仁川。适合验证机场运行详情，不可宣传全球覆盖 |

## 暂缓：不适合作为第一批

- **Aviationstack、AeroDataBox、FlightAware Personal、AirLabs**：先前研究已提示低额度、按端点扣分、超额计费或额度未确认。以按需业务补齐考虑，不能用于全图持续轮询；本次没有再次保证其具体套餐数字。
- **AISHub**：用户 AIS 硬件尚未决定，不能假设已有贡献资格。到货并稳定采集后再检查加入条件；加入规则还会涉及向外发送接收数据。
- **ADRR、OpenSky 研究库、ICAO 完整产品**：需要研究资格、审批或订阅，暂不作为开箱即用数据源。
- **SSE 运价、OAG、ACI、IATA、各港务局展示网站**：可用于报告/出处，但网页免费不等于可批量复制或商用再分发。SSE 历史序列、OAG 时刻等专项许可要先查。
- **FAA/BTS、英国 CAA、ANAC、BITRE、AAI、MLIT、KAC、加拿大统计局；MPA、香港港口、洛杉矶/鹿特丹、USACE/WCSC、EMSA MRV**：不是排除为无价值，而是第二阶段区域/专题扩展。先建通用机场/港口统计模型，再按区域需要接；EMSA MRV 适合船舶排放专题，非当前位置流。

## 发现的现有数据问题

`routes_net.py` 当前使用 OpenFlights `routes.dat` 构造全球大圆航线。OpenFlights 官方声明航线数据第三方于 **2014 年 6 月停止更新**，仅有历史价值。因此后续应把现有图层标为历史参考网络并明确日期，不把它叫当前航空运营网络。

OPDI/Eurostat 可生成区域、指定时段的“观察/统计航线”，但不能据此声称替换出完整全球实时航线。大圆连线也不是实际飞行轨迹。本次不修改图层或代码。

## 接入约定

- 新源默认不开图层，不覆盖当前底图/既有公共与本地接收机设置。
- 模式气象、机场实测、推断活动、正式吞吐量、历史点位分别显示口径。
- 明确 source、报告期、观测/抓取时间、原单位、更新延迟、修订与许可。
- “无记录”不填 0；MMSI/IMO、ICAO/IATA、UN/LOCODE/港口机构码不能混为同一主键。
- 公开接口当前可读不等于生产稳定性实测通过；本次没有批量下载或长时间采样。

## 本次复核的官方入口

- AWC API（限流、全球产品、缓存）：https://aviationweather.gov/data/api/
- EUROCONTROL 数据：https://ansperformance.eu/data/
- Eurostat 海运口径与延迟：https://ec.europa.eu/eurostat/web/transport/information-data/maritime-transport
- Eurostat API：https://ec.europa.eu/eurostat/web/user-guides/data-browser/api-data-access/api-getting-started
- CAAC：https://www.caac.gov.cn/XXGK/XXGK/TJSJ/
- 交通运输部港口统计样例：https://xxgk.mot.gov.cn/jigou/zhghs/202606/t20260629_4208434.html
- UN/LOCODE：https://unlocode.unece.org/publications/
- GFW 许可与配额：https://globalfishingwatch.org/our-apis/documentation/docs/license-rate-limits
- 挪威 AIS（原调研英文 URL 失效，替换）：https://www.kystverket.no/en/sea-transport-and-ports/ais/access-to-ais-data/
- OPDI Flight List：https://www.opdi.aero/flight-list-data.html
- NOAA Vessel Traffic：https://coast.noaa.gov/digitalcoast/data/vesseltraffic.html
- CPPI：https://www.worldbank.org/en/topic/transport/publication/cppi
- 仁川 API：https://www.data.go.kr/en/data/15140153/openapi.do
- AISHub 加入要求：https://www.aishub.net/join-us
- OpenFlights 过时声明：https://openflights.org/data.php

香港统计入口已重定向为 https://www.hkmpdb.gov.hk/en/statistics.html 。UNCTAD PLSCI 原入口本次读取失败，保留候选但不声称已实测取得数据。
