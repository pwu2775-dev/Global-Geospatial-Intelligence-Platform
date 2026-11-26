/**
 * 野火蔓延推演面板（WildfirePanel.tsx）的三语目录。
 * Trio：r(zh-CN, en, ja)；渲染期用 useCatalog(WILDFIRE_PANEL_TEXT, "wildfirePanelUi")。
 *
 * 后端返回的原始字符串（聚落/设施名、scenario.note、meta.disclaimer、
 * meta.weather.mode 之外的观测值）保留为数据；已知枚举（燃料/含水率情景
 * id、火场分速率角色）用 id→译名映射。
 *
 * 野火术语用标准译名：火线 / 头火 / 侧翼火 / 尾火 / 过火面积 / 延焼面積 /
 * 長短比（长宽比）；日文不出现简体专用字形。
 */

import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const WILDFIRE_PANEL_TEXT: Record<string, Trio> = {
  // ── 起火点 ──
  ignitionPoint: r("起火点位置", "Ignition point", "出火点の位置"),
  pickOnMap: r("在地图上取点", "Pick on map", "地図上で選択"),
  pickingOnMap: r("点击地图选取…", "Click the map to pick…", "地図をクリックして選択…"),
  useMapCenter: r("用当前地图中心", "Use current map center", "現在の地図中心を使用"),
  errorMapNotReady: r("地图尚未就绪", "Map is not ready yet", "地図はまだ準備できていません"),
  labelCoordinates: r("坐标", "Coordinates", "座標"),
  emptyGroundZero: r(
    "尚未选取起火点。取点后将拉取该位置的实时/历史风场，驱动椭圆形火场蔓延建模。",
    "No ignition point selected yet. After picking a point, realtime/historical winds there drive the elliptical fire-spread model.",
    "まだ出火点が選択されていません。地点を選択すると、その場所のリアルタイム／履歴の風場を取得し、楕円形の延焼モデルを駆動します。",
  ),

  // ── 可燃物含水率 ──
  fuelMoisture: r("可燃物含水率", "Fuel moisture content", "可燃物含水率"),
  customMoisture: r("自定义含水率", "Custom moisture content", "カスタム含水率"),
  scenarioOption: r("{{name}}（{{pct}}%）", "{{name}} ({{pct}}%)", "{{name}}（{{pct}}%）"),
  moistureLabel: r("含水率", "Moisture content", "含水率"),

  // ── 气象 ──
  weatherConditions: r("气象条件", "Weather conditions", "気象条件"),
  realtime: r("实时", "Realtime", "リアルタイム"),
  historical: r("历史", "Historical", "履歴"),

  // ── 运行 ──
  runSimulation: r("运行推演", "Run simulation", "推演を実行"),
  running: r("正在推演…", "Running…", "推演中…"),
  errorNoIgnition: r("请先选取起火点位置", "Pick an ignition point first", "先に出火点の位置を選択してください"),
  errorInvalidParams: r(
    "参数不合法：请检查含水率与时间步。",
    "Invalid parameters: check the moisture content and the time steps.",
    "パラメータが不正です：含水率と時間ステップを確認してください。",
  ),
  errorServiceUnreachable: r(
    "推演服务暂不可达，请稍后重试。",
    "Simulation service is temporarily unreachable; please retry later.",
    "推演サービスに一時的に接続できません。後ほど再試行してください。",
  ),

  // ── 联动与导出 ──
  openEvacuation: r("以此灾害做疏散推演", "Run evacuation simulation for this hazard", "この災害で避難シミュレーションを実行"),
  openUtility: r(
    "以此灾害推演断电断水影响",
    "Simulate power/water outage impacts for this hazard",
    "この災害で停電・断水の影響を推演する",
  ),
  exportName: r("野火蔓延推演", "Wildfire Spread Simulation", "山火事延焼シミュレーション"),

  // ── 蔓延进度 ──
  spreadProgress: r("蔓延进度", "Spread progress", "延焼の進捗"),
  timeProgress: r("时间进度", "Time progress", "時間の進捗"),
  hoursUnit: r("小时", "h", "時間"),
  stepHours: r("{{h}} 小时", "{{h}} h", "{{h}}時間"),

  // ── 蔓延速率 ──
  spreadRate: r("蔓延速率", "Spread rates", "延焼速度"),
  headFire: r("头火（顺风）", "Head fire (downwind)", "頭火（追い風）"),
  flankFire: r("侧翼火", "Flank fire", "側翼火"),
  backingFire: r("尾火（逆风）", "Backing fire (upwind)", "尾火（向かい風）"),
  lbRatio: r("长宽比", "Length-to-breadth ratio", "長短比"),
  downwind: r("下风向", "Downwind", "風下"),
  compassValue: r("{{dir}}（{{deg}}°）", "{{dir}} ({{deg}}°)", "{{dir}}（{{deg}}°）"),

  // ── 风速 / 观测时刻 ──
  windObserved: r("风速 / 观测时刻", "Wind speed / observation time", "風速 / 観測時刻"),
  observedAt: r("观测时刻", "Observation time", "観測時刻"),
  windSpeedFrom: r("风速 / 来向", "Wind speed / from", "風速 / 風向"),
  windFrom: r("{{dir}}风", "{{dir}} wind", "{{dir}}の風"),
  weatherUnavailableNote: r(
    "气象信源不可达，以上为温带内陆缺省假设值，仅供参考。",
    "Weather source unreachable; the values above are temperate-inland defaults — indicative only.",
    "気象情報源に接続できないため、上記は温帯内陸の既定仮定値です。参考値としてご利用ください。",
  ),

  // ── 各时间步过火面积 ──
  burnedArea: r("各时间步过火面积", "Burned area by time step", "時間ステップ別の延焼面積"),

  // ── 火场范围内聚落与设施 ──
  placesInPerimeter: r(
    "火场范围内聚落（{{count}}）",
    "Settlements within the fire perimeter ({{count}})",
    "火災範囲内の集落（{{count}}）",
  ),
  facilitiesInPerimeter: r(
    "火场范围内设施（{{count}}）",
    "Facilities within the fire perimeter ({{count}})",
    "火災範囲内の施設（{{count}}）",
  ),
  peopleValue: r("{{n}} 人", "{{n}}", "{{n}}人"),

  // ── 空态说明 ──
  idleDisclaimer: r(
    "基于 Alexander/Van Wagner 椭圆蔓延理论的量级估算：起火点是椭圆的焦点而非中心，风驱动头火/侧翼火/尾火分速率，结合实时/历史风场综合推演。",
    "An order-of-magnitude estimate based on the Alexander/Van Wagner elliptical spread theory: the ignition point is a focus of the ellipse, not its center, and wind drives separate head/flank/backing spread rates combined with realtime/historical winds.",
    "Alexander／Van Wagner の楕円延焼理論に基づくオーダー推定です：出火点は楕円の中心ではなく焦点であり、風が頭火・側翼火・尾火それぞれの延焼速度を駆動し、リアルタイム／履歴の風場と統合して推演します。",
  ),
};

