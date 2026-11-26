/**
 * 「生物」面板（GBIF 分类联想 / 详情 / 子树下钻）三语目录。
 * zh-CN 为基准；组件内用 useCatalog(TABLE, "biologyPanel") 渲染期取文案。
 * 后端原始内容（学名、俗名、许可、attribution 等）是数据，不走本表。
 */

import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

/** 界面静态文案。 */
export const BIOLOGY_PANEL_TEXT: Record<string, Trio> = {
  // 页头
  headerBiodiversityGbif: r("生物多样性（GBIF）", "Biodiversity (GBIF)", "生物多様性（GBIF）"),
  headerDisclaimer: r(
    "开放观测/分类聚合库，分类来自 GBIF backbone，非权威名录；不代表某物种完整分布，也不代表「某地没有该物种」；俗名来自多方来源，可能不权威。",
    "Aggregated open observations/taxonomy from the GBIF backbone, not an authoritative checklist; it does not represent a species' full range, nor prove \"the species is absent\"; vernacular names come from multiple sources and may be unreliable.",
    "オープンな観測・分類の集約データベースで、分類は GBIF backbone 由来の非権威なリストです。種の完全な分布を表さず、「その地域に種がいない」証拠にもなりません。俗名は複数の情報源に由来し、権威性が保証されません。",
  ),
  // 分类联想
  sectionSuggest: r("分类联想", "Taxon suggest", "分類連想"),
  inputAriaSpeciesKeyword: r("物种关键词", "Species keyword", "種のキーワード"),
  inputPlaceholderSpecies: r("学名/俗名，如 Panthera tigris", "Scientific/vernacular name, e.g. Panthera tigris", "学名・俗名（例：Panthera tigris）"),
  btnSuggest: r("联想", "Suggest", "連想"),
  btnSuggesting: r("联想中…", "Suggesting…", "連想中…"),
  errEnterKeyword: r("请输入关键词", "Please enter a keyword", "キーワードを入力してください"),
  errSuggestUnavailable: r("GBIF 分类联想不可用", "GBIF taxon suggest unavailable", "GBIF 分類連想を利用できません"),
  fallbackNotice: r(
    "学名联想无命中：以下候选来自 GBIF 俗名/全文检索回退（前缀匹配，顺序不代表常用度）。",
    "No scientific-name matches: the candidates below come from the GBIF vernacular/full-text fallback (prefix match; order does not reflect commonness).",
    "学名の連想で該当なし：以下の候補は GBIF の俗名・全文検索フォールバックによるものです（前方一致、順序は使用頻度を表しません）。",
  ),
  noMatch: r("未匹配到分类", "No taxon matched", "分類が該当なし"),
  noKeyCandidates: r("返回的候选分类缺少 key，无法展开详情", "Returned candidates lack a GBIF key; details cannot be opened", "返された候補分類にキーがなく、詳細を開けません"),
  candidatesCount: r("候选分类（{{n}}）", "Candidate taxa ({{n}})", "候補分類（{{n}}）"),
  skippedCandidates: r("{{n}} 条候选缺少分类 key，无法展开", "{{n}} candidates lack a taxon key and cannot be expanded", "{{n}} 件の候補に分類キーがなく展開できません"),
  // 快捷入口
  presetsTitle: r("热门分类快捷入口", "Popular taxa shortcuts", "人気分類のショートカット"),
  presetsHint: r(
    "点击直接打开分类详情：IUCN 徽章 / 物种图片 / 分布统计都在详情卡内。",
    "Click to open the taxon details directly: IUCN badge / species images / range statistics are all in the detail card.",
    "クリックで分類詳細を直接開けます：IUCN バッジ・種の画像・分布統計はすべて詳細カード内にあります。",
  ),
  presetTitleTpl: r("GBIF usage key {{key}}（{{scientific}}）", "GBIF usage key {{key}} ({{scientific}})", "GBIF usage key {{key}}（{{scientific}}）"),
  // 详情骨架
  sectionDetail: r("分类详情", "Taxon details", "分類詳細"),
  backToParent: r("← 返回上级", "← Back to parent", "← 上位へ戻る"),
  detailLoading: r("正在加载分类详情…", "Loading taxon details…", "分類詳細を読み込み中…"),
  errDetailUnavailable: r("GBIF 分类详情不可用", "GBIF taxon details unavailable", "GBIF 分類詳細を利用できません"),
  closeDetailAria: r("关闭分类详情", "Close taxon details", "分類詳細を閉じる"),
  canonicalLine: r("规范名 {{name}} · 阶元 {{rank}} · 状态 {{status}}", "Canonical name {{name}} · Rank {{rank}} · Status {{status}}", "正基準名 {{name}} · 階級 {{rank}} · 状態 {{status}}"),
  iucnBadgeTitle: r("IUCN 红色名录受威胁等级（经 GBIF 中转官方红名录）", "IUCN Red List threat category (official Red List via GBIF)", "IUCN レッドリストの脅威度カテゴリ（GBIF 経由の公式レッドリスト）"),
  iucnNotListed: r("IUCN 评级：未收录（多数类群未被评估，缺失≠无危）", "IUCN status: not listed (most taxa are unevaluated; missing ≠ least concern)", "IUCN 評価：未収録（多くの分類群は未評価。欠落≠低懸念）"),
  authorLine: r("作者：{{v}}", "Authorship: {{v}}", "記載者：{{v}}"),
  publishedLine: r("发表：{{v}}", "Published in: {{v}}", "発表：{{v}}"),
  descendantsLine: r("下级分类数：{{v}}", "Descendant taxa: {{v}}", "下位分類数：{{v}}"),
  nameTypeLine: r("名称类型：{{v}}", "Name type: {{v}}", "名前タイプ：{{v}}"),
  backboneHigher: r("backbone 上级分类：{{v}}", "Backbone higher classification: {{v}}", "backbone の上位分類：{{v}}"),
  // 俗名
  vernacularTitle: r("俗名（来自多方来源，可能不权威）", "Vernacular names (multiple sources; may be unreliable)", "俗名（複数の情報源由来、権威性が保証されません）"),
  preferredTag: r(" · 首选", " · preferred", " ・優先"),
  moreVernaculars: r("还有 {{n}} 条", "{{n}} more", "他 {{n}} 件"),
  noVernaculars: r("未获取到俗名记录", "No vernacular-name records", "俗名の記録がありません"),
  // 物种图片
  mediaTitle: r("物种图片（版权与许可出自各发布方）", "Species images (copyright and licensing per publisher)", "種の画像（著作権・ライセンスは各提供者に帰属）"),
  mediaLoading: r("正在加载物种图片…", "Loading species images…", "種の画像を読み込み中…"),
  errRedlistUnavailable: r("GBIF 红色名录等级不可用", "GBIF Red List category unavailable", "GBIF レッドリストカテゴリを利用できません"),
  errMediaUnavailable: r("GBIF 物种图片不可用", "GBIF species media unavailable", "GBIF 種の画像を利用できません"),
  imageAlt: r("物种图片", "Species image", "種の画像"),
  imageBroken: r("图片加载失败", "Image failed to load", "画像の読み込みに失敗しました"),
  licenseLine: r("许可：{{v}}", "License: {{v}}", "ライセンス：{{v}}"),
  licenseMissing: r("许可：发布方未标注", "License: not stated by the publisher", "ライセンス：提供者の記載なし"),
  sourcePage: r("来源页", "Source page", "出典ページ"),
  moreMedia: r("还有 {{n}} 张图片未展示", "{{n}} more images not shown", "他 {{n}} 枚の画像は未表示"),
  noMedia: r("上游确认该分类暂无图片记录", "Upstream confirms no image records for this taxon", "上流よりこの分類の画像記録はありません"),
  // 出现记录
  btnQueryOccurrences: r("查询出现记录", "Query occurrences", "出現記録を照会"),
  btnQuerying: r("查询中…", "Querying…", "照会中…"),
  occHint: r(
    "该分类下的 GBIF 观测聚合记录（前 {{n}} 条）。记录多寡反映采样强度，不代表该物种的完整分布或「某地没有该物种」；完整筛选见分析面板 / 生物多样性观测。",
    "Aggregated GBIF observations for this taxon (first {{n}}). Record counts reflect sampling effort, not the species' full range, nor \"the species is absent\"; full filtering is in Analysis / Biodiversity observations.",
    "この分類の GBIF 観測集約記録（先頭 {{n}} 件）。記録数はサンプリング強度を反映し、種の完全な分布や「その地域に種がいない」ことを表しません。詳細な絞り込みは分析パネルの生物多様性観測をご利用ください。",
  ),
  errOccUnavailable: r("GBIF 出现记录不可用", "GBIF occurrences unavailable", "GBIF 出現記録を利用できません"),
  matchedCount: r("匹配记录：{{v}}", "Matching records: {{v}}", "一致記録：{{v}}"),
  countInexact: r("未精确计数（GBIF）", "not precisely counted (GBIF)", "正確な計数なし（GBIF）"),
  endOfRecords: r("已到末页", "end of records", "最終ページ"),
  noOccurrences: r("上游确认该查询下暂无观测记录", "Upstream confirms no observation records for this query", "上流よりこの照合の観測記録はありません"),
  noCoords: r("无坐标", "no coordinates", "座標なし"),
  locateTitle: r("点击在地图定位该记录", "Click to locate this record on the map", "クリックで地図上にこの記録を表示"),
  occTruncated: r("仅显示前 {{n}} 条，完整列表与筛选见分析面板 / 生物多样性观测", "Showing first {{n}} only; full list and filtering in Analysis / Biodiversity observations", "先頭 {{n}} 件のみ表示。完全なリストと絞り込みは分析パネルの生物多様性観測をご利用ください"),
  // 分布统计（分面）
  facetTitle: r("分布统计（出现记录分面）", "Range statistics (occurrence facets)", "分布統計（出現記録ファセット）"),
  facetCountry: r("国家 Top10", "Country Top 10", "国 Top10"),
  facetYear: r("按年份", "By year", "年別"),
  facetMonth: r("按月份", "By month", "月別"),
  errFacetUnavailable: r("GBIF 分面统计不可用", "GBIF facet statistics unavailable", "GBIF ファセット統計を利用できません"),
  noFacets: r("上游确认该维度下暂无记录分面", "Upstream confirms no record facets for this dimension", "上流よりこの軸の記録ファセットはありません"),
  facetUnknown: r("未知", "unknown", "不明"),
  facetSampleInexact: r("分母样本未精确计数（GBIF）", "Denominator sample not precisely counted (GBIF)", "分母サンプルは正確な計数なし（GBIF）"),
  facetSampleCount: r("{{n}} 条记录参与统计", "{{n}} records in the sample", "{{n}} 件の記録が統計対象"),
  facetNote: r(
    "分面反映采样强度（哪国记录多、哪月观测密受数据覆盖与调查习惯影响），不代表物种个体数量或真实分布。",
    "Facets reflect sampling effort (which countries/months dominate depends on data coverage and survey habits), not individual counts or true distribution.",
    "ファセットはサンプリング強度を反映します（国・月の偏りはデータカバレッジと調査慣行の影響を受けます）。個体数や実際の分布を表しません。",
  ),
  // 下级分类
  btnChildren: r("查看下级分类", "View subordinate taxa", "下位分類を表示"),
  btnChildrenLoading: r("加载中…", "Loading…", "読み込み中…"),
  errChildrenUnavailable: r("GBIF 分类子树不可用", "GBIF subtree unavailable", "GBIF 分類サブツリーを利用できません"),
  childrenCount: r("下级分类（{{n}}）", "Subordinate taxa ({{n}})", "下位分類（{{n}}）"),
  skippedChildren: r("{{n}} 条下级分类缺少 key，无法下钻", "{{n}} subordinate taxa lack a key and cannot be drilled into", "{{n}} 件の下位分類にキーがなくドリルダウンできません"),
  noChildren: r("未获取到下级分类", "No subordinate taxa retrieved", "下位分類がありません"),
  noChildrenSkipped: r("（{{n}} 条缺少 key）", "({{n}} lack a key)", "（{{n}} 件はキーなし）"),
};

