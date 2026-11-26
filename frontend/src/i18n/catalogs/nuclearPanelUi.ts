/**
 * 核打击推演面板（NuclearPanel.tsx）的三语目录。
 * Trio：r(zh-CN, en, ja)；渲染期用 useCatalog(NUCLEAR_PANEL_TEXT, "nuclearPanelUi")。
 * 后端返回的原始字符串（武器名、来源、disclaimer、status 等）保留为数据，不在此表。
 */

import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const NUCLEAR_PANEL_TEXT: Record<string, Trio> = {
  // ── 爆心 ──
  groundZeroLocation: r("爆心位置", "Ground Zero", "爆心位置"),
  pickOnMap: r("在地图上取点", "Pick on map", "地図上で選択"),
  pickingOnMap: r("点击地图选取…", "Click the map to pick…", "地図をクリックして選択…"),
  useMapCenter: r("用当前地图中心", "Use current map center", "現在の地図中心を使用"),
  errorMapNotReady: r("地图尚未就绪", "Map is not ready yet", "地図はまだ準備できていません"),
  labelCoordinates: r("坐标", "Coordinates", "座標"),
  emptyGroundZero: r(
    "尚未选取爆心。取点后将拉取该位置的实时气象、地形高程与周边人口/设施用于综合推演。",
    "No ground zero selected yet. After picking a point, realtime weather, terrain elevation and nearby population/facilities at that location will be fetched for the combined simulation.",
    "まだ爆心が選択されていません。地点を選択すると、その位置のリアルタイム気象・地形標高・周辺の人口/施設を取得して総合推演を行います。",
  ),
  groundElevation: r("地面高程", "Ground elevation", "地面標高"),

  // ── 当量 ──
  yieldSource: r("当量来源", "Yield source", "威力ソース"),
  customYield: r("自定义当量", "Custom yield", "カスタム威力"),
  fissionShare: r("裂变份额", "Fission fraction", "核分裂割合"),
  dataSourceLine: r("资料来源：{{source}}", "Source: {{source}}", "出典：{{source}}"),
  yield: r("当量", "Yield", "威力"),

  // ── 起爆方式 ──
  burstMode: r("起爆方式", "Burst mode", "起爆方式"),
  airBurst: r("空中起爆", "Air burst", "空中爆発"),
  surfaceBurst: r("接触地爆", "Surface burst", "地表爆発"),
  airBurstHint: r(
    "最优起爆高度约 {{height}}（对 5 psi 覆盖面积最大）；火球不触地，基本无局地放射性沉降。",
    "Optimal burst height ≈ {{height}} (maximizes 5 psi footprint); the fireball does not touch the ground, so there is essentially no local fallout.",
    "最適起爆高度は約 {{height}}（5 psi の被覆面積が最大）。火球は地表に触れないため、局所的な放射能降下物はほとんど生じません。",
  ),
  surfaceBurstHint: r(
    "火球触地卷起大量土壤，形成弹坑与显著的下风向放射性沉降；同当量下冲击波作用半径反而小于最优高度空爆。",
    "The fireball touches the ground, entraining large amounts of soil and producing a crater and significant downwind fallout; at the same yield its blast radius is actually smaller than an optimal-height air burst.",
    "火球が地表に触れて大量の土壌を巻き上げ、クレーターと顕著な風下側の放射能降下物を生じます。同一威力では、最適高度の空中爆発より爆風作用半径はむしろ小さくなります。",
  ),
  burstHeightLabel: r("空爆高度（可自定义）", "Airburst height (adjustable)", "空中爆発高度（調整可能）"),
  optimumHeight: r("{{h}}（最优）", "{{h}} (optimal)", "{{h}}（最適）"),
  restoreOptimal: r("恢复最优高度", "Restore optimal height", "最適高度に戻す"),
  terrainObstructHint: r(
    "若爆心周边地形最高点达到或超过此高度，火球会直接触及地表，推演会自动降级为等效接触地爆。",
    "If the highest terrain near the ground zero reaches or exceeds this height, the fireball will touch the surface and the simulation automatically falls back to an equivalent surface burst.",
    "爆心周辺の地形の最高点がこの高度に達すると、火球が地表に直接触れ、推演は自動的に等価な地表爆発に切り替わります。",
  ),

  // ── 气象 ──
  weatherConditions: r("气象条件", "Weather conditions", "気象条件"),
  realtime: r("实时", "Realtime", "リアルタイム"),
  historical: r("历史", "Historical", "履歴"),

  // ── 运行 ──
  runSimulation: r("运行推演", "Run simulation", "推演を実行"),
  running: r("正在推演…", "Running…", "推演中…"),
  loadingHint: r(
    "需要综合气象、地形起伏、人口与设施等多个信源，人口密集区域可能需要一分钟左右，请耐心等待。",
    "Combines weather, terrain relief, population and facility sources; densely populated areas may take about a minute, please wait.",
    "気象・地形起伏・人口・施設など複数の情報源を統合します。人口密集地では1分ほどかかることがあります。お待ちください。",
  ),
  errorNoGroundZero: r("请先选取爆心位置", "Pick a ground zero first", "先に爆心位置を選択してください"),
  errorInvalidParams: r(
    "参数不合法：请检查当量与爆心坐标。",
    "Invalid parameters: check the yield and ground-zero coordinates.",
    "パラメータが不正です：威力と爆心座標を確認してください。",
  ),
  errorServiceUnreachable: r(
    "推演服务暂不可达，请稍后重试（未把失败当作无影响结果）。",
    "Simulation service is temporarily unreachable; please retry later (failure is never treated as a no-impact result).",
    "推演サービスに一時的に接続できません。後ほど再試行してください（失敗を影響なしとして扱うことはありません）。",
  ),

  // ── 结果操作 ──
  openEvacuation: r(
    "以此灾害做疏散推演",
    "Run evacuation simulation for this hazard",
    "この災害で避難シミュレーションを実行",
  ),
  exportJson: r("导出完整数据（JSON）", "Export full data (JSON)", "全データを書き出す（JSON）"),
  exportSourceName: r("GGIP 核打击推演", "GGIP Nuclear Strike Simulation", "GGIP 核攻撃シミュレーション"),
  exportFilenameLabel: r("核打击推演", "NuclearStrikeSimulation", "核攻撃シミュレーション"),

  // ── 降级提示 ──
  degradedSources: r(
    "部分信源不可用：{{sources}}。效应环仍按物理模型算出，但对应的综合评估项已降级或缺失。",
    "Some sources unavailable: {{sources}}. Effect rings are still computed from the physical model, but the corresponding combined-assessment items are degraded or missing.",
    "一部の情報源が利用できません：{{sources}}。効果リングは物理モデルに基づき算出されていますが、対応する総合評価項目は低下または欠落しています。",
  ),
  terrainObstructedNote: r(
    "设定的空爆高度 {{height}} 低于爆心周边地形最高点（相对高差约 {{relief}}），火球会直接触及地表——本次推演已按等效接触地爆计算（弹坑、放射性沉降均已计入）。",
    "The set airburst height {{height}} is below the highest terrain near the ground zero (relative relief ≈ {{relief}}); the fireball would touch the surface — this run was computed as an equivalent surface burst (crater and fallout included).",
    "設定した空中爆発高度 {{height}} は爆心周辺の地形最高点（相対標高差 約 {{relief}}）より低く、火球は地表に直接触れるため、本次の推演は等価な地表爆発として計算されました（クレーター・放射能降下物ともに考慮済み）。",
  ),

  // ── 总体评估 ──
  overallAssessment: r("总体评估", "Overall assessment", "総合評価"),
  maxEffectRadius: r("最大效应半径", "Maximum effect radius", "最大効果半径"),
  exposedPopulation: r("暴露人口", "Exposed population", "暴露人口"),
  estimatedFatalities: r("估计死亡", "Estimated fatalities", "推定死亡者"),
  estimatedInjuries: r("估计受伤", "Estimated injuries", "推定負傷者"),
  fireRisk: r("次生火灾风险", "Secondary fire risk", "二次火災リスク"),
  peopleCount: r("{{n}} 人", "{{n}}", "{{n}}人"),
  peopleCountDead: r("{{n}} 人 · 死 {{d}}", "{{n}} · {{d}} deaths", "{{n}}人 · 死亡{{d}}"),

  // ── 爆云 ──
  cloudEstimates: r("爆云估算", "Mushroom cloud estimate", "爆雲の推定"),
  cloudBase: r("云底（地面以上）", "Cloud base (above ground)", "雲底（地上高）"),
  cloudTop: r("云顶（地面以上）", "Cloud top (above ground)", "雲頂（地上高）"),
  capRadius: r("云冠半径", "Cap radius", "キャップ半径"),
  stemRadius: r("菌柄半径", "Stem radius", "ステム半径"),
  cloudTopAltitude: r("估算云顶海拔", "Estimated cloud-top altitude (ASL)", "推定雲頂標高"),
  cloudSourceNote: r(
    "{{source}}。爆云尺度受大气稳定度、对流层顶、起爆环境和观测时刻显著影响，仅用于量级可视化。",
    "{{source}}. Cloud dimensions depend strongly on atmospheric stability, tropopause height, burst environment and observation time; for order-of-magnitude visualization only.",
    "{{source}}。爆雲の規模は大気の安定度・対流圏界面・起爆環境・観測時刻に大きく左右されるため、オーダーの可視化にのみ使用します。",
  ),

  // ── 实测气象 ──
  weatherInput: r("实测气象输入", "Observed weather inputs", "実測気象入力"),
  observedAt: r("观测时刻", "Observation time", "観測時刻"),
  tempHumidity: r("气温 / 湿度", "Temperature / humidity", "気温 / 湿度"),
  cloudPrecip: r("云量 / 降水", "Cloud cover / precipitation", "雲量 / 降水"),
  windSpeedDir: r("风速 / 来向", "Wind speed / from", "風速 / 風向"),
  windFrom: r("{{dir}}风", "{{dir}} wind", "{{dir}}の風"),
  downwindPlume: r("下风向（羽流指向）", "Downwind (plume direction)", "風下（プルーム方向）"),
  thermalTransmissivity: r("热辐射大气透过率", "Thermal atmospheric transmissivity", "熱放射の大気透過率"),
  weatherUnavailableNote: r(
    "气象信源不可达，以上为温带内陆缺省假设值，热辐射与沉降羽流据此计算，仅供参考。",
    "Weather source unreachable; the values above are temperate inland defaults. Thermal radiation and the fallout plume are computed from them — indicative only.",
    "気象情報源に接続できないため、上記は温帯内陸の既定仮定値です。熱放射と降下物プルームはこれに基づき計算されており、参考値です。",
  ),

  // ── 超压环 ──
  overpressureRings: r("冲击波超压环", "Overpressure rings", "爆風過圧リング"),

  // ── 热辐射与核辐射 ──
  thermalRadiation: r("热辐射与核辐射", "Thermal & nuclear radiation", "熱放射と核放射線"),
  burnDegree1: r("一度烧伤", "First-degree burns", "一度熱傷"),
  burnDegree2: r("二度烧伤", "Second-degree burns", "二度熱傷"),
  burnDegree3: r("三度烧伤", "Third-degree burns", "三度熱傷"),
  radiationRing: r("早期核辐射 {{rem}} rem", "Initial nuclear radiation {{rem}} rem", "初期核放射線 {{rem}} rem"),
  fireball: r("火球", "Fireball", "火球"),
  crater: r("弹坑", "Crater", "クレーター"),
  craterValue: r("半径 {{r}} · 深 {{d}}", "radius {{r}} · depth {{d}}", "半径 {{r}} · 深さ {{d}}"),
  thermalNote: r(
    "热辐射需直视才致伤，山体与建筑遮蔽后不会造成烧伤；效应圈本身是理想化的同心圆，未按地形改形，但下方人口/设施暴露评估已按地形通视对被地形挡住的目标做了折算。",
    "Thermal radiation only injures with direct line of sight — terrain and buildings shield against burns. The effect circles are idealized concentric rings not reshaped by terrain, but the population/facility exposure assessments below are weighted by terrain line-of-sight for shielded targets.",
    "熱放射は直接視認した場合のみ負傷を生じ、山体や建物による遮蔽があれば熱傷には至りません。効果圏は理想的な同心円で地形による変形はしていませんが、下記の人口/施設の露出評価は、地形により遮られた対象を地形通視に応じて換算済みです。",
  ),

  // ── 放射性沉降 ──
  fallout: r("放射性沉降", "Radioactive fallout", "放射性降下物（フォールアウト）"),
  elapsedSinceBurst: r("起爆后经过", "Time since burst", "起爆後の経過時間"),
  minutesUnit: r("分钟", "min", "分"),
  hoursUnit: r("小时", "h", "時間"),
  falloutRing: r(
    "范围边界（H+1 时 {{dose}} rad/h）",
    "Boundary ({{dose}} rad/h at H+1)",
    "範囲境界（H+1 時点で {{dose}} rad/h）",
  ),
  currentDose: r("当前 {{rate}} rad/h", "now {{rate}} rad/h", "現在 {{rate}} rad/h"),
  falloutNote: r(
    "羽流指向{{dir}}，由爆心实测风速 {{wind}} km/h 拉伸。强度只取决于裂变当量（{{fissionYield}}），聚变份额几乎不产生沉降。剂量率按 Way-Wigner 经验衰减规律（t 的 -1.2 次方）随时间下降，但每个环所覆盖的地理范围本身是按 H+1 时刻的强度反解出来的，不随本进度条重新变形——这是模型的简化。",
    "The plume points {{dir}}, stretched by the observed wind speed of {{wind}} km/h at the ground zero. Intensity depends only on the fission yield ({{fissionYield}}); the fusion fraction produces almost no fallout. Dose rate decays with time per the Way-Wigner empirical rule (t^-1.2), but each ring's geographic extent is back-solved from its H+1 intensity and does not reshape with this slider — a model simplification.",
    "プルームは{{dir}}を指向し、爆心の実測風速 {{wind}} km/h によって引き伸ばされます。強度は核分裂威力（{{fissionYield}}）のみに依存し、核融合の寄与は降下物をほとんど生じません。線量率は Way-Wigner の経験則（t^-1.2）に従い時間とともに減衰しますが、各リングの地理的範囲は H+1 時点の強度から逆算されたものであり、このスライダーでは変形しません——これはモデルの簡略化です。",
  ),
  falloutEmpty: r(
    "空中起爆火球不触地，裂变产物随高空气流扩散为全球本底，不形成显著局地沉降热点。切换到「接触地爆」可推演下风向沉降羽流。",
    "In an air burst the fireball never touches the ground; fission products disperse into the global background with upper-level winds and no significant local fallout hotspots form. Switch to “Surface burst” to simulate the downwind fallout plume.",
    "空中爆発では火球が地表に触れないため、核分裂生成物は高層の気流に乗って全球のバックグラウンドに拡散し、顕著な局所降下物ホットスポットは形成されません。「地表爆発」に切り替えると風下側の降下物プルームを推演できます。",
  ),

  // ── 分环人口暴露 ──
  zoneExposure: r("分环人口暴露", "Population exposure by ring", "リング別人口露出"),
  zoneBand: r("≥{{psi}} psi 带", "≥{{psi}} psi band", "≥{{psi}} psi 地帯"),
  zoneNote: r(
    "人口按 OSM 聚落点还原成均匀密度圆盘后与各环求交分摊；缺 population 标签的聚落按等级取典型量级估算，非实测。地形通视遮蔽的聚落已按折算后的暴露人口计入，见下方聚落清单。",
    "Population is reconstructed from OSM settlement points as uniform-density disks and intersected with each ring; settlements lacking a population tag are estimated from their place class at a typical order of magnitude — not measured. Terrain-shielded settlements are counted with their weighted exposed population, see the settlement list below.",
    "人口は OSM の集落ポイントを均一密度の円盤として復元し、各リングと交差させて配分しました。population タグのない集落は地名階級に応じた典型的なオーダーで推定しており、実測ではありません。地形により遮蔽された集落は換算後の露出人口で計上しています。下記の集落一覧を参照してください。",
  ),

  // ── 聚落与设施 ──
  placesCard: r("范围内聚落（{{count}}）", "Settlements in range ({{count}})", "範囲内の集落（{{count}}）"),
  facilitiesCard: r("范围内关键设施（{{count}}）", "Key facilities in range ({{count}})", "範囲内の重要施設（{{count}}）"),
  terrainShielded: r("地形遮蔽", "Terrain-shielded", "地形遮蔽"),
  estimatedTag: r("估算", "est.", "推定"),
  placesValue: r("{{exposed}}/{{total}} 人", "{{exposed}}/{{total}}", "{{exposed}}/{{total}}人"),
  facilitiesLimit: r(
    "仅列出最近 25 项，共 {{count}} 项。",
    "Only the nearest 25 of {{count}} are listed.",
    "近い順に {{count}} 件中 25 件のみ表示しています。",
  ),
  facilitiesNote: r(
    "毁伤等级按设施所在超压环换算；若沿途被地形挡住会降半档，绕射与二次效应未做精确力学建模，量级参考用。",
    "Damage grades are mapped from the overpressure ring each facility falls in; terrain shielding along the path lowers the grade by half a step. Diffraction and secondary effects are not modeled precisely — order-of-magnitude reference only.",
    "被害等級は施設が属する過圧リングから換算します。経路上で地形に遮られる場合は半段低下します。回折や二次効果は精密な力学モデル化をしていないため、オーダー参考値です。",
  ),

  // 毁伤等级枚举（后端返回的已知中文枚举值 → 译名映射的键）
  damageTotal: r("全毁", "Total destruction", "全壊"),
  damageSevere: r("严重破坏", "Severe damage", "重大損壊"),
  damageModerate: r("中度破坏", "Moderate damage", "中程度の損壊"),
  damageLight: r("轻度破坏", "Light damage", "軽度の損壊"),
  damageGlass: r("玻璃破损", "Broken glass", "ガラス破損"),
  damageNone: r("完好", "Intact", "無損傷"),

  // ── 基础设施中断 ──
  infraOutage: r("关键基础设施中断评估", "Critical infrastructure outage assessment", "重要インフラ停止評価"),
  infraPower: r("电力", "Power", "電力"),
  infraWater: r("供水", "Water", "上水道"),
  infraTelecom: r("通信", "Telecom", "通信"),
  infraNoData: r("范围内无数据", "No data in range", "範囲内にデータなし"),
  infraValue: r("{{status}}（毁 {{destroyed}}/{{total}}）", "{{status}} ({{destroyed}}/{{total}} destroyed)", "{{status}}（破壊 {{destroyed}}/{{total}}）"),
  infraNote: r(
    "取范围内该类设施中毁伤最严重的一处代表整体状态——关心的是最坏情况下这片区域会不会断，不是设施平均健康度；未建模电网/管网冗余路径与备用电源，量级参考用。",
    "The worst-damaged facility of its class in range represents the whole — the question is whether the area loses service in the worst case, not average facility health. Redundant grid/pipeline paths and backup power are not modeled; order-of-magnitude reference only.",
    "範囲内で最も深刻な被害を受けた施設が全体の状態を代表します——平均的な施設の健全性ではなく、最悪時この地域が停止するかを問題にしています。電力網/管網の冗長経路や予備電源はモデル化しておらず、オーダー参考値です。",
  ),

  // ── 图层显示 ──
  layerDisplay: r("图层显示", "Layer display", "レイヤー表示"),
  showLabels: r("范围文字", "Range labels", "範囲ラベル"),
  showLabelsDesc: r(
    "关键圈常显，放大后补充次级阈值",
    "Critical rings always shown; secondary thresholds appear when zoomed in",
    "主要リングは常に表示し、拡大すると二次しきい値を追加表示",
  ),
  showCloud: r("爆云高度", "Cloud height", "爆雲高度"),
  showCloudDesc: r(
    "按真实米制海拔竖立的抽象三维线框",
    "Abstract 3D wireframe erected at true metric altitude",
    "実際のメートル標高に立てられた抽象的な 3D ワイヤーフレーム",
  ),

  // 效应大类开关（与 utils/nuclearSim 的 EffectKind 一一对应）
  effectFallout: r("放射性沉降", "Fallout", "放射能降下物"),
  effectThermal: r("热辐射烧伤", "Thermal burns", "熱放射熱傷"),
  effectOverpressure: r("冲击波超压", "Blast overpressure", "爆風過圧"),
  effectRadiation: r("早期核辐射", "Initial nuclear radiation", "初期核放射線"),
  effectFireball: r("火球", "Fireball", "火球"),
  effectCrater: r("弹坑", "Crater", "クレーター"),

  // ── 信源名（meta.sources 的已知枚举键）──
  sourceWeather: r("气象", "Weather", "気象"),
  sourceElevation: r("高程", "Elevation", "標高"),
  sourcePopulation: r("人口/设施", "Population/facilities", "人口/施設"),
  sourceTerrainShielding: r("地形通视", "Terrain line-of-sight", "地形通視"),

  // ── 空态说明 ──
  idleDisclaimer: r(
    "基于公开出版的核武器效应标度律（Glasstone & Dolan 1977、OTA 1979），用于后果评估与防灾研究的量级估算，不含任何武器设计信息。推演会结合爆心的实时/历史气象、地形高程与周边人口、关键设施分布综合给出结果。",
    "Based on publicly published nuclear weapon effect scaling laws (Glasstone & Dolan 1977, OTA 1979) — order-of-magnitude estimation for consequence assessment and disaster-prevention research, containing no weapon design information. The simulation combines the ground zero's realtime/historical weather, terrain elevation, and surrounding population and key-facility distribution.",
    "公刊されている核兵器効果のスケーリング則（Glasstone & Dolan 1977、OTA 1979）に基づく、被害評価と防災研究のためのオーダー推定であり、兵器設計情報は一切含みません。推演は爆心の実測/履歴気象・地形標高・周辺人口・重要施設の分布を統合して結果を出します。",
  ),
};

/** 毁伤等级：后端已知中文枚举值 → 目录键。未知值原样展示（保留为数据）。 */
export const DAMAGE_SEVERITY_KEY: Record<string, string> = {
  全毁: "damageTotal",
  严重破坏: "damageSevere",
  中度破坏: "damageModerate",
  轻度破坏: "damageLight",
  玻璃破损: "damageGlass",
  完好: "damageNone",
};