/** 燃料/含水率情景（后端 WILDFIRE_SCENARIOS 的 id → 三语名称）。 */
export const WILDFIRE_SCENARIO_NAME: Record<string, Trio> = {
  "dry-grass": r("干燥草原（低含水率）", "Dry grassland (low moisture)", "乾燥した草原（低含水率）"),
  "cured-grassland": r("枯黄草地（很低含水率）", "Cured grassland (very low moisture)", "枯れた草地（ごく低い含水率）"),
  "dry-shrub": r("干燥灌木（较低含水率）", "Dry shrub (moderately low moisture)", "乾燥した低木（やや低い含水率）"),
  "conifer-forest": r("针叶林（中低含水率）", "Conifer forest (moderately low moisture)", "針葉樹林（中低含水率）"),
  "mixed-forest": r("混交林（中等含水率）", "Mixed forest (moderate moisture)", "混交林（中程度の含水率）"),
  "wet-shrub": r("湿润灌木（高含水率）", "Wet shrub (high moisture)", "湿った低木（高い含水率）"),
  "moist-forest": r("潮湿林地（接近熄灭含水率）", "Moist forest (near extinction moisture)", "湿潤な林地（消火限界含水率に近い）"),
};

/** 同一情景的 note（后端中文说明 → 三语）。 */
export const WILDFIRE_SCENARIO_NOTE: Record<string, Trio> = {
  "dry-grass": r("极易燃，蔓延速率高", "Highly flammable; fast spread rate", "極めて燃えやすく、延焼速度が速い"),
  "cured-grassland": r(
    "细小可燃物已完全枯黄，极易被风驱动快速蔓延",
    "Fine fuels are fully cured and spread quickly when wind-driven",
    "細かい可燃物はすでに完全に枯れており、風に乗って急速に延焼しやすい",
  ),
  "dry-shrub": r("易燃，中等偏高蔓延速率", "Flammable; moderately high spread rate", "燃えやすく、延焼速度はやや高め"),
  "conifer-forest": r(
    "含脂可燃物，干旱期可发生树冠火",
    "Resinous fuels; crown fires are possible during drought",
    "樹脂分を含む可燃物で、乾燥期には樹冠火が起こりうる",
  ),
  "mixed-forest": r("可燃性中等，蔓延速率中等", "Moderate flammability and spread rate", "可燃性は中程度、延焼速度も中程度"),
  "wet-shrub": r("难燃，蔓延明显受抑", "Hard to ignite; spread clearly suppressed", "燃えにくく、延焼は明確に抑えられる"),
  "moist-forest": r(
    "接近不可燃，仅维持缓慢蠕变",
    "Near non-flammable; only slow creep persists",
    "ほぼ不燃に近く、ごく緩やかな這い火にとどまる",
  ),
};
