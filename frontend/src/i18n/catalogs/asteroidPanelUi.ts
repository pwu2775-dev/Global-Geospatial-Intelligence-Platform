/**
 * 小行星撞击推演面板（AsteroidPanel.tsx）的三语目录。
 * Trio：r(zh-CN, en, ja)；渲染期用 useCatalog(ASTEROID_PANEL_TEXT, "asteroidPanel")。
 * 后端返回的原始字符串（disclaimer、notes、航空器/船舶 status、基础设施 outage
 * status 等）保留为数据；已知枚举（基础设施类别、密度预设）用 id→译名映射。
 * 撞击术语用标准译名：近地天体 NEO、冲击能量、TNT 当量、陨石坑、进入速度等。
 */

import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const ASTEROID_PANEL_TEXT: Record<string, Trio> = {
  // ── 撞击点 ──
  impactPoint: r("撞击点位置", "Impact point", "衝突点位置"),
  pickOnMap: r("在地图上取点", "Pick on map", "地図上で選択"),
  pickingOnMap: r("点击地图选取…", "Click the map to pick…", "地図をクリックして選択…"),
  useMapCenter: r("用当前地图中心", "Use current map center", "現在の地図中心を使用"),
  errorMapNotReady: r("地图尚未就绪", "Map is not ready yet", "地図はまだ準備できていません"),
  labelCoordinates: r("坐标", "Coordinates", "座標"),
  emptyGroundZero: r(
    "尚未选取撞击点。历史撞击/空爆事件只提供物理参数量级，落点由你指定。",
    "No impact point selected yet. Historical impact/airburst events only provide orders of magnitude for the physical parameters — you choose the location.",
    "まだ衝突点が選択されていません。歴史上の衝突/空中爆発イベントは物理パラメータのオーダーを示すだけにとどまり、落下地点はご自身で指定します。",
  ),

  // ── 历史事件 ──
  catalogSection: r("历史事件参考", "Historical events reference", "歴史イベント参考"),
  selectCatalogItem: r("选择历史撞击/空爆事件…", "Choose a historical impact/airburst event…", "歴史の衝突/空中爆発イベントを選択…"),
  catalogOption: r("{{name}}（Ø{{size}}）", "{{name}} (Ø{{size}})", "{{name}}（Ø{{size}}）"),

  // ── 天体参数 ──
  bodyParams: r("天体参数", "Body parameters", "天体パラメータ"),
  diameterLabel: r("直径", "Diameter", "直径"),
  entryVelocity: r("进入速度", "Entry velocity", "進入速度"),
  entryAngle: r("进入角（90=垂直）", "Entry angle (90 = vertical)", "進入角（90＝垂直）"),
  approachAzimuth: r("来向方位角（0=正北飞来）", "Approach azimuth (0 = from due north)", "進入方位角（0＝真北から）"),
  oceanImpactLabel: r(
    "海洋撞击（计算撞击海啸环；是否海洋由你判断，后端不做海岸线检测）",
    "Ocean impact (computes impact-tsunami rings; you decide whether it is ocean — the backend does no coastline detection)",
    "海洋衝突（衝突津波リングを計算。海洋かどうかはご自身で判断し、バックエンドは海岸線を検出しません）",
  ),

  // ── 运行 ──
  runSimulation: r("运行推演", "Run simulation", "推演を実行"),
  running: r("正在推演…", "Running…", "推演中…"),
  errorNoGroundZero: r("请先选取撞击点位置", "Pick an impact point first", "先に衝突点位置を選択してください"),
  errorInvalidParams: r(
    "参数不合法：请检查天体参数。",
    "Invalid parameters: check the body parameters.",
    "パラメータが不正です：天体パラメータを確認してください。",
  ),
  errorServiceUnreachable: r(
    "推演服务暂不可达，请稍后重试。",
    "Simulation service is temporarily unreachable; please retry later.",
    "推演サービスに一時的に接続できません。後ほど再試行してください。",
  ),

  // ── 联动 ──
  openEvacuation: r("以此灾害做疏散推演", "Run evacuation simulation for this hazard", "この災害で避難シミュレーションを実行"),
  openUtility: r("以此灾害推演断电断水影响", "Simulate power/water outage impacts for this hazard", "この災害で停電・断水の影響を推演"),
  exportName: r("小行星撞击推演", "Asteroid Impact Simulation", "小惑星衝突シミュレーション"),

  // ── 总体评估 ──
  overallAssessment: r("总体评估", "Overall assessment", "総合評価"),
  yieldLabel: r("当量", "TNT equivalent yield", "TNT 換算威力"),
  mass: r("质量", "Mass", "質量"),
  burstType: r("爆型", "Burst type", "爆発形態"),
  airBurst: r("空爆（高度约 {{height}}）", "Airburst (altitude ≈ {{height}})", "空中爆発（高度 約 {{height}}）"),
  surfaceImpact: r("触地撞击（成坑）", "Ground impact (cratering)", "地表衝突（クレーター形成）"),
  impactSeismic: r("撞击地震震级", "Impact seismic magnitude", "衝突地震マグニチュード"),
  dustColumnTop: r("尘柱顶高（估算）", "Dust column top height (estimated)", "ダストコラム頂高度（推定）"),
  cloudBaseTail: r("云底 {{base}}", "cloud base {{base}}", "雲底 {{base}}"),
  finalCrater: r("终坑直径 / 深度", "Final crater diameter / depth", "最終クレーター直径/深さ"),

  // ── 人员伤亡 ──
  casualtiesCard: r("人员伤亡估算", "Casualty estimate", "人的被害推定"),
  exposedPopulation: r("暴露人口", "Exposed population", "暴露人口"),
  fatalities: r("死亡（量级）", "Fatalities (order of magnitude)", "死亡者（オーダー）"),
  injuries: r("受伤（量级）", "Injuries (order of magnitude)", "負傷者（オーダー）"),
  casualtiesNote: r(
    "按冲击波环带与聚落人口圆盘交叠分摊（OTA 伤亡率表），热辐射/海啸伤亡未叠加计入。",
    "Allocated by overlapping blast overpressure rings with settlement population disks (OTA casualty-rate tables); thermal-radiation and tsunami casualties are not compounded on top.",
    "爆風過圧リングと集落人口円盤の重なりに応じて配分（OTA 死傷率表）。熱放射・津波による死傷者は積算していません。",
  ),

  // ── 基础设施 ──
  infrastructureCard: r("基础设施毁伤", "Infrastructure damage", "インフラ被害"),
  infraPower: r("电力", "Power", "電力"),
  infraWater: r("供水", "Water", "上水道"),
  infraTelecom: r("通信", "Telecom", "通信"),
  severeDestroyed: r(" · 严重毁损 {{d}}/{{t}}", " · {{d}}/{{t}} severely destroyed", " · 重大破壊 {{d}}/{{t}}"),

  // ── 尘羽与航空 ──
  dustAviationCard: r("尘羽与航空影响", "Dust plume & aviation impact", "ダストプルームと航空への影響"),
  plumeDownwind: r("尘羽下风向", "Plume downwind", "プルーム風下"),
  windSpeed: r("风速 {{v}} km/h", "wind {{v}} km/h", "風速 {{v}} km/h"),
  downwindLength: r("顺风 {{d}}", "downwind {{d}}", "順風 {{d}}"),
  widthHalf: r(" · 宽 {{w}}", " · width {{w}}", " · 幅 {{w}}"),
  aviationThresholdNote: r(
    "浓度分级借火山灰航空阈值（4/2/0.2 mg/m³）：高浓度禁飞、中等空域关闭、低浓度进近受限。羽流几何为量级示意，非 VAAC 灰云预报。",
    "Concentration grades borrow volcanic-ash aviation thresholds (4/2/0.2 mg/m³): high = no-fly, medium = airspace closed, low = approach restricted. Plume geometry is an order-of-magnitude sketch, not a VAAC ash-cloud forecast.",
    "濃度区分は火山灰の航空しきい値（4/2/0.2 mg/m³）を借用：高濃度は飛行禁止、中濃度は空域閉鎖、低濃度は進入制限。プルームの幾何はオーダー参考であり、VAAC の灰雲予報ではありません。",
  ),
  noAviationPlume: r(
    "本次撞击未形成显著的区域性航空尘羽（空爆小当量或当量不足 100 kt）。",
    "This impact produced no significant regional aviation dust plume (small-yield airburst or yield below 100 kt).",
    "本次の衝突では顕著な地域航空ダストプルームは形成されませんでした（小威力の空中爆発、または威力が 100 kt 未満）。",
  ),
  airportsInRange: r("范围内机场", "Airports in range", "範囲内の空港"),
  airportsNotFound: r("未检索到（或机场信源不可用）", "None found (or airport source unavailable)", "検出なし（または空港データソース利用不可）"),
  aircraftInRange: r("范围内在空航空器（ADS-B 快照）", "Airborne aircraft in range (ADS-B snapshot)", "範囲内の飛行中航空機（ADS-B スナップショット）"),
  countAircraft: r("{{n}} 架", "{{n}} aircraft", "{{n}} 機"),
  countShips: r("{{n}} 艘", "{{n}} ships", "{{n}} 隻"),

  // ── 船舶 ──
  marineCard: r("船舶毁伤（AIS 快照）", "Ship damage (AIS snapshot)", "船舶被害（AIS スナップショット）"),
  shipsInRadius: r("评估范围 {{r}} km 内船舶", "Ships within {{r}} km assessment range", "評価範囲 {{r}} km 内の船舶"),
  marineNote: r(
    "船舶来自 AISStream 实时流（观测值非全量，近岸覆盖远好于远洋）；海啸波幅 0.5 m 起即构成威胁——浅水与港内还会进一步放大。状态为瞬间快照。",
    "Ships come from the AISStream realtime feed (observations are not exhaustive; coastal coverage far exceeds open-ocean); tsunami amplitudes from 0.5 m upward pose a threat — amplified further in shallow water and harbors. Statuses are an instantaneous snapshot.",
    "船舶は AISStream のリアルタイムフィードから取得（観測は全量ではなく、沿岸部のカバー率は外洋よりはるかに高い）。津波の波高は 0.5 m から脅威となり、浅海域や港内ではさらに増幅されます。状態は瞬間のスナップショットです。",
  ),
  marineEmpty: r(
    "评估范围内无 AIS 船舶（或 AIS 数据源不可用/未连接）。",
    "No AIS ships within the assessment range (or the AIS source is unavailable/disconnected).",
    "評価範囲内に AIS 船舶なし（または AIS データソースが利用不可/未接続）。",
  ),

  // ── 受影响聚落 ──
  placesCard: r("受影响聚落", "Affected settlements", "影響を受けた集落"),
  popEstimatedTag: r(" · 人口估算", " · population estimated", " · 人口推定"),

  // ── 空态说明 ──
  idleDisclaimer: r(
    "动能换算 TNT 当量后套用核爆标度律（冲击波/热辐射），成坑按 Collins et al. (2005) 标度律；非铁质且直径小于 150 m 判定为高空空爆（通古斯/车里雅宾斯克型）。兆吨级以上为超出适用范围的外推，仅量级示意。",
    "Kinetic energy is converted to TNT equivalent and nuclear-burst scaling laws (blast/thermal) are applied; cratering follows the Collins et al. (2005) scaling laws. Non-iron bodies smaller than 150 m are treated as high-altitude airbursts (Tunguska/Chelyabinsk type). Megaton-class and above is extrapolation beyond the valid range — order-of-magnitude sketch only.",
    "運動エネルギーを TNT 換算威力に変換し、核爆発のスケーリング則（爆風/熱放射）を適用します。クレーター形成は Collins et al. (2005) のスケーリング則に従います。非鉄質かつ直径 150 m 未満は高高度空中爆発（ツングースカ/チェリャビンスク型）と判定します。メガトン級以上は適用範囲を超えた外挿であり、オーダー参考にとどまります。",
  ),
};

