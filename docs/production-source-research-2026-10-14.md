# Production 数据源核验与接入边界

核验日期：2026-10-14。使用普通 HTTPS GET/POST；未使用浏览器、反检测驱动、验证码处理、认证绕过或大于 5 MB 的数据包下载。本报告区分源站公开说明、实际可请求数据及本次实现。

## 结论与本次交付

年度基线沿用项目 World Bank WDI 提供者，覆盖农业、工业与生产率/投入；UNIDO 增加月度/季度工业生产指数与年度 CIP 的独立适配器。FAOSTAT 商品明细值得下一阶段接入，但本次新接口普通请求得到 401，旧接口超时，不能标为已接通。各来源缺失均不代表零，数据发布日期也不是生产事件发生时间。

本次新增 `backend/app/services/production_unido.py`、`backend/app/api/v1/production_unido.py`、`backend/tests/test_production_unido.py`；路由挂载及 UI 由主任务集成。UNIDO adapter 不使用 WDI 数值作失败替代。

## 来源、许可与覆盖

| 来源 | 费用/许可 | 内容与频率 | 本次状态 |
|---|---|---|---|
| WDI | 官方免费 API；具体指标保留方法与上游归属 | 年度增加值、谷物产量/单产、土地、就业、研发与劳动生产率 | 复用项目实现；不是月度生产遥测 |
| FAOSTAT QCL | 免费；通常 CC BY 4.0，受 FAO 数据库附加条款和第三方例外约束 | 1961 起，作物/畜产品、收获面积、产量、单产、牲畜数；年度 | 商品 API 未接入；新接口 401，旧接口超时 |
| UNIDO IIP | 2022-02 起全部数据库免费且无需注册；通常 CC BY 4.0 | 年度、季度、月度工业实物产出指数，ISIC Rev.4；各国家/行业覆盖不同 | 普通 GET 和 POST 实测成功；新增 adapter |
| UNIDO CIP | 同上 | 年度工业竞争力及分项 | 普通 GET 和 POST 实测成功；新增 adapter |