/** 分类链七级 id → 译名（界门纲目科属种）。 */
export const BIOLOGY_CHAIN_TEXT: Record<string, Trio> = {
  kingdom: r("界", "Kingdom", "界"),
  phylum: r("门", "Phylum", "門"),
  class: r("纲", "Class", "綱"),
  order: r("目", "Order", "目"),
  family: r("科", "Family", "科"),
  genus: r("属", "Genus", "属"),
  species: r("种", "Species", "種"),
};

/** IUCN 受威胁等级 id → 译名（经 GBIF 中转的官方红名录分类）。 */
export const BIOLOGY_IUCN_TEXT: Record<string, Trio> = {
  LEAST_CONCERN: r("无危（LC）", "Least Concern (LC)", "低懸念（LC）"),
  NEAR_THREATENED: r("近危（NT）", "Near Threatened (NT)", "準絶滅危惧（NT）"),
  VULNERABLE: r("易危（VU）", "Vulnerable (VU)", "危急（VU）"),
  ENDANGERED: r("濒危（EN）", "Endangered (EN)", "絶滅危惧（EN）"),
  CRITICALLY_ENDANGERED: r("极危（CR）", "Critically Endangered (CR)", "近絶滅（CR）"),
  EXTINCT_IN_THE_WILD: r("野外灭绝（EW）", "Extinct in the Wild (EW)", "野生絶滅（EW）"),
  EXTINCT: r("已灭绝（EX）", "Extinct (EX)", "絶滅（EX）"),
  DATA_DEFICIENT: r("数据不足（DD）", "Data Deficient (DD)", "データ不足（DD）"),
  NOT_EVALUATED: r("未评估（NE）", "Not Evaluated (NE)", "未評価（NE）"),
};

