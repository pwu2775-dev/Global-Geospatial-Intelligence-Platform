/**
 * 航天发射「统计与分析」工作台（LaunchAnalyticsWorkspace.tsx + utils/launchStats.ts）
 * 的三语目录。Trio：r(zh-CN, en, ja)；渲染期用 useCatalog(LAUNCH_ANALYTICS_TEXT, "launchAnalytics")。
 *
 * 约定：
 * - 后端返回的原始字符串（来源名、attribution、license、任务名等）保留为数据；
 * - 已知枚举（任务类型 / 目标轨道 / 发射场所在国 / 运营方所属国 / 结果 / 专题）
 *   以「后端中文值 → 三语译名」映射表呈现（与 nuclearPanelUi 的 id→译名模式一致，
 *   只是后端此处的枚举值本身是中文），未知值原样保留；
 * - 航天术语采用通行译名；发射场、航天器、机构名拿不准时保留英文。
 */

import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

// ── 界面固定文案 ────────────────────────────────────────────────────────────

export const LAUNCH_ANALYTICS_TEXT: Record<string, Trio> = {
  panelTitle: r("航天发射统计与分析 · 1957 至今", "Space Launch Statistics & Analytics · 1957–Present", "宇宙発射統計・分析 · 1957年から現在まで"),
  panelAria: r("航天发射统计与分析工作区", "Space launch statistics & analytics workspace", "宇宙発射統計・分析ワークスペース"),

  // 页签（launchAnalyticsStore 的 ANALYTICS_TABS id）
  tabOverview: r("总览趋势", "Overview Trends", "全体トレンド"),
  tabNations: r("国家与组织", "Countries & Organizations", "国と組織"),
  tabTypes: r("任务与轨道", "Missions & Orbits", "任務と軌道"),
  tabSuccess: r("成功率", "Success Rate", "成功率"),
  tabTopics: r("载人·深空", "Crewed · Deep Space", "有人・深宇宙"),

  // 工具条
  dimLabel: r("口径", "Basis", "集計単位"),
  dimAria: r("统计口径", "Statistics basis", "統計の集計単位"),
  dimNation: r("运营方所属国/集团", "Operator country/group", "運用主体の所属国/グループ"),
  dimSiteCountry: r("发射场所在国", "Launch-site country", "発射場のある国"),
  dimProvider: r("运营机构", "Operator organization", "運用機関"),
  typesDimLabel: r("维度", "Dimension", "次元"),
  typesDimAria: r("任务维度", "Mission dimension", "任務の次元"),
  dimMission: r("任务类型", "Mission type", "任務タイプ"),
  dimOrbit: r("目标轨道", "Target orbit", "目標軌道"),
  decadeLabel: r("年代", "Decade", "年代"),
  decadeAria: r("年代范围", "Decade range", "年代範囲"),
  indexBtn: r("共同基期 = 100", "Common base = 100", "共通基準年 = 100"),
  indexTitle: r(
    "把各序列按首个共同非零年份归一为 100，便于比较量级不同的对象",
    "Normalize every series to 100 at the first common non-zero year, making objects of different magnitudes comparable",
    "各系列を最初の共通の非ゼロ年で 100 に正規化し、規模の異なる対象を比較しやすくします",
  ),
  smoothOn: r("平滑曲线", "Smoothed curve", "平滑曲線"),
  smoothOff: r("原始折线", "Raw lines", "元データの折れ線"),
  smoothTitle: r(
    "在原始折线与平滑曲线（Catmull-Rom，仍经过每个数据点）之间切换",
    "Switch between raw lines and a smoothed curve (Catmull-Rom, still passing through every data point)",
    "元データの折れ線と平滑曲線（Catmull-Rom、各データ点は通過）を切り替えます",
  ),
  megaBtn: r("剔除巨型星座（星链等）", "Exclude mega-constellations (Starlink etc.)", "メガコンステレーションを除外（Starlink 等）"),
  megaTitle: r(
    "星链等巨型星座近年约占总发射 1/3，剔除后可观察其余活动的真实趋势；两种口径分别缓存，切换即时",
    "Mega-constellations such as Starlink account for roughly a third of launches in recent years; excluding them reveals the true trend of other activity. Both bases are cached separately, so switching is instant",
    "Starlink などのメガコンステレーションは近年の発射の約 1/3 を占めるため、除外すると残りの活動の実傾向が見えます。両方の集計は別々にキャッシュされ、切り替えは即時です",
  ),
  exportCsvBtn: r("导出当前曲线 CSV", "Export current curves as CSV", "現在の曲線を CSV で書き出す"),
  sourcesHeadline: r("已接入数据源", "Connected data sources", "接続済みデータソース"),
  compareHeadline: r("叠加对比（最多 5 条）", "Overlay comparison (up to 5)", "重ね合わせ比較（最大 5 本）"),
  compareAria: r("叠加对比对象", "Series to overlay", "重ね合わせ対象"),
  checkMark: r(" ✓", " ✓", " ✓"),
  plusMark: r(" ＋", " ＋", " ＋"),
  dash: r("—", "—", "—"),

  // 空态 / 加载 / 错误
  loadingMsg: r("正在聚合历史发射统计…", "Aggregating historical launch statistics…", "過去の発射統計を集計中…"),
  errorMsg: r(
    "统计聚合或发射场索引加载失败，请确认历史发射档案快照可用",
    "Failed to load launch statistics or the launch-site index; please make sure the historical launch archive snapshot is available",
    "統計集計または発射場インデックスの読み込みに失敗しました。過去発射アーカイブのスナップショットが利用可能か確認してください",
  ),
  ll2Label: r("近 30 天发射（LL2 实时）", "Launches in the last 30 days (LL2 realtime)", "直近 30 日の発射（LL2 リアルタイム）"),
  ll2Error: r(
    "LL2 免费层限流或暂不可达，本次未接入该源；曲线仍使用本地档案快照",
    "LL2 free tier is rate-limited or temporarily unreachable; this source was not connected and the curves still use the local archive snapshot",
    "LL2 の無料枠がレート制限中か一時的に到達不能のため、今回このソースは接続していません。曲線は引き続きローカルアーカイブのスナップショットを使用します",
  ),
  selectPrompt: r("请在上方选择要叠加的对比对象。", "Select series above to overlay for comparison.", "上で重ね合わせる系列を選択してください。"),

  // KPI
  kpiTotalLabel: r("档案发射总数", "Archive launch total", "アーカイブ発射総数"),
  kpiTotalSub: r("1957–{{max}}", "1957–{{max}}", "1957–{{max}}"),
  kpiRateLabel: r("整体成功率", "Overall success rate", "全体成功率"),
  kpiRateSub: r("成功 / 全部发射", "Success / all launches", "成功 / 全発射"),
  kpiYearsLabel: r("覆盖年份", "Years covered", "対象年"),
  kpiSitesLabel: r("发射场 / 国家口径", "Sites / country basis", "発射場 / 国別集計"),
  kpiSitesSub: r("发射场数 / 归类国家数", "Sites / classified countries", "発射場数 / 分類国数"),

  // 快照信息行
  snapshotWord: r("快照", "Snapshot", "スナップショット"),
  localCopy: r("本地数据页副本", "local data-page copy", "ローカルデータページのコピー"),
  repoSnapshot: r("仓库内置快照", "in-repo snapshot", "リポジトリ内蔵スナップショット"),
  excludedMega: r("已剔除巨型星座 {{mega}} 次（含 {{rows}} 次）", "mega-constellations excluded ({{mega}} launches; {{rows}} included)", "メガコンステレーションを除外済み（{{mega}} 回、うち {{rows}} 回）"),
  includedMega: r("含巨型星座 {{mega}} 次", "including {{mega}} mega-constellation launches", "メガコンステレーション {{mega}} 回を含む"),

  // 单位不一致警告
  unitMismatch: r("单位不一致、未加入曲线：{{labels}}。", "Unit mismatch, not added to the chart: {{labels}}.", "単位が一致しないため曲線に追加していません：{{labels}}。"),
  unitMismatchHint: r("本图单位为 {{unit}}；成功率请切到「成功率」专题查看。", "This chart is in {{unit}}; switch to the “Success Rate” tab for success rates.", "この図の単位は {{unit}} です。成功率は「成功率」タブで確認できます。"),

  // 图表脚注 / 通用
  basePeriod: r("共同基期 {{period}}=100", "common base {{period}}=100", "共通基準 {{period}}=100"),
  rawValues: r("原始值", "raw values", "元の値"),
  missingNoFill: r("缺失不补零", "gaps are not zero-filled", "欠損はゼロ埋めしない"),
  rankValueHead: r("累计次数", "Cumulative launches", "累計回数"),
  csvFoot: r("{{license}} · 数据源：{{sources}}", "{{license}} · Data source: {{sources}}", "{{license}} · データソース：{{sources}}"),
  csvSameSource: r("曲线与表格使用同一份对齐结果，可导出长表 CSV", "curves and tables share one aligned result, exportable as a long-format CSV", "曲線と表は同一の整列結果を共有し、縦持ち CSV として書き出せます"),

  // 专题任务清单
  topicSectionTitle: r(
    "专题任务清单（各专题最近 15 条，合并按时间倒序）",
    "Topic mission list (latest 15 per topic, merged newest first)",
    "トピック別任務一覧（各トピック直近 15 件、合算して新しい順）",
  ),
  thTime: r("时间 UTC", "Time (UTC)", "時刻 (UTC)"),
  thTopic: r("专题", "Topic", "トピック"),
  thMission: r("任务 / 载荷", "Mission / Payload", "任務 / ペイロード"),
  thRocket: r("运载火箭", "Launch vehicle", "ロケット"),
  thSite: r("发射场", "Launch site", "発射場"),
  thResult: r("结果", "Outcome", "結果"),
  thWiki: r("维基", "Wiki", "ウィキ"),

  // ── 序列 / 图标题 ──
  seriesAll: r("全部发射", "All launches", "全発射"),
  seriesSuccess: r("成功", "Success", "成功"),
  seriesFailure: r("失败", "Failure", "失敗"),
  seriesPartial: r("部分失败", "Partial failure", "部分的失敗"),
  seriesGov: r("政府/公共部门", "Government / public sector", "政府/公共部門"),
  seriesCom: r("商业运营方", "Commercial operators", "商業運用主体"),
  seriesGlobalRate: r("全球成功率", "Global success rate", "世界成功率"),
  rateOf: r("{{name}} 成功率", "{{name}} success rate", "{{name}}の成功率"),
  siteBasisSuffix: r("{{name}}（发射场口径）", "{{name}} (launch-site basis)", "{{name}}（発射場集計）"),
  seriesFailCount: r("失败次数", "Failure count", "失敗回数"),
  seriesPartialCount: r("部分失败次数", "Partial-failure count", "部分的失敗回数"),

  // overview
  ovPrimary: r("全球逐年发射次数", "Global launches per year", "世界の年次発射回数"),
  ovSecondary: r("政府 vs 商业发射趋势", "Government vs commercial launch trends", "政府対商業の発射トレンド"),
  ovRank: r("发射场累计发射次数 TOP 12", "Top 12 launch sites by cumulative launches", "発射場別 累計発射回数 TOP 12"),
  ovNote: r(
    "「全部发射」含失败与部分失败；LL2 实时源只覆盖近 30 天，与全历史档案口径不同，叠加时仅用于近期对照，不代表两套目录可相加。",
    "“All launches” includes failures and partial failures; the LL2 realtime source only covers the last 30 days and uses a different basis from the full-history archive, so it serves as a recent-period reference only when overlaid — the two catalogs are not additive.",
    "「全発射」には失敗と部分的失敗が含まれます。LL2 リアルタイムソースは直近 30 日のみを対象とし、全期間アーカイブとは集計が異なるため、重ね合わせは直近対照のみを目的とし、両カタログを加算できることを意味しません。",
  ),

  // nations / success
  natPrimary: r("各国 / 各组织逐年发射次数", "Launches per year by country / organization", "国/組織別の年次発射回数"),
  natPrimaryRate: r("逐年发射成功率", "Launch success rate per year", "年次発射成功率"),
  natSecondary: r("所选实体逐年成功率", "Success rate per year of selected entities", "選択した主体の年次成功率"),
  natSecondaryRate: r("逐年失败与部分失败次数", "Failures and partial failures per year", "年次の失敗・部分的失敗回数"),
  natRank: r("累计发射次数 TOP 12", "Top 12 by cumulative launches", "累計発射回数 TOP 12"),
  natRankRate: r("成功率 TOP 12（样本 ≥ 20 次）", "Top 12 success rates (sample ≥ 20 launches)", "成功率 TOP 12（サンプル 20 回以上）"),
  natNote: r(
    "「国家」按运营方所属国/集团归类；勾选「发射场口径」可把同一档案按发射场所在国重算的序列叠加对比，两者定义不同、不可相加。成功率 = 成功次数 / 全部发射。",
    "“Country” follows the operator’s country/group; enabling “launch-site basis” overlays the same archive re-classified by launch-site country. The two definitions differ and are not additive. Success rate = successes / all launches.",
    "「国」は運用主体の所属国/グループ別に分類します。「発射場集計」を有効にすると、同一アーカイブを発射場のある国で再分類した系列を重ねて比較できます。両者の定義は異なり加算できません。成功率 = 成功回数 / 全発射。",
  ),

  // types
  typPrimaryOrbit: r("各目标轨道逐年发射次数", "Launches per year by target orbit", "目標軌道別の年次発射回数"),
  typPrimaryMission: r("各任务类型逐年发射次数", "Launches per year by mission type", "任務タイプ別の年次発射回数"),
  typSecondaryOrbit: r("主要任务类型趋势（对照）", "Major mission-type trends (reference)", "主要任務タイプのトレンド（対照）"),
  typSecondaryMission: r("主要目标轨道趋势（对照）", "Major target-orbit trends (reference)", "主要目標軌道のトレンド（対照）"),
  typRank: r("累计次数 TOP 12", "Top 12 by cumulative count", "累計回数 TOP 12"),
  typNote: r(
    "任务类型与目标轨道来自 Launch Library 2 的任务标注；「政府/机密」等大类占比高，不等同于载荷的物理分类。未标注项单独成类，不并入其它类别。",
    "Mission types and target orbits come from Launch Library 2 annotations; broad categories such as “Government/Top Secret” dominate the counts and are not the physical classification of payloads. Unannotated items form their own category and are not merged into others.",
    "任務タイプと目標軌道は Launch Library 2 の注記に基づきます。「政府/機密」などの大分類の比率が高く、ペイロードの物理分類とは一致しません。未注記の項目は独立した分類とし、他には含めません。",
  ),

  // topics
  topPrimary: r("载人航天与深空探测逐年发射次数", "Crewed spaceflight & deep-space exploration launches per year", "有人宇宙飛行・深宇宙探査の年次発射回数"),
  topSecondary: r("各专题逐年成功率", "Success rate per year by topic", "トピック別の年次成功率"),
  topRank: r("专题累计发射次数与成功率", "Topic cumulative launches & success rates", "トピック別 累計発射回数と成功率"),
  topNote: r(
    "专题按任务类型、目标轨道与任务名关键词识别，专题之间允许重叠（如 Apollo 11 同时计入载人航天与探月），不等于各航天机构的官方任务分类；关键词口径见后端 launch_stats.py。",
    "Topics are identified from mission type, target orbit and mission-name keywords; topics may overlap (Apollo 11 counts as both crewed and lunar), and they are not the official mission classifications of space agencies. Keyword rules: backend launch_stats.py.",
    "トピックは任務タイプ・目標軌道・任務名キーワードで識別し、重複を許します（例：Apollo 11 は有人と探月の両方に計上）。各国宇宙機関の公式任務分類とは異なります。キーワードの規則はバックエンド launch_stats.py を参照。",
  ),

  // 数字格式
  countTimes: r("{{n}} 次", "{{n}} launches", "{{n}} 回"),
  successRateText: r("成功率 {{rate}}%", "success rate {{rate}}%", "成功率 {{rate}}%"),
  rankDetail: r("{{name}} · 成功 {{success}} · 成功率 {{rate}}%", "{{name}} · {{success}} successes · success rate {{rate}}%", "{{name}} · 成功 {{success}} · 成功率 {{rate}}%"),
  rankDetailSite: r("{{name}} · 成功 {{success}} 次", "{{name}} · {{success}} successes", "{{name}} · 成功 {{success}} 回"),
  rateDash: r("—", "—", "—"),
};

