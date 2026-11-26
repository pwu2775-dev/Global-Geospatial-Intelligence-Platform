/**
 * 人员疏散推演面板（EvacuationPanel.tsx）的三语目录。
 * Trio：r(zh-CN, en, ja)；渲染期用 useCatalog(EVACUATION_PANEL_TEXT, "evacuationPanelUi")。
 *
 * 后端返回的原始字符串（候选点/聚落名、safety_reason、deadline_note、advisory、
 * meta.disclaimer、meta.category_names）保留为数据，不做中文匹配；已知枚举
 * （目的地类别、危险等级、天气模式、候选安全分组）用 id→译名映射。
 *
 * 灾害术语用标准译名：疏散/避难、避难所、时间窗、余裕（日文 避難 / 余裕 /
 * 時間ウィンドウ）；不出现简体专用字形。
 */

import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const EVACUATION_PANEL_TEXT: Record<string, Trio> = {
  // ── 灾害情景 ──
  hazardScenario: r("灾害情景", "Hazard scenario", "災害シナリオ"),
  emptyScenarios: r(
    "先完成任一灾害推演，才能按当前屏幕上的危险区评估疏散路线。",
    "Complete any hazard simulation first; evacuation routes are then evaluated against the hazard zones currently on screen.",
    "先にいずれかの災害推演を完了すると、画面に表示中の危険区域に基づいて避難経路を評価できます。",
  ),
  hazardZoneNote: r(
    "危险区取自当前屏幕上的该推演结果，共 {{count}} 个危险要素。起点已预填为作用点，仍可手动调整。",
    "Hazard zones come from this simulation result currently on screen — {{count}} hazard features. The origin is pre-filled with the source point and can still be adjusted by hand.",
    "危険区域は現在画面に表示中のこの推演結果から取得しています（危険フィーチャ {{count}} 件）。起点は作用点で自動入力されますが、手動で調整できます。",
  ),

  // ── 疏散起点 ──
  evacuationOrigin: r("疏散起点", "Evacuation origin", "避難起点"),
  pickOnMap: r("在地图上取点", "Pick on map", "地図上で選択"),
  pickingOnMap: r("点击地图选取…", "Click the map to pick…", "地図をクリックして選択…"),
  useMapCenter: r("用当前地图中心", "Use current map center", "現在の地図中心を使用"),
  errorMapNotReady: r("地图尚未就绪", "Map is not ready yet", "地図はまだ準備できていません"),
  labelCoordinates: r("坐标", "Coordinates", "座標"),
  emptyGroundZero: r(
    "尚未选取起点。取点后将按该处实时/历史气象与周边人口，估算疏散到各类目的地所需时间。",
    "No origin selected yet. After picking a point, travel times to each destination class are estimated from the realtime/historical weather and the surrounding population there.",
    "まだ起点が選択されていません。地点を選択すると、その場所のリアルタイム／履歴気象と周辺人口に基づき、各目的地までの避難所要時間を推定します。",
  ),

  // ── 参数 ──
  evacRadius: r("待疏散区域半径", "Evacuation area radius", "避難対象区域の半径"),
  radiusLabel: r("半径", "Radius", "半径"),
  destinationSearchRadius: r("目的地搜索半径", "Destination search radius", "目的地の検索半径"),
  useHistoricalWeather: r(
    "使用历史气象（否则取实时）",
    "Use historical weather (otherwise realtime)",
    "履歴気象を使用（未指定ならリアルタイム）",
  ),

  // ── 运行 ──
  runSimulation: r("运行推演", "Run simulation", "推演を実行"),
  running: r("正在推演…", "Running…", "推演中…"),
  errorNoOrigin: r("请先选取疏散起点", "Pick an evacuation origin first", "先に避難起点を選択してください"),
  errorInvalidParams: r(
    "参数不合法：请检查坐标、半径与灾害几何。",
    "Invalid parameters: check the coordinates, radii and hazard geometry.",
    "パラメータが不正です：座標・半径・災害ジオメトリを確認してください。",
  ),
  errorTimeout: r(
    "推演超时：该区域路网候选较多，逐条路由耗时较长。可缩小搜索半径后重试（服务端可能仍在计算，并非不可用）。",
    "Simulation timed out: this area has many road-network candidates and routing each one takes time. Retry with a smaller search radius (the server may still be computing — it is not necessarily unreachable).",
    "推演がタイムアウトしました：この区域は道路網の候補が多く、経路計算に時間がかかります。検索半径を狭めて再試行してください（サーバー側はまだ計算中の可能性があり、利用不可とは限りません）。",
  ),
  errorServiceUnreachable: r(
    "推演服务暂不可达，请稍后重试。",
    "Simulation service is temporarily unreachable; please retry later.",
    "推演サービスに一時的に接続できません。後ほど再試行してください。",
  ),

  // ── 导出 ──
  exportName: r("人员疏散推演", "Evacuation Simulation", "避難シミュレーション"),

  // ── 灾害条件 ──
  hazardCard: r("灾害条件", "Hazard conditions", "災害条件"),
  hazardScenarioRow: r("情景", "Scenario", "シナリオ"),
  hazardZoneRow: r("危险区", "Hazard zones", "危険区域"),
  hazardZoneValue: r(
    "{{count}} 个（取自当前屏幕上的该推演结果）",
    "{{count}} (from this simulation result currently on screen)",
    "{{count}} 件（現在画面に表示中のこの推演結果から）",
  ),
  originSeverity: r("起点危险等级", "Hazard level at origin", "起点の危険レベル"),
  originTimeWindow: r("起点时间窗", "Time window at origin", "起点の時間ウィンドウ"),
  hazardAlreadyPresent: r(
    "危险已发生（无撤离时间窗）",
    "Hazard has already arrived (no evacuation window)",
    "危険はすでに到達（避難時間ウィンドウなし）",
  ),
  noTimeWindow: r("无时间窗", "No time window", "時間ウィンドウなし"),
  hazardUnavailable: r(
    "本次未考虑灾害条件：当前推演结果没有可用的危险区几何。",
    "Hazard conditions were not considered in this run: the current simulation result has no usable hazard-zone geometry.",
    "今回の推演では災害条件を考慮していません：現在の推演結果に利用可能な危険区域ジオメトリがありません。",
  ),

  // ── 总体评估 ──
  overallAssessment: r("总体评估", "Overall assessment", "総合評価"),
  populationInArea: r("域内人口", "Population in area", "域内人口"),
  populationValue: r("{{n}} 人{{estimated}}", "{{n}}{{estimated}}", "{{n}}人{{estimated}}"),
  populationEstimatedTag: r("（估计）", " (estimated)", "（推定）"),
  weatherStatus: r("气象状态", "Weather status", "気象状況"),
  weatherValue: r(
    "{{mode}} · {{temp}}℃ · 降水 {{precip}}mm",
    "{{mode}} · {{temp}}°C · precipitation {{precip}} mm",
    "{{mode}} · {{temp}}℃ · 降水 {{precip}} mm",
  ),
  weatherModeArchive: r("历史", "Historical", "履歴"),
  weatherModeDefault: r("缺省", "Default", "既定値"),
  weatherModeCurrent: r("实时", "Realtime", "リアルタイム"),
  bestOverallHazard: r("综合优选目的地", "Best overall destination", "総合的な最適目的地"),
  bestOverallFastest: r("综合最快目的地", "Fastest overall destination", "総合的に最速の目的地"),
  bestOverallValue: r("{{name}}（{{duration}}）", "{{name}} ({{duration}})", "{{name}}（{{duration}}）"),

  // ── 疏散进度 ──
  evacProgressCard: r("疏散进度", "Evacuation progress", "避難の進捗"),
  play: r("播放", "Play", "再生"),
  pause: r("暂停", "Pause", "一時停止"),
  speedSlow: r("1 分钟/秒", "1 min/s", "1分/秒"),
  speedMedium: r("5 分钟/秒", "5 min/s", "5分/秒"),
  speedFast: r("20 分钟/秒", "20 min/s", "20分/秒"),
  progressStart: r("疏散开始", "Evacuation start", "避難開始"),
  progressElapsed: r("已过 {{duration}}", "{{duration}} elapsed", "経過 {{duration}}"),
  progressAllArrived: r("全部到达（{{duration}}）", "All arrived ({{duration}})", "全員到達（{{duration}}）"),

  // ── 安全分组 ──
  safetySafe: r("安全候选", "Safe candidates", "安全な候補"),
  safetyMarginal: r("边缘候选", "Marginal candidates", "境界的な候補"),
  safetyUnsafe: r("不安全候选", "Unsafe candidates", "危険な候補"),
  safetyNoteSafe: r(
    "相对安全的候选，仍须核实现场路况。",
    "Relatively safe candidates; road conditions on site still need verification.",
    "相対的に安全な候補ですが、現場の道路状況は必ず確認してください。",
  ),
  safetyNoteMarginal: r(
    "存在边缘风险，请结合现场情况判断。",
    "Marginal risk; judge together with the situation on site.",
    "境界的なリスクがあります。現場の状況と併せて判断してください。",
  ),
  safetyNoteUnsafe: r(
    "仅供研判，目的地或路线存在明确危险。",
    "For analysis only — the destination or the route carries a clear hazard.",
    "研判用のみ。目的地または経路に明確な危険があります。",
  ),

  // ── 候选行 ──
  arrived: r("已到达", "Arrived", "到着"),
  profileWalk: r("步行", "walking", "徒歩"),
  profileDrive: r("驾车", "driving", "車"),
  straightLineEstimate: r(
    "直线估计（路网数据暂不可达）",
    "straight-line estimate (road-network data temporarily unavailable)",
    "直線推定（道路網データに一時的に接続できません）",
  ),
  enRoute: r("疏散中（{{pct}}%）", "en route ({{pct}}%)", "避難中（{{pct}}%）"),
  routeCrossUnknown: r(
    "未知（该候选没有真实路由几何）",
    "Unknown (this candidate has no real route geometry)",
    "不明（この候補には実際の経路ジオメトリがありません）",
  ),
  routeCrossNone: r("未穿越危险区", "Does not cross any hazard zone", "危険区域を通過していません"),
  routeCrossList: r("穿越：{{zones}}{{more}}", "Crosses: {{zones}}{{more}}", "通過：{{zones}}{{more}}"),
  routeCrossMore: r(
    "（共穿越 {{count}} 个危险区，按严重等级择要显示）",
    " ({{count}} hazard zones crossed in total; only the most severe are listed)",
    "（危険区域を合計 {{count}} 件通過。深刻度の高いものを抜粋表示）",
  ),
  timeWindowValue: r(
    "耗时 {{duration}} / 窗口 {{window}} / 富余 {{margin}}",
    "travel {{duration}} / window {{window}} / margin {{margin}}",
    "所要 {{duration}} / ウィンドウ {{window}} / 余裕 {{margin}}",
  ),
  tooLate: r("（来不及）", " (too late)", "（間に合いません）"),
  timeWindowAlreadyPresent: r(
    "危险已作用于起点，不存在撤离时间窗",
    "The hazard has already acted on the origin; there is no evacuation time window",
    "危険はすでに起点に作用しており、避難の時間ウィンドウは存在しません",
  ),
  emptyDestinations: r(
    "搜索半径内未找到任何已知类别的疏散目的地，可尝试扩大搜索半径。",
    "No evacuation destinations of known category were found within the search radius; try widening it.",
    "検索半径内に既知カテゴリの避難目的地が見つかりませんでした。検索半径を広げてお試しください。",
  ),

  // ── 时长 ──
  durationLessThanMinute: r("<1 分钟", "<1 min", "1分未満"),
  durationMinutes: r("{{n}} 分钟", "{{n}} min", "{{n}}分"),
  durationHoursMinutes: r("{{h}} 小时 {{m}} 分钟", "{{h}} h {{m}} min", "{{h}}時間{{m}}分"),

  // ── 危险等级枚举（后端 intensive 枚举 id → 译名）──
  severityLethal: r("致命", "Lethal", "致命的"),
  severitySevere: r("严重", "Severe", "重大"),
  severityModerate: r("中等", "Moderate", "中程度"),
  severityLight: r("轻微", "Light", "軽微"),
  severityNone: r("不在危险区", "Outside hazard zone", "危険区域外"),

  // ── 目的地类别枚举（后端 EvacuationCategory id → 译名）──
  categoryShelter: r("人防/掩蔽设施", "Civil-defense shelters", "防空・シェルター施設"),
  categoryPlaza: r("广场/开阔地", "Plazas / open space", "広場／オープンスペース"),
  categoryStation: r("火车站/铁路站", "Railway stations", "駅・鉄道駅"),
  categoryAirport: r("机场", "Airports", "空港"),
  categoryHighway: r("对外高速/快速路", "Highways / expressways", "対外高速道路／都市高速"),

  // ── 可挂接灾害的情景标签（后端 summary 的 kind 枚举同源）──
  hazardNuclear: r("核打击推演 · {{yield}} {{burst}}", "Nuclear strike simulation · {{yield}} {{burst}}", "核攻撃推演 · {{yield}} {{burst}}"),
  hazardEarthquake: r("地震烈度推演 · M{{mag}}", "Seismic intensity simulation · M{{mag}}", "地震烈度推演 · M{{mag}}"),
  hazardFlood: r("洪水淹没推演 · 水位抬升 {{rise}}", "Flood inundation simulation · water level rise {{rise}}", "洪水浸水推演 · 水位上昇 {{rise}}"),
  hazardTsunami: r("海啸传播推演 · M{{mag}}", "Tsunami propagation simulation · M{{mag}}", "津波伝播推演 · M{{mag}}"),
  hazardWildfire: r("野火蔓延推演", "Wildfire spread simulation", "山火事延焼推演"),
  hazardStorm: r("风暴影响推演 · {{category}}", "Storm impact simulation · {{category}}", "暴風影響推演 · {{category}}"),
  hazardAsteroid: r("小行星撞击推演 · {{burst}} {{yield}}", "Asteroid impact simulation · {{burst}} {{yield}}", "小惑星衝突推演 · {{burst}} {{yield}}"),
  burstAir: r("空爆", "air burst", "空中爆発"),
  burstSurface: r("地爆", "surface burst", "地表爆発"),
  groundImpact: r("触地", "ground impact", "地表衝突"),

  // ── 空态说明 ──
  idleDisclaimer: r(
    "基于道路网络路由（OSRM）与公开天气/人口数据的粗略估算，用于应急疏散预案研究与后果评估参考，不考虑人群拥堵与交通管制，不可作为官方应急响应的精确依据。",
    "A rough estimate based on road-network routing (OSRM) and public weather/population data, for emergency evacuation planning research and consequence-assessment reference. Crowd congestion and traffic control are not modeled, so it is not a precise basis for official emergency response.",
    "道路網ルーティング（OSRM）と公開気象・人口データに基づく概算であり、緊急避難計画の研究と被害評価の参考用です。群衆の混雑や交通規制は考慮しておらず、公式な応急対応の精密な根拠にはなりません。",
  ),
};

/** 危险等级：后端 known enum id → 目录键。未知值原样展示（保留为数据）。 */
export const HAZARD_SEVERITY_KEY: Record<string, string> = {
  lethal: "severityLethal",
  severe: "severitySevere",
  moderate: "severityModerate",
  light: "severityLight",
};

/** 目的地类别：后端 Meta.category_names 的 id → 目录键。未知 id 回退后端原文。 */
export const EVACUATION_CATEGORY_KEY: Record<string, string> = {
  shelter: "categoryShelter",
  plaza: "categoryPlaza",
  station: "categoryStation",
  airport: "categoryAirport",
  highway: "categoryHighway",
};

/** 候选安全分组：utils/evacuationHazard 的 CandidateSafety id → 目录键。 */
export const CANDIDATE_SAFETY_KEY: Record<string, string> = {
  safe: "safetySafe",
  marginal: "safetyMarginal",
  unsafe: "safetyUnsafe",
};

/** 候选安全分组的一句话说明：同上 id → 目录键。 */
export const CANDIDATE_SAFETY_NOTE_KEY: Record<string, string> = {
  safe: "safetyNoteSafe",
  marginal: "safetyNoteMarginal",
  unsafe: "safetyNoteUnsafe",
};