/** IUCN 徽章颜色（语言无关，与译名表同 id）。 */
export const BIOLOGY_IUCN_COLOR: Record<string, string> = {
  LEAST_CONCERN: "var(--live)",
  NEAR_THREATENED: "var(--live)",
  VULNERABLE: "var(--amber)",
  ENDANGERED: "var(--amber)",
  CRITICALLY_ENDANGERED: "var(--critical)",
  EXTINCT_IN_THE_WILD: "var(--critical)",
  EXTINCT: "var(--critical)",
  DATA_DEFICIENT: "var(--text-3)",
  NOT_EVALUATED: "var(--text-3)",
};

/** 月份分面 1..12 → 月名。 */
export const BIOLOGY_MONTH_TEXT: Record<string, Trio> = {
  "1": r("1月", "Jan", "1月"),
  "2": r("2月", "Feb", "2月"),
  "3": r("3月", "Mar", "3月"),
  "4": r("4月", "Apr", "4月"),
  "5": r("5月", "May", "5月"),
  "6": r("6月", "Jun", "6月"),
  "7": r("7月", "Jul", "7月"),
  "8": r("8月", "Aug", "8月"),
  "9": r("9月", "Sep", "9月"),
  "10": r("10月", "Oct", "10月"),
  "11": r("11月", "Nov", "11月"),
  "12": r("12月", "Dec", "12月"),
};