// ── 已知枚举：后端中文值 → 三语译名（未知值原样保留为数据）──────────────────

/** 任务类型（后端 MISSION_TYPE_ZH 的中文值） */
export const LAUNCH_MISSION_TYPE_TEXT: Record<string, Trio> = {
  "政府/机密": r("政府/机密", "Government/Top Secret", "政府/機密"),
  "通信": r("通信", "Communications", "通信"),
  "对地观测": r("对地观测", "Earth science / Earth observation", "地球観測"),
  "导航": r("导航", "Navigation", "航法"),
  "试验飞行": r("试验飞行", "Test flight", "試験飛行"),
  "载人航天": r("载人航天", "Human exploration", "有人探査"),
  "靶标/试验": r("靶标/试验", "Test target", "標的/試験"),
  "天体物理": r("天体物理", "Astrophysics", "天体物理学"),
  "货运补给": r("货运补给", "Resupply", "物資補給"),
  "机器人探测": r("机器人探测", "Robotic exploration", "無人探査"),
  "探月": r("探月", "Lunar exploration", "月探査"),
  "拼车发射": r("拼车发射", "Dedicated rideshare", "専用ライドシェア"),
  "行星科学": r("行星科学", "Planetary science", "惑星科学"),
  "技术验证": r("技术验证", "Technology demonstration", "技術実証"),
  "日球物理": r("日球物理", "Heliophysics", "太陽圏物理学"),
  "太空旅游": r("太空旅游", "Tourism", "宇宙ツーリズム"),
  "材料科学": r("材料科学", "Materials science", "材料科学"),
  "教育": r("教育", "Education", "教育"),
  "空间科学": r("空间科学", "Space science", "宇宙科学"),
  "未标注": r("未标注", "Unknown", "未注記"),
};

