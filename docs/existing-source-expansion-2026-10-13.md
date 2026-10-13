# 现有航空与海运信源扩展

日期：2026-10-13。只扩展已接入的 World Bank、Eurostat、UNCTAD、OurAirports，复用现有面板与适配器。不改变用户底图或图层开关，没有下载 ADS-B/AIS 大型历史档案。

## 用户入口

- 经济 → 世界银行：增加注册承运人航空载客量、起飞次数、货运周转量、港口集装箱 TEU。每个国家显示自己的最新非空年份，不能认为所有读数来自同一年。
- 航空 → 通行量：原有国家年度统计之外，增加按需查询的机场月度/季度/年度统计。输入 `DE_EDDF` 等 Eurostat 机场代码，可查承运旅客、装卸货邮、商业客运航班。
- 航空 → 导航设施：OurAirports VOR/DME/NDB 等检索，支持国家、标识、名称及机场代码；点击记录定位到地图，仅设置搜索点，不切换图层。结果最多 100 条，细化条件或 API 分页可查询更多。
- 海事 → 统计：增加指定港口季度 TEU、到港船次，以及按 UN M49 经济体查询的注册商船数量、DWT、GT 和年度在港时间中位数。

## 接口与数据表

| 接口 | 数据源/产品 | 参数与口径 |
| --- | --- | --- |
| `/economy/worldbank` | World Bank WDI | `indicator=IS.AIR.PSGR/IS.AIR.DPRT/IS.AIR.GOOD.MT.K1/IS.SHP.GOOD.TU`；沿用主要经济体比较，`mrnev=1` 取最新非空期 |
| `/eurostat/airport` | `avia_paoa` / `avia_gooa` | `airport=DE_EDDF`；`kind=passengers/freight/flights`，`frequency=M/Q/A`；机场唯一，分类全部收敛为合计 |
| `/eurostat/port` | `mar_go_qm_cYYYY` / `mar_tf_qm` | `port=NL_0NLRTM`；`kind=containers/vessels`；集装箱 `period_end=2026` 表示 2025–2026 分片，可选 2008–2026 偶数末年 |
| `/unctad/transport` | `US.MerchantFleet` / `US.PortCalls` | `country=156`；`kind=fleet` 时 `metric=ships/dwt/gt`；`kind=port` 时 `metric=median-time` |
| `/places/navaids` | OurAirports `navaids.csv` | `q/country/airport/limit/offset`；保留频率 kHz、DME 频道、关联机场及坐标，24 小时缓存 |

全部沿用免密钥公开数据。上游 JSON 统计结构已通过真实请求核对；没有猜测或拼接未经验证的计量字段。

## 数据解释

- WDI 航空指标按注册承运人经济体归属，不代表境内所有机场吞吐量；货运周转单位为百万吨公里。
- Eurostat 客运采用 `PAS_CRD`，货邮采用 `FRM_LD_NLD`；`CAF_PAS` 是商业客运航班，不能称为机场全部飞行架次。
- 港口 TEU 包含空箱与重箱，不能当成货物重量；到港船次不是独立船舶数量。集装箱两年分片不能直接冒充长期完整序列。
- UNCTAD 船队按船旗注册经济体归属；船数、载重吨 DWT、总吨 GT 各自独立。商船队使用 `Year` 整数及 `M6900/M2300/M7000`；在港绩效使用 `M3761`，按经济体、全部商业船型、年度口径过滤。
- 在港时间为 AIS 衍生的年度中位数，单位天，不是单港即时拥堵。UNCTAD `US.PortCalls` 这个产品并未提供本次接口所需的“挂靠次数”，不将它误标为次数。
- 新统计接口拒绝未收敛的多序列；同年重复行拒绝求和。缺失值为 `null`/“—”，真实 0 保留。
- OurAirports 导航设施是参考资料，不表示运行状态或航行通告。源站失败时使用已有缓存并明确标注；首次失败没有缓存则返回 502。

## 状态与拓扑

新增 5 个产品端点探针：OurAirports 导航设施、Eurostat 机场统计、Eurostat 港口季度统计、UNCTAD 商船队、UNCTAD 在港绩效。世界银行原有节点追加航空/港口指标消费方。沿用双向悬停高亮，保留服务状态颜色。UNCTAD 探针检查产品元数据可达性，数据内容由业务查询验证。

## 真实请求验证

2026-10-13 用服务端适配器取数，未进行浏览器实测：

- 法兰克福机场客流、装卸货邮、商业客运航班：各返回 141 个月度时点，最新非空期为 2026-05。
- 鹿特丹集装箱 2025–2026 分片：返回 6 个季度，最新非空期为 2026-Q1；船次返回 46 个季度，最新非空期同为 2026-Q1。未将尾部缺失的 Q2 写成 0。
- 中国注册商船队：返回 47 个年度时点，最新非空期为 2026；在港时间最新非空期为 2023。两个产品最新期不同，不能强行对齐。
- OurAirports：中国导航设施查询返回 277 项，验证前 3 条的实际输出。
- WDI 港口 TEU：主要经济体查询返回 10 条最新非空期记录。

类型检查、相关后端测试、前端交互测试与静态检查均通过。前端采用按需查询和请求取消，改变代码或指标会清除旧结果；导航设施定位不会改变用户图层设置。

## 暂未扩展

ADS-B.lol 公开历史归档、OurAirports 之外的新提供方及完整长期 AIS 档案未在本次引入。历史档案应另行设计日期/区域索引和磁盘预算。

## 官方依据

- [WDI API](https://datahelpdesk.worldbank.org/knowledgebase/articles/889392-about-the-indicators-api-documentation)
- [Eurostat 机场客运表](https://ec.europa.eu/eurostat/databrowser/product/view/avia_paoa)
- [Eurostat API](https://ec.europa.eu/eurostat/web/user-guides/data-browser/api-data-access/api-getting-started)
- [UNCTAD 商船队](https://unctadstat.unctad.org/datacentre/dataviewer/US.MerchantFleet)
- [UNCTAD 在港绩效](https://unctadstat.unctad.org/datacentre/dataviewer/US.PortCalls)
- [OurAirports 数据](https://ourairports.com/data/)
