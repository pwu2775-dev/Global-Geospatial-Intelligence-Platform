/**
 * 场地分析浮窗（SiteAnalysisPanel）三语目录：zh-CN 基准 + en + ja。
 *
 * 取词全部发生在渲染期（组件 useCatalog / useI18n），模块顶层零翻译调用。
 *  - 模式、方位、坡度分级按上游 id 建 id→译名映射（SITE_MODE_KEY / DIRECTION_IDS），
 *    分级区间本身是数值，不翻译；
 *  - CSV 表头用 SITE_CSV_HEADER_IDS 的键序，导出时逐条取词；
 *  - utils/siteAnalysis 抛出的中文错误经 SITE_ERROR_KEY 映射到目录键，映射不到时原样显示；
 *  - 后端/上游原始内容（高程来源串、采样时间原值）保持数据原样，不进目录；
 *  - 数字与日期一律走 Intl（formatNumber / formatDecimal / formatDateTime），
 *    单位符号保留 m / m² / m³ / ° / %。
 */

import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const SITE_ANALYSIS_TEXT: Record<string, Trio> = {
  // ── 浮窗外壳 ──
  panelTitle: r("场地分析 · 坡度 / 坡向 / 挖填方", "Site analysis · Slope / Aspect / Cut & fill", "敷地解析 · 傾斜 / 傾斜方位 / 切土・盛土"),
  panelAria: r("场地分析窗口", "Site analysis window", "敷地解析ウィンドウ"),
  reuseHint: r(
    "复用区域数据选区；不新增测面积、剖面或等高线入口。",
    "Reuses the shared region selection; no new area-measure, profile or contour entry points.",
    "共用の領域選択をそのまま使います。面積測定・断面・等高線の入口は追加しません。",
  ),

  // ── 选区 ──
  pickRect: r("矩形选区", "Rectangular selection", "矩形選択"),
  pickPolygon: r("多边形选区", "Polygon selection", "ポリゴン選択"),
  cancelDraw: r("取消绘制", "Cancel drawing", "描画を中止"),
  drawRectHint: r(
    "在地图上按住并拖动框选；可先拖开此窗口。",
    "Hold and drag on the map to box the area; drag this window aside first if needed.",
    "地図上で押したままドラッグして範囲を囲みます。必要なら先にこのウィンドウを移動してください。",
  ),
  drawPolygonHint: r(
    "在地图上单击添加顶点，双击完成；可先拖开此窗口。",
    "Click the map to add vertices and double-click to finish; drag this window aside first if needed.",
    "地図上をクリックして頂点を追加し、ダブルクリックで確定します。必要なら先にこのウィンドウを移動してください。",
  ),
  selectionPrefix: r("选区：", "Selection:", "選択範囲："),
  polygonClipNote: r(
    " · 多边形边缘按网格中心裁切",
    " · polygon edges are clipped at grid-cell centres",
    " ・ポリゴンの縁はグリッド中心で切り取ります",
  ),

  // ── 采样 ──
  gridLabel: r("采样网格", "Sampling grid", "サンプリンググリッド"),
  gridFast: r("25 × 25（快速）", "25 × 25 (fast)", "25 × 25（高速）"),
  gridFine: r("45 × 45（较细）", "45 × 45 (finer)", "45 × 45（詳細）"),
  sampleButton: r("采样并分析", "Sample and analyse", "サンプリングして解析"),
  cancelSample: r("取消采样", "Cancel sampling", "サンプリングを中止"),
  readingStatus: r(
    "正在读取既有高程服务，可能需要数十秒…",
    "Reading the existing elevation service; this may take tens of seconds…",
    "既存の標高サービスを読み込み中です。数十秒かかる場合があります…",
  ),

  // ── 坡度 / 坡向 / 挖填方 ──
  percentToggle: r(
    "地图显示百分比坡度（100% = 45°）",
    "Show slope as percent on the map (100% = 45°)",
    "地図にパーセント勾配を表示（100% = 45°）",
  ),
  baselineLabel: r("水平设计高程（m）", "Horizontal design elevation (m)", "水平設計標高（m）"),
  baselineAria: r("设计高程", "Design elevation", "設計標高"),
  baselineMissing: r(
    "请填写设计高程；下方保留最近有效设计面的结果。",
    "Enter a design elevation; the results below keep the last valid design surface.",
    "設計標高を入力してください。下の結果は直近の有効な設計面のままです。",
  ),
  cutFillNote: r(
    "挖方＝地面高于设计面，填方＝地面低于设计面；改变设计面复用已采样数据。",
    "Cut = ground above the design surface, fill = ground below it; changing the design surface reuses the sampled data.",
    "切土＝地盤が設計面より高い部分、盛土＝地盤が設計面より低い部分。設計面を変えてもサンプリング済みデータを再利用します。",
  ),
  areaLine: r(
    "有效平面面积 {{area}} m² · {{cells}} 格有效 / {{missing}} 格缺失",
    "Valid plan area {{area}} m² · {{cells}} valid cells / {{missing}} missing",
    "有効平面積 {{area}} m² ・有効 {{cells}} セル / 欠測 {{missing}} セル",
  ),
  stepLine: r("采样步长约 {{dx}} × {{dy}} m", "Sampling step ≈ {{dx}} × {{dy}} m", "サンプリング間隔 約 {{dx}} × {{dy}} m"),
  cutLine: r("挖方 {{cut}} m³", "Cut {{cut}} m³", "切土 {{cut}} m³"),
  fillLine: r("填方 {{fill}} m³", "Fill {{fill}} m³", "盛土 {{fill}} m³"),
  netLine: r(
    "净挖方（挖−填）{{net}} m³ · 设计面 {{baseline}} m",
    "Net cut (cut − fill) {{net}} m³ · design surface {{baseline}} m",
    "純切土（切土−盛土）{{net}} m³ ・設計面 {{baseline}} m",
  ),
  aspectDistribution: r("坡向面积分布", "Aspect area distribution", "傾斜方位別の面積分布"),
  slopeDistribution: r("坡度面积分布", "Slope area distribution", "傾斜別の面積分布"),
  binsSource: r(
    "由原始 DEM 网格推算 · 面积加权",
    "Derived from the raw DEM grid · area weighted",
    "元の DEM グリッドから算出 ・面積で加重",
  ),
  showOverlay: r("显示分析覆盖层", "Show analysis overlay", "解析オーバーレイを表示"),
  exportCsv: r("导出网格 CSV", "Export grid CSV", "グリッドCSVを出力"),
  sampledAt: r("采样时间：{{time}}", "Sampled at: {{time}}", "サンプリング時刻：{{time}}"),
  sourceNote: r(
    "来源：现有 Open-Meteo elevation / SRTM 高程服务（约 90 m）。采样更密不代表源精度提高。坡向以北为 0°、顺时针，为下坡方向；平地单列。挖填方为 DEM 与水平设计面的几何估算，不包含建筑、地下结构或土方松实系数，不能替代工程测量。",
    "Source: the existing Open-Meteo elevation / SRTM service (~90 m). Denser sampling does not improve source accuracy. Aspect runs clockwise from north as 0° and gives the downhill direction; flat cells are listed separately. Cut and fill are geometric estimates between the DEM and the horizontal design surface; they exclude buildings, underground structures and soil bulking/shrinkage factors and do not replace a survey.",
    "出典：既存の Open-Meteo elevation / SRTM 標高サービス（約 90 m）。サンプリングを密にしても元データの精度は上がりません。傾斜方位は北を 0° とし時計回りで、下り方向を表します。平坦地は別項目です。切土・盛土は DEM と水平設計面から求めた幾何推計で、建物・地下構造物・土量の締固め係数は含まず、測量の代替にはなりません。",
  ),

  // ── 错误与空态 ──
  errorGridInvalid: r(
    "网格不完整或分析范围无效",
    "Incomplete grid or invalid analysis extent",
    "グリッドが不完全か、解析範囲が無効です",
  ),
  errorUpstream: r(
    "高程采样失败或返回不完整，请稍后重试；未生成替代地形。",
    "Elevation sampling failed or returned incomplete data. Try again later; no substitute terrain was generated.",
    "標高のサンプリングに失敗したか、返却データが不完全です。後でもう一度お試しください。代替地形は生成していません。",
  ),
  errorRangeInvalid: r("高程网格或范围无效", "Invalid elevation grid or extent", "標高グリッドまたは範囲が無効です"),
  errorSize: r(
    "请选择边长 100 米至 20 公里的场地，且不要跨越日期变更线",
    "Choose a site between 100 m and 20 km on a side, and do not cross the date line",
    "一辺 100 m 以上 20 km 以下の敷地を選び、日付変更線をまたがないでください",
  ),
  errorNoCells: r(
    "选区内没有有效高程单元",
    "The selection contains no valid elevation cell",
    "選択範囲に有効な標高セルがありません",
  ),
  errorOutOfRange: r(
    "高程数值超出可计算范围",
    "Elevation values are outside the computable range",
    "標高値が計算可能な範囲を超えています",
  ),
};