/** 目标轨道（后端 ORBIT_ZH 的中文值） */
export const LAUNCH_ORBIT_TEXT: Record<string, Trio> = {
  "近地轨道 LEO": r("近地轨道 LEO", "Low Earth orbit (LEO)", "低軌道（LEO）"),
  "直接地球同步": r("直接地球同步", "Direct GEO", "直接静止軌道"),
  "太阳同步轨道": r("太阳同步轨道", "Sun-synchronous orbit (SSO)", "太陽同期軌道（SSO）"),
  "未标注/未知": r("未标注/未知", "Unknown", "未注記/不明"),
  "大椭圆轨道": r("大椭圆轨道", "Highly elliptical orbit", "大楕円軌道"),
  "地球同步转移": r("地球同步转移", "Geostationary transfer orbit (GTO)", "静止移行軌道（GTO）"),
  "亚轨道": r("亚轨道", "Suborbital", "準軌道"),
  "中地球轨道": r("中地球轨道", "Medium Earth orbit (MEO)", "中軌道（MEO）"),
  "极地轨道": r("极地轨道", "Polar orbit", "極軌道"),
  "月球轨道": r("月球轨道", "Lunar orbit", "月周回軌道"),
  "日心/深空": r("日心/深空", "Heliocentric / deep space", "太陽中心/深宇宙"),
  "地球同步轨道": r("地球同步轨道", "Geostationary orbit (GSO)", "静止軌道（GSO）"),
  "月球撞击": r("月球撞击", "Lunar impactor", "月面衝突"),
  "超同步转移": r("超同步转移", "Super-synchronous transfer", "超同期移行軌道"),
  "金星": r("金星", "Venus", "金星"),
  "火星": r("火星", "Mars", "火星"),
  "金星飞掠": r("金星飞掠", "Venus flyby", "金星フライバイ"),
  "火星飞掠": r("火星飞掠", "Mars flyby", "火星フライバイ"),
  "日心轨道": r("日心轨道", "Heliocentric orbit", "太陽中心軌道"),
  "月球转移": r("月球转移", "Trans-lunar injection", "月遷移軌道"),
};