FAOSTAT 平台整体超过 245 个国家和地区不意味着每个商品/年份都有观测；2025-12-31 农业生产发布覆盖主要产品到 2024、部分加工产品到 2023。[FAO 新门户公告](https://www.fao.org/statistics/highlights-archive/highlights-detail/faostat-launches-a-new-api-developer-portal-to-make-data-access-easier/en)、[农业生产发布](https://www.fao.org/statistics/highlights-archive/highlights-detail/agricultural-production-statistics-2010-2024/)。

FAO 引用应包含机构、更新年份、数据库/数据集名称、访问日期、URL 和许可；第三方数据可能有不同限制，不能仅凭免费访问推定可任意再分发。[FAO 数据库条款](https://www.fao.org/contact-us/terms/db-terms-of-use/en)。UNIDO 通常适用 CC BY 4.0，也保留第三方例外及数据修改/停止服务条款。[UNIDO 首页免费说明](https://stat.unido.org/home)、[使用条款](https://stat.unido.org/terms-and-conditions)。

## 实际 HTTP 证据

以下为本机普通 Python requests/httpx 的当日结果；大小为响应体字节数。成功一次不承诺永久可用。

| 请求 | 结果 | 观察 |
|---|---:|---|
| GET `https://stat.unido.org/portal/v3/api-docs/api` | 200 / 37,436 B | OpenAPI 3.1；包含前端 API 与 SDMX 3.0 描述 |
| GET `https://stat.unido.org/portal/dataset/getDataset/IIP` | 200 / 18,032 B | 177 个目录国家；变量 52/53；目录发布日期 17 Sep 2026 |
| GET `https://stat.unido.org/portal/dataset/getDataset/CIP` | 200 / 11,921 B | 152 个目录国家；目录年度 1990–2024；发布日期 19 Aug 2026 |
| POST IIP `getData`，USA/C/53 | 200 / 161 B | 2026 M06、M07、Q2 各一行；请求的年度 2025 无行 |
| POST CIP `getDataWithoutActivities`，USA/2024 | 200 / 153 B | cip、cipRank、MVAsh 共三行 |
| GET `https://fenixservices.fao.org/faostat/api/v1/en/definitions/domain/QCL` | 25 秒读超时 | 旧域名无法认定可用 |
| GET `https://faostat.fao.org/` | 200 / 1,031 B | 仅跳转 HTML，不是数据 |
| GET `https://faostatservices.fao.org/api/v1/en/definitions/domain/QCL` | 401 | `Missing Authorization Header`；未继续认证尝试 |

上述目录数量是 catalog 项数，不是存在数值的国家数；不能将目录最新时期套用到所有国家。IIP 目录可见最新月 2026 M08、最新季度 2026 Q2。USA 小样本 M08 仍缺失，service 保留 null。

## UNIDO 可执行契约

[官方 API 说明](https://stat.unido.org/unido-statistics-portal-api) 明确要求先请求 catalog，获得动态数据库 ID、国家代码、变量、行业和时期；ID 不允许硬编码。本次观察 IIP=169、CIP=165 仅是证据快照，代码始终动态解析。catalog 成功响应最多缓存 15 分钟，只有两个允许的数据集键。

国家从 `countries[].iso3` 精确匹配，再使用对应 `c` 发起单国家请求；不采用名称模糊匹配、不将国家代码强转整数、不汇总国家近似全球。catalog 里的时期不是每个国家的可用性证明。

IIP 请求：

```json
{"datasetId":"运行时目录 id，实际为整数","countryCode":"840","variableCode":"53","activityCodes":["C"],"periods":["2026 M06","2026 M07","2026 Q2"],"fullPrecision":true}
```

POST 地址为 `https://stat.unido.org/portal/dataset/getData`。响应 `data[]` 使用 `p`=时期、`a`=行业、`v`=值，`ym`/`am` 保存年份/行业元数据。USA 对应数值分别为 106.60714444112、106.780894290258、106.34512192729。变量 53 为季调指数，52 为原始指数；活动 C 为制造业总体。不能将 C 与 10–33 子行业重复求和。

**以实时 catalog 为准：52/53 的 base_year 当前均为 2020。** 官网[数据库介绍](https://stat.unido.org/data/database-descriptions)仍含 2015 基期描述；本次 adapter 保留当前变量元数据，避免把旧说明强写到新数据。IIP 是产出指数，不能直接等同制造业增加值增长或吨数。

CIP POST 地址为 `https://stat.unido.org/portal/dataset/getDataWithoutActivities`；参数使用 `variableCodes` 数组，无 activity。USA/2024：cip=0.31868053971637、cipRank=6、MVAsh=0.0966650533159627。最后一个是来源原始比例，不能直接标成 0.0967%；本次保留原始值并标为原始份额（0–1），不擅自转百分比。`cipRank` 为排名，cip 为来源 0–1 指数。

本地路由契约：

- `GET /production/unido/catalog?dataset=IIP|CIP`：目录含 countries、variables、activities、periods、status、source_publication_date、license。
- `GET /production/unido/series?country=USA&dataset=IIP&variable=53&activity=C&frequency=monthly&limit=24`：只请求所选频率最近 24 个目录时期；季度可选 quarterly，不能在同一序列混合年/月/季。
- CIP 自动 annual，最多最近 10 个年份；缺失保留 null。返回 time、values、observations、status、unit、base_year、seasonally_adjusted、source_publication_date 和原始元数据。
- 来源阻断、无效 JSON、重复同维度观测均标 unavailable；合法查询无观测为 missing；未知国家/变量/行业返回输入错误。没有伪造回退。

实际 service 验证：USA/IIP 最近三个月返回 `[106.60714444112,106.780894290258,null]`；USA/CIP 最近三年返回 `[0.302442900437062,0.320975977700756,0.31868053971637]`。限定测试 `pytest tests/test_production_unido.py -q` 7 passed；三个新增 Python 文件 ruff 检查通过。未运行编译或浏览器。

## FAOSTAT 商品明细：下一阶段条件

2026-04-13 官方宣布新 developer portal：可按 area/item/element/year 过滤，提供 JSON/CSV、维度编码及元数据；“即时访问最新发布数据”不意味着农业产量按秒更新。[官方公告](https://www.fao.org/statistics/highlights-archive/highlights-detail/faostat-launches-a-new-api-developer-portal-to-make-data-access-easier/en)。

当日直接读取[官方站点客户端](https://www.fao.org/faostat/en/src/js/FAOSTATAPIClient.js)确认生产 API 已使用 `faostatservices.fao.org/api/v1/`，客户端具有认证头与访客令牌流程。但本次未建立可用的受支持开发者凭据/访客调用契约，普通数据 GET 返回 401，因此保持研究候选。下一阶段应由开发者门户明示流程配置访问，不能把旧博客参数或浏览器凭据作为接口保证。

QCL 包含不同种类实物量，单位必须来自 element/item 元数据：不能把牲畜头数、吨、kg/ha、g/head 混在同一产量排行。[FAO 官方牲畜产品目录](https://data.fao.org/catalog/iso/55375b1e-51d0-47db-ac9b-536ac8a1c738)。农业土地 RL 常见面积单位为千公顷，WDI 可耕地指标为公顷；直接源必须单独转单位并记录原值。[土地数据目录](https://data.fao.org/catalog/dataset/946526fb-7148-45b7-80e0-a4c3881ff2ab)。

**国家映射验收**：必须拉取官方 area 编码表并验证 ISO3 一对一映射，区分 China 聚合 351 与 China, mainland 41；本次未取得官方运行时区域表，因此这些代码只列为防错验收条件，不作为已核验映射。不得把 351 无条件绑定 CHN，或把 351 与其组成地区重复汇总。网站全库 bulk 为数百 MB，本次未下载；可从[官方 FAO 数据目录](https://data.fao.org/catalog/organization/dd68412c-df30-44bf-a382-94c24b52955c)人工选择小范围资源，明确单位、版本及来源许可后再导入。

## 更及时的监测候选与优先级

1. 优先使用本次 UNIDO IIP 月度/季度与现有能源提供者，配合 WDI 年度结构。指数、能源产出、年度增加值分别展示，既有覆盖和请求成本最可控。
2. 农业商品明细优先 FAOSTAT QCL 的正式开发者访问；当前年度终值仍有发布时滞。USDA PS&D 可补预测/修订：官方 API 要 API.Data.Gov key，提供商品、国家、市场年度、单位及 release dates。预测年度不是发布月份产量，用户未提供 key 前不标已接入。[USDA FAS API](https://apps.fas.usda.gov/opendatawebv2/)。
3. GEOGLAM Crop Monitor 适合月度作物状况与冲击背景；不是每日实测吨数。[Crop Monitor](https://www.cropmonitor.org/)、[NASA Harvest 对月报及季中预警的说明](https://harvest2market.nasaharvest.org/)。
4. AMIS 月报及周度新闻可解释小麦、玉米、稻米、大豆供需变化；适合作为原文链接层，不等于接通数值 API。[AMIS Market Monitor](https://www.amis-outlook.org/market-monitor)、[AMIS 资源](https://www.amis-outlook.org/resources)。
5. FAO FPMA 是价格监测，不能冒充生产数量；官方说明价格库按月更新，可作为价格侧辅助。[FPMA 工具介绍](https://www.fao.org/giews/food-prices/price-tool/en/)。

这些候选尚未为本项目实现认证、请求配额、许可归属及数据 schema 验收；不在 UI 中宣称实时数据已接入。遥感作物图、森林变化与 Sentinel 影像可为生产风险提供空间证据，需另行建立分类/面积/产量推断模型，不能直接折算当日产量。