/** 基础设施 outage 类别：已知键 → 目录键。未知键原样展示（保留为数据）。 */
export const ASTEROID_INFRA_KEY: Record<string, string> = {
  power: "infraPower",
  water: "infraWater",
  telecom: "infraTelecom",
};

/** 密度预设（asteroidStore DENSITY_PRESETS）的 id → 三语译名与说明。 */
export const ASTEROID_DENSITY_PRESETS: Record<string, Trio> = {
  icy: r("冰质/彗星", "Icy/Cometary", "氷質/彗星"),
  stony: r("石质", "Stony", "石質"),
  iron: r("铁质", "Iron", "鉄質"),
};

/** 密度预设 note（后端/前端常量中的中文说明）→ 三语译名。 */
export const ASTEROID_DENSITY_NOTES: Record<string, Trio> = {
  "强度低，更小的直径即在高空解体": r(
    "强度低，更小的直径即在高空解体",
    "Low strength; a smaller diameter disintegrates at high altitude",
    "強度が低く、より小さい直径でも高高度で分解する",
  ),
  "最常见的小行星成分": r(
    "最常见的小行星成分",
    "The most common asteroid composition",
    "最も一般的な小惑星の組成",
  ),
  "强度高，通常能到达地面成坑": r(
    "强度高，通常能到达地面成坑",
    "High strength; usually reaches the ground and craters",
    "強度が高く、通常は地表に達してクレーターを形成する",
  ),
};