/** 发射场所在国（后端 SITE_COUNTRY_ZH 的中文值） */
export const LAUNCH_SITE_COUNTRY_TEXT: Record<string, Trio> = {
  "美国": r("美国", "United States", "アメリカ"),
  "俄罗斯": r("俄罗斯", "Russia", "ロシア"),
  "哈萨克斯坦（拜科努尔）": r("哈萨克斯坦（拜科努尔）", "Kazakhstan (Baikonur)", "カザフスタン（バイコヌール）"),
  "中国": r("中国", "China", "中国"),
  "法属圭亚那（库鲁）": r("法属圭亚那（库鲁）", "French Guiana (Kourou)", "仏領ギアナ（クールー）"),
  "日本": r("日本", "Japan", "日本"),
  "印度": r("印度", "India", "インド"),
  "新西兰": r("新西兰", "New Zealand", "ニュージーランド"),
  "太平洋海上平台": r("太平洋海上平台", "Pacific Ocean sea platform", "太平洋上の洋上プラットフォーム"),
  "伊朗": r("伊朗", "Iran", "イラン"),
  "以色列": r("以色列", "Israel", "イスラエル"),
  "澳大利亚": r("澳大利亚", "Australia", "オーストラリア"),
  "马绍尔群岛": r("马绍尔群岛", "Marshall Islands", "マーシャル諸島"),
  "韩国": r("韩国", "South Korea", "韓国"),
  "肯尼亚": r("肯尼亚", "Kenya", "ケニア"),
  "朝鲜": r("朝鲜", "North Korea", "北朝鮮"),
  "阿尔及利亚": r("阿尔及利亚", "Algeria", "アルジェリア"),
  "巴西": r("巴西", "Brazil", "ブラジル"),
  "挪威": r("挪威", "Norway", "ノルウェー"),
  "西班牙": r("西班牙", "Spain", "スペイン"),
  "瑞典": r("瑞典", "Sweden", "スウェーデン"),
};

