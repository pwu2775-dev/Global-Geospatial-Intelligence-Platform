/**
 * 雨滴流向分析浮窗（RainPathAnalysis）三语目录：zh-CN 基准 + en + ja。
 *
 * 取词全部发生在渲染期（组件 useCatalog / useI18n），模块顶层零翻译调用。
 *  - 后端的原始文案（result.stop_text / caveat / notes、context.attribution / notes、
 *    hydrology.caveat / notes）保持数据原样，不进目录；
 *  - 流程/落差/坡度/公里数一律走 Intl（formatDecimal / formatNumber），单位符号保留
 *    km / m / m³/s；
 *  - utils/rainAnalysis 产出的中文标签（坡度分级、海拔带、水体类型）在渲染期用
 *    SLOPE_LABEL_KEY / BAND_LABEL_KEY / WATER_KIND_KEY 映射到目录键，映射不到时原样显示。
 */

import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const RAIN_PATH_TEXT: Record<string, Trio> = {
  // ── 浮窗外壳 ──
  panelTitle: r("雨滴流向分析", "Rain path analysis", "雨滴流向分析"),
  panelAria: r("雨滴流向分析浮窗", "Rain path analysis window", "雨滴流向分析ウィンドウ"),
  metaLine: r(
    "落点 {{coord}}　DEM：{{source}}（z{{zoom}}）",
    "Drop point {{coord}} · DEM: {{source}} (z{{zoom}})",
    "落下点 {{coord}}　DEM：{{source}}（z{{zoom}}）",
  ),
  emptyHint: r(
    "结果出来后这里会显示概览、高程剖面、流经水体与地形分析。",
    "Once the run finishes, the overview, elevation profile, water bodies crossed and terrain analysis appear here.",
    "計算が終わると、概要・標高断面・通過する水域・地形分析がここに表示されます。",
  ),

  // ── 概览卡片 ──
  cardRun: r("流程", "Run length", "流路長"),
  cardRunSub: r("直线 {{v}}", "straight {{v}}", "直線 {{v}}"),
  cardDrop: r("落差", "Drop", "落差"),
  cardAvgSlope: r("平均坡度", "Mean slope", "平均勾配"),
  cardSlopeSub: r(
    "最陡约 {{pct}}%（{{km}} km 处）",
    "steepest ~{{pct}}% (at {{km}} km)",
    "最急 約{{pct}}%（{{km}} km 地点）",
  ),
  cardSinuosity: r("曲折度", "Sinuosity", "屈曲度"),
  sinuosityStraight: r("近直线", "Nearly straight", "ほぼ直線"),
  sinuosityModerate: r("中等蜿蜒", "Moderately sinuous", "中程度に蛇行"),
  sinuosityHigh: r("高度蜿蜒", "Highly sinuous", "強く蛇行"),

  // ── 路径来源与终止 ──
  sourceRiverLead: r(
    "路径来源：沿 OSM 河道 {{km}}（地图实线）",
    "Path source: along OSM waterway {{km}} (solid line on the map)",
    "経路の由来：OSM 河川に沿って {{km}}（地図の実線）",
  ),
  sourceDem: r(
    "+ DEM 地形下坡 {{km}}（地图虚线，可信度较低）",
    "+ DEM downhill section {{km}} (dashed line on the map, lower confidence)",
    "＋ DEM 地形の下り {{km}}（地図の破線、信頼度は低め）",
  ),
  stopLine: r("终止：{{text}}", "Stopped: {{text}}", "終了：{{text}}"),
  pitsNote: r(
    "；途中穿越 {{n}} 处洼地/平地",
    "; crossed {{n}} basin / flat section(s) on the way",
    "・途中で窪地・平坦地を {{n}} か所横断",
  ),

  // ── 高程剖面 ──
  profileTitle: r("沿程高程剖面", "Elevation profile along the path", "経路の標高断面"),
  profileAria: r("流路高程剖面", "Flow-path elevation profile", "流路の標高断面"),
  profileHint: r(
    "移动鼠标查看沿程高程（地图上同步显示位置）",
    "Move the mouse to read elevation along the path (the map marker follows)",
    "マウスを動かすと経路の標高を表示します（地図上の位置も追従）",
  ),
  profileHover: r(
    "距落点 {{km}} · 高程 {{elev}}",
    "{{km}} from the drop point · elevation {{elev}}",
    "落下点から {{km}} · 標高 {{elev}}",
  ),
  flyHere: r("飞到此处", "Fly here", "ここへ移動"),

  // ── 流经水体 ──
  watersTitle: r("流经水体", "Water bodies crossed", "通過する水域"),
  watersLoading: r(
    "正在查询沿途河流与湖库（OSM）…",
    "Querying rivers and lakes along the path (OSM)…",
    "経路上の河川・湖沼を照会中（OSM）…",
  ),
  watersEmpty: r(
    "未匹配到命名水体（OSM 可能未收录，或流路主要在山坡/城区）。",
    "No named water body matched (OSM may not have it, or the path mostly crosses slopes / urban areas).",
    "名称のある水域が見つかりません（OSM 未収録、または流路が主に斜面・市街地の可能性）。",
  ),
  thName: r("名称", "Name", "名称"),
  thType: r("类型", "Type", "種類"),
  thRange: r("流程区间", "Path range", "流路区間"),
  thLength: r("长度", "Length", "長さ"),
  chainLine: r(
    "汇流顺序（按首次出现）：{{chain}}",
    "Confluence order (first appearance): {{chain}}",
    "合流順（初出順）：{{chain}}",
  ),
  chainToSea: r(" → 入海", " → reaches the sea", " → 海へ"),
  lastWater: r("末段水体：{{name}}（{{kind}}）", "Last water body: {{name}} ({{kind}})", "末端の水域：{{name}}（{{kind}}）"),

  // ── 水文特征 ──
  hydroTitle: r("水文特征", "Hydrology", "水文特性"),
  hydroLoading: r(
    "正在查询河流流量与海温…",
    "Querying river discharge and sea-surface temperature…",
    "河川流量と海面水温を照会中…",
  ),
  hydroEmpty: r("未取得水文数据。", "No hydrology data available.", "水文データを取得できませんでした。"),
  thPosition: r("位置", "Position", "位置"),
  thCurrentFlow: r("当前流量", "Current discharge", "現在の流量"),
  thPastMean: r("近 3 天均值", "3-day mean", "直近 3 日平均"),
  thForecastPeak: r("预报峰值", "Forecast peak", "予測ピーク"),
  atKm: r("{{v}} km 处", "at {{v}} km", "{{v}} km 地点"),
  dischargeEmpty: r(
    "该流路附近没有 GloFAS 河网格点（小溪或干旱区常见）。",
    "No GloFAS river grid cell near this path (common for small streams or arid regions).",
    "この流路の近くに GloFAS の河川グリッドがありません（小河川や乾燥地域でよくあります）。",
  ),
  sstLabel: r("入海口海表温度：", "Sea-surface temperature at the outlet: ", "河口の海面水温："),
  riverTempNote: r(
    "河流水温：无免费的全球开放数据，未提供。",
    "River water temperature: no free global open dataset, so it is not provided.",
    "河川水温：無償の全球オープンデータが無いため提供していません。",
  ),

  // ── 经过区域 ──
  adminTitle: r("经过区域", "Regions crossed", "通過する地域"),
  adminLoading: r("正在反查行政区…", "Resolving administrative areas…", "行政区を逆引き中…"),
  adminEmpty: r(
    "未取得行政区（Nominatim 未返回）。",
    "No administrative area returned (Nominatim gave no result).",
    "行政区を取得できませんでした（Nominatim が返しませんでした）。",
  ),
  adminAt: r("约 {{v}} km 处", "at about {{v}} km", "約 {{v}} km 地点"),

  // ── 地形分析 ──
  terrainTitle: r("地形分析", "Terrain analysis", "地形分析"),
  slopeScale: r(
    "坡度分级（沿程占比，≥250 m 窗口）",
    "Slope classes (share of path, ≥250 m window)",
    "勾配区分（経路に占める割合、250 m 以上の窓）",
  ),
  bandScale: r("海拔带（沿程占比）", "Elevation bands (share of path)", "標高帯（経路に占める割合）"),
  slopeBarLabel: r("{{label}}（{{range}}）", "{{label}} ({{range}})", "{{label}}（{{range}}）"),
  savePlot: r("存为标绘路径", "Save as plotting path", "標定パスとして保存"),

  // ── 说明与局限 ──
  caveatTitle: r("说明与局限", "Notes & limits", "説明と限界"),
  caveatTrace: r(
    "混合追踪：山坡/陡地按 DEM 最陡下降（D8，虚线）走，碰到 OSM 河道（≤80 m）就吸附上去，之后沿河道下游连接一路走（实线，OSM 按下游方向绘制，个别水道方向可能录反）；≤20 m 的平坦低地不做洼地穿越，走不下去就停并说明。分汊三角洲只走一条主线。",
    "Hybrid tracing: on slopes and steep ground the path follows the steepest DEM descent (D8, dashed); within 80 m of an OSM waterway it snaps onto the channel and then follows the downstream connection (solid; OSM draws channels downstream, but a few may be digitised in reverse). Flat lowland below 20 m is not crossed by basin routing — when the descent cannot continue the trace stops and says so. Distributary deltas are followed along a single main line.",
    "ハイブリッド追跡：斜面・急傾斜地は DEM の最大傾斜降下（D8、破線）で進み、OSM 河川（80 m 以内）に近づくと河道へ吸着し、そのまま下流側の接続（実線、OSM は下流方向に描画していますが、一部の水路は方向が逆の可能性）をたどります。20 m 以下の平坦低地では窪地の横断を行わず、降下できなくなった地点で停止して説明を出します。分流デルタは本流 1 本のみをたどります。",
  ),
  caveatSlope: r(
    "坡度/海拔带来自抽稀后的折线，只反映沿程大趋势；水体按 OSM 命名要素就近匹配，可能缺失或误配；大型湖泊（多边形关系）未纳入。",
    "Slope classes and elevation bands come from the thinned polyline and only show the along-path trend; water bodies are matched to nearby named OSM features and may be missing or mismatched; large lakes (polygon relations) are not included.",
    "勾配・標高帯は間引き後の折れ線に基づくため、経路上の大きな傾向のみを示します。水域は OSM の命名済み地物を近傍で照合するため、欠落や誤対応があり得ます。大規模な湖沼（ポリゴンリレーション）は対象外です。",
  ),
  attributionFallback: r(
    "河名/湖库 © OpenStreetMap contributors (ODbL)；行政区 Nominatim",
    "River / lake names © OpenStreetMap contributors (ODbL); administrative areas: Nominatim",
    "河川名・湖沼名 © OpenStreetMap contributors (ODbL)／行政区 Nominatim",
  ),

  // ── 水体类型（utils/rainAnalysis 的 kind 取值）──
  waterKindRiver: r("河流", "River", "河川"),
  waterKindStream: r("溪流", "Stream", "渓流"),
  waterKindCanal: r("运河/水渠", "Canal / ditch", "運河・用水路"),
  waterKindLake: r("湖泊", "Lake", "湖"),
  waterKindReservoir: r("水库", "Reservoir", "貯水池"),
  waterKindPond: r("池塘", "Pond", "池"),
  waterKindRiverArea: r("河面", "River surface", "河面"),
  waterKindWaterSystem: r("水系", "Waterway", "水系"),

  // ── 坡度分级 / 海拔带标签 ──
  slopeSteep: r("陡坡", "Steep", "急斜面"),
  slopeModeratelySteep: r("较陡", "Moderately steep", "やや急"),
  slopeGentle: r("缓坡", "Gentle", "緩斜面"),
  slopeNearlyFlat: r("近平地", "Nearly flat", "ほぼ平坦"),
  bandAlpine: r("高山（≥ 1000 m）", "Alpine (≥ 1000 m)", "高山（1000 m 以上）"),
  bandMountain: r("山地丘陵（300–1000 m）", "Mountains & hills (300–1000 m)", "山地・丘陵（300～1000 m）"),
  bandPlateau: r("台地低丘（50–300 m）", "Plateau & low hills (50–300 m)", "台地・低丘陵（50～300 m）"),
  bandPlain: r("平原/河口（< 50 m）", "Plains / estuary (< 50 m)", "平野・河口（50 m 未満）"),
};

/** utils/rainAnalysis 的水体 kind 取值 → 目录键（含空串：无类型时的兜底「水系」）。 */
export const WATER_KIND_KEY: Record<string, string> = {
  river: "waterKindRiver",
  stream: "waterKindStream",
  canal: "waterKindCanal",
  lake: "waterKindLake",
  reservoir: "waterKindReservoir",
  pond: "waterKindPond",
  river_area: "waterKindRiverArea",
  "": "waterKindWaterSystem",
};

/** 坡度分级的中文标签（SLOPE_DEF.label）→ 目录键。 */
export const SLOPE_LABEL_KEY: Record<string, string> = {
  "陡坡": "slopeSteep",
  "较陡": "slopeModeratelySteep",
  "缓坡": "slopeGentle",
  "近平地": "slopeNearlyFlat",
};

/** 海拔带的中文标签（BAND_DEF.label）→ 目录键。 */
export const BAND_LABEL_KEY: Record<string, string> = {
  "高山（≥ 1000 m）": "bandAlpine",
  "山地丘陵（300–1000 m）": "bandMountain",
  "台地低丘（50–300 m）": "bandPlateau",
  "平原/河口（< 50 m）": "bandPlain",
};
