# OONI 网络干预图层与分析功能设计

**日期：** 2026-08-28  
**状态：** 已获用户批准  
**范围：** OONI 开放测量数据的国家聚合地图、趋势和按需下钻；不接入 Digital Attack Map、Kaspersky Cybermap 或 GSMA Coverage 的未授权内部接口。

## 1. 目标与约束

在 GGIP 现有「分析」页内新增 OONI 网络干预分析，延续项目已有军工风格设计语言：硬边框、低饱和深色表面、紧凑分段按钮、等宽数字、单色强调和适中信息密度。不得新增冗余一级导航，不使用遮挡地图的常驻浮窗或底部时间线。

首版目标：

1. 在地图上按国家展示 OONI 测量结果的聚合异常率。
2. 默认展示最近 7 天，支持 24 小时、7 天、30 天切换。
3. 点击国家后在现有分析面板内下钻到 ASN、测试类型、受影响域名和每日趋势。
4. 明确区分 `anomaly`、`confirmed`、`failure`、`ok`，不把异常自动表述为审查或封锁。
5. 对低样本国家禁用风险着色，防止小样本异常率误导。
6. 保留 OONI 署名、数据许可和方法学提示。

非目标：

- 不展示逐条测量为地图点，因为 OONI 的探针国家/ASN不是精确地理坐标。
- 不建立本地 OONI 数据仓库、ETL 或长期明细存储。
- 不自行认定封锁原因、责任主体或攻击归因。
- 不接入 OONI Explorer 的未文档化内部请求。
- 不抓取 Digital Attack Map、Kaspersky Cybermap、GSMA Coverage 的网页或内部接口。

## 2. 数据源、许可与验证结果

### 2.1 OONI

官方入口：

- 数据说明：<https://ooni.org/data/>
- API：<https://api.ooni.io/>
- Swagger 规范：<https://api.ooni.io/apispec_1.json>
- 数据许可：<https://github.com/ooni/license/tree/master/data>

OONI 明确提供公开 API，`/api/v1/aggregation` 可按 `probe_cc`、`probe_asn`、`test_name`、`domain`、时间等维度聚合。已实测以下查询组合能够返回数据：

- 全球国家聚合：`axis_x=probe_cc`
- 单国 ASN / 测试类型：`probe_cc=<CC>&axis_x=probe_asn&axis_y=test_name`
- 单国每日趋势：`probe_cc=<CC>&axis_x=measurement_start_day`
- 单国域名聚合：`probe_cc=<CC>&test_name=web_connectivity&axis_x=domain`

响应包含 `measurement_count`、`ok_count`、`failure_count`、`anomaly_count`、`confirmed_count`。

数据采用 CC BY-NC-SA 4.0。GGIP 是个人非商业爱好项目，允许按非商业用途接入；界面必须署名并链接许可，任何 OONI 派生导出不得暗示为 GGIP 自有数据或改成更宽松许可。

### 2.2 已排除的点名信源

- **Digital Attack Map：** 未找到官方公共 API、开放数据下载或再分发许可；官方嵌入码不等于数据 API。
- **Kaspersky Cyberthreat Live Map：** 只明确提供 Widget；条款限信息性、个人或非商业用途，且原则上禁止未经许可再分发；未发现公共 API。
- **GSMA Coverage：** 当前未取得可证明为免费、公开、允许第三方再展示的官方 API；首版不接入，避免把商业/会员产品的网页接口当开放数据。

这些来源最多保留为外部参考链接，不参与 GGIP 原生图层、统计、缓存或导出。

## 3. 数据语义与统计口径

### 3.1 状态

每个聚合桶保留四个互斥状态：

- `ok_count`：测量未发现异常。
- `anomaly_count`：自动化检测发现异常，但不代表已经确认存在封锁。
- `confirmed_count`：OONI 数据本身标记为 confirmed；GGIP 不自行提升状态。
- `failure_count`：测量执行失败；可能是网络、探针环境或测试错误，不纳入异常率分母。

定义：

```text
valid_count = ok_count + anomaly_count + confirmed_count
anomaly_rate = (anomaly_count + confirmed_count) / valid_count
confirmed_rate = confirmed_count / valid_count
failure_rate = failure_count / measurement_count
```

若 `valid_count == 0`，所有比率为空，不显示 0%。

### 3.2 低样本处理

默认最小有效样本阈值为 100。`valid_count < 100` 的国家：

- 地图使用低样本灰色/纹理状态，不进入顺序色阶；
- tooltip 仍显示原始计数；
- 面板提示“样本不足，不参与风险着色”。

