# 宏观人口、经济与运输扩展

## 本轮实现

复用 World Bank WDI，沿用现有宏观查询、缓存、共同年份比较和历史图表。没有增加需要密钥的服务。

| 新增指标 | 官方指标 / 计算方法 | 展示口径 |
| --- | --- | --- |
| 人均 GDP | NY.GDP.PCAP.CD | 现价 USD/人；官方直接序列，不代表收入 |
| 粗出生率 | SP.DYN.CBRT.IN | ‰，每年每千名人口活产数 |
| 粗死亡率 | SP.DYN.CDRT.IN | ‰，每年每千名人口死亡数 |
| 年度出生人数（估算） | 同年粗出生率 × SP.POP.TOTL ÷ 1000 | 人；不是直接登记人数 |
| 年度死亡人数（估算） | 同年粗死亡率 × SP.POP.TOTL ÷ 1000 | 人；不是直接登记人数 |
| 航空起飞次数 | IS.AIR.DPRT | 注册承运人归属，架次 |
| 航空货运周转量 | IS.AIR.GOOD.MT.K1 | 百万吨公里 |
| 铁路货运周转量 | IS.RRS.GOOD.MT.K6 | 百万吨公里，国家数据 |
| 铁路客运周转量 | IS.RRS.PASG.KM | 百万人公里，不是客运人次 |
| 铁路线路长度 | IS.RRS.TOTL.KM | 公里，不是多线轨道长度之和 |

人数估算严格匹配同年人口与粗率；一项缺失则该年为空，一项来源失败则结果失败。真实零保留。最新值、趋势、比较和导出均保留估算名称与口径。UN WPP 的直接出生/死亡人数尚未接入，本轮不把推算人数标成官方登记人数。

铁路全球汇总暂不提供：WDI 铁路货运的聚合元数据为 Median，不能充当世界货运总量；线路和客运同样不把未验证的 World 聚合显示为总量。选择国家后可查询真实序列；年份滞后和缺失保留。

## 页面安排

- 宏观总览：顶部保持用户自选 1–6 项；下方经济分组默认展开，运输分组可折叠，人口变化单独展示。窄窗口分组自动改为单列。
- 新指标可在看板配置、地区画像、趋势和共同年份比较中使用；人口粗率显示 ‰，禁用数量指标基期索引。
- 经济菜单：现有世界银行下拉增加人均 GDP、人口、粗出生/死亡率、铁路三项。航空和港口指标沿用既有选项。
- 分析 → 交通：新增按需查询的年度运输统计，复用 `/macro/series`，支持地区、指标和 CSV；与实时车辆、船舶计数区分。
- 状态拓扑：沿用现有 World Bank 信源，新增这些消费关系，避免重复登记同一供应商。

## 铁路与公路信源调查

### World Bank WDI

本项目已有信源，铁路三项可直接扩展；官方页面目前展示很多国家截至 2021 或更早的数据，适合历史与国家比较。免费 CC BY 4.0。

来源：[铁路货运](https://data.worldbank.org/indicator/IS.RRS.GOOD.MT.K6)、[铁路客运](https://data.worldbank.org/indicator/IS.RRS.PASG.KM)、[线路长度](https://data.worldbank.org/indicator/IS.RRS.TOTL.KM)、[货运聚合元数据](https://databank.worldbank.org/metadataglossary/sustainable-development-goals-%28sdgs%29/series/IS.RRS.GOOD.MT.K6)。

### ITF / OECD

铁路、公路客货运、基础设施、车辆等年度统计；主要依赖参与报送国家，不等于完整世界总量。OECD 官方 SDMX API 免费但有限流，适合下一步补充较新的跨国陆运比较。尚未验证具体运输数据集的 API 字段与返回值，未宣称已经接入。

来源：[ITF 统计目录](https://www.itf-oecd.org/data-statistics)、[OECD API 与限流说明](https://www.oecd.org/en/data/insights/data-explainers/2024/09/api.html)。

### UNECE

公开公路货运吨公里、铁路等统计，适合欧洲及参与国家补充。公路货运采用报送国注册车辆口径，运输可能发生在国境外，不能直接当作境内公路活动量。地图服务另有铁路、公路普查矢量层；普查年份不是实时运输状态。

来源：[公路货运定义与数据](https://w3.unece.org/SDG/en/Indicator?id=88)、[统计数据库](https://unece.org/transporttransport-statistics/database)、[普查地图服务](https://gis.unece.org/server/rest/services/Transport)。

### IRF World Road Statistics

公路方向覆盖广。2026-10-13 查证官网：最近六年数据可经账户并接受条款后免费访问；2000 年起的 Millennium 历史需购买。可下载 Excel/CSV，不应据此声称具有免费公共 API，也不能把免费访问等同于允许在 GGIP 公开再分发。接入前核查账户、许可、下载格式及自动化接口。

来源：[官方访问说明](https://datawarehouse.worldroadstatistics.org/users/login)、[官方 FAQ](https://worldroadstatistics.org/faqs/)。

建议顺序：本轮已复用 WDI 铁路；下一步验证 ITF/OECD 和 UNECE 公路/铁路的具体序列；IRF 适合许可确认后的导入。暂不拼造完整的全球铁路、公路总量。

人口定义来源：[粗出生率](https://data.worldbank.org/indicator/SP.DYN.CBRT.IN)、[粗死亡率](https://data.worldbank.org/indicator/SP.DYN.CDRT.IN)、[人均 GDP](https://data.worldbank.org/indicator/NY.GDP.PCAP.CD)。

## 验证记录

2026-10-13 直接请求官方接口并经过项目服务解析，取得全球和中国人均 GDP（2025）、粗出生与死亡率（2024）、同年人数估算，以及中国铁路货运周转量（2019）。首次部分请求暂时失败，后续直接上游检查与完整快照复查均取得有效值；缺失和失败不填零。全球铁路返回空值而不误用中位数。后端相关回归 68 项通过，Ruff 通过；前端类型检查与宏观/拓扑测试另行验证。遵照用户要求不进行浏览器实测。


最终检查：前端类型检查通过，宏观与完整拓扑 19 项测试通过，生产构建通过；保留既有第三方分块与注解警告。拓扑原有单消费方测试已随新增宏观消费方调整，同时验证全部连线的异常状态颜色。