/** 分析模式（SiteMode）id→目录键 */
export const SITE_MODE_KEY: Record<string, string> = {
  slope: "modeSlope",
  aspect: "modeAspect",
  earthwork: "modeEarthwork",
};

/** 模式页签名；与 SITE_MODE_KEY 分表，避免和面板文案混在一起。 */
export const SITE_MODE_TEXT: Record<string, Trio> = {
  modeSlope: r("坡度", "Slope", "傾斜"),
  modeAspect: r("坡向", "Aspect", "傾斜方位"),
  modeEarthwork: r("挖填方", "Cut & fill", "切土・盛土"),
};

/** 坡向方位：上游索引 0→北，顺时针；8 为平地单列。 */
export const SITE_DIRECTION_IDS = ["n", "ne", "e", "se", "s", "sw", "w", "nw"] as const;

export const SITE_DIRECTION_TEXT: Record<string, Trio> = {
  dirN: r("北", "North", "北"),
  dirNE: r("东北", "Northeast", "北東"),
  dirE: r("东", "East", "東"),
  dirSE: r("东南", "Southeast", "南東"),
  dirS: r("南", "South", "南"),
  dirSW: r("西南", "Southwest", "南西"),
  dirW: r("西", "West", "西"),
  dirNW: r("西北", "Northwest", "北西"),
  flat: r("平地", "Flat", "平坦地"),
};

