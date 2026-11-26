/**
 * 海事页 · 浮标实测（BuoysView.tsx）+ UN/LOCODE 检索（LocodeSearch.tsx）的三语目录。
 * Trio：r(zh-CN, en, ja)；渲染期用 useCatalog(MARITIME_UI, "maritime")。
 *
 * 口径：
 *  - 站点名、船名、上游 note 属于数据，保留后端原文；已知后端中文名按 key 匹配取三语。
 *  - 数字用 Intl.NumberFormat 按语言分组；观测时刻 / 更新时间为原始字符串数据。
 */

import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const MARITIME_UI: Record<string, Trio> = {
  // ── 站点类型（后端 type_zh 中文名 → 键）──
  typeBuoy: r("浮标", "Buoy", "ブイ"),
  typeFixed: r("固定平台", "Fixed platform", "固定プラットフォーム"),
  typeDart: r("DART 海啸浮标", "DART tsunami buoy", "DART 津波ブイ"),
  typeOilrig: r("石油平台", "Oil rig", "石油プラットフォーム"),
  typeTao: r("锚系浮标", "Moored buoy", "係留ブイ"),
  typeUsv: r("无人船", "USV", "無人船"),
  typeOther: r("其他", "Other", "その他"),

  // ── 字段名（FIELD_ORDER）──
  fieldWDIR: r("风向", "Wind direction", "風向"),
  fieldWSPD: r("风速", "Wind speed", "風速"),
  fieldGST: r("阵风", "Wind gust", "突風"),
  fieldWVHT: r("波高", "Wave height", "波高"),
  fieldDPD: r("主波周期", "Dominant wave period", "主波周期"),
  fieldAPD: r("平均周期", "Average wave period", "平均波周期"),
  fieldMWD: r("波向", "Wave direction", "波向"),
  fieldPRES: r("气压", "Pressure", "気圧"),
  fieldPTDY: r("气压倾向", "Pressure tendency", "気圧傾向"),
  fieldATMP: r("气温", "Air temperature", "気温"),
  fieldWTMP: r("水温", "Water temperature", "水温"),
  fieldDEWP: r("露点", "Dew point", "露点"),
  fieldVIS: r("能见度", "Visibility", "視程"),
  fieldTIDE: r("潮位", "Tide", "潮位"),

  // ── 界面文案 ──
  allTypes: r("全部", "All", "すべて"),
  typeFilter: r("站型筛选", "Filter by station type", "種別フィルター"),
  stationType: r("站型：{{label}}", "Type: {{label}}", "種別：{{label}}"),
  stationCountUpdated: r("站点 {{count}} · 更新 {{time}}", "{{count}} stations · updated {{time}}", "地点 {{count}} · 更新 {{time}}"),
  ndbcHeader: r("NOAA NDBC 浮标 / 固定站", "NOAA NDBC buoys / fixed stations", "NOAA NDBC ブイ／固定観測点"),
  loadingNdbc: r("加载 NDBC 站点与观测…", "Loading NDBC stations and observations…", "NDBC 地点と観測を読み込み中…"),
  requestFailed: r("浮标实测请求失败", "Buoy observations request failed", "ブイ実測のリクエストに失敗しました"),
  noMatchingStations: r("没有匹配的站点。", "No matching stations.", "一致する地点がありません。"),
  noCoords: r("无坐标", "No coordinates", "座標なし"),
  obsTime: r("观测时刻：{{time}}", "Observation time: {{time}}", "観測時刻：{{time}}"),
  noObservation: r("该站暂无最新观测。", "No latest observation for this station.", "この地点の最新観測はありません。"),
  ndbcFootnote: r("NOAA NDBC · 海上现场实测，约 10 分钟更新。", "NOAA NDBC · in-situ observations at sea, updated about every 10 minutes.", "NOAA NDBC · 海上の現場実測、約 10 分ごとに更新。"),

  // ── UN/LOCODE ──
  locodeTitle: r("UN/LOCODE 全球贸易地点代码", "UN/LOCODE Global Trade Location Codes", "UN/LOCODE 世界貿易地点コード"),
  locodePlaceholder: r("代码 / 名称 / IATA（如 HKHKG、Shanghai、PVG）", "Code / name / IATA (e.g. HKHKG, Shanghai, PVG)", "コード／名称／IATA（例：HKHKG、Shanghai、PVG）"),
  locodeKeywordAria: r("LOCODE 关键词", "LOCODE keyword", "LOCODE キーワード"),
  allFunctions: r("全部功能", "All functions", "すべての機能"),
  functionAria: r("功能", "Function", "機能"),
  countryPlaceholder: r("国家码", "Country code", "国コード"),
  countryAria: r("国家代码", "Country code", "国コード"),
  idleGuide: r("输入关键词、选择功能或填写国家代码开始检索", "Enter a keyword, pick a function, or type a country code to search", "キーワード入力、機能の選択、または国コード入力で検索を開始します"),
  locodeUnavailable: r(
    "UN/LOCODE 暂不可用：可能是上游下载失败或网络受限；这不表示没有匹配的代码。",
    "UN/LOCODE is unavailable: the upstream download may have failed or the network is restricted; this does not mean there are no matching codes.",
    "UN/LOCODE は利用できません：上流のダウンロード失敗またはネットワーク制限の可能性があります。一致するコードがないことを意味するものではありません。",
  ),
  searching: r("检索中…", "Searching…", "検索中…"),
  noMatchingCodes: r("没有匹配的代码", "No matching codes", "一致するコードがありません"),
  resultCount: r("共 {{total}} 条，已显示 {{shown}} 条", "{{total}} results, {{shown}} shown", "全 {{total}} 件、表示 {{shown}} 件"),
  locateOnMap: r("在地图上定位", "Locate on map", "地図上で位置を表示"),
  noCoordsFromUpstream: r("上游未给该条目坐标，无法定位", "Upstream has no coordinates for this entry; it cannot be located", "上流にこの項目の座標がなく、位置を表示できません"),
  functionUnknown: r("功能未标明", "Function not marked", "機能未記載"),
  loadMore: r("显示更多（还有 {{n}} 条）", "Show more ({{n}} remaining)", "さらに表示（残り {{n}} 件）"),
  loadingMore: r("加载中…", "Loading…", "読み込み中…"),
  coverageText: r(
    "数据：UNECE UN/LOCODE · 本表约 {{tenths}} 成条目带坐标（{{withCoords}} / {{total}}），机场类仅约三分之一带坐标，无坐标的条目不能落图",
    "Data: UNECE UN/LOCODE · about {{percent}}% of entries have coordinates ({{withCoords}} / {{total}}); only about a third of airports do, entries without coordinates cannot be located",
    "データ：UNECE UN/LOCODE · 約 {{percent}}% の項目に座標あり（{{withCoords}} / {{total}}）。空港類は約 3 分の 1 のみで、座標のない項目は地図に表示できません",
  ),
  sourceLocal: r("已从本地数据集读取", "Read from local dataset", "ローカルデータセットから読み込み"),
  sourceUpstream: r("来自上游（可在「本地数据」面板下载 UN/LOCODE 以加速）", "From upstream (download UN/LOCODE in the Local Data panel to speed up)", "上流から取得（「ローカルデータ」パネルで UN/LOCODE をダウンロードすると高速化できます）"),
};