/** 运营方所属国/集团（后端 PROVIDER_NATION 的中文值） */
export const LAUNCH_NATION_TEXT: Record<string, Trio> = {
  "俄罗斯/苏联": r("俄罗斯/苏联", "Russia / Soviet Union", "ロシア/ソ連"),
  "美国": r("美国", "United States", "アメリカ"),
  "中国": r("中国", "China", "中国"),
  "欧洲": r("欧洲", "Europe", "ヨーロッパ"),
  "印度": r("印度", "India", "インド"),
  "日本": r("日本", "Japan", "日本"),
  "韩国": r("韩国", "South Korea", "韓国"),
  "朝鲜": r("朝鲜", "North Korea", "北朝鮮"),
  "以色列": r("以色列", "Israel", "イスラエル"),
  "伊朗": r("伊朗", "Iran", "イラン"),
  "巴西": r("巴西", "Brazil", "ブラジル"),
  "澳大利亚/英国": r("澳大利亚/英国", "Australia / United Kingdom", "オーストラリア/イギリス"),
};

/** 发射结果（后端 OUTCOME_ZH 的中文值） */
export const LAUNCH_OUTCOME_TEXT: Record<string, Trio> = {
  "成功": r("成功", "Success", "成功"),
  "失败": r("失败", "Failure", "失敗"),
  "部分失败": r("部分失败", "Partial failure", "部分的失敗"),
};

