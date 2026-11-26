import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

/**
 * 太阳与空间天气浮窗工作台（SolarWorkspace.tsx + SolarHost.tsx）的三语目录。
 * Trio：r(zh-CN, en, ja)；渲染期用 useCatalog(SOLAR_WORKSPACE_TEXT, "solarWorkspace")。
 * 后端返回的原始内容（source、note、仪器名、事件 ID、级别代号等）保留为数据；
 * 已知枚举（事件类型 CME/FLR/…）用 id→译名映射。
 */

export const SOLAR_WORKSPACE_TEXT: Record<string, Trio> = {
  // ── 页签与工具条 ──
  tabRealtime: r("实时太阳风", "Real-time solar wind", "リアルタイム太陽風"),
  tabHistory: r("历年太阳风", "Historical solar wind", "年別太陽風"),
  tabEvents: r("太阳事件档案", "Solar event catalog", "太陽イベントカタログ"),
  tabCycle: r("太阳活动周期", "Solar cycle", "太陽活動周期"),
  tabDaylight: r("日照与辐照", "Daylight & irradiance", "日照と日射量"),
  refresh: r("刷新", "Refresh", "更新"),
  yearLabel: r("年份", "Year", "年"),
  yearAria: r("太阳数据年份", "Solar data year", "太陽データの年"),
  thresholdLabel: r("高速阈值", "High-speed threshold", "高速しきい値"),
  thresholdAria: r("太阳风高速阈值", "Solar-wind high-speed threshold", "太陽風の高速しきい値"),
  kindLabel: r("事件类型", "Event type", "イベント種別"),
  kindAria: r("太阳事件类型", "Solar event type", "太陽イベントの種別"),
  searchAria: r("搜索太阳事件", "Search solar events", "太陽イベントを検索"),
  searchPlaceholder: r("事件ID / 活动区 / 说明", "Event ID / active region / notes", "イベントID・活動域・説明"),
  flareFilterLabel: r("耀斑筛选", "Flare class filter", "フレアクラス絞り込み"),
  flareFilterAria: r("耀斑等级筛选", "Flare class filter", "フレアクラスの絞り込み"),
  flareAll: r("全部等级", "All classes", "すべてのクラス"),
  flareMPlus: r("M 级及以上", "Class M and above", "M クラス以上"),
  flareX: r("X 级", "Class X", "X クラス"),
  minSpeedLabel: r("最低速度", "Minimum speed", "最小速度"),
  minSpeedAria: r("CME 速度筛选", "CME speed filter", "CME 速度の絞り込み"),
  speedAll: r("全部（含未测定）", "All (incl. unmeasured)", "すべて（未計測を含む）"),
  clearMonth: r("清除月份 {{m}}", "Clear month {{m}}", "月 {{m}} を解除"),
  locateSubsolarNow: r("地图查看当前太阳直射点", "Locate the current subsolar point on the map", "現在の太陽直下点を地図で表示"),

  // ── 日照点位工具条 ──
  latLabel: r("纬度", "Latitude", "緯度"),
  latAria: r("日照纬度", "Daylight latitude", "日照の緯度"),
  lonLabel: r("经度", "Longitude", "経度"),
  lonAria: r("日照经度", "Daylight longitude", "日照の経度"),
  queryPoint: r("查询点位", "Query point", "地点を照会"),
  useMapCenter: r("使用地图中心", "Use map center", "地図中心を使用"),
  locateSamplePoint: r("定位采样点", "Locate sample point", "サンプリング地点へ移動"),

  // ── 加载 / 错误 ──
  loadingMsg: r(
    "正在按需加载官方数据…历史目录可能需要数十秒。",
    "Loading official data on demand… historical archives may take tens of seconds.",
    "公式データをオンデマンドで読み込み中…。履歴アーカイブは数十秒かかることがあります。",
  ),
  errorFallback: r(
    "上游数据暂不可用，请稍后重试；没有以零值替代。",
    "Upstream data temporarily unavailable; please retry later. Missing values are not zero-filled.",
    "上流データが一時的に利用できません。後ほどお試しください。欠損値はゼロ埋めしていません。",
  ),
  missingNoZero: r("缺失不补零", "gaps not zero-filled", "欠損はゼロ埋めしない"),
  fetchedAtLine: r("获取时间 {{t}} · 时间统一 UTC", "fetched {{t}} · times in UTC", "取得時刻 {{t}} · 時刻は UTC 統一"),
  windLagWarn: r(
    "太阳风观测滞后超过30分钟，请以显示的观测时间为准，不能视为当前即时值。",
    "Solar-wind observations lag more than 30 minutes; treat the displayed observation time as authoritative, not as a current value.",
    "太陽風の観測が30分以上遅延しています。表示されている観測時刻を基準にし、現在の即時値とは見なさないでください。",
  ),
  errorFlight: r(
    "请先退出模拟飞行，再定位太阳或采样点；未修改飞行相机",
    "Exit flight simulation before locating the Sun or the sample point; flight camera unchanged",
    "フライトシミュレーションを終了してから太陽やサンプリング地点へ移動してください。飛行カメラは変更していません",
  ),
  errorFlightSun: r(
    "请先退出模拟飞行，再定位太阳直射点",
    "Exit flight simulation before locating the subsolar point",
    "フライトシミュレーションを終了してから太陽直下点へ移動してください",
  ),
  errorNoTime: r(
    "该记录缺少有效时间，未执行地图定位",
    "This record lacks a valid time; map location skipped",
    "この記録には有効な時刻がなく、地図移動を実行しませんでした",
  ),
  errorLatLon: r(
    "纬度须为−90至90，经度须为−180至180",
    "Latitude must be −90 to 90 and longitude −180 to 180",
    "緯度は −90〜90、経度は −180〜180 で指定してください",
  ),
  subsolarMarker: r(
    "该时刻太阳直射点（历算），非爆发地理坐标",
    "Subsolar point at that time (calculated), not an eruption coordinate",
    "その時刻の太陽直下点（暦算）、噴出の地理座標ではありません",
  ),

  // ── 实时太阳风 ──
  kpiWindSpeed: r("太阳风速度", "Solar-wind speed", "太陽風速度"),
  kpiDensity: r("质子密度", "Proton density", "陽子密度"),
  kpiBt: r("磁场 Bt", "Magnetic field Bt", "磁場 Bt"),
  kpiBz: r("南北分量 Bz GSM", "Bz GSM (north-south)", "南北成分 Bz GSM"),
  spacecraftObs: r("探测器 {{sc}} · 观测 {{t}} UTC", "Spacecraft {{sc}} · observed {{t}} UTC", "探査機 {{sc}} · 観測 {{t}} UTC"),
  chartWindSpeed: r("太阳风速度", "Solar-wind speed", "太陽風速度"),
  chartDensity: r("质子密度", "Proton density", "陽子密度"),
  chartBz: r("Bz GSM", "Bz GSM", "Bz GSM"),
  chartBt: r("磁场强度 Bt", "Magnetic field strength Bt", "磁場強度 Bt"),
  exportObsCsv: r("导出观测 CSV", "Export observations CSV", "観測 CSV をエクスポート"),
  windUnavailable: r("太阳风数据暂不可用", "Solar-wind data temporarily unavailable", "太陽風データは一時的に利用できません"),
  magUnavailable: r("磁场数据暂不可用", "Magnetic-field data temporarily unavailable", "磁場データは一時的に利用できません"),

  // ── 历年太阳风 ──
  kpiValidHours: r("有效速度观测", "Valid speed observations", "有効速度観測"),
  hoursUnit: r("小时", "h", "時間"),
  kpiEpisodes: r("高速持续区间（自定阈值）", "High-speed episodes (custom threshold)", "高速持続区間（独自しきい値）"),
  exportDaysCsv: r("导出日序列 CSV", "Export daily series CSV", "日次系列 CSV をエクスポート"),
  exportEpisodesCsv: r("导出高速区间 CSV", "Export high-speed episodes CSV", "高速区間 CSV をエクスポート"),
  chartDaySpeed: r("日平均太阳风速度", "Daily mean solar-wind speed", "日平均太陽風速度"),
  chartDaySpeedMax: r("日最大小时速度", "Daily max hourly speed", "日最大時間速度"),
  chartDayBz: r("日平均 Bz GSM", "Daily mean Bz GSM", "日平均 Bz GSM"),
  chartDayKpMax: r("日最大 Kp", "Daily max Kp", "日最大 Kp"),
  chartDayDstMin: r("日最小 Dst", "Daily min Dst", "日最小 Dst"),
  chartDayDensity: r("日平均质子密度", "Daily mean proton density", "日平均陽子密度"),
  episodesTitle: r(
    "高速太阳风持续区间 · 非官方事件目录（最多展示峰值前100条）",
    "High-speed solar-wind episodes · not an official event catalog (first 100 by peak shown)",
    "高速太陽風の持続区間 · 公式イベントカタログではありません（ピーク順に最大100件表示）",
  ),
  thStart: r("起始 UTC", "Start UTC", "開始 UTC"),
  thEndHour: r("末个有效小时 UTC", "Last valid hour UTC", "最終有効時刻 UTC"),
  thHours: r("小时数", "Hours", "時間数"),
  thPeak: r("峰值 km/s", "Peak km/s", "ピーク km/s"),

  // ── 太阳事件档案 ──
  eventsSummary: r(
    "{{year}} 年 {{kind}}：目录 {{total}} 条 · 当前筛选 {{n}} 条",
    "{{kind}} in {{year}}: {{total}} catalogued · {{n}} after filters",
    "{{year}} 年の {{kind}}：カタログ {{total}} 件 · 絞り込み後 {{n}} 件",
  ),
  exportEventsCsv: r("导出事件 CSV", "Export events CSV", "イベント CSV をエクスポート"),
  monthlyLabel: r("{{kind}}月记录数（点击筛选）", "Monthly {{kind}} counts (click to filter)", "{{kind}}の月別記録数（クリックで絞り込み）"),
  monthlyUnit: r("条", "records", "件"),
  thTimeId: r("时间 / ID（UTC）", "Time / ID (UTC)", "時刻 / ID（UTC）"),
  thClass: r("等级", "Class", "クラス"),
  thSpeed: r("速度 km/s", "Speed km/s", "速度 km/s"),
  thKp: r("Kp", "Kp", "Kp"),
  noEvents: r(
    "当前筛选无目录记录；不表示没有太阳活动。",
    "No catalog records under the current filters; this does not mean there was no solar activity.",
    "現在の絞り込み条件ではカタログ記録がありません。太陽活動がないことを意味するものではありません。",
  ),
  prevPage: r("上一页", "Previous", "前へ"),
  nextPage: r("下一页", "Next", "次へ"),

  // ── 事件详情 ──
  dtStartPeakEnd: r("目录起始 / 峰值 / 结束 UTC", "Catalog start / peak / end UTC", "カタログ開始 / ピーク / 終了 UTC"),
  dtInstruments: r("仪器", "Instruments", "観測機器"),
  dtSurfaceRegion: r("太阳表面位置 / 活动区", "Solar surface position / active region", "太陽表面位置 / 活動域"),
  dtCmeDirection: r("CME 方向（太阳坐标）与半角", "CME direction (solar coords) & half angle", "CME の方向（太陽座標）と半角"),
  dtLat: r("纬度", "lat", "緯度"),
  dtLon: r("经度", "lon", "経度"),
  dtHalfAngle: r("半角", "half angle", "半角"),
  dtMethod: r("方法", "method", "手法"),
  dtMostAccurate: r("最准确分析标记", "most-accurate-analysis flag", "最精度解析フラグ"),
  notProvided: r("未提供", "not provided", "提供なし"),
  yes: r("是", "Yes", "はい"),
  no: r("否", "No", "いいえ"),
  dtNote: r("来源分析说明", "Source analysis notes", "出典の解析注記"),
  dtLinked: r("目录关联事件（不自动认定因果）", "Catalog-linked events (causality not implied)", "カタログ関連イベント（因果は自動認定しません）"),
  nasaRecord: r("NASA 原始记录 ↗", "NASA original record ↗", "NASA の元記録 ↗"),
  locateSubsolarEvent: r(
    "查看该时刻太阳直射点（非爆发位置）",
    "Locate the subsolar point at that time (not the eruption position)",
    "その時刻の太陽直下点を表示（噴出位置ではありません）",
  ),
  viewInHelio: r(
    "在太阳系中查看（日球层空间天气）",
    "View in the Solar System (heliospheric space weather)",
    "太陽系で表示（太陽圏の宇宙天気）",
  ),

  // ── 太阳活动周期 ──
  fromYearLabel: r("起始年", "From year", "開始年"),
  toYearLabel: r("结束年", "To year", "終了年"),
  allHistory: r("全部历史", "All history", "全履歴"),
  exportCycleCsv: r("导出月序列 CSV", "Export monthly series CSV", "月次系列 CSV をエクスポート"),
  chartSsn: r("月黑子数", "Monthly sunspot number", "月別黒点数"),
  chartF107: r("月 F10.7 射电通量", "Monthly F10.7 radio flux", "月別 F10.7 電波フラックス"),

  // ── 日照与辐照 ──
  daylightNote: r(
    "点位 {{lat}}°, {{lon}}° · 日长为天文计算（太阳上缘/标准折射角近似），不等于气象实测日照时数；不含建筑与地形遮挡。",
    "Point {{lat}}°, {{lon}}° · day length is an astronomical calculation (upper-limb / standard-refraction approximation), not the meteorologically measured sunshine duration; building and terrain occlusion is not included.",
    "地点 {{lat}}°, {{lon}}° · 昼長は天文計算（太陽上縁・標準屈折近似）で、気象実測の日照時間とは異なります。建物や地形による遮蔽は含みません。",
  ),
  kpiSunElevation: r("当前太阳高度（历算）", "Current solar elevation (calculated)", "現在の太陽高度（暦算）"),
  kpiDaylightToday: r("今日天文日长", "Today's astronomical day length", "今日の天文昼長"),
  kpiSubsolar: r("当前太阳直射点", "Current subsolar point", "現在の太陽直下点"),
  chartDaylight: r("{{year}} 年天文日长", "Astronomical day length, {{year}}", "{{year}} 年の天文昼長"),
  daylightSource: r(
    "GGIP 现有太阳历算 · 标准折射近似，非实测",
    "GGIP existing solar calculation · standard-refraction approximation, not measured",
    "GGIP の既存太陽暦算 · 標準屈折近似、実測ではありません",
  ),
  exportDaylight: r("导出天文日长", "Export astronomical day length", "天文昼長をエクスポート"),
  chartIrradiance: r("地表水平面日总辐照（历史）", "Daily total irradiance on a horizontal surface (historical)", "地表水平面の日積算日射量（履歴）"),
  exportIrradiance: r("导出辐照 CSV", "Export irradiance CSV", "日射量 CSV をエクスポート"),

  // ── 页脚 / 外壳 ──
  footNote: r(
    "太阳风、CME、耀斑、地磁暴是不同物理量/事件；未对地球经纬度强行落点，也未根据事件同步发生自动推断因果。历史直射点定位不改变场景当前光照时间。可拖动窗口边缘扩大，图表复用气象/分析模块的交互框架，支持悬停、刷选、数据表和导出。",
    "Solar wind, CMEs, flares and geomagnetic storms are different physical quantities/events; no forced geo-positioning onto Earth coordinates, and no automatic causal inference from simultaneous occurrence. Historical subsolar locating does not change the scene's current lighting time. Drag the window edges to enlarge; charts reuse the weather/analysis interaction framework with hover, brush, data table and export.",
    "太陽風・CME・フレア・地磁気嵐は異なる物理量・事象です。地球の経緯度への強制的な割り当ては行わず、同時発生からの因果の自動推定も行いません。履歴の直下点移動はシーンの現在の光照時刻を変更しません。窓の縁をドラッグして拡大でき、グラフは気象・分析モジュールの操作枠組みを再利用し、ホバー・範囲選択・データ表・エクスポートに対応します。",
  ),
  panelTitle: r(
    "太阳与空间天气 · 观测 / 历史 / 日照分析",
    "Sun & space weather · Real-time / history / daylight analysis",
    "太陽と宇宙天気 · 観測 / 履歴 / 日照分析",
  ),
  panelAria: r("太阳与空间天气工作区", "Sun & space weather workspace", "太陽と宇宙天気のワークスペース"),
  hostLoading: r("正在加载太阳分析工作区…", "Loading the solar analysis workspace…", "太陽分析ワークスペースを読み込み中…"),
  hostErrorLabel: r("太阳与空间天气", "Sun & space weather", "太陽と宇宙天気"),

  // ── 事件类型枚举（DONKI kind id → 译名） ──
  kindCME: r("日冕物质抛射", "Coronal mass ejection (CME)", "コロナ質量放出（CME）"),
  kindFLR: r("太阳耀斑", "Solar flare", "太陽フレア"),
  kindHSS: r("高速太阳风流", "High-speed solar-wind stream", "高速太陽風ストリーム"),
  kindGST: r("地磁暴", "Geomagnetic storm", "地磁気嵐"),
  kindIPS: r("行星际激波", "Interplanetary shock", "惑星間衝撃波"),
  kindSEP: r("太阳高能粒子", "Solar energetic particles", "太陽高エネルギー粒子"),
};

/** 事件类型 id → 目录键（渲染期经 txKind 解析）。 */
export const SOLAR_KIND_ID: Record<string, string> = {
  CME: "kindCME", FLR: "kindFLR", HSS: "kindHSS", GST: "kindGST", IPS: "kindIPS", SEP: "kindSEP",
};