/** 后端 type_zh 中文名 → 目录键；未知类型保留原文。 */
export const BUOY_TYPE_KEY: Record<string, string> = {
  "浮标": "typeBuoy",
  "固定平台": "typeFixed",
  "DART 海啸浮标": "typeDart",
  "石油平台": "typeOilrig",
  "锚系浮标": "typeTao",
  "无人船": "typeUsv",
  "其他": "typeOther",
};

/** 功能键 → 目录键（后端 functions 自带 label 时优先用后端 label）。 */
export const LOCODE_FN_KEY: Record<string, string> = {
  port: "fnPort",
  rail: "fnRail",
  road: "fnRoad",
  airport: "fnAirport",
  post: "fnPost",
  inland: "fnInland",
  pipeline: "fnPipeline",
  border: "fnBorder",
  unknown: "functionUnknown",
};

const fn = (id: string, zh: string, en: string, ja: string): [string, Trio] =>
  [id, r(zh, en, ja)];

/** 功能名三语兜底（后端缺 facet.label 时用）。 */
export const LOCODE_FUNCTION_TEXT: Record<string, Trio> = Object.fromEntries([
  fn("fnPort", "港口", "Port", "港湾"),
  fn("fnRail", "铁路场站", "Rail terminal", "鉄道ターミナル"),
  fn("fnRoad", "公路场站", "Road terminal", "道路ターミナル"),
  fn("fnAirport", "机场", "Airport", "空港"),
  fn("fnPost", "邮局", "Post office", "郵便局"),
  fn("fnInland", "多式联运/内陆清关", "Multimodal / inland clearance", "複合輸送／内陸通関"),
  fn("fnPipeline", "管道", "Pipeline", "パイプライン"),
  fn("fnBorder", "边境口岸", "Border crossing", "国境検査所"),
  fn("functionUnknown", "功能未标明", "Function not marked", "機能未記載"),
]);