/** 「生物」子页签容器（BioTabs）文案。 */
export const BIOLOGY_TABS_TEXT: Record<string, Trio> = {
  tablistAria: r("生物数据源", "Biology data sources", "生物データソース"),
  tabOverview: r("概览", "Overview", "概要"),
  tabGbif: r("分类 · GBIF", "Taxonomy · GBIF", "分類 · GBIF"),
  tabObis: r("海洋 · OBIS", "Marine · OBIS", "海洋 · OBIS"),
  tabInat: r("公民科学 · iNat", "Citizen science · iNat", "市民科学 · iNat"),
};

/** 热门分类预置（bioStore BIO_TAXON_PRESETS 按 GBIF usage key）→ 译名。学名保留拉丁名。 */
export const BIOLOGY_PRESET_TEXT: Record<string, Trio> = {
  "5219416": r("虎", "Tiger", "トラ"),
  "2433399": r("大熊猫", "Giant panda", "ジャイアントパンダ"),
  "2440735": r("蓝鲸", "Blue whale", "シロナガスクジラ"),
  "2420694": r("大白鲨", "Great white shark", "ホオジロザメ"),
  "2373932": r("金枪鱼属", "Tuna (genus Thunnus)", "マグロ属"),
  "2442225": r("绿海龟", "Green sea turtle", "アオウミガメ"),
};
