/**
 * 陆路运输面板（TransportPanel.tsx）与其子组件 PublicTransitView.tsx、
 * AnnualTransportStatistics.tsx 的三语目录。
 * Trio：r(zh-CN, en, ja)；渲染期用 useCatalog(..., "transportPanel")。
 * 模块顶层绝不调用翻译函数。
 *
 * 后端原始字符串（指标 label/unit/source/note、Eurostat label、国家名等）
 * 保留为数据；已知枚举（大洲名、GTFS route_type）用 id→译名映射。
 */

import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

// ── WDI 指标：id → 三语名（与后端 macro.INDICATORS 一一对应）─────────────────

export const TRANSPORT_METRIC_TEXT: Record<string, Trio> = {
  road_length: r("公路总里程", "Total road length", "道路総延長"),
  road_paved_pct: r("铺装公路占比", "Paved road share", "舗装道路比率"),
  road_freight: r("公路货运周转量", "Road freight (tonne-km)", "道路貨物輸送量（トンキロ）"),
  road_density: r("公路密度", "Road density", "道路密度"),
  rail_length: r("铁路线路长度", "Rail lines (total route)", "鉄道路線延長"),
  rail_passengers: r("铁路客运周转量", "Rail passenger transport (passenger-km)", "鉄道旅客輸送量（人キロ）"),
  rail_freight: r("铁路货运周转量", "Rail freight (tonne-km)", "鉄道貨物輸送量（トンキロ）"),
};

// ── 大洲：后端英文 id → 译名 ─────────────────────────────────────────────────

export const CONTINENT_TEXT: Record<string, Trio> = {
  Asia: r("亚洲", "Asia", "アジア"),
  Europe: r("欧洲", "Europe", "ヨーロッパ"),
  Africa: r("非洲", "Africa", "アフリカ"),
  "North America": r("北美洲", "North America", "北アメリカ"),
  "South America": r("南美洲", "South America", "南アメリカ"),
  Oceania: r("大洋洲", "Oceania", "オセアニア"),
  Antarctica: r("南极洲", "Antarctica", "南極"),
};

// ── 公共交通车型：GTFS route_type 组 id → 译名 ───────────────────────────────

export const TRANSIT_MODE_TEXT: Record<string, Trio> = {
  bus: r("公交", "Bus", "バス"),
  metro: r("地铁", "Metro", "地下鉄"),
  tram: r("轻轨/有轨电车", "Light rail / Tram", "ライトレール／路面電車"),
  rail: r("铁路", "Rail", "鉄道"),
  monorail: r("单轨", "Monorail", "モノレール"),
};

// ── TransportPanel 主体 ──────────────────────────────────────────────────────

