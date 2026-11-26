import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

/**
 * 历史台风检索分区（HistoricalTyphoonSection.tsx + HistoricalTyphoonLayer.tsx
 * + utils/globalClimate/typhoonTrack.ts 界面文案 + utils/subsolar.ts 描述字段）
 * 的三语目录。Trio：r(zh-CN, en, ja)；渲染期用
 * useCatalog(HISTORICAL_TYPHOON_UI, "historicalTyphoon")。
 *
 * 约定：
 * - 后端返回的原始内容（风暴名、SID、catname 原文、seasons.basins[].name_zh
 *   以外的后端 note/detail、错误 detail）保留为数据，不做任意中文匹配；
 * - 海盆以 seasons 接口的 basin code 为准（WP/EP/CP/NA/NI/SI/SP/SA），
 *   查不到的 code 原样显示；Saffir-Simpson 等级代码走 CYC_CAT_*（detailPanelUi）；
 * - 台风名保留原命名（国际命名不翻译）。
 */

export const HISTORICAL_TYPHOON_UI: Record<string, Trio> = {
  // ── 库缺失引导 ──
  missingTitle: r(
    "历史台风数据库尚未下载",
    "Historical typhoon database not downloaded yet",
    "履歴台風データベースが未ダウンロードです",
  ),
  missingDesc: r(
    "需先在本地下载 NOAA IBTrACS v04r01(1980 至今)并构建索引，之后即可离线检索。",
    "Download NOAA IBTrACS v04r01 (1980–present) locally and build the index first; offline search works afterwards.",
    "先に NOAA IBTrACS v04r01（1980年〜現在）をローカルにダウンロードして索引を構築すると、以後オフライン検索が可能になります。",
  ),
  goLocalData: r("前往本地数据下载", "Go to local data download", "ローカルデータのダウンロードへ"),
  goLocalDataAria: r("前往本地数据下载", "Go to local data download", "ローカルデータのダウンロードへ移動"),

  // ── 数据来源说明 ──
  sourceNote: r(
    "数据来源：NOAA IBTrACS v04r01(1980 至今)。最佳路径为事后分析数据，非实时预报。风速单位：节(kt)，1 kt = 1.852 km/h。",
    "Source: NOAA IBTrACS v04r01 (1980–present). Best track is post-event analysis data, not a real-time forecast. Wind speed unit: knots (kt), 1 kt = 1.852 km/h.",
    "データ源：NOAA IBTrACS v04r01（1980年〜現在）。ベストトラックは事後解析データで、リアルタイム予報ではありません。風速の単位はノット（kt）、1 kt = 1.852 km/h。",
  ),
  stormsInDb: r(
    "　库内 {{n}} 个风暴。",
    " {{n}} storms in the database.",
    " データベース内 {{n}} 件の台風。",
  ),

  // ── 检索表单 ──
  qLabel: r("名称或 SID", "Name or SID", "名称または SID"),
  qAria: r("按名称或 SID 检索", "Search by name or SID", "名前または SID で検索"),
  qPlaceholder: r("如 Haiyan、2013306N07162", "e.g. Haiyan, 2013306N07162", "例：Haiyan、2013306N07162"),
  yearFromLabel: r("起始年", "From year", "開始年"),
  yearFromAria: r("起始年份", "From year", "開始年"),
  yearToLabel: r("截止年", "To year", "終了年"),
  yearToAria: r("截止年份", "To year", "終了年"),
  basinLabel: r("海盆", "Basin", "海盆"),
  basinAria: r("海盆", "Basin", "海盆"),
  basinAll: r("全部", "All", "すべて"),
  minWindLabel: r("最小风速(kt)", "Min wind speed (kt)", "最小風速 (kt)"),
  minWindAria: r("最小风速", "Minimum wind speed", "最小風速"),
  sortLabel: r("排序", "Sort", "並べ替え"),
  sortAria: r("排序方式", "Sort order", "並べ替え方法"),
  sortIntensity: r("按强度(最大风速)", "By intensity (max wind)", "強度順（最大風速）"),
  sortRecent: r("按时间(最近)", "By time (most recent)", "時刻順（新しい）"),
  sortName: r("按名称", "By name", "名前順"),

  // ── 最小风速选项 ──
  windAny: r("不限", "No limit", "指定なし"),
  wind34: r("≥34 kt(热带风暴)", "≥34 kt (tropical storm)", "≥34 kt（熱帯嵐）"),
  wind64: r("≥64 kt(台风/飓风)", "≥64 kt (typhoon/hurricane)", "≥64 kt（台風/ハリケーン）"),
  wind96: r("≥96 kt(强台风/大型飓风)", "≥96 kt (severe typhoon / major hurricane)", "≥96 kt（強い台風/大型ハリケーン）"),
  wind130: r("≥130 kt(超强)", "≥130 kt (super)", "≥130 kt（猛烈）"),

  // ── 结果与统计 ──
  searchError: r("检索失败：{{detail}}", "Search failed: {{detail}}", "検索失敗：{{detail}}"),
  summaryTotal: r(
    "共 {{total}} 个风暴{{loaded}}；",
    "{{total}} storms in total{{loaded}}; ",
    "合計 {{total}} 件の台風{{loaded}}；",
  ),
  summaryLoaded: r("（已载入 {{n}}）", " ({{n}} loaded)", "（{{n}} 件読み込み済み）"),
  summaryAvgWind: r(
    "已载入部分平均最大风速 {{kt}} kt",
    "Mean max wind of loaded part {{kt}} kt",
    "読み込み済み部分の平均最大風速 {{kt}} kt",
  ),
  kmhSuffix: r("（{{kmh}} km/h）", " ({{kmh}} km/h)", "（{{kmh}} km/h）"),
  resultsAria: r("历史台风检索结果", "Historical typhoon search results", "履歴台風の検索結果"),
  searching: r("检索中…", "Searching…", "検索中…"),
  noResults: r("没有符合条件的风暴。", "No storms match the criteria.", "条件に一致する台風がありません。"),
  loadMore: r("加载更多（{{n}}/{{total}}）", "Load more ({{n}}/{{total}})", "さらに読み込む（{{n}}/{{total}}）"),
  loadMoreAria: r("加载更多风暴", "Load more storms", "台風をさらに読み込む"),
  loadingMore: r("加载中…", "Loading…", "読み込み中…"),
  detailLoading: r("正在读取路径…", "Loading track…", "経路を読み込み中…"),
  detailError: r("读取路径失败：{{detail}}", "Failed to load track: {{detail}}", "経路の読み込みに失敗：{{detail}}"),
  unnamed: r("未命名", "Unnamed", "名前なし"),

  // ── 结果行 ──
  selectStormAria: r("选择风暴 {{name}} {{season}}", "Select storm {{name}} {{season}}", "台風 {{name}} {{season}} を選択"),
  landfallBadge: r(" · 登陆", " · landfall", " · 上陸"),

  // ── 详情卡 ──
  clearShow: r("取消显示", "Hide", "表示解除"),
  clearShowAria: r("取消显示", "Hide", "表示を解除"),
  detailBasin: r("SID {{sid}} · 海盆 {{basin}}", "SID {{sid}} · basin {{basin}}", "SID {{sid}} · 海盆 {{basin}}"),
  detailSpan: r(
    "起止 {{start}} 至 {{end}} UTC（生命期 {{dur}}）",
    "Span {{start}} to {{end}} UTC (lifetime {{dur}})",
    "期間 {{start}}〜{{end}} UTC（寿命 {{dur}}）",
  ),
  detailPeak: r(
    "最大风速 {{kt}} kt{{kmh}}，最低气压 {{pres}} hPa，最高等级 {{cat}}",
    "Max wind {{kt}} kt{{kmh}}, min pressure {{pres}} hPa, highest category {{cat}}",
    "最大風速 {{kt}} kt{{kmh}}、最低気圧 {{pres}} hPa、最高等級 {{cat}}",
  ),
  detailPeakTime: r(
    "峰值时刻 {{t}}　登陆：{{landfall}}",
    "Peak at {{t}}　Landfall: {{landfall}}",
    "ピーク時刻 {{t}}　上陸：{{landfall}}",
  ),
  landfallYes: r("是（路径有点位于陆地附近）", "Yes (a track point is near land)", "はい（経路上に陸地近傍の点あり）"),
  landfallNo: r("否", "No", "いいえ"),

  // ── 强度曲线 ──
  chartWindTitle: r("风速", "Wind speed", "風速"),
  chartPresTitle: r("气压", "Pressure", "気圧"),
  chartWindAria: r("风速随时间变化曲线", "Wind speed over time", "時間ごとの風速曲線"),
  chartPresAria: r("气压随时间变化曲线", "Pressure over time", "時間ごとの気圧曲線"),
  noSeriesForStorm: r("{{title}}：该风暴无此项记录。", "{{title}}: no records of this kind for this storm.", "{{title}}：この台風にはこの項目の記録がありません。"),
  peakLabel: r("峰值", "Peak", "ピーク"),
  hitPointAria: r("{{title}} 第 {{i}} 点", "{{title}} point {{i}}", "{{title}} 第 {{i}} 点"),
  readoutHover: r("悬停曲线读数，地图同步高亮对应位置", "Hover over the curve to read values; the map highlights the corresponding position", "曲線にカーソルを合わせると値を読め、地図でも該当位置が強調されます"),
  presInvertNote: r(
    "气压曲线纵轴反向(越低越强，位置越高)。缺测处断线，不按 0 处理。",
    "The pressure axis is inverted (lower = stronger, plotted higher). Missing values break the line and are never treated as 0.",
    "気圧曲線の縦軸は反転（低いほど強く、位置は高く）。欠測は線を分断し、0 とは扱いません。",
  ),

  // ── 逐年柱状图 ──
  yearBarsAria: r("逐年风暴数量柱状图", "Storm count by year", "年別台風数の棒グラフ"),
  yearBarTitle: r("{{year}} 年：{{n}} 个", "{{year}}: {{n}} storms", "{{year}} 年：{{n}} 件"),

  // ── 生命期格式 ──
  fmtDays: r("{{d}} 天", "{{d}} d", "{{d}} 日"),
  fmtHoursUnit: r("{{h}} 小时", "{{h}} h", "{{h}} 時間"),

  // ── 地图图层（HistoricalTyphoonLayer）──
  layerTagStart: r("起", "Start", "始"),
  layerTagEnd: r("终", "End", "終"),
  layerUnnamed: r("未命名", "Unnamed", "名前なし"),
  layerPeakField: r("峰值 ", "Peak ", "ピーク "),
  popupWind: r("风速 {{kt}}", "Wind speed {{kt}}", "風速 {{kt}}"),
  popupPres: r("气压 {{pres}}", "Pressure {{pres}}", "気圧 {{pres}}"),
  popupCategory: r("等级 {{cat}}", "Category {{cat}}", "等級 {{cat}}"),
  popupBestTrack: r("最佳路径(事后分析)", "Best track (post-event analysis)", "ベストトラック（事後解析）"),

  // ── typhoonTrack 界面词 ──
  reqFailed: r("请求失败", "Request failed", "リクエスト失敗"),
};
