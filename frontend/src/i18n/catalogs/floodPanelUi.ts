/**
 * 洪水淹没推演面板（FloodPanel.tsx）的三语目录。
 * Trio：r(zh-CN, en, ja)；渲染期用 useCatalog(FLOOD_PANEL_TEXT, "floodPanelUi")。
 * 后端返回的原始字符串（情景名/注记、meta.disclaimer、聚落/设施名）保留为数据；
 * 已知枚举（淹没水深分级）用 id→译名映射。
 */

import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const FLOOD_PANEL_TEXT: Record<string, Trio> = {
  // ── 中心点 ──
  centerLocation: r("中心点位置", "Center point", "中心点位置"),
  pickOnMap: r("在地图上取点", "Pick on map", "地図上で選択"),
  pickingOnMap: r("点击地图选取…", "Click the map to pick…", "地図をクリックして選択…"),
  useMapCenter: r("用当前地图中心", "Use current map center", "現在の地図中心を使用"),
  errorMapNotReady: r("地图尚未就绪", "Map is not ready yet", "地図はまだ準備できていません"),
  labelCoordinates: r("坐标", "Coordinates", "座標"),
  emptyCenter: r(
    "尚未选取中心点。取点后将以该点为中心采样一个高程网格用于静态阈值淹没建模。",
    "No center point selected yet. After picking a point, an elevation grid centered there will be sampled for static-threshold inundation modeling.",
    "まだ中心点が選択されていません。地点を選択すると、その点を中心とした標高グリッドを標本抽出し、静的なしきい値による浸水モデリングを行います。",
  ),

  // ── 水位来源 ──
  waterLevelSource: r("水位来源", "Water-level source", "水位ソース"),
  customRise: r("自定义水位抬升量", "Custom water-level rise", "カスタム水位上昇量"),
  riseLabel: r("水位抬升量", "Water-level rise", "水位上昇量"),
  gridRadiusLabel: r("网格覆盖半径", "Grid coverage radius", "グリッド覆盖半径"),

  // ── 运行 ──
  runSimulation: r("运行推演", "Run simulation", "推演を実行"),
  running: r("正在推演…", "Running…", "推演中…"),
  loadingHint: r(
    "需要采样 25×25 高程网格，可能需要十几秒到一分钟，请耐心等待。",
    "Samples a 25×25 elevation grid; may take from ten-odd seconds up to a minute, please wait.",
    "25×25 の標高グリッドを標本抽出するため、十数秒から1分ほどかかることがあります。お待ちください。",
  ),
  errorNoCenter: r("请先选取中心点位置", "Pick a center point first", "先に中心点位置を選択してください"),
  errorElevationUnavailable: r(
    "高程数据获取失败，无法进行淹没分析（高程是本推演的核心输入，未伪造结果）。",
    "Failed to fetch elevation data; inundation analysis is impossible (elevation is the core input of this simulation — results are never fabricated).",
    "標高データの取得に失敗したため、浸水分析は実行できません（標高は本推演の中核入力であり、結果は偽装されません）。",
  ),
  errorInvalidParams: r(
    "参数不合法：请检查水位抬升量与坐标。",
    "Invalid parameters: check the water-level rise and coordinates.",
    "パラメータが不正です：水位上昇量と座標を確認してください。",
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
  exportLabel: r("洪水淹没推演", "FloodInundationSimulation", "洪水氾濫シミュレーション"),

  // ── 总体评估 ──
  overallAssessment: r("总体评估", "Overall assessment", "総合評価"),
  waterRise: r("水位抬升量", "Water-level rise", "水位上昇量"),
  baseElevation: r("中心基准高程", "Base elevation at center", "中心の基準標高"),
  floodedArea: r("淹没面积", "Inundated area", "浸水面積"),
  affectedPopulation: r("受影响人口", "Affected population", "影響を受ける人口"),
  peopleCount: r("{{n}} 人", "{{n}}", "{{n}}人"),

  // ── 聚落与设施 ──
  floodedPlacesCard: r("淹没范围内聚落（{{count}}）", "Settlements inundated ({{count}})", "浸水範囲内の集落（{{count}}）"),
  floodedFacilitiesCard: r("淹没范围内设施（{{count}}）", "Facilities inundated ({{count}})", "浸水範囲内の施設（{{count}}）"),
  depthPeopleValue: r("{{depth}} · {{n}}人", "{{depth}} · {{n}}", "{{depth}} · {{n}}人"),

  // ── 空态说明 ──
  idleDisclaimer: r(
    "基于批量高程网格的静态阈值（bathtub）淹没模型：以中心点高程为基准，水位抬升后用连通域淹没（被地形阻隔的低洼区不计入），量级参考用。",
    "A static-threshold (bathtub) inundation model over a batch-sampled elevation grid: taking the center's elevation as the baseline, the raised water level floods connected low-lying areas (low ground cut off by terrain is excluded) — order-of-magnitude reference only.",
    "一括標本抽出した標高グリッドに基づく静的しきい値（バスタブ）式浸水モデル：中心点の標高を基準とし、水位上昇後に連結領域として氾濫させます（地形で隔てられた低地は含めません）。オーダー参考値です。",
  ),

  // ── 淹没水深分级枚举（后端已知中文枚举值 → 译名映射的键）──
  depthShallow: r("浅水", "Shallow", "浅水"),
  depthKnee: r("及膝", "Knee-deep", "膝程度"),
  depthWaist: r("及腰", "Waist-deep", "腰程度"),
  depthChest: r("及胸", "Chest-deep", "胸程度"),
  depthOverhead: r("没顶", "Overhead", "頭上"),
  depthSecondFloor: r("达二层", "Up to 2nd floor", "2階まで"),
  depthThirdFloorPlus: r("三层以上", "3rd floor or above", "3階以上"),
};

/** 后端淹没水深分级中文枚举 → 目录键。未知值原样展示（保留为数据）。 */
export const FLOOD_DEPTH_KEY: Record<string, string> = {
  浅水: "depthShallow",
  及膝: "depthKnee",
  及腰: "depthWaist",
  及胸: "depthChest",
  没顶: "depthOverhead",
  达二层: "depthSecondFloor",
  三层以上: "depthThirdFloorPlus",
};