/** 专题标签（后端 TOPICS 的中文值） */
export const LAUNCH_TOPIC_TEXT: Record<string, Trio> = {
  "载人航天": r("载人航天", "Crewed spaceflight", "有人宇宙飛行"),
  "探月": r("探月", "Lunar exploration", "月探査"),
  "探火": r("探火", "Mars exploration", "火星探査"),
  "行星与深空": r("行星与深空", "Planetary & deep space", "惑星・深宇宙"),
};

// ── launchStats.ts / store 用表 ─────────────────────────────────────────────

/** ANALYTICS_TABS 页签 id → 三语（store 只存 id，渲染期查表） */
export const LAUNCH_TAB_TEXT: Record<string, Trio> = {
  overview: LAUNCH_ANALYTICS_TEXT.tabOverview,
  nations: LAUNCH_ANALYTICS_TEXT.tabNations,
  types: LAUNCH_ANALYTICS_TEXT.tabTypes,
  success: LAUNCH_ANALYTICS_TEXT.tabSuccess,
  topics: LAUNCH_ANALYTICS_TEXT.tabTopics,
};

/** DECADES id → 三语 */
export const LAUNCH_DECADE_TEXT: Record<string, Trio> = {
  all: r("全部年代", "All decades", "全年代"),
  race: r("1957–69", "1957–69", "1957–69"),
  "70s": r("70 年代", "1970s", "1970年代"),
  "80s": r("80 年代", "1980s", "1980年代"),
  "90s": r("90 年代", "1990s", "1990年代"),
  "00s": r("00 年代", "2000s", "2000年代"),
  "10s": r("10 年代", "2010s", "2010年代"),
  "20s": r("20 年代", "2020s", "2020年代"),
  recent: r("近 15 年", "Last 15 years", "直近 15 年"),
};

