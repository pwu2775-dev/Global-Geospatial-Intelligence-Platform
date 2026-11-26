import type { Trio } from "../catalog";
import { LAUNCH_SITE_TEXT } from "./launchSites";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

/**
 * 航天面板「历史档案」分区（LaunchArchive.tsx）的目录文案。
 * 后端原始内容（任务名、provider、orbit 等）保留为数据；已知枚举
 * （发射结果 outcome、发射场 site 的英文名）→ 稳定 id/键的映射也在此导出。
 */

export const LAUNCH_ARCHIVE_TEXT: Record<string, Trio> = {
  // ── 顶部说明 ──
  introTitle: r("全球轨道发射历史档案", "Global orbital launch archive", "世界の軌道発射アーカイブ"),
  archiveCounts: r("{{rows}} 次 / {{sites}} 个发射场", "{{rows}} launches / {{sites}} sites", "{{rows}} 回 / {{sites}} 発射場"),
  introTail: r(
    "本地静态快照，无需联网拉取发射清单；可按发射场、年代、结果与任务关键词回溯。近 30 天的发射仍由「历史发射」页签的 LL2 实时链路提供。",
    "Local static snapshot — no network fetch of launch lists. Filter by site, decade, outcome and mission keyword. Launches within the last 30 days still come from the LL2 live feed of the Recent Launches tab.",
    "ローカル静的スナップショットで、発射リストを取得する通信は不要です。発射場・年代・結果・任務キーワードで遡れます。直近30日の発射は「発射履歴」タブの LL2 リアルタイム経路が提供します。",
  ),

  // ── 命中统计 ──
  kpiHitLaunches: r("命中发射", "Matching launches", "該当発射"),
  kpiSuccessRate: r("成功率", "Success rate", "成功率"),
  kpiYearSpan: r("年份跨度", "Year span", "年範囲"),
  kpiSitesInvolved: r("涉及发射场", "Sites involved", "関係発射場"),

  // ── 年代快捷 ──
  decadeAll: r("全部年代", "All decades", "全年代"),
  decade70s: r("70 年代", "1970s", "70年代"),
  decade80s: r("80 年代", "1980s", "80年代"),
  decade90s: r("90 年代", "1990s", "90年代"),
  decade00s: r("00 年代", "2000s", "00年代"),
  decade10s: r("10 年代", "2010s", "10年代"),
  decade20s: r("20 年代", "2020s", "20年代"),

  // ── 结果筛选 ──
  outcomeAll: r("全部结果", "All outcomes", "全結果"),
  outcomeSuccess: r("成功", "Success", "成功"),
  outcomeFailure: r("失败", "Failure", "失敗"),
  outcomePartial: r("部分失败", "Partial failure", "部分失敗"),

  // ── 排序 / 搜索 ──
  sortNewest: r("最新在前 ↓", "Newest first ↓", "新しい順 ↓"),
  sortOldest: r("最早在前 ↑", "Oldest first ↑", "古い順 ↑"),
  searchPlaceholder: r("任务 / 载荷 / 火箭 / 运营方 / COSPAR 编号…", "Mission / payload / rocket / operator / COSPAR ID…", "ミッション / ペイロード / ロケット / 運用者 / COSPAR 番号…"),

  // ── 发射场下拉 ──
  allSitesOption: r("全部发射场（{{n}}）", "All sites ({{n}})", "全発射場（{{n}}）"),
  siteOption: r("{{name}}（{{count}} 次）", "{{name}} ({{count}} launches)", "{{name}}（{{count}} 回）"),

  // ── 选中发射场摘要 ──
  siteSummary: r(
    "{{name}} · {{country}} · 累计 {{count}} 次（成功 {{success}} / 失败 {{failure}}），首次 {{first}}，最近 {{last}}",
    "{{name}} · {{country}} · {{count}} launches in total ({{success}} success / {{failure}} failure), first {{first}}, latest {{last}}",
    "{{name}} · {{country}} · 累計 {{count}} 回（成功 {{success}} / 失敗 {{failure}}）、初回 {{first}}、直近 {{last}}",
  ),

  // ── 状态 ──
  loading: r("检索中…", "Searching…", "検索中…"),
  errSitesIndex: r("发射场索引加载失败", "Failed to load the launch site index", "発射場インデックスの読み込みに失敗しました"),
  errArchive: r(
    "历史档案读取失败，请检查本地快照是否完整",
    "Failed to read the archive; check that the local snapshot is complete",
    "アーカイブの読み取りに失敗しました。ローカルスナップショットが完全か確認してください",
  ),

  // ── 记录列表 ──
  recordsTitle: r("发射记录", "Launch records", "発射記録"),
  emptyState: r(
    "没有匹配的发射记录。试试放宽年代或清空关键词。",
    "No matching launch records. Try widening the decade range or clearing the keyword.",
    "一致する発射記録がありません。年代を広げるか、キーワードを消してみてください。",
  ),
  missingMission: r("（任务名缺失）", "(mission name missing)", "（ミッション名なし）"),
  imageFallback: r("{{name}} · 暂无可用图片", "{{name}} · no image available", "{{name}} · 画像なし"),
  imageCredit: r("图片：Wikipedia / Wikimedia Commons「{{title}}」", "Image: Wikipedia / Wikimedia Commons \"{{title}}\"", "画像：Wikipedia / Wikimedia Commons「{{title}}」"),

  // ── 详情字段 ──
  launchTime: r("发射时间", "Launch time", "発射時刻"),
  result: r("结果", "Outcome", "結果"),
  rocket: r("运载火箭", "Launch vehicle", "ロケット"),
  operator: r("运营方", "Operator", "運用者"),
  operatorGov: r("政府", "government", "政府"),
  operatorComm: r("商业", "commercial", "民間"),
  missionType: r("任务类型", "Mission type", "ミッション種別"),
  orbit: r("目标轨道", "Target orbit", "目標軌道"),
  pad: r("工位", "Pad", "発射台"),
  siteName: r("发射场", "Launch site", "発射場"),
  payloads: r("编目载荷", "Catalogued payloads", "登録ペイロード"),

  // ── 操作按钮 ──
  locateSite: r("定位发射场", "Locate site on map", "発射場を地図で表示"),
  filterThisSite: r("只看本场发射", "Only this site", "この発射場のみ"),
  yearWiki: r("{{year}} 年维基航天纪事", "{{year}} in spaceflight (Wikipedia)", "{{year}} 年の宇宙開発（Wikipedia）"),
  missionWiki: r("任务维基", "Mission Wikipedia", "ミッション Wikipedia"),
  webcast: r("发射影像", "Launch video", "発射映像"),

  // ── 分页 ──
  prevPage: r("上一页", "Previous", "前へ"),
  nextPage: r("下一页", "Next", "次へ"),

  // ── 底部数据源说明 ──
  footerSource: r(
    "数据源：{{source}}（{{license}}），整合 Launch Library 2（The Space Devs）、CelesTrak SATCAT、Jonathan McDowell GCAT 与 Wikidata；图片来自 Wikipedia / Wikimedia Commons（{{images}} 次发射已预取主图，版权归原权利人）。快照截至 {{snapshot}}，历史数据低频更新（后端运行 {{updateCmd}}，新快照后重跑 {{mediaCmd}}）。",
    "Source: {{source}} ({{license}}); integrates Launch Library 2 (The Space Devs), CelesTrak SATCAT, Jonathan McDowell's GCAT and Wikidata. Images from Wikipedia / Wikimedia Commons (main images pre-fetched for {{images}} launches; copyright belongs to the original rights holders). Snapshot as of {{snapshot}}; historical data updates infrequently (run {{updateCmd}} on the backend, then {{mediaCmd}} after a new snapshot).",
    "データソース：{{source}}（{{license}}）。Launch Library 2（The Space Devs）、CelesTrak SATCAT、Jonathan McDowell GCAT、Wikidata を統合。画像は Wikipedia / Wikimedia Commons より（{{images}} 回の発射について主画像を事前取得、著作権は元の権利者に帰属）。スナップショット時点：{{snapshot}}。履歴データは低頻度で更新（バックエンドで {{updateCmd}} を実行し、新しいスナップショットの後に {{mediaCmd}} を再実行）。",
  ),
};

