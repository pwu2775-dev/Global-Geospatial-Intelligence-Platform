/**
 * 海啸传播推演面板（TsunamiPanel.tsx）的三语目录。
 * Trio：r(zh-CN, en, ja)；渲染期用 useCatalog(TSUNAMI_PANEL_TEXT, "tsunamiPanelUi")。
 * 后端返回的原始字符串（历史海啸名/注记/资料来源、meta.disclaimer、sum.note）
 * 保留为数据，不在此表；已知枚举（预警等级）用 id→译名映射。
 */

import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const TSUNAMI_PANEL_TEXT: Record<string, Trio> = {
  // ── 震源 ──
  epicenterLocation: r("震源位置（海啸源）", "Epicenter (tsunami source)", "震源位置（津波源）"),
  pickOnMap: r("在地图上取点", "Pick on map", "地図上で選択"),
  pickingOnMap: r("点击地图选取…", "Click the map to pick…", "地図をクリックして選択…"),
  useMapCenter: r("用当前地图中心", "Use current map center", "現在の地図中心を使用"),
  errorMapNotReady: r("地图尚未就绪", "Map is not ready yet", "地図はまだ準備できていません"),
  labelCoordinates: r("坐标", "Coordinates", "座標"),
  emptyEpicenter: r(
    "尚未选取震源。本推演为纯计算，无外部数据依赖。",
    "No epicenter selected yet. This simulation is pure computation with no external data dependency.",
    "まだ震源が選択されていません。本推演は純粋な計算で、外部データに依存しません。",
  ),

  // ── 参数来源 ──
  paramSource: r("参数来源", "Parameter source", "パラメータソース"),
  customParams: r("自定义参数", "Custom parameters", "カスタムパラメータ"),
  dataSourceLine: r("资料来源：{{source}}", "Source: {{source}}", "出典：{{source}}"),
  magnitudeLabel: r("矩震级 Mw", "Moment magnitude Mw", "モーメントマグニチュード Mw"),
  depthLabel: r("震源深度", "Focal depth", "震源の深さ"),
  underseaQuake: r("海底地震", "Undersea earthquake", "海底地震"),
  inlandQuake: r("内陆地震", "Inland earthquake", "内陸地震"),

  // ── 运行 ──
  runSimulation: r("运行推演", "Run simulation", "推演を実行"),
  running: r("正在推演…", "Running…", "推演中…"),
  errorNoEpicenter: r("请先选取震源位置", "Pick an epicenter first", "先に震源位置を選択してください"),
  errorInvalidParams: r(
    "参数不合法：请检查震级与坐标。",
    "Invalid parameters: check the magnitude and coordinates.",
    "パラメータが不正です：マグニチュードと座標を確認してください。",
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
  exportLabel: r("海啸传播推演", "TsunamiPropagationSimulation", "津波伝播シミュレーション"),

  // ── 总体评估 ──
  overallAssessment: r("总体评估", "Overall assessment", "総合評価"),
  tsunamiMagnitudeMt: r("海啸震级估算 Mt", "Estimated tsunami magnitude Mt", "津波マグニチュード推定 Mt"),
  nearfieldRunup: r("近场爬高", "Near-field runup", "近地場の遡上"),
  assumedOceanDepth: r("假设开阔大洋水深", "Assumed open-ocean depth", "想定外洋水深"),

  // ── 传播进度 ──
  propagationProgress: r("传播进度", "Propagation progress", "伝播の進行"),
  hoursUnit: r("小时", "h", "時間"),
  radiusLabel: r("半径 {{r}} km", "radius {{r}} km", "半径 {{r}} km"),

  // ── 爬高与预警 ──
  runupWarningCard: r("各距离爬高与预警等级", "Runup and warning level by distance", "距離別の遡上と警報レベル"),

  // ── 空态说明 ──
  idleDisclaimer: r(
    "基于浅水波速公式与简化 Abe 型震级-海啸量级关系的量级估算，非官方海啸预警产品，仅覆盖地震型海啸。",
    "Order-of-magnitude estimation based on the shallow-water wave-speed formula and a simplified Abe-type magnitude–tsunami scaling; not an official tsunami warning product, and covers earthquake-generated tsunamis only.",
    "浅水波速公式と簡略化した Abe 型マグニチュード−津波スケーリング則に基づくオーダー推定であり、公式の津波警報製品ではありません。地震起源の津波のみを対象とします。",
  ),

  // ── 预警等级枚举（后端已知中文枚举值 → 译名映射的键）──
  warningAlert: r("警报", "Warning", "警報"),
  warningWatch: r("警戒", "Watch", "警戒"),
  warningAdvisory: r("注意", "Advisory", "注意"),
  warningNoThreat: r("无明显威胁", "No significant threat", "顕著な脅威なし"),
};

/** 后端预警等级中文枚举 → 目录键。未知值原样展示（保留为数据）。 */
export const TSUNAMI_WARNING_KEY: Record<string, string> = {
  警报: "warningAlert",
  警戒: "warningWatch",
  注意: "warningAdvisory",
  无明显威胁: "warningNoThreat",
};
