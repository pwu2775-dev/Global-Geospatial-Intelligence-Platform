/**
 * 新闻面板 / 新闻图层的全部界面文案（Trio 三语）。
 * 渲染期一律 useCatalog(NEWS_PANEL_TEXT, "newsPanelUi")；模块顶层不做取词。
 * 后端只返回稳定 id（note_id / terms_note_id / tier / group），界面文案全部在这里查表。
 */

import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const NEWS_PANEL_TEXT = {
  title: r("新闻", "News", "ニュース"),
  tabAll: r("全部", "All", "すべて"),
  tabPolitics: r("政治", "Politics", "政治"),
  tabEconomy: r("经济", "Economy", "経済"),
  tabConflict: r("冲突", "Conflict", "紛争"),
  tabChinese: r("中文", "Chinese", "中文"),
  searchPlaceholder: r("搜索标题或摘要…", "Search titles or summaries…", "見出し・要約を検索…"),
  refresh: r("刷新", "Refresh", "更新"),
  loading: r("正在抓取新闻流…", "Fetching news streams…", "ニュースを取得中…"),
  failed: r("新闻流获取失败，请稍后重试。", "Failed to load the news feed. Try again later.", "ニュースの取得に失敗しました。後でお試しください。"),
  empty: r("时间窗内没有匹配的新闻。", "No matching news in this time window.", "この時間帯に一致するニュースはありません。"),
  totalLabel: r("共 {{n}} 条", "{{n}} items", "全 {{n}} 件"),
  hoursWindow: r("时间窗", "Time window", "時間帯"),
  hours6: r("6 小时", "6 h", "6 時間"),
  hours24: r("24 小时", "24 h", "24 時間"),
  hours72: r("3 天", "3 days", "3 日"),
  countryFilter: r("国家筛选", "Country filter", "国で絞り込み"),
  countryAll: r("全部国家", "All countries", "すべての国"),
  countryCount: r("{{n}} 条", "{{n}} items", "{{n}} 件"),
  clearCountry: r("清除国家筛选", "Clear country filter", "国の絞り込みを解除"),
  tierBadge: r("T{{n}}", "T{{n}}", "T{{n}}"),
  tierTitle1: r("可信等级 1：通讯社或官方机构", "Tier 1: wire service or official body", "信頼度レベル 1：通信社・公式機関"),
  tierTitle2: r("可信等级 2：主流媒体", "Tier 2: mainstream media", "信頼度レベル 2：主要メディア"),
  tierTitle3: r("可信等级 3：专业、地区媒体或智库", "Tier 3: specialist, regional media or think tank", "信頼度レベル 3：専門・地域メディア、シンクタンク"),
  tierTitle4: r("可信等级 4：聚合或博客", "Tier 4: aggregator or blog", "信頼度レベル 4：アグリゲーター・ブログ"),
  stateMedia: r("国家背景", "State-backed", "国営背景"),
  stateMediaTitle: r(
    "国家背景媒体：报道立场受政府影响，请对照多家来源核实。",
    "State-backed outlet: editorial line is influenced by its government; cross-check other sources.",
    "国営背景メディア：報道姿勢が政府の影響を受けるため、複数の情報源で確認してください。",
  ),
  clusterMore: r("另有 {{n}} 家报道", "{{n}} more outlets reporting", "他 {{n}} 社も報道"),
  readOriginal: r("阅读原文", "Read original", "原文を読む"),
  sourcesStatus: r("信源状态", "Source status", "ソース状態"),
  sourceOk: r("正常", "ok", "正常"),
  sourceEmpty: r("无更新", "no updates", "更新なし"),
  sourceFailed: r("失败", "failed", "失敗"),
  sourceThrottled: r("被限流", "throttled", "制限中"),
  stateNotFetched: r("尚未抓取", "not fetched yet", "未取得"),
  settingsTitle: r("信源设置", "Source settings", "ソース設定"),
  settingsOpen: r("信源设置", "Source settings", "ソース設定"),
  settingsClose: r("收起设置", "Hide settings", "設定を閉じる"),
  settingsHint: r(
    "按组启用或关闭新闻源；关闭的组不再请求。改动立即生效并保存在本机。",
    "Enable or disable news groups; disabled groups are not fetched. Changes apply immediately and are saved locally.",
    "ニュースソースのグループを有効 / 無効にします。無効のグループは取得しません。変更はすぐに反映され、この端末に保存されます。",
  ),
  groupGeneral: r("国际与各大区媒体", "International & regional media", "国際・地域メディア"),
  groupEconomy: r("经济金融", "Economy & finance", "経済・金融"),
  groupConflict: r("冲突与防务", "Conflict & defence", "紛争・防衛"),
  groupThinkTank: r("智库", "Think tanks", "シンクタンク"),
  groupOfficial: r("官方机构", "Official bodies", "公式機関"),
  groupChinese: r("中文媒体", "Chinese-language media", "中国語メディア"),
  groupJapanese: r("日文媒体", "Japanese-language media", "日本語メディア"),
  groupGoogleNews: r("Google News 搜索（路透/美联社等）", "Google News search (Reuters/AP/…)", "Google News 検索（ロイター / AP など）"),
  groupSources: r("{{n}} 个源", "{{n}} sources", "{{n}} ソース"),
  googleNewsNote: r(
    "Google News 搜索 RSS 条款偏个人非商用，且国内网络通常无法直连，默认关闭。",
    "Google News search RSS terms lean towards personal, non-commercial use, and it is usually unreachable from mainland networks — disabled by default.",
    "Google News 検索 RSS の規約は個人・非商用寄りで、中国本土のネットワークからは通常接続できません。既定で無効です。",
  ),
  termsRssPublic: r("出版方官方公开 RSS：仅引用标题与链接，点击跳转原文并标明出处。", "Publisher's official public RSS: only headlines and links are used; clicking opens the original article with attribution.", "発行元の公式公開 RSS：見出しとリンクのみを使用し、クリックで元記事へ（出典を表示）。"),
  termsRssCopyright: r("版权严格的官方 RSS：仅保存标题、链接与摘要，不缓存正文。", "Official RSS with strict copyright: only headline, link and a short summary are stored; full text is never cached.", "著作権が厳格な公式 RSS：見出し・リンク・短い要約のみ保存し、本文は保存しません。"),
  termsRssStateMedia: r("国家背景媒体：注意其报道立场与宣传口径。", "State-backed outlet: mind its editorial stance and propaganda line.", "国営背景メディア：報道姿勢と宣伝の文脈に注意。"),
  termsRssAggregator: r("聚合类源：版权归原作者与原出版方。", "Aggregator: copyright belongs to the original authors and publishers.", "アグリゲーター：著作権は元の著者・発行元に帰属。"),
  termsRssPersonal: r("条款偏个人非商用的搜索 RSS：默认关闭，启用前请自行确认条款。", "Search RSS with personal, non-commercial-leaning terms: off by default; review the terms before enabling.", "個人・非商用寄りの規約の検索 RSS：既定で無効。有効化前に規約を確認してください。"),
  verifiedAt: r("已实测验证 {{date}}", "Verified {{date}}", "{{date}} に検証済み"),
  justNow: r("刚刚", "just now", "たった今"),
  minutesAgo: r("{{n}} 分钟前", "{{n}} min ago", "{{n}} 分前"),
  hoursAgo: r("{{n}} 小时前", "{{n}} h ago", "{{n}} 時間前"),
  daysAgo: r("{{n}} 天前", "{{n}} d ago", "{{n}} 日前"),
  note: r(
    "新闻只引用标题与链接，版权归原出版方；聚类与国家落点是启发式辅助，不代表事实断言。",
    "Only headlines and links are quoted; copyright stays with the original publishers. Clustering and country tagging are heuristic aids, not factual claims.",
    "見出しとリンクのみを引用し、著作権は元の発行元に帰属します。クラスタリングや国の割り当てはヒューリスティックであり、事実の断定ではありません。",
  ),
  layerTitle: r("新闻（按国家聚合）", "News (by country)", "ニュース（国別）"),
  layerClickHint: r("点击国家点筛选该国新闻", "Click a country dot to filter its news", "国の点をクリックしてその国のニュースに絞り込み"),
  popupTitle: r("新闻（按国家聚合）", "News by country", "国別ニュース"),
  popupCount: r("条数", "Items", "件数"),
  popupBestTier: r("最高可信等级", "Best source tier", "最高信頼度"),
  popupSourceCount: r("报道来源数", "Outlets reporting", "報道機関数"),
  popupLatest: r("最新报道", "Latest item", "最新の報道"),
  popupFilter: r("查看该国新闻", "View this country's news", "この国のニュースを見る"),
  tierMaxLabel: r("最高等级", "Max tier", "最大レベル"),
};

export type NewsPanelTextId = keyof typeof NEWS_PANEL_TEXT;

/** 信源组 → 文案 id。 */
export const NEWS_GROUP_TEXT_ID: Record<string, string> = {
  general: "groupGeneral",
  economy: "groupEconomy",
  conflict: "groupConflict",
  think_tank: "groupThinkTank",
  official: "groupOfficial",
  chinese: "groupChinese",
  japanese: "groupJapanese",
  google_news: "groupGoogleNews",
};

/** 条款说明稳定 id → 文案 id（后端 /news/sources 只给 terms_note_id）。 */
export const NEWS_TERMS_TEXT_ID: Record<string, string> = {
  "rss-public": "termsRssPublic",
  "rss-copyright": "termsRssCopyright",
  "rss-state-media": "termsRssStateMedia",
  "rss-aggregator": "termsRssAggregator",
  "rss-personal": "termsRssPersonal",
};