此阈值首版固定，不新增用户控件，避免面板膨胀；后续若真实使用需要再开放设置。

### 3.3 测量类别

首版提供三组类别：

- **网站：** `web_connectivity`
- **即时通信：** OONI 返回的 WhatsApp、Facebook Messenger、Telegram 等即时通信测试，按实际 API `test_name` 汇总
- **规避工具：** Tor、Psiphon、RiseupVPN 等可用性测试，按实际 API `test_name` 汇总

后端维护明确白名单映射，不接受任意上游参数透传。

## 4. 后端架构

采用“代理聚合 + 按需下钻”，不让浏览器直接调用 OONI。

### 4.1 服务边界

新增独立模块 `backend/app/services/ooni.py`，职责：

- 构造白名单化的 OONI API 请求；
- 规范日期范围与类别映射；
- 校验上游响应并计算派生比率；
- 统一超时、限流、缓存和错误降级；
- 不负责 HTTP 路由或 GeoJSON 拼接。

`backend/app/api/v1/osint.py` 只负责 FastAPI 参数验证和返回 DTO。

### 4.2 GGIP API

新增：

```text
GET /api/v1/osint/ooni/countries?window=24h|7d|30d&category=web|im|circumvention
GET /api/v1/osint/ooni/country/{cc}?window=24h|7d|30d&category=web|im|circumvention
```

`countries` 返回国家列表和统计摘要，不返回边界坐标；前端将统计与现有 Natural Earth 国家边界按 ISO A2 代码关联。

`country/{cc}` 返回：

- 国家总计；
- 每日趋势；
- ASN 排名；
- 测试类型分解；
- 受影响域名 Top N。

域名聚合可能产生超大响应。首版不得直接请求 OONI `axis_x=domain` 的无界结果；实现应使用受控的 `/api/v1/measurements` 分页查询或其他可证明有界的官方方式，在后端聚合 Top 20。若无法在固定页数和时间内可靠获得，则返回 `domains.available=false` 和明确原因，不影响国家/ASN/趋势主体功能。

### 4.3 安全与限流

- `window`、`category`、国家代码均为枚举或严格格式校验；不得接受任意 OONI URL、axis、domain 或 query 注入。
- OONI 请求超时 20 秒。
- 全球国家聚合缓存 15 分钟；单国详情缓存 10 分钟。
- 同一缓存键并发请求应合并或至少共享结果，避免请求风暴。
- 上游失败时优先返回尚可接受的旧缓存，并在 `meta.stale=true` 标注；没有缓存则返回结构化 503。
- 返回 `meta.source`、`meta.license`、`meta.since`、`meta.until`、`meta.fetched_at`、`meta.stale`。

## 5. 前端地图图层

新增 `OoniCountryLayer.tsx`，挂入 `MapWorkspace` 的图层错误边界内。

数据流：

1. `analysisStore` 的 OONI 开关、时窗或类别变化；
2. 请求 GGIP `/ooni/countries`；
3. 复用 `/osint/boundaries?level=0` 的 Natural Earth GeoJSON；
4. 按 ISO A2 代码将统计属性合并到国家 Polygon；
5. 用原生 MapLibre GeoJSON `fill` + `line` 图层渲染。

必须使用原生地理图层，禁止 DOM 覆盖区域。地图在缩放、旋转、pitch 和 globe 下由 MapLibre 投影处理。

图层状态：

- 无数据：透明填充，仅保留可选边界；
- 低样本：低对比灰色填充或纹理等效表达；
- 有效数据：单一顺序色阶映射异常率；
- 已选择国家：独立高亮线层；
- hover：只改变边界/轻微亮度，不改变数据类别颜色。

颜色不使用彩虹。异常率采用单一暖色顺序阶；低样本和无数据使用中性灰。状态必须同时通过 tooltip 文本表达，不能只靠颜色。

交互：

- hover：显示国家、时窗、有效测量、异常、已确认、失败、覆盖 ASN、异常率和样本状态；
- click：将 `selectedCountry` 写入分析 store，固定地图选中态并请求详情；
- 再点已选国家或关闭 OONI：清除选择；
- 点击不应触发现有天气位置检查器，需加入统一交互层清单。

## 6. 分析面板

OONI 作为 `AnalysisPanel` 第三个分节，接在密度分析和设施覆盖分析后。为避免纵向臃肿，三个分析工具使用折叠节：同一时刻默认只展开用户最近操作的一节；工具开关可以保持启用，不因折叠停止渲染。

### 6.1 控件

