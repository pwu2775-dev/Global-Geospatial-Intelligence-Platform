import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

/**
 * 「气候 → 概览 / 趋势」子页与气候图表组件的三语目录：
 * Overview.tsx、Trends.tsx、charts/{common,LineChart,YearOverlayChart,BarRanking,Sparkline}.tsx。
 * 渲染期用 useCatalog(CLIMATE_TRENDS_UI, "climateTrends")，模块顶层不调用任何翻译函数。
 *
 * 约定：
 * - 气象/气候术语按标准译名：气温 → air temperature → 気温；距平 → anomaly → 偏差；
 *   海表温度 → sea surface temperature → 海面水温；海冰范围 → sea ice extent → 海氷域；
 *   海洋热含量 → ocean heat content → 海洋熱含量；温室气体 → greenhouse gas → 温室効果ガス；
 *   冰冻圈 → cryosphere → 雪氷圏；排放 → emissions → 排出；
 * - 指标名、缺口名、单位是后端固定枚举，按 id / 单位串查译名（INDICATOR_NAME_ID、
 *   GAP_NAME_ID、UNIT_ID），查不到的原样显示（保留为数据）；
 * - 后端返回的自由文本（note、change_label、错误 detail、来源名）保留为数据，原样显示；
 * - 数字与单位走 Intl（formatNumber / formatDecimal / localeTag），占位符由调用方格式化后传入。
 */

/** 后端指标 id → 目录键（与 backend/app/services/climate.py 的 INDICATORS 一致）。 */
export const INDICATOR_NAME_ID: Record<string, string> = {
  co2: "indCo2",
  ch4: "indCh4",
  n2o: "indN2o",
  gistemp: "indGistemp",
  era5_t2: "indEra5T2",
  oisst: "indOisst",
  seaice: "indSeaice",
  ocean_heat: "indOceanHeat",
  owid_emissions: "indOwidEmissions",
};

/** 后端缺口 id → 目录键。 */
export const GAP_NAME_ID: Record<string, string> = {
  sea_level: "gapSeaLevel",
};

/** 后端单位串 → 目录键；表外的单位（ppm、ppb、Mt CO₂ 等）按原样显示。 */
export const UNIT_ID: Record<string, string> = {
  "℃": "unitDegC",
  "百万 km²": "unitMillionKm2",
  "距平(源站原始单位)": "unitAnomalyRaw",
};

