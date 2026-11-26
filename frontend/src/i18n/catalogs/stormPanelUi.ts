/**
 * 风暴影响推演面板（StormPanel.tsx）的三语目录。
 * Trio：r(zh-CN, en, ja)；渲染期用 useCatalog(STORM_PANEL_TEXT, "stormPanelUi")。
 * 后端返回的原始字符串（meta.disclaimer、Saffir-Simpson 等级标签、风圈阈值标签）
 * 保留为数据；已知枚举（Saffir-Simpson 等级、风圈阈值）用 id→译名映射。
 */

import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const STORM_PANEL_TEXT: Record<string, Trio> = {
  // ── 台风中心 ──
  typhoonCenterLocation: r("台风中心位置", "Typhoon center", "台風の中心位置"),
  pickOnMap: r("在地图上取点", "Pick on map", "地図上で選択"),
  pickingOnMap: r("点击地图选取…", "Click the map to pick…", "地図をクリックして選択…"),
  useMapCenter: r("用当前地图中心", "Use current map center", "現在の地図中心を使用"),
  errorMapNotReady: r("地图尚未就绪", "Map is not ready yet", "地図はまだ準備できていません"),
  labelCoordinates: r("坐标", "Coordinates", "座標"),
  emptyCenter: r(
    "尚未选取台风中心。本推演为纯计算，参数需手动指定（不接入实时活跃气旋）。",
    "No typhoon center selected yet. This simulation is pure computation and parameters must be set manually (no live active cyclones are ingested).",
    "まだ台風の中心が選択されていません。本推演は純粋な計算で、パラメータは手動指定が必要です（実況の活動中サイクロンは取り込みません）。",
  ),

  // ── 台风参数 ──
  typhoonParams: r("台风参数", "Typhoon parameters", "台風パラメータ"),
  maxWindLabel: r("中心最大持续风速", "Max sustained wind at center", "中心最大持続風速"),
  rmwLabel: r("最大风速半径", "Radius of maximum wind", "最大風速半径"),
  bearingLabel: r("移动方向（方位角，0=正北）", "Motion direction (bearing, 0=N)", "移動方向（方位角、0=真北）"),
  speedLabel: r("移动速度", "Forward speed", "移動速度"),

  // ── 运行 ──
  runSimulation: r("运行推演", "Run simulation", "推演を実行"),
  running: r("正在推演…", "Running…", "推演中…"),
  errorNoCenter: r("请先选取台风中心位置", "Pick a typhoon center first", "先に台風の中心位置を選択してください"),
  errorInvalidParams: r(
    "参数不合法：请检查最大风速与最大风速半径。",
    "Invalid parameters: check the maximum wind speed and radius of maximum wind.",
    "パラメータが不正です：最大風速と最大風速半径を確認してください。",
  ),
  errorServiceUnreachable: r(
    "推演服务暂不可达，请稍后重试。",
    "Simulation service is temporarily unreachable; please retry later.",
    "推演サービスに一時的に接続できません。後ほど再試行してください。",
  ),

  // ── 结果操作 ──
  openEvacuation: r(
    "以此灾害做疏散推演",
    "Run evacuation simulation for this hazard",
    "この災害で避難シミュレーションを実行",
  ),
  openUtility: r("以此灾害推演断电断水影响", "Simulate power/water outage impact for this hazard", "この災害で停電・断水の影響を推演"),
  exportLabel: r("风暴影响推演", "StormImpactSimulation", "暴風影響シミュレーション"),

  // ── 总体评估 ──
  overallAssessment: r("总体评估", "Overall assessment", "総合評価"),
  saffirSimpsonCategory: r("Saffir-Simpson 等级", "Saffir-Simpson category", "Saffir-Simpson クラス"),
  stormSurgeRange: r("风暴潮增水范围", "Storm surge range", "高潮（ storm surge ）の範囲"),
  precipitationEstimate: r("降水估算", "Precipitation estimate", "降水量推定"),

  // ── 风圈 ──
  windRadiiCard: r("风圈半径", "Wind radii", "風圈半径"),
  movingWindNote: r(
    "实际风场因移动叠加在移动方向右前方象限更强，本图为对称圆近似。",
    "The actual wind field is asymmetric — forward motion adds stronger winds in the right-front quadrant; this map approximates it as symmetric circles.",
    "実際の風場は移動の重畳により移動方向右前の象限で強くなります。本図は対称な円による近似です。",
  ),

  // ── 空态说明 ──
  idleDisclaimer: r(
    "基于简化风廓线（非完整 Holland 1980 参数化模型）与 NHC 公开 Saffir-Simpson 分级/风暴潮典型量级的估算，非官方气象预警产品。",
    "Estimation based on a simplified wind profile (not the full Holland 1980 parametrization) and NHC's published Saffir-Simpson scale / typical storm-surge magnitudes — not an official meteorological warning product.",
    "簡略化した風の鉛直プロファイル（完全な Holland 1980 パラメータ化ではない）と NHC の公表する Saffir-Simpson 分級・高潮の典型的な規模に基づく推定であり、公式の気象警報製品ではありません。",
  ),

  // ── Saffir-Simpson 等级枚举（后端已知中文枚举值 → 译名映射的键）──
  categoryTd: r("热带低气压", "Tropical Depression", "熱帯低気圧"),
  categoryTs: r("热带风暴", "Tropical Storm", "熱帯性暴風"),
  categoryC1: r("一级", "Category 1", "カテゴリー1"),
  categoryC2: r("二级", "Category 2", "カテゴリー2"),
  categoryC3: r("三级", "Category 3", "カテゴリー3"),
  categoryC4: r("四级", "Category 4", "カテゴリー4"),
  categoryC5: r("五级", "Category 5", "カテゴリー5"),

  // ── 风圈阈值枚举（后端已知中文/阈值标签 → 译名映射的键）──
  windThresholdGale: r("8级风（≥62 km/h）", "Gale (≥62 km/h)", "強風（≥62 km/h）"),
  windThresholdStorm: r("10级风（≥89 km/h）", "Storm (≥89 km/h)", "暴風（≥89 km/h）"),
  windThresholdHurricane: r("12级风（≥118 km/h）", "Hurricane (≥118 km/h)", "台風級（≥118 km/h）"),
};

/** 后端 Saffir-Simpson 等级中文标签 → 目录键。未知值原样展示（保留为数据）。 */
export const SAFFIR_CATEGORY_KEY: Record<string, string> = {
  热带低气压: "categoryTd",
  热带风暴: "categoryTs",
  一级: "categoryC1",
  二级: "categoryC2",
  三级: "categoryC3",
  四级: "categoryC4",
  五级: "categoryC5",
};

/** 后端风圈阈值标签 → 目录键。未知值原样展示（保留为数据）。 */
export const WIND_THRESHOLD_KEY: Record<string, string> = {
  "8级风": "windThresholdGale",
  "10级风": "windThresholdStorm",
  "12级风": "windThresholdHurricane",
};
