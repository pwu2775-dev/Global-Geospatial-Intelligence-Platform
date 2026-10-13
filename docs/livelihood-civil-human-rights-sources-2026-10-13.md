# 民生、民权与人权保障信源调研

调研日期：2026-10-13。本文是候选信源及接入方案，**并非已经实现的评分面板**。优先利用已有 World Bank、WHO 等信源；新增评分源需单独验证返回数据、许可与指标方法，不把提供公开页面等同于已接入接口。

## 推荐组合

民生优先 World Bank WDI / PIP 与 UNDP；权利和治理优先联合展示 WGI、WJP 与 OHCHR 文档；需要更细维度时再选 V-Dem 和 HRMI。这里的“较中立”落实为方法透明、原始数据可追溯、误差可展示和多源交叉查看，不能据机构名称保证所有评分客观无偏。

| 来源 | 值得显示的内容 | 覆盖与获取 | 优先级 / 注意事项 |
| --- | --- | --- | --- |
| World Bank WDI / PIP | 贫困发生率、Gini、预期寿命、基本饮水/卫生覆盖、教育指标 | 已有供应商和免费 WDI 接口；具体国家/年份覆盖不同 | 最先扩展。Gini 基于住户调查，不能把各国异年最新值当同年排名 |
| UNDP Human Development Reports | HDI、IHDI、性别发展/不平等、MPI | 官方提供表格、1990–2023 综合指数序列和 DataPRISM API 文档入口 | 最适合民生综合指数。HDI 衡量健康、教育、生活水平，不是民权评分；新版 API 需继续验证，Legacy API 说明要求订阅/密钥 |
| World Bank WGI | 发声与问责、法治、政府效能、腐败控制 | 现版文档：200 多经济体、1996–2025；提供模型估计、标准误和 0–100 分及 90% 区间 | 可作为治理观察，不能当完整人权指数。复用世界银行供应商但属于单独数据产品，版本和尺度必须区分 |
| World Justice Project | Fundamental Rights、Open Government、Civil Justice、政府权力约束 | 官方确认免费数据下载，覆盖 140 多国家/辖区；历史 Excel 可取 | 可补权利与司法维度，依赖居民与专家体验/感知；具体再分发许可和公开 API 仍需核查 |
| OHCHR Universal Human Rights Index | 条约机构、特别程序、普遍定期审议中的国别观察和建议 | 官方公开 JSON/Excel，REST API 文档需向官方支持邮箱获取 | 最适合显示原文、机构、日期和议题。名字含 Index，但不是国家综合分数或排名；记录数量不能当侵权程度 |
| V-Dem | 公民自由、表达/结社、司法约束等研究变量 | 官方 FAQ：公开数据、CC BY-SA 4.0；下载有代码本 | 多专家评价与模型估计，需显示不确定性/尺度。和 WGI 不一定独立：WGI 本身会使用 V-Dem 等底层源 |
| Human Rights Measurement Initiative | 经济社会权利、民事政治权利及群体风险 | 官方：经济社会约 200 国家/属地；2017–2026 民事政治调查累积 62 个国家/地区；年度覆盖并不相同 | 指标细，但地理缺口明显。CC BY-NC 4.0，商业用途不能据“开放下载”直接再分发 |

## 数据解释与面板设计

建议先新增独立的“民生与治理”视图，不继续增加总览顶部默认卡片。内部以“生活条件”“发展与不平等”“权利与司法”分组；地区选择沿用本轮完整经济体目录，趋势沿用多地区图表。指标卡提供数值、报告年、单位/方向、提供方与方法链接。

对于评分，保留发布版本、置信区间和评级方法；0–1、0–100、百分位、标准正态估计不能互换。缺失表示无统计，不代表得分为零。不生成项目自己的“总人权分”，不把 HDI 或人均 GDP 解释为自由程度。

WGI 当前新版同时提供约 –2.5 至 2.5 的模型估计与 0–100 绝对分数；其文档建议考虑区间重叠和误差，不能把细微分差直接解释为显著区别。旧版历史系列或 API 若仍提供 percentile rank，不可混入新版绝对分数曲线。

贫困指标需固定 PPP 基年与贫困线。当前 WDI `SI.POV.DDAY` 官方元数据为 **2021 PPP、每天 3.00 美元**，不能沿用旧“每天 2.15 美元”的文案。住户调查型 Gini 和贫困数据可能不连续，趋势应保留调查年缺口，比较采用共同年或明确异年表而不伪装同期。

组织汇总另行处理：GDP/人口可按相同成员、相同年份汇总；Gini、HDI、法治、人权等指数一般不直接加总，也不拿成员简单平均当官方组织指数。

## 接入顺序和实际状态

1. 扩展已有 World Bank / WHO 基础民生统计：实施成本最低，并保留源发布口径。
2. UNDP HDI / IHDI：优先下载官方系列或验证 DataPRISM 后接入；保留许可及更新机制。
3. WGI + WJP 分维度：先验证新版尺度、版本、误差和下载许可，再提供比较。
4. OHCHR：原文文档检索与主题视图，先用公开导出，不冒充国家排名。
5. V-Dem / HRMI：根据实际需求、许可和地理覆盖补充，不一次引入所有变量。

本轮完成官方页面、方法、覆盖和免费/许可边界查证；尚未将上述新指数接入运行页面。现有宏观人口/经济/运输、完整目录、多地区趋势和国际组织是另行已实现的功能。

## 官方证据

- [World Bank Gini](https://data.worldbank.org/indicator/SI.POV.GINI)、[贫困线官方元数据](https://data360files.worldbank.org/data360-data/metadata/WB_WDI/WB_WDI_SI_POV_DDAY.pdf)。
- [UNDP 下载与 API 文档入口](https://hdr.undp.org/data-center/documentation-and-downloads)、[HDI 定义](https://hdr.undp.org/data-center/human-development-index)。
- [WGI 当前方法和版本](https://www.worldbank.org/content/publication/worldwide-governance-indicators/en/documentation.html)。
- [WJP 免费数据说明](https://worldjusticeproject.org/news/open-data-day-2026)、[历史下载与维度](https://worldjusticeproject.org/our-work/research-and-data/wjp-rule-law-index-2021/current-historical-data)。
- [OHCHR UHRI 官方获取说明](https://uhri.ohchr.org/en/our-data-api)、[OHCHR 人权指标框架](https://www.ohchr.org/sites/default/files/Documents/Issues/HRIndicators/SDG_Indicators_Tables.pdf)。
- [V-Dem FAQ / 许可](https://v-dem.net/about/faq/)、[数据下载](https://www.v-dem.net/data/)。
- [HRMI 覆盖](https://humanrightsmeasurement.org/country-coverage/)、[方法](https://humanrightsmeasurement.org/methodology/)、[许可 FAQ](https://humanrightsmeasurement.org/faq/)。