export const CLIMATE_TRENDS_UI: Record<string, Trio> = {
  // ── 概览：分组标题 ──
  groupGhg: r("温室气体", "Greenhouse gases", "温室効果ガス"),
  groupTemperature: r("气温", "Air temperature", "気温"),
  groupOcean: r("海洋", "Ocean", "海洋"),
  groupCryosphere: r("冰冻圈", "Cryosphere", "雪氷圏"),
  groupEmissions: r("排放", "Emissions", "排出"),

  // ── 概览：指标卡 / 缺口卡 ──
  unavailable: r("暂无", "N/A", "データなし"),
  noDataHint: r("数据源暂不可用，请稍后重试", "Data source unavailable; try again later", "データ源が一時的に利用できません。後で再試行してください"),
  sourcePrefix: r("来源：{{name}}", "Source: {{name}}", "出典：{{name}}"),
  sourceUpdated: r("来源：{{name}} · 更新 {{date}}", "Source: {{name}} · updated {{date}}", "出典：{{name}} · 更新 {{date}}"),
  openTrendsTitle: r("查看趋势与分析", "View trends and analysis", "傾向と分析を見る"),
  gapsSection: r("暂缺指标", "Indicators not available", "未提供の指標"),

  // ── 概览：加载 / 错误 / 刷新 ──
  loadingOverview: r(
    "正在加载全球气候指标…（首次可能需要下载上游数据，请稍候）",
    "Loading global climate indicators… (the first run may need to download upstream data, please wait)",
    "世界の気候指標を読み込み中…（初回は上流データのダウンロードが必要な場合があります。しばらくお待ちください）",
  ),
  overviewFailed: r("气候指标加载失败：{{error}}", "Failed to load climate indicators: {{error}}", "気候指標の読み込みに失敗：{{error}}"),
  retry: r("重试", "Retry", "再試行"),
  preparing: r("准备加载…", "Preparing…", "読み込み準備中…"),
  generatedAt: r(
    "生成于 {{date}} · 点击指标卡查看趋势与分析",
    "Generated {{date}} · click an indicator card to see trends and analysis",
    "{{date}} に生成 · 指標カードをクリックすると傾向と分析を表示します",
  ),
  refreshing: r("刷新中…", "Refreshing…", "更新中…"),
  refresh: r("刷新", "Refresh", "更新"),

  // ── 指标名（后端固定枚举）──
  indCo2: r("大气 CO₂ 浓度", "Atmospheric CO₂ concentration", "大気中 CO₂ 濃度"),
  indCh4: r("大气 CH₄ 浓度", "Atmospheric CH₄ concentration", "大気中 CH₄ 濃度"),
  indN2o: r("大气 N₂O 浓度", "Atmospheric N₂O concentration", "大気中 N₂O 濃度"),
  indGistemp: r("全球地表温度距平", "Global surface temperature anomaly", "世界の地表温度偏差"),
  indEra5T2: r("全球日均 2 米气温", "Global daily mean 2 m air temperature", "世界の日平均 2 m 気温"),
  indOisst: r("全球日均海表温度", "Global daily mean sea surface temperature", "世界の日平均海面水温"),
  indSeaice: r("北极海冰范围", "Arctic sea ice extent", "北極海の海氷域"),
  indOceanHeat: r("海洋热含量距平", "Ocean heat content anomaly", "海洋熱含量偏差"),
  indOwidEmissions: r("全球 CO₂ 排放量", "Global CO₂ emissions", "世界の CO₂ 排出量"),
  gapSeaLevel: r("全球平均海平面上升", "Global mean sea level rise", "世界平均海面水位の上昇"),

  // ── 单位（后端固定枚举；其余单位原样显示）──
  unitDegC: r("℃", "°C", "℃"),
  unitMillionKm2: r("百万 km²", "million km²", "100万 km²"),
  unitAnomalyRaw: r("距平(源站原始单位)", "anomaly (source station unit)", "偏差（提供元の単位）"),

  // ── 趋势页：指标选择 ──
  indicatorLabel: r("指标", "Indicator", "指標"),
  indicatorAria: r("选择指标", "Choose indicator", "指標を選択"),
  seriesLoading: r(
    "正在加载序列…（首次可能需要下载上游数据）",
    "Loading the series… (the first run may need to download upstream data)",
    "系列を読み込み中…（初回は上流データのダウンロードが必要な場合があります）",
  ),
  seriesFailed: r("该指标暂不可用：{{error}}", "This indicator is unavailable: {{error}}", "この指標は利用できません：{{error}}"),
  backToOverview: r("返回概览", "Back to overview", "概要に戻る"),

  // ── 趋势页：趋势小结 ──
  trendLinear: r("线性趋势", "Linear trend", "線形傾向"),
  trendLabelYears: r("近 {{n}} 年趋势", "{{n}}-year trend", "直近 {{n}} 年の傾向"),
  trendHeadingPerYear: r("近 {{n}} 年年均增速", "Mean annual growth over the last {{n}} years", "直近 {{n}} 年の年平均増加率"),
  trendHeading: r("近 {{n}} 年趋势", "Trend over the last {{n}} years", "直近 {{n}} 年の傾向"),
  slopePerYear: r("{{v}} {{unit}}/年", "{{v}} {{unit}}/yr", "{{v}} {{unit}}/年"),
  slopePerDecade: r("{{v}} {{unit}}/十年", "{{v}} {{unit}}/decade", "{{v}} {{unit}}/10年"),
  trendDetail: r(
    "（{{from}} – {{to}}，{{n}} 个点，R² = {{r2}}；最小二乘直线）",
    " ({{from}} – {{to}}, {{n}} points, R² = {{r2}}; least-squares line)",
    "（{{from}} – {{to}}、{{n}} 点、R² = {{r2}}；最小二乗直線）",
  ),
  trendInsufficient: r("有效点不足，无法计算趋势", "Not enough valid points to compute a trend", "有効点が不足のため傾向を計算できません"),

  // ── 趋势页：排放排名 ──
  emissionsLoading: r("正在加载各国排放排名…", "Loading the country emissions ranking…", "国別の排出量ランキングを読み込み中…"),
  emissionsFailed: r(
    "各国排放排名加载失败：{{error}}",
    "Failed to load the country emissions ranking: {{error}}",
    "国別排出量ランキングの読み込みに失敗：{{error}}",
  ),
  metricLabel: r("排名口径", "Ranking basis", "ランキング基準"),
  metricTotal: r("总量", "Total", "総量"),
  metricPerCap: r("人均", "Per capita", "1 人あたり"),
  emissionsTitleTotal: r(
    "{{year}} 年 CO₂ 排放前 15 国（百万吨 · 占全球%）",
    "Top 15 CO₂ emitters in {{year}} (Mt · share of world %)",
    "{{year}} 年の CO₂ 排出上位 15 か国（百万 t・世界シェア %）",
  ),
  emissionsTitlePerCap: r(
    "{{year}} 年人均 CO₂ 排放（吨/人，前 15 国中排序）",
    "CO₂ emissions per capita in {{year}} (t/person, ranked within the top 15)",
    "{{year}} 年の 1 人あたり CO₂ 排出量（t/人、上位 15 か国中の順位）",
  ),
  emissionsSubtitle: r(
    "已排除区域/聚合行，仅含主权国家或地区",
    "Aggregate and regional rows excluded; sovereign countries and territories only",
    "地域・集計行は除外し、主権国家と地域のみを対象",
  ),
  valueHeadTotal: r("百万吨 · 占比", "Mt · share", "百万 t・シェア"),
  valueHeadPerCap: r("吨/人", "t/person", "t/人"),
  emissionsNoWorld: r(
    "全球总量单位无法识别或该年缺失，未显示占比",
    "The world total unit is unrecognised or missing for that year, so shares are not shown",
    "世界合計の単位を判別できないか当該年の値が欠測のため、シェアは表示していません",
  ),
  emissionsRowTotal: r("{{country}}：{{v}} 百万吨 CO₂", "{{country}}: {{v}} Mt CO₂", "{{country}}：{{v}} 百万 t CO₂"),
  emissionsShareSuffix: r("，占全球 {{pct}}%", ", {{pct}}% of the world total", "、世界の {{pct}}%"),
  emissionsRowPerCap: r("{{country}}：人均 {{v}} 吨 CO₂", "{{country}}: {{v}} t CO₂ per person", "{{country}}：1 人あたり {{v}} t CO₂"),

  // ── 图表外框与脚注（common.tsx）──
  sourceLabel: r("来源：", "Source: ", "出典："),
  updatedLabel: r("数据更新：", "Data updated: ", "データ更新："),
  sepDot: r(" · ", " · ", " · "),
  unknownDate: r("未知", "unknown", "不明"),
  dayLabel: r("{{m}} 月 {{d}} 日", "{{mon}} {{d}}", "{{m}}月{{d}}日"),
  sparklineAria: r("{{label}}最近走势", "{{label}} recent trend", "{{label}}の最近の推移"),

  // ── 排名柱状图（BarRanking.tsx）──
  colIndex: r("序", "#", "順位"),
  colName: r("名称", "Name", "名称"),
  noRows: r("暂无数据", "No data", "データなし"),
  rowTitle: r("{{label}}：{{value}}", "{{label}}: {{value}}", "{{label}}：{{value}}"),

  // ── 折线图（LineChart.tsx）──
  lineTitleWithUnit: r("{{title}}（{{unit}}）", "{{title}} ({{unit}})", "{{title}}（{{unit}}）"),
  lineSubtitle: r("{{from}} – {{to}} · 共 {{n}} 个有效点", "{{from}} – {{to}} · {{n}} valid points", "{{from}} – {{to}} · 有効点 {{n}} 個"),
  noValidData: r("无有效数据", "No valid data", "有効なデータがありません"),
  colTime: r("时间", "Time", "時刻"),
  colValue: r("数值 {{unit}}", "Value ({{unit}})", "値 {{unit}}"),
  rangeLabel: r("范围", "Range", "範囲"),
  preset10: r("近 10 年", "Last 10 years", "直近 10 年"),
  preset30: r("近 30 年", "Last 30 years", "直近 30 年"),
  presetAll: r("全部", "All", "すべて"),
  brushed: r("已刷选 {{from}}–{{to}}", "Brushed {{from}}–{{to}}", "選択範囲 {{from}}–{{to}}"),
  dragHint: r("在图上拖拽可刷选", "Drag on the chart to brush a range", "グラフ上でドラッグすると範囲を選択できます"),
  insufficientInRange: r(
    "所选范围内有效数据不足，请扩大范围",
    "Not enough valid data in the selected range; widen the range",
    "選択範囲の有効データが不足しています。範囲を広げてください",
  ),
  lineChartAria: r("{{title}}折线图，单位 {{unit}}", "{{title}} line chart, unit {{unit}}", "{{title}} の折線グラフ、単位 {{unit}}"),
  trendNote: r(
    "{{label}}区间 {{from}} – {{to}}（{{n}} 点），R² = {{r2}}",
    "{{label}} range {{from}} – {{to}} ({{n}} points), R² = {{r2}}",
    "{{label}}の区間 {{from}} – {{to}}（{{n}} 点）、R² = {{r2}}",
  ),

  // ── 多年份叠加图（YearOverlayChart.tsx）──
  overlayTitle: r(
    "{{title}}：逐年同日对比（{{unit}}）",
    "{{title}}: same-day comparison across years ({{unit}})",
    "{{title}}：年ごとの同日比較（{{unit}}）",
  ),
  overlaySubtitle: r(
    "{{from}}–{{to}} 共 {{n}} 年 · 灰带 = {{bfrom}}–{{bto}} 各年逐日最高/最低，灰线 = 均值",
    "{{from}}–{{to}}, {{n}} years · grey band = daily max/min of {{bfrom}}–{{bto}}, grey line = mean",
    "{{from}}–{{to}} の計 {{n}} 年 · 灰帯 = {{bfrom}}–{{bto}} の各年日別最高/最低、灰線 = 平均",
  ),
  noData: r("无数据", "No data", "データなし"),
  overlayAria: r(
    "{{title}}逐年同日对比图，单位 {{unit}}",
    "{{title}} same-day comparison chart across years, unit {{unit}}",
    "{{title}} の年別同日比較グラフ、単位 {{unit}}",
  ),
  show: r("显示", "Show", "表示"),
  hide: r("隐藏", "Hide", "非表示"),
  legendToggleAria: r("{{action}} {{year}} 年", "{{action}} {{year}}", "{{year}} 年を{{action}}"),
  removeYearAria: r("移除 {{year}} 年", "Remove {{year}}", "{{year}} 年を削除"),
  yearRole: r("{{year}}（{{role}}）", "{{year}} ({{role}})", "{{year}}（{{role}}）"),
  roleLatest: r("最近年", "latest year", "最新年"),
  roleHighest: r("同日最高", "same-day high", "同日最高"),
  roleLowest: r("同日最低", "same-day low", "同日最低"),
  overlayYearAria: r("叠加年份", "Add a year", "重ねる年"),
  overlayYearPlaceholder: r("叠加年份…", "Add a year…", "重ねる年…"),
  xAxisMonths: r("横轴：月份（1–12）", "X axis: month (1–12)", "横軸：月（1〜12）"),
  baselineMean: r("{{from}}–{{to}} 均值", "{{from}}–{{to}} mean", "{{from}}–{{to}} 平均"),
  colDate: r("日期", "Date", "日付"),
  summaryDate: r("{{year}} 年 {{day}}", "{{day}}, {{year}}", "{{year}}年{{day}}"),
  summaryValue: r("：{{value}} {{unit}}", ": {{value}} {{unit}}", "：{{value}} {{unit}}"),
  rankLine: r(
    "，在 {{n}} 年记录中排第 {{high}} 高（第 {{low}} 低，百分位 {{pct}}%）",
    ", ranked {{high}} highest of {{n}} years ({{low}} lowest; percentile {{pct}}%)",
    "、{{n}} 年の記録中 {{high}} 番目に高い（{{low}} 番目に低い、パーセンタイル {{pct}}%）",
  ),
  rankNA: r(
    "，历史同日数据不足，无法排名",
    ", not enough same-day history to rank",
    "、同日の履歴が不足のため順位付けできません",
  ),
  deviationLine: r(
    "；相对 {{from}}–{{to}} 同日均值 {{dev}} {{unit}}（均值 {{base}}）",
    "; vs the {{from}}–{{to}} same-day mean {{dev}} {{unit}} (mean {{base}})",
    "；{{from}}–{{to}} の同日平均に対して {{dev}} {{unit}}（平均 {{base}}）",
  ),
  deviationNA: r("；基线缺失，无法计算偏差", "; baseline missing, deviation not computed", "；基準が欠測のため偏差を計算できません"),
  extremesLine: r(
    "。同日历史最高 {{hy}} 年（{{hv}}），最低 {{ly}} 年（{{lv}}）",
    ". Same-day record high {{hy}} ({{hv}}), record low {{ly}} ({{lv}})",
    "。同日の過去最高 {{hy}} 年（{{hv}}）、過去最低 {{ly}} 年（{{lv}}）",
  ),
  noRankValues: r(
    "没有可用于排名的有效日值",
    "No valid daily values available for ranking",
    "順位付けに使える有効な日次値がありません",
  ),
};