export const TRANSPORT_PANEL_TEXT: Record<string, Trio> = {
  ariaLandTransport: r("陆路运输", "Land transport", "陸上交通"),
  title: r("陆路运输 · 数据看板", "Land transport · Data dashboard", "陸上交通・データダッシュボード"),
  intro: r("世界银行与 Eurostat 年度统计。公路基础设施来自非洲发展指标库（2013 年停更），非全球覆盖；缺失不补零。", "Annual statistics from the World Bank and Eurostat. Road infrastructure comes from the African Development Indicators (last updated 2013) and is not global; gaps are not zero-filled.", "世界銀行と Eurostat の年次統計。道路インフラはアフリカ開発指標（2013 年更新停止）に由来し、世界全体を対象とするものではありません。欠損はゼロ埋めしません。"),
  // 上一行
  // 分段标签（SubTabs）
  tabOverview: r("概览", "Overview", "概要"),
  tabTransit: r("公共交通", "Public transit", "公共交通"),
  tabPassengers: r("客运", "Passengers", "旅客"),
  tabFreight: r("货运", "Freight", "貨物"),
  tabInfrastructure: r("路网", "Network", "路線網"),

  filterByContinent: r("按洲筛选", "Filter by continent", "大陸で絞り込み"),
  globalAllContinents: r("全球 · 全部洲", "Global · All continents", "全世界・すべての大陸"),
  landTransportRegion: r("陆运地区", "Land transport region", "陸上交通の地域"),
  globalOverview: r("全球概览", "Global overview", "世界概観"),
  continentOverview: r("{{continent}}概览", "{{continent}} overview", "{{continent}}の概観"),
  reportYear: r("报告年份", "Report year", "報告年"),
  refresh: r("刷新", "Refresh", "更新"),
  continentUnavailable: r("大洲分类暂不可用，请稍后刷新。", "Continent classification is temporarily unavailable. Refresh later.", "大陸分類が一時的に利用できません。後ほど更新してください。"),
  countryCoverage: r("国家数据覆盖", "Country data coverage", "国別データカバー"),
  coverageHeading: r("{{name}} · 国家数据覆盖", "{{name}} · Country data coverage", "{{name}}・国別データカバー"),
  latestReport: r("最新报告", "Latest report", "最新報告"),
  yearSuffix: r("{{y}} 年", "{{y}}", "{{y}} 年"),
  reportPeriodsDiffer: r("各指标报告期不同", "Report periods differ by indicator", "指標ごとに報告期が異なります"),
  loading: r("加载中…", "Loading…", "読み込み中…"),
  sourceUnavailable: r("信源不可用", "Source unavailable", "情報源が利用できません"),
  economiesCount: r("{{n}} 个经济体", "{{n}} economies", "{{n}} の経済圏"),
  noData: r("暂无数据", "No data", "データなし"),
  yearWithData: r("{{y}} 年 · 有数据", "{{y}} · with data", "{{y}} 年・データあり"),
  yearWithUnit: r("{{y}} 年 · {{unit}}", "{{y}} · {{unit}}", "{{y}} 年・{{unit}}"),
  annualStatistics: r("年度统计", "Annual statistics", "年次統計"),
  trendPreviewAria: r("{{label}}趋势预览", "Trend preview of {{label}}", "{{label}}のトレンドプレビュー"),
  nationalDistribution: r("国家分布", "Country distribution", "国別分布"),
  historicalTrend: r("历史趋势", "Historical trend", "履歴トレンド"),
  loadingData: r("正在加载数据…", "Loading data…", "データを読み込み中…"),
  sameReportYear: r("同一报告年", "Same report year", "同一報告年"),
  economiesWithRecords: r("{{ok}} / {{total}} 个经济体有记录；不跨年补值。", "{{ok}} / {{total}} economies have records; values are not interpolated across years.", "{{ok}} / {{total}} の経済圏に記録あり。年をまたぐ補間はしません。"),
  exportYearlyCsv: r("导出年度序列 CSV", "Export yearly series CSV", "年次系列 CSV を書き出す"),
  csvHeaderPeriod: r("报告期", "Report period", "報告期"),
  csvHeaderRawValue: r("原始值", "Raw value", "元の値"),
  csvHeaderUnit: r("单位", "Unit", "単位"),
  csvHeaderSource: r("来源", "Source", "情報源"),
  csvHeaderScope: r("口径", "Measure", "計測定義"),
  indicatorSourceUnavailable: r("该指标信源不可用，请刷新重试。", "The source for this indicator is unavailable. Refresh and try again.", "この指標の情報源が利用できません。更新して再試行してください。"),
  noValidRecords: r("该地区暂无有效记录。", "No valid records for this region.", "この地域には有効な記録がありません。"),
  collapseCountryList: r("收起国家列表", "Collapse country list", "国リストを折りたたむ"),
  expandAllEconomies: r("展开全部 {{n}} 个经济体", "Expand all {{n}} economies", "全 {{n}} の経済圏を展開"),
  showingFirstN: r("仅显示前 {{n}} 项", "Showing first {{n}}", "上位 {{n}} 件のみ表示"),

  // Eurostat 区块
  ariaEurostat: r("Eurostat 客货运输", "Eurostat passenger & freight transport", "Eurostat 旅客・貨物輸送"),
  euroInfrastructure: r("欧洲交通设施", "European transport infrastructure", "欧州交通インフラ"),
  euroPassengers: r("欧洲客运", "European passenger transport", "欧州旅客輸送"),
  euroFreight: r("欧洲货运", "European freight transport", "欧州貨物輸送"),
  euroOverview: r("欧洲客运与货运", "European passenger & freight transport", "欧州旅客・貨物輸送"),
  euroIntro: r("欧洲及部分周边国家年度统计；客运量、客公里、货运量及吨公里口径独立；国内、国际与过境按来源定义，不代表全球总量。", "Annual statistics for Europe and some neighboring countries. Passenger counts, passenger-km, freight and tonne-km are separate measures; domestic, international and transit follow source definitions and do not represent global totals.", "欧州と周辺一部国の年次統計。旅客数・人キロ・貨物量・トンキロは独立した計測であり、国内・国際・通過輸送の定義は情報源に依拠し、世界合計を表しません。"),
  loadingEuro: r("正在加载欧洲运输数据…", "Loading European transport data…", "欧州の交通データを読み込み中…"),
  euroUnavailable: r("Eurostat 暂不可用，请刷新重试。", "Eurostat is temporarily unavailable. Refresh and try again.", "Eurostat が一時的に利用できません。更新して再試行してください。"),
  europeMainCoverage: r("覆盖以欧洲为主", "Coverage is mainly European", "カバーは欧州が中心"),
  coverageCountChange: r("覆盖数量变化", "Change in coverage count", "カバー数の変化"),
  datasetUnavailable: r("该数据集暂不可用，请刷新重试。", "This dataset is temporarily unavailable. Refresh and try again.", "このデータセットは一時的に利用できません。更新して再試行してください。"),
  noEurostatRecords: r("该国家暂无 Eurostat 记录，覆盖以欧洲为主。", "No Eurostat records for this country; coverage is mainly European.", "この国の Eurostat 記録はありません。カバーは欧州が中心です。"),
  economiesWithDataCount: r("有数据的经济体数量", "Number of economies with data", "データのある経済圏の数"),

  // 专题地图
  thematicMapTitle: r("国家专题地图", "Country thematic map", "国別テーママップ"),
  thematicMapNote: r("按所选指标与报告年全球着色，缺失显示灰色。", "Countries are shaded worldwide by the selected indicator and report year; missing values show in gray.", "選択した指標と報告年で世界を着色し、欠損はグレー表示です。"),
  showOnMap: r("在地图上显示（{{y}}）", "Show on map ({{y}})", "地図に表示（{{y}}）"),
  showThematicOnMap: r("在地图上显示国家专题", "Show country thematic map", "国別テーママップを地図に表示"),
};

