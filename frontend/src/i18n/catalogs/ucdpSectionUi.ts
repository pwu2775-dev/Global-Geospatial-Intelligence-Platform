import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const UCDP_SECTION_TEXT: Record<string, Trio> = {
  armedConflictEvents: r("武装冲突事件（UCDP）", "Armed Conflict Events (UCDP)", "武装冲突事件（UCDP）"),
  typeV1: r("类型 {{v1}}", "Type {{v1}}", "タイプ {{v1}}"),
  eventBullet: r("事件 ·", "Event ·", "イベント ·"),
  deaths: r("死亡", "Deaths", "死亡"),
  searchEventsDescending: r("检索事件（按 best 死亡降序）", "Search Events (by best Deaths descending)", "検索イベント（最良の死亡数で降順）"),
  ucdpCountry: r("UCDP 国家", "UCDP Country", "UCDP 国"),
  ucdpYear: r("UCDP 年份", "UCDP Year", "UCDP 年"),
  yearExample: r("年份，如 2023", "Year, e.g. 2023", "年（例：2023）"),
  ucdpConflictType: r("UCDP 冲突类型", "UCDP Conflict Type", "UCDP 矛盾タイプ"),
  searching: r("检索中…", "Searching…", "検索中…"),
  message: r("命中", "ヒット", "ヒット"),
  entries: r("条", "Entries", "件"),
  showingFirstV1: r("，已展示前 {{v1}} 条", "Showing first {{v1}}", "最初の {{v1}} を表示"),
  eventDetails: r("{{v1}} · {{v2}} · {{v3}} 死亡 · {{v4}}", "{{v1}} · {{v2}} · {{v3}} Deaths · {{v4}}", "{{v1}} · {{v2}} · {{v3}} 死亡 · {{v4}}"),
  noCoordinates: r("无坐标", "No coordinates", "座標なし"),
  conflictLabel: r("冲突：", "Conflict:", "衝突:"),
  deathsEstimateBest: r("死亡估计：best", "Deaths Estimate: best", "死亡推定：最良"),
  coordinatePrecision: r("坐标精度", "Coordinate Precision", "座標精度"),
  coordinatePrecisionExplanation: r("（1 最精确，数字越大越粗）", "(1 most precise, higher numbers are less precise)", "（1 最も正確、数字が大きいほど正確性が低くなる）"),
  noEventsFound: r("该条件下没有收录事件（是「确实没有」，与上游失败不同）。", "No events found under this condition (this is “no events”, not an upstream failure).", "この条件下ではイベントが見つかりません（これは「イベントなし」であり、アップストリームの失敗とは異なります）。"),
  loading: r("加载中…", "Loading…", "読み込み中…"),
  showMore: r("显示更多", "Show More", "もっと表示"),
  ucdpGedVersion: r("UCDP GED v24.1（乌普萨拉冲突数据计划）· 免费开放，引用 UCDP/UPPDP", "UCDP GED v24.1 (Uppsala Conflict Data Program) · Free and open, cite UCDP/UPPDP", "UCDP GED v24.1（ウプサラ・コンフリクト・データ・プログラム）・無料でオープン、UCDP/UPPDP を引用"),
};