- 主开关：显示 OONI 国家聚合；
- 时窗分段：24 小时 / 7 天 / 30 天，默认 7 天；
- 类别分段：网站 / 即时通信 / 规避工具；
- 不增加自定义日期、阈值、轴选择器或高级查询器。

### 6.2 概览

未选择国家时显示全球摘要：

- 有数据国家数；
- 有效测量数；
- 异常率；
- 低样本国家数量/提示。

选择国家后显示：

- 国家名与 ISO 代码；
- 有效测量；
- 覆盖 ASN；
- 异常率；
- 每日 `ok / anomaly+confirmed / failure` 趋势；
- ASN / 测试类型 / 受影响域名三个页签。

### 6.3 可视化与可访问性

- 趋势使用单轴折线/面积图，不使用双轴。
- 多系列必须有图例；状态色固定，不随排序变化。
- hover 提供垂直参考线和 tooltip；点的命中区不得小于可见点。
- 提供表格视图，至少展示 ASN/测试类型/域名的计数与比率。
- 图表文本使用现有文本 token，不使用系列颜色着色数字。
- 等宽字体仅用于数字、时间、ASN 和代码，不用于长说明。
- 加载、空数据、上游失败、旧缓存和低样本都有明确文字状态。

### 6.4 方法学与许可

面板底部固定短提示：

> 异常测量可能由网络故障、探针环境或测量误差造成；“已确认”仅使用 OONI 数据状态，GGIP 不自行归因。

并显示：

> 数据：OONI · CC BY-NC-SA 4.0

署名链接到 OONI 数据页和许可证。

## 7. 状态模型

扩展 `analysisStore.ts`：

```text
ooniEnabled: boolean
ooniWindow: "24h" | "7d" | "30d"
ooniCategory: "web" | "im" | "circumvention"
ooniSelectedCountry: string | null
ooniActiveDetailTab: "asn" | "tests" | "domains"
ooniCountries: OoniCountrySummary[]
ooniCountryDetail: OoniCountryDetail | null
ooniLoading / ooniDetailLoading: boolean
ooniError / ooniDetailError: string | null
```

OONI 状态不持久化。网络请求与取消逻辑放在专用 hook，不放进 Zustand action；store 只持有交互参数和展示数据。

## 8. 图层登记与中文文案

在后端 `map.py` 注册 `osint-ooni`，默认关闭。`LayerPanel` 增加中文名称：

- 名称：网络干预测量
- 描述：OONI 国家级异常与已确认测量聚合

图层页开关和分析页主开关必须映射同一个 `activeLayerIds` 状态，避免出现两套互相矛盾的开关。分析页开启 OONI 时调用现有 map store 的图层开关；关闭同理。

## 9. 测试与验收

### 9.1 后端

- 窗口与类别到 OONI 参数的映射；
- 四类状态和派生比率计算；
- `failure` 不进入异常率分母；
- `valid_count=0` 返回空比率；
- 低样本标记；
- 非法国家代码/窗口/类别拒绝；
- 上游超时、429、无效 JSON、空结果和旧缓存降级；
- 域名榜单有硬上限，不产生无界响应；
- OONI URL 参数只来自白名单。

### 9.2 前端

- store 默认值和状态切换；
- 国家统计与 Natural Earth ISO 字段正确关联；
- 低样本不进入风险色阶；
- 图层开关与分析面板主开关一致；
- 国家点击更新选择并阻止天气检查器误触；
- 请求切换时取消旧请求，旧响应不能覆盖新参数结果；
- 加载/空/错误/旧缓存/低样本状态；
- popup 和表格中的上游字符串安全转义；
- 图表 tooltip、键盘可达性和表格替代视图。

### 9.3 手工验收

1. 开启 OONI 后国家面按异常率着色，旋转、pitch、globe 下保持地理锚定。
2. 24h/7d/30d 和三类测量切换不会留下旧数据。
3. 点击国家后右侧出现趋势和下钻；关闭图层清除选择。
4. 低样本国家呈中性状态并明确提示。
5. OONI 上游不可达时不导致其他地图图层或分析工具崩溃。
6. 面板与现有密度/设施覆盖视觉一致，常规 1080p 高度下不出现不可控纵向堆叠。
7. 署名、许可和方法学提示始终可见。

## 10. 后续扩展（不在首版）

- OONI 事件/incident 图层；
- 与 IODA 中断事件进行时空关联；
- 本地 Parquet 仓库与任意时间范围；
- 网络覆盖/速率数据（需另行验证 Ookla、M-Lab 等许可和处理管线）；
- Digital Attack Map、Kaspersky、GSMA 的商业授权接入。
