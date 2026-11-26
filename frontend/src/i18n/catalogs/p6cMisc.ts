import type { Trio } from "../catalog";
import { BIOLOGY_PANEL_TEXT } from "./biologyPanelUi";
import { FOREX_INTRADAY_PANEL_TEXT } from "./forexIntradayPanelUi";
import { LOCAL_RECEIVERS_TEXT } from "./localReceiversUi";
import { MACRO_CHART_TEXT } from "./macroCharts";
import { MACRO_LIVE_SECTION_TEXT } from "./macroLiveSectionUi";
import { NASDAQ_PANEL_TEXT } from "./nasdaqPanelUi";
import { P6A_MAP_POPUPS } from "./p6aMapPopups";
import { SERVICE_CONSUMER_TEXT } from "./serviceConsumers";
import { STATUS_UI } from "./statusChrome";
import { TRANSPORT_METRIC_TEXT } from "./transportPanelUi";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const P6C_MISC: Record<string, Trio> = {
  bioPresetsTitle: BIOLOGY_PANEL_TEXT.presetsTitle,
  bioPresetsHint: BIOLOGY_PANEL_TEXT.presetsHint,
  bioPresetTitleTpl: BIOLOGY_PANEL_TEXT.presetTitleTpl,
  bioDensityLayer: SERVICE_CONSUMER_TEXT["gbif-observation-density-layer"],
  bioBigTrillion: r("{{value}} 万亿", "{{value}} T", "{{value}} 兆"),
  bioBigHundredMillion: r("{{value}} 亿", "{{value}} 100M", "{{value}} 億"),
  bioBigTenThousand: r("{{value}} 万", "{{value}} 10K", "{{value}} 万"),
  bioSourceGbifTitle: r("分类 · GBIF", "Taxonomy · GBIF", "分類 · GBIF"),
  bioSourceGbifDesc: r("物种分类树 + IUCN 徽章 + 出现记录分面统计", "Taxonomy tree + IUCN badges + faceted occurrence statistics", "分類ツリー + IUCN バッジ + 出現記録の区分別統計"),
  bioSourceGbifHint: r("分类来自 GBIF backbone，非权威名录", "Taxonomy from the GBIF backbone; not an authoritative checklist", "分類は GBIF backbone 由来、権威あるリストではありません"),
  bioSourceObisTitle: r("海洋 · OBIS", "Marine · OBIS", "海洋 · OBIS"),
  bioSourceObisDesc: r("海洋物种出现记录 + WoRMS 学名验证", "Marine species occurrences + WoRMS name validation", "海洋種の出現記録 + WoRMS 学名検証"),
  bioSourceObisHint: r("海洋采样偏差强，记录多 ≠ 物种多", "Marine sampling is strongly biased; more records ≠ more species", "海洋のサンプリングには強い偏りがあり、記録が多い ≠ 種が多い"),
  bioSourceInatTitle: r("公民科学 · iNaturalist", "Citizen science · iNaturalist", "市民科学 · iNaturalist"),
  bioSourceInatDesc: r("社区共识分级观测记录", "Community-consensus grade observations", "コミュニティ合意による等級付き観測記録"),
  bioSourceInatHint: r("社区共识分级，非专家鉴定", "Community consensus, not expert identification", "コミュニティの合意による等級であり、専門家の同定ではありません"),
  bioStatsUnavailable: r("生物统计暂不可用", "Biodiversity statistics temporarily unavailable", "生物統計は一時的に利用できません"),
  bioOverviewTitle: r("生物多样性概览", "Biodiversity overview", "生物多様性の概要"),
  bioDisclaimer: r(
    "三大开放生物数据源：GBIF 分类 / OBIS 海洋观测 / iNaturalist 公民科学。均为开放观测/分类聚合库， 覆盖有地理与机构偏差，不代表某物种完整分布，也不代表「某地没有该物种」。",
    "Three open biodiversity sources: GBIF taxonomy / OBIS marine observations / iNaturalist citizen science. All aggregate open observations or taxonomy, with geographic and institutional biases; they do not represent a species' full range or prove that a species is absent from a place.",
    "3 つのオープンな生物データソース：GBIF 分類 / OBIS 海洋観測 / iNaturalist 市民科学。いずれもオープンな観測・分類の集約であり、地理的・機関的な偏りがあります。種の完全な分布を表すものではなく、「その場所に種がいない」証拠でもありません。",
  ),
  bioGlobalStats: r("全局概览统计", "Global overview statistics", "全体の概要統計"),
  bioLoadingStats: r("正在加载全局统计…", "Loading global statistics…", "全体統計を読み込み中…"),
  bioSourceUnavailable: r("（源不可用）", " (source unavailable)", "（ソース利用不可）"),
  bioTaxaTitle: r("观测记录按生物类群分布（iNaturalist，前 {{n}} 类群）", "Observations by taxonomic group (iNaturalist, top {{n}} groups)", "生物分類群別の観測記録（iNaturalist、上位 {{n}} 群）"),
  bioTaxaUnavailable: r("类群分布数据暂不可用", "Taxon distribution data temporarily unavailable", "分類群の分布データは一時的に利用できません"),
  bioEnter: r("进入 ›", "Open ›", "開く ›"),
  bioMapSync: r("地图联动", "Map linkage", "地図連動"),
  bioDensityHint: r("栅格瓦片显示全球物种观测密度；面板选中分类后按该分类参数化。", "Raster tiles show global species observation density; selecting a taxon in the panel parameterizes the layer.", "ラスタータイルは世界の種観測密度を表示します。パネルで分類を選ぶとその分類でパラメータ化されます。"),
  bioDensityToggleAria: r("切换 GBIF 观测密度图层", "Toggle the GBIF observation density layer", "GBIF 観測密度レイヤーを切り替える"),
  bioMapHintPrefix: r("在地图上", "Right-click ", "地図上の"),
  bioMapHintBold: r("右键任意位置", "anywhere on the map", "任意の場所を右クリック"),
  bioMapHintSuffix: r(" →「查询附近物种 · GBIF」，可查看该点周边约 50 km 的观测记录。", " → “Query nearby species · GBIF” to view observations within about 50 km of that point.", " → 「周辺の種を照会 · GBIF」で、その地点から約 50 km 周辺の観測記録を表示できます。"),

  alertSeverityExtreme: r("特别重大", "Extreme", "極端"),
  alertSeveritySevere: P6A_MAP_POPUPS.wxSevSevere,
  alertSeverityModerate: r("较重", "Moderate", "中程度"),
  alertSeverityMinor: r("一般", "Minor", "軽微"),
  alertSeverityUnknown: P6A_MAP_POPUPS.wxSevUnknown,
  alertFallback: P6A_MAP_POPUPS.humStatusAlert,
  alertCancelled: r("已取消", "Cancelled", "キャンセル済み"),
  alertDefenseGuideLabel: r("防御指南：", "Advisory:", "防御ガイド:"),
  alertCriteriaLabel: r("触发标准：", "Trigger criteria:", "発動基準:"),
  alertUrgencyLabel: r("紧迫 / 确定性：", "Urgency / certainty:", "緊急度 / 確度:"),
  alertIssuedLabel: r("发布时刻：", "Issued:", "発表時刻:"),
  alertOnsetLabel: r("事件生效：", "Event onset:", "事件発効:"),
  alertCollapse: FOREX_INTRADAY_PANEL_TEXT.collapse,
  alertDetails: r("详情 / 归属", "Details / attribution", "詳細 / 出典"),
  alertHeading: r("官方气象预警 · {{n}}", "Official weather alerts · {{n}}", "公式気象警報 · {{n}}"),
  alertDataSource: r("；数据来自 {{sources}}", "; data from {{sources}}", "; データ提供: {{sources}}"),
  alertNoConfiguredSource: r("已配置预警源", "configured alert sources", "設定済みの警報ソース"),

  sourceCompareOk: MACRO_CHART_TEXT.available,
  sourceCompareMissingKey: STATUS_UI.noteNoKey,
  sourceCompareError: MACRO_LIVE_SECTION_TEXT.statusUnavailable,
  sourceCompareFeels: r("体感 {{feels}} · 湿度 {{humidity}} · 风 {{wind}}", "Feels like {{feels}} · Humidity {{humidity}} · Wind {{wind}}", "体感 {{feels}} · 湿度 {{humidity}} · 風 {{wind}}"),
  sourceComparePressure: r("气压 {{pressure}} · 降水 {{precip}} · 观测 {{observed}}", "Pressure {{pressure}} · Precipitation {{precip}} · Observed {{observed}}", "気圧 {{pressure}} · 降水 {{precip}} · 観測 {{observed}}"),
  sourceCompareKeyHint: r("在「设置 → 密钥」中配置后刷新即可启用", "Configure it in Settings → Keys, then refresh to enable", "「設定 → キー」で設定して更新すると有効になります"),
  sourceCompareCapabilities: r("能力：", "Capabilities:", "対応機能:"),
  sourceCompareTitle: r("多源实况校验", "Multi-source live check", "複数ソース実況照合"),
  sourceCompareCount: r(" · {{ok}}/{{total}} 可用", " · {{ok}}/{{total}} available", " · {{ok}}/{{total}} 利用可能"),
  sourceCompareLoading: r("正在并发查询各数据源…", "Querying data sources in parallel…", "各データソースに並列照会中…"),
  sourceCompareErrorPrefix: r("请求失败：", "Request failed:", "取得失敗:"),
  sourceCompareFallbackError: r("多源校验请求失败", "Multi-source check request failed", "複数ソース照合の取得に失敗"),
  sourceCompareSummary: r("可用 {{ok}}/{{total}} · 温度最大偏差", "{{ok}}/{{total}} available · max temperature spread", "利用可能 {{ok}}/{{total}} · 最大気温差"),
  sourceCompareSpreadNote: r("（少于两家可用，不计算偏差）", "(fewer than two sources available; spread not calculated)", "（利用可能ソースが 2 件未満のため差を計算しません）"),
  sourceCompareRecheck: r("重新查询（缓存 {{n}} 分钟）", "Re-query (cached {{n}} minutes)", "再照会（キャッシュ {{n}} 分）"),

  transportMetricRoadLength: TRANSPORT_METRIC_TEXT.road_length,
  transportMetricRoadPavedPct: TRANSPORT_METRIC_TEXT.road_paved_pct,
  transportMetricRoadFreight: TRANSPORT_METRIC_TEXT.road_freight,
  transportMetricRoadDensity: TRANSPORT_METRIC_TEXT.road_density,
  transportMetricRailLength: TRANSPORT_METRIC_TEXT.rail_length,
  transportMetricRailPassengers: TRANSPORT_METRIC_TEXT.rail_passengers,
  transportMetricRailFreight: TRANSPORT_METRIC_TEXT.rail_freight,
  transportCsvFilename: r("GGIP-陆运-{{country}}-{{indicator}}", "GGIP-land-transport-{{country}}-{{indicator}}", "GGIP-陸上交通-{{country}}-{{indicator}}"),

  forexBaseCurrency: r("基准货币", "Base currency", "基準通貨"),
  forexQuoteCurrency: r("报价货币", "Quote currency", "クォート通貨"),
  forexCoverage: r("覆盖 {{shown}} / {{total}} 个目录币种 · 显示 {{matching}} 项", "Covering {{shown}} / {{total}} catalog currencies · showing {{matching}} items", "カバー {{shown}} / {{total}} 通貨 · {{matching}} 件表示"),
  forexOneMonth: r("1 月", "1 month", "1か月"),
  forexThreeMonths: r("3 月", "3 months", "3か月"),
  forexOneYear: NASDAQ_PANEL_TEXT.oneYear,
  forexFiveYears: NASDAQ_PANEL_TEXT.fiveYears,
  forexCustomRange: MACRO_LIVE_SECTION_TEXT.customRange,
  forexFrankfurterSource: r("Frankfurter 方法 / API", "Frankfurter method / API", "Frankfurter の方法 / API"),
  forexInvalidRange: r("请选择有效且顺序正确的日期范围", "Select a valid date range in the correct order", "有効で順序が正しい日付範囲を選択してください"),
  forexRangeTooLong: r("单次分析最多支持五年，请缩小日期范围", "A single analysis supports at most five years; narrow the date range", "一度の分析は最大 5 年です。日付範囲を狭めてください"),
  forexRequestFailed: r("请求失败，请稍后刷新", "Request failed; refresh later", "取得に失敗しました。後で更新してください"),
  forexFullAnalysisAria: r("全球外汇完整分析", "Full global forex analysis", "グローバル外国為替の完全分析"),

  nasdaqLoadError: r("收盘数据暂不可用，请重试", "Closing data temporarily unavailable; try again", "終値データは一時的に利用できません。再試行してください"),
  nasdaqPoint: NASDAQ_PANEL_TEXT.point,
  nasdaqSource: r("Nasdaq, Inc. / FRED · 日收盘；缺失不补值", "Nasdaq, Inc. / FRED · Daily close; gaps are not filled", "Nasdaq, Inc. / FRED · 毎日終値；欠損は補完しません"),

  intradayStatusError: r("分钟行情状态读取失败", "Failed to read minute-quote status", "分足チャートのステータス取得に失敗"),
  intradayLoadError: r("分钟行情不可用：请检查密钥、币对套餐支持或额度。未使用每日参考价代替。", "Minute quotes unavailable: check the key, plan coverage for the pair, or quota. Daily reference rates were not substituted.", "分足チャートを利用できません：キー、通貨ペアのプラン対応、クォータを確認してください。日次レファレンスレートは代用していません。"),
  intradaySource: r("Twelve Data · UTC · 最多100根行情柱", "Twelve Data · UTC · up to 100 bars", "Twelve Data · UTC · 最大 100 本のバー"),

  localReceiverTitle: r("本地接收机连接", "Local receiver connection", "ローカル受信機の接続"),
  localReceiverAria: r("本地接收机连接窗口", "Local receiver connection window", "ローカル受信機接続ウィンドウ"),
  localReceiverAdsb: LOCAL_RECEIVERS_TEXT.optionAdsb,
  localReceiverAis: LOCAL_RECEIVERS_TEXT.optionAis,
};