// ── PublicTransitView ────────────────────────────────────────────────────────

export const PUBLIC_TRANSIT_TEXT: Record<string, Trio> = {
  ariaPublicTransit: r("公共交通专题", "Public transit topic", "公共交通特集"),
  title: r("公共交通 · 车辆与城市路网", "Public transit · Vehicles & urban networks", "公共交通・車両と都市ネットワーク"),
  intro: r("实时数据仅覆盖所列来源，不代表全球总量；荷兰车辆源不保证提供公交、地铁等车型，不能据此拆分车辆数。", "Live data covers only the listed sources and is not a global total. The Dutch vehicle feed does not guarantee bus/metro vehicle types, so counts cannot be split by type from it.", "リアルタイムデータは掲載の情報源のみを対象とし、世界合計ではありません。オランダの車両フィードはバス・地下鉄などの車種を保証しないため、これに基づく車種別の内訳はできません。"),
  nlLiveVehicles: r("荷兰实时车辆", "Netherlands live vehicles", "オランダのリアルタイム車両"),
  fiLiveTrains: r("芬兰实时列车", "Finland live trains", "フィンランドのリアルタイム列車"),
  loadingShort: r("加载中…", "Loading…", "読み込み中…"),
  sourceUnavailable: r("信源不可用", "Source unavailable", "情報源が利用できません"),
  ovapiReturned: r("OVapi · 返回车辆", "OVapi · vehicles returned", "OVapi・取得車両数"),
  digitrafficReturned: r("Digitraffic · 返回列车", "Digitraffic · trains returned", "Digitraffic・取得列車数"),
  lastChecked: r("最近检查：{{time}} · 约 30 秒刷新", "Last checked: {{time}} · refreshes about every 30s", "最終確認：{{time}}・約 30 秒ごとに更新"),
  nlTransitLabel: r("荷兰实时公共交通", "Netherlands live public transit", "オランダのリアルタイム公共交通"),
  nlTransitDetail: r("OVapi · 覆盖与车型取决于上游", "OVapi · coverage and vehicle types depend on upstream", "OVapi・カバーと車種は上流に依存"),
  fiTrainsLabel: r("芬兰实时列车", "Finland live trains", "フィンランドのリアルタイム列車"),
  fiTrainsDetail: r("Digitraffic · 芬兰铁路", "Digitraffic · Finnish railways", "Digitraffic・フィンランド鉄道"),
  railwaysOverlayLabel: r("铁路网叠加", "Railway network overlay", "鉄道網オーバーレイ"),
  railwaysOverlayDetail: r("OpenRailwayMap · 非实时位置", "OpenRailwayMap · not real-time positions", "OpenRailwayMap・リアルタイム位置ではない"),
  refreshLiveData: r("刷新实时数据", "Refresh live data", "リアルタイムデータを更新"),
  loadedRouteTypes: r("已加载线路类型", "Loaded route types", "読み込み済みの路線タイプ"),
  routeTypesNote: r("GTFS 代表性线形数量，未发布线形的线路未计入；不是运营车辆数。", "Counts of representative GTFS geometries; routes without published geometry are excluded. Not a count of vehicles in service.", "GTFS の代表形状数。形状が公開されていない路線は含まれず、運行車両数ではありません。"),
  geometriesReturned: r("已返回线形", "Geometries returned", "取得形状数"),
};

