import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

/**
 * 「气候 → 雷电」子页（LightningSection.tsx）三语目录。
 * 渲染期用 useCatalog(LIGHTNING_SECTION_UI, "lightningSection")，模块顶层不调用。
 *
 * 约定：
 * - 气象术语按标准译名：闪电/落雷 → lightning → 落雷；雷暴 → thunderstorm → 雷雨；
 *   云间闪/云地闪 → intra-cloud / cloud-to-ground → 雲内放電 / 対地放電；
 * - 后端返回的原始内容（statsError、status.error、regions[].name、attribution）
 *   保留为数据，原样显示，不做中文匹配；
 * - 数字与单位（次、分钟、小时、%、km）走 Intl，占位符由调用方格式化后传入。
 */

export const LIGHTNING_SECTION_UI: Record<string, Trio> = {
  // ── 页头与图层开关 ──
  title: r("全球实时闪电", "Global real-time lightning", "世界のリアルタイム落雷"),
  layerOn: r("地图图层：已开", "Map layer: on", "地図レイヤー：オン"),
  layerOff: r("在地图上显示", "Show on map", "地図に表示"),

  // ── 统计窗口 ──
  windowGroupAria: r("统计窗口", "Statistics window", "集計時間枠"),
  windowHours: r("{{n}} 小时", "{{n}} h", "{{n}} 時間"),
  windowMinutes: r("{{n}} 分钟", "{{n}} min", "{{n}} 分"),

  // ── 加载 / 错误 ──
  loading: r(
    "正在连接 Blitzortung 并接收闪电…（首次连接后几秒内出数）",
    "Connecting to Blitzortung and receiving strikes… (first numbers appear within seconds of the initial connection)",
    "Blitzortung に接続して落雷を受信中…（初回接続から数秒でデータが出ます）",
  ),

  // ── KPI ──
  kpiTotal: r("{{window}}内总数", "Total in {{window}}", "{{window}}以内の合計"),
  kpiLast1Min: r("近 1 分钟", "Last 1 min", "直近1分"),
  kpiLast5MinPerMin: r("近 5 分钟 次/分", "Last 5 min, per min", "直近5分 回/分"),
  kpiActiveCells: r("活跃雷暴格(1°)", "Active storm cells (1°)", "活動中の雷雨セル(1°)"),

  // ── 连接状态提示 ──
  connLost: r(
    "与 Blitzortung 的连接中断（{{error}}），正在重连；下列为已接收数据。",
    "Connection to Blitzortung lost ({{error}}); reconnecting. Everything below is data already received.",
    "Blitzortung との接続が切断されました（{{error}}）。再接続中です。以下は受信済みのデータです。",
  ),
  connPending: r(
    "后端正在建立 Blitzortung 连接…",
    "The backend is establishing the Blitzortung connection…",
    "バックエンドが Blitzortung 接続を確立しています…",
  ),
  partialWindow: r(
    "后端从约 {{min}} 分钟前才开始接收，所选 {{window}} 分钟窗口的统计不完整（没有历史库可回溯）。",
    "The backend only started receiving about {{min}} minutes ago, so the selected {{window}}-minute window is incomplete (no historical archive to backfill from).",
    "バックエンドの受信開始は約 {{min}} 分前のため、選択した {{window}} 分枠の集計は不完全です（遡れる履歴データはありません）。",
  ),

  // ── 分时频次 ──
  rateSection: r("分时频次（均值 {{avg}} 次/分）", "Rate over time (mean {{avg}} per min)", "時間別頻度（平均 {{avg}} 回/分）"),
  chartAria: r("闪电数分时柱状图", "Lightning count per time bin", "落雷数の時間別棒グラフ"),
  chartPerBin: r("（每 {{bin}} 分钟）", " (per {{bin}} min)", "（{{bin}} 分ごと）"),
  chartHover: r("{{time}}{{per}} · {{n}} 次", "{{time}}{{per}} · {{n}} strikes", "{{time}}{{per}} · {{n}} 回"),
  peakNote: r(
    "峰值 {{n}} 次/{{bin}} 分钟，出现在 {{time}} 起",
    "Peak {{n}} strikes per {{bin}} min, starting {{time}}",
    "ピーク {{n}} 回/{{bin}} 分、{{time}} から",
  ),

  // ── 视野内计数 ──
  inViewLabel: r("当前地图视野内近 10 分钟：", "In the current map view, last 10 min: ", "現在の地図表示範囲内・直近10分："),
  inViewUnit: r("{{n}} 次", "{{n}} strikes", "{{n}} 回"),
  inViewNote: r(
    "（按本页已加载点位统计，移动地图后更新）",
    " (counted from points already loaded on this page; updates when the map moves)",
    "（このページで読み込み済みの点で集計。地図を動かすと更新されます）",
  ),

  // ── 热点格 ──
  hotCellsSection: r("热点区域（1° 格，点击飞过去）", "Hotspots (1° cells, click to fly there)", "ホットスポット（1° 格子、クリックで移動）"),
  noStrikes: r("窗口内暂无闪电", "No lightning in this window", "この枠内に落雷はありません"),
  recentTitle: r("近 10 分钟仍有闪电 = 仍活跃", "Still striking in the last 10 min = still active", "直近10分にも落雷 = 活動中"),
  recentGone: r("已息", "Ended", "終息"),

  // ── 分区占比 ──
  regionsSection: r(
    "分区占比（粗略矩形分区，非国界）",
    "Share by region (rough rectangular zones, not national borders)",
    "地域別シェア（粗い矩形区分、国境ではありません）",
  ),

  // ── 年龄配色图例 ──
  ageSection: r("颜色（距今）", "Colour by age", "色分け（現在からの経過）"),
  age1: r("1 分钟内", "<1 min", "1 分以内"),
  age2: r("1–5 分钟", "1–5 min", "1〜5 分"),
  age3: r("5–15 分钟", "5–15 min", "5〜15 分"),
  age4: r("15–30 分钟", "15–30 min", "15〜30 分"),
  age5: r("30–60 分钟", "30–60 min", "30〜60 分"),
  age6: r("60 分钟以上", ">60 min", "60 分以上"),

  // ── 定位质量与数据口径 ──
  qualityLine: r("定位质量：{{text}}。", "Fix quality: {{text}}.", "測位品質：{{text}}。"),
  qualityStations: r("中位 {{n}} 站参与定位", "{{n}} stations median per fix", "中央値 {{n}} 局が測位に参加"),
  qualityKm: r("，时间偏差折合约 {{km}} km", ", timing spread ≈ {{km}} km", "、時刻偏差は約 {{km}} km 相当"),
  qualityNone: r("—", "—", "—"),
  dataSource: r("数据：{{attr}}。", "Data: {{attr}}.", "データ：{{attr}}。"),
  coverageNote: r(
    "志愿者探测网覆盖不均（欧洲、北美、澳洲稠密；海洋、非洲、南亚偏稀），",
    "Volunteer detector coverage is uneven (dense in Europe, North America and Australia; sparse over the oceans, Africa and South Asia); ",
    "ボランティア観測網の分布は不均一です（ヨーロッパ・北米・オーストラリアは稠密、海洋・アフリカ・南アジアは希薄）。",
  ),
  countCaveat: r(
    "计数是相对活跃度，不是绝对闪电数",
    "counts reflect relative activity, not absolute strike totals",
    "集計値は相対的な活動度であり、絶対的な落雷数ではありません",
  ),
  caveatRest: r(
    "；不区分云间闪与云地闪；统计只覆盖后端开始接收之后。",
    "; intra-cloud and cloud-to-ground strikes are not separated; statistics only cover the period since the backend started receiving.",
    "。雲内放電と対地放電は区別していません。集計はバックエンドの受信開始以降のみが対象です。",
  ),
};
