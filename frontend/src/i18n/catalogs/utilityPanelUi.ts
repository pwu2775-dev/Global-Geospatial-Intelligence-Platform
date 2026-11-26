/**
 * 供水供电异常推演面板（UtilityPanel.tsx）的三语目录。
 * Trio：r(zh-CN, en, ja)；渲染期用 useCatalog(UTILITY_PANEL_TEXT, "utilityPanel")。
 * 后端返回的原始字符串（设施类别键、燃料名、attribution、disclaimer、notes、
 * impact_level_label 等）保留为数据，不在此表；已知枚举（故障类型、联动
 * 灾害来源 source_kind）用 id→译名映射。
 */

import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const UTILITY_PANEL_TEXT: Record<string, Trio> = {
  // ── 联动提示 ──
  linkedSource: r(
    "联动来源：{{kind}}——供给侧假设将按该灾害的损毁比例区间估算，而非整体停运。",
    "Linked source: {{kind}} — supply-side assumptions are estimated from that hazard's damage-ratio interval rather than a full outage.",
    "連動ソース：{{kind}}——供給側の仮定は全面停止ではなく、この災害の損壊率区間に基づいて推定されます。",
  ),
  clearHazardSource: r("清除联动来源，改为独立推演", "Clear linked source and run standalone", "連動ソースを解除して単独推演に切り替え"),

  // ── 分析范围 ──
  analysisScope: r("分析范围", "Analysis extent", "解析範囲"),
  drawOnMap: r("地图框选区域", "Draw extent on map", "地図で範囲を選択"),
  drawingOnMap: r("在地图上拖拽框选…", "Drag on the map to draw…", "地図上でドラッグして範囲選択…"),
  useCurrentView: r("使用当前视野", "Use current view", "現在のビューを使用"),
  errorMapNotReady: r("地图尚未就绪", "Map is not ready yet", "地図はまだ準備できていません"),
  labelBbox: r("范围（南,西,北,东）", "Extent (S, W, N, E)", "範囲（南,西,北,東）"),
  clampedNote: r(
    "当前视野超出 0.5° 跨度上限，已按中心裁剪到允许范围。",
    "Current view exceeds the 0.5° span limit; it has been clipped around its center to the allowed extent.",
    "現在のビューは 0.5° の範囲上限を超えているため、中心を基準に許容範囲へ切り詰めました。",
  ),
  emptyBbox: r(
    "尚未选取分析范围。推演会在范围内检索供水供电设施、医院/学校/工业等需求侧要素与电力线/管线廊道，跨度上限约 55 km。",
    "No analysis extent selected yet. The simulation searches the extent for water/power facilities, demand-side elements such as hospitals/schools/industry, and power-line/pipeline corridors; span limit ≈ 55 km.",
    "まだ解析範囲が選択されていません。推演は範囲内の給水・電力施設、病院/学校/工業などの需要側要素、送電線・パイプライン回廊を検索します。範囲上限は約 55 km です。",
  ),

  // ── 故障类型 ──
  faultKind: r("故障类型", "Failure type", "障害種別"),
  kindPower: r("断电", "Power outage", "停電"),
  kindWater: r("停水", "Water outage", "断水"),
  kindBoth: r("断电 + 停水", "Power + water outage", "停電 + 断水"),

  // ── 运行 ──
  outageDuration: r("假设停运持续时长", "Assumed outage duration", "想定停止継続時間"),
  hoursUnit: r("小时", "h", "時間"),
  runSimulation: r("运行推演", "Run simulation", "推演を実行"),
  running: r("正在推演…", "Running…", "推演中…"),
  errorNoBbox: r(
    "请先选取分析范围（地图框选或使用当前视野）",
    "Select an analysis extent first (draw on the map or use the current view)",
    "先に解析範囲を選択してください（地図で選択または現在のビューを使用）",
  ),
  errorInvalidParams: r(
    "参数不合法：请检查分析范围跨度（不超过 0.5°）。",
    "Invalid parameters: check the extent span (no more than 0.5°).",
    "パラメータが不正です：解析範囲のスパン（0.5° 以下）を確認してください。",
  ),
  errorServiceUnreachable: r(
    "推演服务暂不可达，请稍后重试。",
    "Simulation service is temporarily unreachable; please retry later.",
    "推演サービスに一時的に接続できません。後ほど再試行してください。",
  ),

  // ── 导出 ──
  exportName: r("供水供电异常推演", "Utility Outage Simulation", "停電・断水シミュレーション"),

  // ── 总体评估 ──
  overallAssessment: r("总体评估", "Overall assessment", "総合評価"),
  scenario: r("场景", "Scenario", "シナリオ"),
  scenarioLinked: r("{{hazard}}导致{{kind}}（来源联动）", "{{hazard}} causing {{kind}} (linked source)", "{{hazard}}に起因する{{kind}}（連動ソース）"),
  scenarioStandalone: r("{{kind}}（整体停运假设）", "{{kind}} (full-outage assumption)", "{{kind}}（全面停止仮定）"),
  assumedDuration: r("假设持续时长", "Assumed duration", "想定継続時間"),
  areaKm2: r("分析面积", "Analysis area", "解析面積"),

  // ── 灾害损毁假设 ──
  hazardAssumption: r("灾害损毁假设", "Hazard damage assumption", "災害損壊仮定"),
  damageRatioRange: r("损毁比例区间", "Damage-ratio interval", "損壊率区間"),
  estDamagedCapacity: r("估算受损装机", "Estimated damaged capacity", "推定被災設備容量"),

  // ── 供给侧 ──
  supplyCard: r("供给侧（停运假设对象）", "Supply side (outage-assumption targets)", "供給側（停止仮定の対象）"),
  wriCapacity: r("选区内装机容量（WRI 快照）", "Installed capacity in extent (WRI snapshot)", "範囲内の設備容量（WRI スナップショット）"),
  osmCapacity: r("选区内装机容量（OSM 自报）", "Installed capacity in extent (OSM self-reported)", "範囲内の設備容量（OSM 自己申告）"),
  capacity: r("选区内装机容量", "Installed capacity in extent", "範囲内の設備容量"),
  noCapacityData: r("无容量数据", "No capacity data", "容量データなし"),
  fuelRow: r("{{label}}（{{n}} 座）", "{{label}} ({{n}} plants)", "{{label}}（{{n}} 基）"),
  capacityMissing: r("容量缺失", "Capacity missing", "容量データなし"),
  countSites: r("{{n}} 处", "{{n}} sites", "{{n}} か所"),
  capacityAttribution: r(
    "电厂容量口径：{{source}}（装机数据为快照年份值，非实时）",
    "Power-plant capacity basis: {{source}} (installed capacity is a snapshot-year value, not realtime)",
    "発電所容量の出典：{{source}}（設備容量はスナップショット年次の値で、リアルタイムではありません）",
  ),

  // ── 需求侧 ──
  demandCard: r("需求侧影响", "Demand-side impact", "需要側への影響"),
  affectedPopulation: r("受影响人口（聚落推算）", "Affected population (settlement-derived)", "影響人口（集落から推定）"),
  remainingList: r(
    "其余 {{n}} 处同类影响未逐条列出，完整清单见导出 JSON。",
    "{{n}} more same-class impacts not listed one by one; see the exported JSON for the full list.",
    "その他 {{n}} か所の同種影響は個別に表示しておらず、全リストは書き出した JSON を参照してください。",
  ),
  bufferExceededNote: r(
    "部分设施的假设停运时长已超出常见备用缓冲（备用发电机/水箱），影响将升级。",
    "For some facilities the assumed outage duration exceeds their typical backup buffer (backup generators / water tanks); impacts will escalate.",
    "一部の施設では想定停止時間が一般的な予備バッファ（予備発電機/貯水槽）を超えており、影響が拡大します。",
  ),

  // ── 管网与交通廊道 ──
  networkCard: r("管网与交通廊道", "Networks & transport corridors", "管網・交通回廊"),
  powerLines: r("电力线/电缆", "Power lines / cables", "送電線/ケーブル"),
  pipelines: r("管线（含输水管道）", "Pipelines (incl. water mains)", "パイプライン（送水管を含む）"),
  electrifiedRail: r("电气化铁路（牵引供电依赖）", "Electrified rail (traction-power dependent)", "電化鉄道（牽引電源に依存）"),
  corridorFailed: r("廊道查询失败", "Corridor query failed", "回廊クエリ失敗"),
  kmSegments: r("{{km}} km（{{n}} 段）", "{{km}} km ({{n}} segments)", "{{km}} km（{{n}} 区間）"),
  corridorNote: r(
    "廊道只是选区内实际存在的线路/管道/电气化铁路，未建模连通性与供电臂分区——长度不代表停运规模；铁路停运范围取决于失电的牵引变电所供电臂。",
    "Corridors are only the lines/pipelines/electrified rail actually present in the extent; connectivity and traction-power sections are not modeled — length does not represent outage scale. A rail outage's extent depends on the traction substations that lose power.",
    "回廊は範囲内に実在する送電線/パイプライン/電化鉄道にすぎず、接続性や饋電区分はモデル化していません——長さは停止規模を表しません。鉄道の停止範囲は、停電した変電所の饋電区間によって決まります。",
  ),

  // ── 空态说明 ──
  idleDisclaimer: r(
    "基于选区内 OSM 设施与管线、WRI 全球电厂清单（与能源面板同一数据链路）的依赖关系分级推演，备用时长与损毁比例为公开应急管理实践的量级参考，非工程仿真。可由台风/洪水/海啸/野火/地震推演联动触发。",
    "A dependency-graded simulation based on OSM facilities and pipelines and the WRI global power-plant database within the extent (same data pipeline as the energy panel). Backup durations and damage ratios are order-of-magnitude references from public emergency-management practice, not an engineering simulation. Can be triggered by storm/flood/tsunami/wildfire/earthquake simulations.",
    "範囲内の OSM 施設・パイプラインと WRI 世界発電所データベース（エネルギーパネルと同じデータ経路）に基づく依存関係の段階別推演です。予備時間と損壊率は公開された緊急事態管理の実務に基づくオーダー参考値であり、工学シミュレーションではありません。台風/洪水/津波/山火事/地震の推演から連動して起動できます。",
  ),
};

/** 联动灾害来源 source_kind 的已知枚举 → 目录键。未知值原样展示（保留为数据）。 */
export const UTILITY_HAZARD_KEY: Record<string, string> = {
  storm: "hazardStorm",
  flood: "hazardFlood",
  tsunami: "hazardTsunami",
  wildfire: "hazardWildfire",
  earthquake: "hazardEarthquake",
  asteroid: "hazardAsteroid",
};

/** 联动灾害来源的三语译名（与 UTILITY_HAZARD_KEY 配套，同在 utilityPanel 命名空间）。 */
export const UTILITY_PANEL_HAZARDS: Record<string, Trio> = {
  hazardStorm: r("台风/风暴", "Typhoon/Storm", "台風/嵐"),
  hazardFlood: r("洪水/山洪", "Flood/Flash flood", "洪水/山洪"),
  hazardTsunami: r("海啸", "Tsunami", "津波"),
  hazardWildfire: r("野火", "Wildfire", "山火事"),
  hazardEarthquake: r("地震", "Earthquake", "地震"),
  hazardAsteroid: r("小行星撞击", "Asteroid impact", "小惑星衝突"),
};