// ── AnnualTransportStatistics ────────────────────────────────────────────────

export const ANNUAL_TRANSPORT_TEXT: Record<string, Trio> = {
  title: r("年度运输统计 · World Bank WDI", "Annual transport statistics · World Bank WDI", "年次輸送統計・世界銀行 WDI"),
  intro: r("铁路、航空与港口历史统计；不与实时车辆数混用。铁路需选择国家，年度数据可能滞后。", "Historical rail, aviation and port statistics; not mixed with live vehicle counts. Rail requires selecting a country; annual data may lag.", "鉄道・航空・港湾の履歴統計。リアルタイム車両数と混用しません。鉄道は国の選択が必要で、年次データは遅れることがあります。"),
  region: r("年度运输地区", "Annual transport region", "年次輸送の地域"),
  indicator: r("年度运输指标", "Annual transport indicator", "年次輸送の指標"),
  querying: r("查询中…", "Querying…", "照会中…"),
  query: r("查询", "Query", "照会"),
  sourceRequestFailed: r("信源请求失败，请稍后重试；不是零。", "The source request failed. Try again later. This is not zero.", "情報源への要求が失敗しました。後ほど再試行してください。ゼロではありません。"),
  annualUnavailable: r("年度统计暂不可用，请稍后重试。", "Annual statistics are temporarily unavailable. Try again later.", "年次統計は一時的に利用できません。後ほど再試行してください。"),
  reportPeriod: r("报告期", "Report period", "報告期"),
  valueUnit: r("数值（{{unit}}）", "Value ({{unit}})", "値（{{unit}}）"),
  noValidRecords: r("该地区暂无有效记录。", "No valid records for this region.", "この地域には有効な記録がありません。"),
  recentPeriodsNote: r("表内显示最近最多 8 个有效报告期；导出保留缺失年。", "The table shows up to 8 recent valid report periods; exports keep missing years.", "表には直近 8 件の有効な報告期を表示し、書き出しには欠損年も保持します。"),
  exportYearSeries: r("导出年序列", "Export year series", "年次系列を書き出す"),
  csvHeaderPeriod: r("报告期", "Report period", "報告期"),
  csvHeaderRawValue: r("原始值", "Raw value", "元の値"),
  csvHeaderUnit: r("单位", "Unit", "単位"),
  csvHeaderSource: r("来源", "Source", "情報源"),
  csvHeaderScope: r("口径", "Measure", "計測定義"),
  // WDI 其他运输指标（AnnualTransportStatistics 用）
  air_passengers: r("航空载客量", "Air passengers", "航空旅客数"),
  air_freight: r("航空货运周转量", "Air freight (tonne-km)", "航空貨物輸送量（トンキロ）"),
  container_teu: r("港口集装箱吞吐量", "Port container throughput (TEU)", "港コンテナ取扱量（TEU）"),
};