/** 数据源 id → 三语名称（长名，用于 title 与 CSV） */
export const LAUNCH_SOURCE_NAME_TEXT: Record<string, Trio> = {
  archive: r(
    "mcval.org / Zenodo 历史发射档案（LL2+CelesTrak+GCAT+Wikidata）",
    "mcval.org / Zenodo historical launch archive (LL2+CelesTrak+GCAT+Wikidata)",
    "mcval.org / Zenodo の過去発射アーカイブ（LL2+CelesTrak+GCAT+Wikidata）",
  ),
  siteCountry: r(
    "同一档案 · 按发射场所在国口径（对比用，不等于发射国）",
    "Same archive · by launch-site country (for comparison; not the launching state)",
    "同一アーカイブ · 発射場のある国別集計（比較用。打ち上げ国とは一致しない）",
  ),
  ll2: r(
    "Launch Library 2（The Space Devs）实时近期发射",
    "Launch Library 2 (The Space Devs) realtime recent launches",
    "Launch Library 2（The Space Devs）リアルタイム直近発射",
  ),
  sites: r(
    "发射场索引 /space/launch-archive/sites",
    "Launch-site index /space/launch-archive/sites",
    "発射場インデックス /space/launch-archive/sites",
  ),
};

/** 数据源 id → 三语备注（title 与 CSV） */
export const LAUNCH_SOURCE_NOTE_TEXT: Record<string, Trio> = {
  archive: r("CC BY 4.0 · 本地静态快照，低频更新", "CC BY 4.0 · local static snapshot, low-frequency updates", "CC BY 4.0 · ローカル静的スナップショット、低頻度更新"),
  siteCountry: r(
    "同一份档案的另一归类口径，可与「运营方所属国」同图对比",
    "Another classification of the same archive, comparable on one chart with the operator-country basis",
    "同一アーカイブの別分類で、「運用主体の所属国」と同じ図で比較できます",
  ),
  ll2: r(
    "仅最近 30 天、免费层 15 次/小时；与全历史档案口径不同，只作近期对照",
    "Last 30 days only, free tier 15 req/h; different basis from the full archive, recent-period reference only",
    "直近 30 日のみ、無料枠は 15 回/時間。全期間アーカイブと集計が異なり、直近対照専用",
  ),
  sites: r(
    "51 个发射场的累计次数 / 成功率，用于排名图",
    "Cumulative counts / success rates of 51 launch sites, used for the ranking chart",
    "51 の発射場の累計回数/成功率。ランキング図に使用",
  ),
};

/** 短名（chip / 图例后缀） */
export const LAUNCH_SOURCE_SHORT_TEXT: Record<string, Trio> = {
  archive: r("档案快照", "Archive snapshot", "アーカイブ"),
  siteCountry: r("发射场口径", "Site-country basis", "発射場集計"),
  ll2: r("LL2 实时", "LL2 realtime", "LL2 リアルタイム"),
  sites: r("发射场索引", "Site index", "発射場索引"),
};

/** 单位与表格词汇（launchStats.ts 的单位 / 表头 / CSV） */
export const LAUNCH_STATS_WORDS: Record<string, Trio> = {
  unitTimes: r("次", "launches", "回"),
  unitPercent: r("%", "%", "%"),
  unitIndex: r("指数", "index", "指数"),
  missing: r("缺失", "Missing", "欠損"),
  headPeriod: r("报告期", "Period", "報告期間"),
  csvHeadSeries: r("序列", "Series", "系列"),
  csvHeadValue: r("数值", "Value", "値"),
  csvHeadUnit: r("单位", "Unit", "単位"),
  csvHeadSource: r("数据源", "Data source", "データソース"),
  csvHeadBasis: r("口径说明", "Basis note", "集計の説明"),
  csvTitle: r("GGIP 航天发射统计导出", "GGIP space launch statistics export", "GGIP 宇宙発射統計の書き出し"),
  csvBasePeriod: r("共同基期={{base}} 单位={{unit}}", "common base={{base}} unit={{unit}}", "共通基準={{base}} 単位={{unit}}"),
  csvNotNormalized: r("共同基期=未归一化 单位={{unit}}", "common base=not normalized unit={{unit}}", "共通基準=未正規化 単位={{unit}}"),
  csvSources: r("已接入数据源：{{sources}}", "Connected data sources: {{sources}}", "接続済みデータソース：{{sources}}"),
  csvNullNote: r("缺失期导出为空值，不按零填充", "Missing periods exported as empty values, not zero-filled", "欠損期間は空値で書き出し、ゼロ埋めしません"),
};