/** 网格 CSV 表头键序（导出时逐条取名）。 */
export const SITE_CSV_HEADER_IDS: string[] = [
  "csvWest", "csvSouth", "csvEast", "csvNorth",
  "csvElevation", "csvSlopeDeg", "csvSlopePct", "csvAspectDeg",
  "csvBaseline", "csvArea", "csvCut", "csvFill",
  "csvSource", "csvSampledAt",
];

export const SITE_CSV_HEADER_TEXT: Record<string, Trio> = {
  csvWest: r("西", "West", "西"),
  csvSouth: r("南", "South", "南"),
  csvEast: r("东", "East", "東"),
  csvNorth: r("北", "North", "北"),
  csvElevation: r("高程m", "Elevation m", "標高m"),
  csvSlopeDeg: r("坡度°", "Slope °", "傾斜°"),
  csvSlopePct: r("坡度%", "Slope %", "傾斜%"),
  csvAspectDeg: r("下坡朝向°", "Downhill bearing °", "下り方位°"),
  csvBaseline: r("设计高程m", "Design elevation m", "設計標高m"),
  csvArea: r("平面面积m²", "Plan area m²", "平面積m²"),
  csvCut: r("挖方m³", "Cut m³", "切土m³"),
  csvFill: r("填方m³", "Fill m³", "盛土m³"),
  csvSource: r("来源", "Source", "出典"),
  csvSampledAt: r("采样时间", "Sampled at", "サンプリング時刻"),
};

/** utils/siteAnalysis 抛出的中文校验消息→目录键；未收录的原样显示为数据。 */
export const SITE_ERROR_KEY: Record<string, string> = {
  高程网格或范围无效: "errorRangeInvalid",
  "请选择边长 100 米至 20 公里的场地，且不要跨越日期变更线": "errorSize",
  选区内没有有效高程单元: "errorNoCells",
  高程数值超出可计算范围: "errorOutOfRange",
};
