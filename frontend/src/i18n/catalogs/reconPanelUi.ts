/**
 * RECON「网络情报」面板（ReconPanel.tsx）与其子组件网络威胁态势
 * （ThreatIntelSection.tsx）的三语目录。
 * Trio：r(zh-CN, en, ja)；渲染期用 useCatalog(RECON_PANEL_TEXT / RECON_THREAT_TEXT, "reconPanel")。
 * 后端返回的原始字符串（DNS source/resolver_note、CVE 描述、钱包 txid/hash、
 * WHOIS 注册商与国家名、warning 明细等）保留为数据，不在此表。
 * 已知枚举（CVE 严重度）直接用上游英文 id（LOW/MEDIUM/HIGH/CRITICAL）展示，不另造译名。
 */

import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

// ── ReconPanel 主体（DNS / IP 情报 / WHOIS / SSL / CVE / 加密钱包）─────────────

export const RECON_PANEL_TEXT: Record<string, Trio> = {
  // ── 通用 ──
  apiErrorFallback: r("查询失败，请稍后重试", "Query failed. Please try again later.", "照会に失敗しました。しばらくしてからもう一度お試しください。"),
  loading: r("查询中…（部分信源较慢）", "Querying… (some sources are slow)", "照会中…（一部の情報源は時間がかかります）"),
  pinLabel: r("定位", "Locate", "地図で表示"),
  run: r("查询", "Query", "照会"),
  sevAll: r("全部", "All", "すべて"),
  labelSource: r("来源", "Source", "情報源"),
  labelLocation: r("位置", "Location", "位置"),
  labelOrg: r("运营方", "Operator", "運営者"),
  labelCountry: r("国家", "Country", "国"),

  // ── 面板说明 ──
  intro: r(
    "被动网络情报工具箱（全部免密钥信源，无端口扫描）。有坐标的结果经「定位」按钮打到地图「RECON 定位结果」图层（{{layer}}，当前 {{count}} 个 pin）。",
    "Passive network-intelligence toolbox (all keyless sources, no port scans). Results with coordinates can be pinned to the \"RECON results\" map layer via the Locate button ({{layer}}, currently {{count}} pins).",
    "パッシブなサイバー情報ツールボックス（すべてキー不要の情報源、ポートスキャンなし）。座標のある結果は「地図で表示」ボタンで「RECON 結果」レイヤーに追加できます（{{layer}}、現在 {{count}} 件）。",
  ),
  clearAllPins: r("清空全部定位", "Clear all pins", "すべてのピンを消去"),
  pinsHint: r(
    "提示：图层未开启时首次「定位」会自动打开「RECON 定位结果」图层；也可随时在图层面板「网络情报」分组手动开关。",
    "Note: if the layer is off, the first Locate turns on the \"RECON results\" layer; you can also toggle it any time in the layer panel under \"Network intelligence\".",
    "ヒント：レイヤーがオフのとき、最初の「地図で表示」で「RECON 結果」レイヤーが自動的にオンになります。レイヤーパネルの「ネットワーク情報」グループでいつでも切り替えられます。",
  ),
  zoomGlobal: r("缩放到全球", "Zoom to global view", "全世界にズーム"),

  // ── DNS ──
  dnsTitle: r("DNS 解析", "DNS resolution", "DNS 解決"),
  dnsNote: r(
    "经 DoH 公共解析器（Google→Cloudflare 兜底）。A/AAAA 记录可定位到地图。",
    "Via public DoH resolvers (Google with Cloudflare fallback). A/AAAA records can be pinned to the map.",
    "公共 DoH リゾルバ経由（Google、フォールバックは Cloudflare）。A/AAAA レコードは地図に表示できます。",
  ),
  dnsRun: r("解析", "Resolve", "解決"),
  locating: r("定位中…", "Locating…", "位置取得中…"),
  locateAllA: r("定位全部 A/AAAA（{{n}} 条，≤8）", "Locate all A/AAAA ({{n}}, ≤8)", "すべての A/AAAA を表示（{{n}} 件、最大 8）"),
  dnsNoRecords: r("无 {{qtype}} 记录。", "No {{qtype}} records.", "{{qtype}} レコードはありません。"),
  locateNoneFailed: r(
    "未能定位任何记录（信源不可达或均为无坐标结果）",
    "Could not locate any record (source unreachable, or none of the results are geolocatable)",
    "1 件も位置を特定できませんでした（情報源に接続できないか、座標付きの結果がありません）",
  ),

  // ── IP 情报 ──
  ipTitle: r("IP 情报", "IP intelligence", "IP 情報"),
  ipNote: r(
    "地理/ASN/运营方。城市级估算口径（±数十公里），非精确位置。",
    "Geo / ASN / operator. City-level estimate (±tens of km), not a precise position.",
    "位置・ASN・運営者。都市レベルの推定（±数十 km）であり、正確な位置ではありません。",
  ),

  // ── WHOIS / RDAP ──
  whoisTitle: r("WHOIS / RDAP", "WHOIS / RDAP", "WHOIS / RDAP"),
  whoisNote: r(
    "域名或 IP 注册信息。注册国可打国家级 pin——注册地≠实际运营地。",
    "Domain or IP registration info. The registrant country can be pinned at country level — registration place ≠ actual operation place.",
    "ドメインまたは IP の登録情報。登録国は国レベルでピンを立てられます——登録地 ≠ 実際の運用地。",
  ),
  labelRegistrar: r("注册商", "Registrar", "レジストラ"),
  labelRegistered: r("注册", "Registered", "登録日"),
  labelExpires: r("到期", "Expires", "有効期限"),
  labelRegistrant: r("注册人", "Registrant", "登録者"),
  labelRegistrantCountry: r("注册地", "Registered in", "登録地"),
  labelNetworkName: r("网段名", "Network name", "ネットワーク名"),
  labelRange: r("范围", "Range", "範囲"),
  locateCaliber: r(
    "定位口径：{{country}} 国家质心（国家级）",
    "Locate basis: {{country}} country centroid (country level)",
    "位置の基準：{{country}} の国の重心（国レベル）",
  ),

  // ── SSL / TLS 证书 ──
  sslTitle: r("SSL / TLS 证书", "SSL / TLS certificate", "SSL / TLS 証明書"),
  sslNote: r(
    "直连目标端口取真实证书链并解析；结果附带主机 IP 的城市级定位。",
    "Connects directly to the target port to fetch and parse the real certificate chain; the result includes a city-level location of the host IP.",
    "対象ポートに直接接続して実際の証明書チェーンを取得・解析します。結果にはホスト IP の都市レベルの位置情報も含まれます。",
  ),
  sslRun: r("检查", "Check", "チェック"),
  labelIssuedTo: r("颁发给", "Issued to", "発行先"),
  labelIssuer: r("颁发者", "Issuer", "発行者"),
  labelValidity: r("有效期", "Validity", "有効期間"),
  labelDaysLeft: r("剩余", "Remaining", "残り"),
  daysLeft: r("{{n}} 天", "{{n}} days", "残り {{n}} 日"),
  expiredDays: r("已过期 {{n}} 天", "Expired {{n}} days ago", "{{n}} 日前に期限切れ"),
  sanItems: r("{{n}} 项：{{list}}", "{{n}} entries: {{list}}", "{{n}} 件：{{list}}"),
  labelSigAlg: r("签名算法", "Signature algorithm", "署名アルゴリズム"),
  labelChainDepth: r("链深度", "Chain depth", "チェーンの深さ"),
  chainDepth: r("{{n}} 级", "{{n}} levels", "{{n}} 段"),
  verifyFailed: r("验证失败：{{err}}", "Verification failed: {{err}}", "検証に失敗しました：{{err}}"),

  // ── CVE ──
  cveTitle: r("CVE 漏洞检索", "CVE search", "CVE 脆弱性検索"),
  cveNote: r(
    "NVD API 2.0（免密钥限流 5 次/30 秒）。无地理属性，不打点。",
    "NVD API 2.0 (keyless rate limit: 5 requests / 30 s). No geo attributes; never pinned.",
    "NVD API 2.0（キー不要、30 秒に 5 回のレート制限）。地理情報はなく、ピンは立てません。",
  ),
  cvePlaceholder: r("产品/组件关键字", "product or component keyword", "製品・コンポーネントのキーワード"),
  cveRun: r("检索", "Search", "検索"),
  matches: r("匹配 {{n}} 条", "{{n}} matches", "一致 {{n}} 件"),
  rateLimitedSuffix: r("（免密钥限流中）", " (keyless rate-limited)", "（キーなしのレート制限中）"),
  noMatches: r("未找到匹配项。", "No matching records.", "一致する項目がありません。"),

  // ── 加密钱包 ──
  walletTitle: r("加密钱包追踪", "Crypto wallet tracking", "暗号資産ウォレット追跡"),
  walletNote: r(
    "BTC（blockstream.info）/ ETH（Blockscout）余额与近期交易，自动比对 OFAC 制裁地址清单。无地理属性，不打点。",
    "BTC (blockstream.info) / ETH (Blockscout) balances and recent transactions, automatically checked against the OFAC sanctioned-address list. No geo attributes; never pinned.",
    "BTC（blockstream.info）/ ETH（Blockscout）の残高と直近の取引。OFAC の制裁アドレス一覧と自動照合します。地理情報はなく、ピンは立てません。",
  ),
  btcPlaceholder: r("BTC 地址（bc1… / 1… / 3…）", "BTC address (bc1… / 1… / 3…)", "BTC アドレス（bc1… / 1… / 3…）"),
  ethPlaceholder: r("ETH 地址（0x…）", "ETH address (0x…)", "ETH アドレス（0x…）"),
  track: r("追踪", "Track", "追跡"),
  labelBalance: r("余额", "Balance", "残高"),
  labelTotalReceived: r("累计收入", "Total received", "累計受取"),
  labelTotalSent: r("累计支出", "Total sent", "累計送金"),
  labelTxCount: r("交易数", "Transactions", "取引数"),
  pendingSuffix: r("（+{{n}} 待确认）", " (+{{n}} unconfirmed)", "（+{{n}} 未確認）"),
  labelType: r("类型", "Type", "種別"),
  contractAddress: r("合约地址", "Contract", "コントラクト"),
  externalAccount: r("外部账户", "Externally owned", "外部所有アカウント"),
  txConfirmed: r("交易", "Transaction", "取引"),
  txPending: r("待确认", "Unconfirmed", "未確認"),
  ofacMiss: r("OFAC 比对：未命中（{{asset}}）", "OFAC check: not listed ({{asset}})", "OFAC 照合：該当なし（{{asset}}）"),
  ofacHit: r("⚠ OFAC 制裁地址（{{asset}}）· {{source}}", "⚠ OFAC sanctioned address ({{asset}}) · {{source}}", "⚠ OFAC 制裁アドレス（{{asset}}）· {{source}}"),
};