/** 已知发射结果枚举（后端 outcome 英文原值）→ 三语译名。未知值原样显示。 */
export const OUTCOME_TEXT: Record<string, Trio> = {
  success: r("成功", "Success", "成功"),
  failure: r("失败", "Failure", "失敗"),
  "partial failure": r("部分失败", "Partial failure", "部分失敗"),
};
export const OUTCOME_IDS = Object.keys(OUTCOME_TEXT);

/** 已知档案发射场（英文 site 名，与 LAUNCH_SITE_TEXT 的 en 名对齐）→ 三语译名。
 *  未知发射场：zh 用后端 name_zh（与 id 相同时回退 id），en/ja 用 id 原文。 */
const ARCHIVE_SITE_EXTRA: Record<string, Trio> = {
  "Kennedy Space Center": r("肯尼迪航天中心", "Kennedy Space Center", "ケネディ宇宙センター"),
  "Cape Canaveral Space Force Station": r("卡纳维拉尔角太空军基地", "Cape Canaveral Space Force Station", "ケープカナベラル宇宙軍基地"),
  "Vandenberg Space Force Base": r("范登堡太空军基地", "Vandenberg Space Force Base", "ヴァンデンバーグ宇宙軍基地"),
  "Rocket Lab Launch Complex 1, Mahia": r("玛希亚火箭实验室 LC-1", "Rocket Lab Launch Complex 1, Mahia", "Rocket Lab Launch Complex 1, Mahia"),
};
export const ARCHIVE_SITE_TEXT: Record<string, Trio> = {
  ...Object.fromEntries(Object.values(LAUNCH_SITE_TEXT).map((row) => [row.name.en, row.name])),
  ...ARCHIVE_SITE_EXTRA,
};