// ── ThreatIntelSection（网络威胁态势：CISA KEV / NVD 最近 CVE / 僵尸网络 C2）────

export const RECON_THREAT_TEXT: Record<string, Trio> = {
  // ── 通用 ──
  apiErrorFallback: r("查询失败，请稍后重试", "Query failed. Please try again later.", "照会に失敗しました。しばらくしてからもう一度お試しください。"),
  loading: r("查询中…（部分信源较慢）", "Querying… (some sources are slow)", "照会中…（一部の情報源は時間がかかります）"),

  // ── 分区标题 ──
  threatTitle: r("网络威胁态势（OSINT）", "Cyber threat landscape (OSINT)", "サイバー脅威の状況（OSINT）"),
  threatNote: r(
    "KEV 是 CISA 认定「已在实际攻击中被利用」的漏洞，不代表全部漏洞；僵尸网络 C2 服务器坐标是托管位置，不等于攻击者位置。",
    "KEV lists vulnerabilities CISA has confirmed were exploited in real attacks — not all vulnerabilities. Botnet C2 coordinates are hosting locations, not attacker locations.",
    "KEV は CISA が「実際の攻撃で悪用された」と認定した脆弱性であり、すべての脆弱性ではありません。ボットネット C2 サーバーの座標はホスティング先であり、攻撃者の位置ではありません。",
  ),
  kevHeading: r("CISA 已知被利用漏洞（KEV）", "CISA Known Exploited Vulnerabilities (KEV)", "CISA 既知の悪用済み脆弱性（KEV）"),
  recentHeading: r("最新 CVE（NVD）", "Latest CVEs (NVD)", "最新 CVE（NVD）"),
  c2Heading: r("僵尸网络 C2", "Botnet C2", "ボットネット C2"),

  // ── KEV 概览卡 ──
  kevTotal: r("总数", "Total", "合計"),
  kevRansomwareLinked: r("勒索关联数", "Ransomware-linked", "ランサムウェア関連"),
  kevForensicTriage: r("法证分类数", "Forensic triage", "フォレンジック判定"),
  kevRecentCount: r("近 {{n}} 天新增", "New in the last {{n}} days", "直近 {{n}} 日の追加"),

  // ── KEV 行 ──
  badgeRansomware: r("勒索关联", "Ransomware", "ランサムウェア関連"),
  badgeForensic: r("法证", "Evidence", "フォレンジック"),
  badgeOverdue: r("已过截止", "Past due", "期限超過"),
  collapse: r("收起", "Collapse", "折りたたむ"),
  expand: r("展开", "Expand", "展開"),
  labelProduct: r("产品", "Product", "製品"),
  labelDateAdded: r("加入", "Added", "追加日"),
  labelDueDate: r("修复截止", "Due", "修正期限"),
  labelName: r("名称", "Name", "名称"),
  labelAction: r("建议", "Action", "対策"),
  labelNotes: r("备注", "Notes", "備考"),

  // ── KEV 区块 ──
  labelWindow: r("统计窗口", "Statistics window", "集計期間"),
  ariaKevDays: r("KEV 统计天数", "KEV statistics window", "KEV 集計日数"),
  lastNDays: r("近 {{n}} 天", "Last {{n}} days", "直近 {{n}} 日"),
  catalogVersionLabel: r("目录版本", "Catalog version", "カタログ版"),
  releasedLabel: r("发布", "Released", "公開"),
  kevEmpty: r("该窗口内没有新增 KEV 条目。", "No new KEV entries in this window.", "この期間に追加された KEV はありません。"),
  kevError: r("CISA KEV 取数失败：{{err}}", "Failed to fetch CISA KEV: {{err}}", "CISA KEV の取得に失敗しました：{{err}}"),

  // ── 最近 CVE 区块 ──
  ariaRecentDays: r("最近 CVE 天数", "Recent CVE time window", "直近 CVE の日数"),
  ariaRecentSeverity: r("最近 CVE 严重度", "Recent CVE severity", "直近 CVE の深刻度"),
  recentRun: r("加载", "Load", "読み込む"),
  recentCount: r("共 {{n}} 条", "{{n}} total", "合計 {{n}} 件"),
  nvdRateLimited: r(
    "NVD 免密钥限流中（5 次/30 秒；可在 .env 或「密钥」面板配置 NVD_API_KEY 解除）",
    "NVD keyless rate limit in effect (5 requests / 30 s; set NVD_API_KEY in .env or the Keys panel to lift it)",
    "NVD のキーなしレート制限中（30 秒に 5 回。.env または「鍵」パネルで NVD_API_KEY を設定すると解除されます）",
  ),
  recentEmpty: r("该窗口内没有返回 CVE。", "No CVEs returned for this window.", "この期間に返された CVE はありません。"),
  recentError: r("NVD 最近 CVE 取数失败：{{err}}", "Failed to fetch recent CVEs: {{err}}", "直近 CVE の取得に失敗しました：{{err}}"),

  // ── 僵尸网络 C2 区块 ──
  c2Title: r("僵尸网络 C2 · abuse.ch Feodo Tracker", "Botnet C2 · abuse.ch Feodo Tracker", "ボットネット C2 · abuse.ch Feodo Tracker"),
  c2Desc: r(
    "abuse.ch Feodo Tracker 收录的活跃僵尸网络命令与控制（C2）服务器。",
    "Active botnet command-and-control (C2) servers listed by abuse.ch Feodo Tracker.",
    "abuse.ch Feodo Tracker が収録する活動中のボットネット C2（命令・控制）サーバー。",
  ),
  c2Caveat: r(
    "诚实口径：C2 服务器坐标是其托管位置，不等于攻击者位置。",
    "Honest caveat: a C2 server's coordinates are its hosting location, not the attacker's location.",
    "正直な注記：C2 サーバーの座標はホスティング先であり、攻撃者の位置ではありません。",
  ),
  viewOnMap: r("在地图查看", "View on map", "地図で表示"),
  layerNotRegistered: r(
    "图层 {{layer}} 当前未注册，无法在地图查看。",
    "Layer {{layer}} is not registered; it cannot be shown on the map.",
    "レイヤー {{layer}} が未登録のため、地図には表示できません。",
  ),
  layerToggled: r(
    "已请求切换「僵尸网络 C2」图层；若原本已开启则会关闭。",
    "Asked to toggle the \"Botnet C2\" layer; if it was already on, it will turn off.",
    "「ボットネット C2」レイヤーの切り替えを要求しました。すでにオンの場合はオフになります。",
  ),
};

// ── reconPins.ts 的 pin 行文案（纯函数用 textOf 按语言取）──────────────────────

export const RECON_PIN_TEXT: Record<string, Trio> = {
  ipSourceLine: r(
    "来源 {{src}} · 城市级估算",
    "Source {{src}} · city-level estimate",
    "情報源 {{src}} · 都市レベル推定",
  ),
  whoisRegistrantLine: r(
    "注册地：{{country}}",
    "Registered in: {{country}}",
    "登録地：{{country}}",
  ),
  whoisRegistrarSuffix: r(
    " · 注册商 {{registrar}}",
    " · registrar {{registrar}}",
    " · レジストラ {{registrar}}",
  ),
  whoisCaliber: r(
    "注册地≠实际运营地（国家级口径）",
    "Registration place ≠ actual operation place (country-level basis)",
    "登録地 ≠ 実際の運用地（国レベルの基準）",
  ),
};
