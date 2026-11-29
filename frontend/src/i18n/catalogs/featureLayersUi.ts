/**
 * 数据图层弹窗（FeatureLayers / DEFS.popup）三语目录：zh-CN 基准 + en + ja。
 *
 * 这些弹窗是拼进 sharedPopup 的 HTML 字符串，DEFS 的 popup 函数在**点击时**才
 * 执行，所以翻译在渲染期取：组件里 useCatalog(FEATURE_LAYERS_TEXT, "featureLayers")
 * 得到 tx，点击处理器把 { t, lang } 传给 popup；模块顶层不执行任何翻译调用。
 *
 * 不传 ctx 时按 zh-CN 出中文（保持既有单元测试与「DEFS 是纯数据」的契约）。
 * 数值/日期一律走 Intl（formatNumber / formatDateTime），单位符号保留 m / MW / µg/m³。
 */

import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const FEATURE_LAYERS_TEXT: Record<string, Trio> = {
  // ── 通用字段名 ──
  country: r("国家", "Country", "国"),
  countryRegion: r("国家/地区", "Country / region", "国・地域"),
  capacity: r("装机", "Capacity", "設備容量"),
  installedCapacity: r("装机容量", "Installed capacity", "設備容量"),
  type: r("类型", "Type", "種類"),
  fuel: r("燃料", "Fuel", "燃料"),
  region: r("区域", "Region", "地域"),
  facility: r("设施", "Facility", "施設"),
  facilityType: r("设施类型", "Facility type", "施設種別"),
  elevation: r("海拔", "Elevation", "標高"),
  date: r("日期", "Date", "日付"),
  fatalities: r("遇难人数", "Fatalities", "死者数"),
  source: r("来源", "Source", "出典"),
  lastEruption: r("末次喷发", "Last eruption", "最後の噴火"),
  port: r("端口", "Port", "ポート"),
  malwareFamily: r("恶意家族", "Malware family", "マルウェア系統"),
  asOwner: r("归属", "AS owner", "所属"),
  lastOnline: r("最近在线", "Last seen online", "最終オンライン"),
  city: r("城市", "City", "都市"),
  score: r("评分", "Score", "スコア"),
  probeSource: r("探测源", "Probe source", "計測元"),
  duration: r("时长", "Duration", "期間"),
  riskScore: r("风险评分", "Risk score", "リスクスコア"),
  cloudProvider: r("云服务商", "Cloud provider", "クラウド事業者"),
  operator: r("运营方", "Operator", "運用者"),
  launchWindow: r("发射窗口", "Launch window", "発射ウィンドウ"),
  status: r("状态", "Status", "ステータス"),
  launchVehicle: r("运载火箭", "Launch vehicle", "ロケット"),
  mission: r("任务", "Mission", "ミッション"),
  pad: r("发射台", "Pad", "発射台"),
  location: r("地点", "Location", "場所"),
  level: r("等级", "Level", "等級"),

  // ── 设施/事件类型取值 ──
  windPower: r("风力发电", "Wind power", "風力発電"),
  solarPower: r("太阳能", "Solar power", "太陽光発電"),
  polarStation: r("极地科考站", "Polar research station", "極地観測基地"),
  radioTelescope: r("射电望远镜", "Radio telescope", "電波望遠鏡"),
  opticalObservatory: r("光学天文台", "Optical observatory", "光学天文台"),
  oilField: r("油田", "Oil field", "油田"),
  offshorePlatform: r("海上平台", "Offshore platform", "洋上プラットフォーム"),
  submarineCable: r("海底光缆", "Submarine cable", "海底ケーブル"),
  volcano: r("火山", "Volcano", "火山"),
  aviationAccident: r("航空事故", "Aviation accident", "航空事故"),
  maritimeCasualty: r("海难", "Maritime casualty", "海難"),
  notRecorded: r("未记载", "Not recorded", "記録なし"),
  dataCenterRegion: r("数据中心区域", "Data-center region", "データセンターリージョン"),
  launchSite: r("航天发射场", "Launch site", "射場"),
  militaryBase: r("军事基地", "Military base", "軍事基地"),

  // ── 单位（数值由 Intl 格式化后插值）──
  fatalitiesUnit: r("{{v}} 人", "{{v}} people", "{{v}} 人"),
  hoursUnit: r("{{v}} 小时", "{{v}} h", "{{v}} 時間"),
  megawattUnit: r("{{v}} MW", "{{v}} MW", "{{v}} MW"),
  pm25Unit: r("{{v}} µg/m³", "{{v}} µg/m³", "{{v}} µg/m³"),
  elevationUnit: r("{{v}} m", "{{v}} m", "{{v}} m"),

  // ── 弹窗标题 ──
  c2ServersTitle: r("C2 服务器", "C2 servers", "C2 サーバー"),
  newsHotspotsTitle: r("全球新闻热点", "Global news hotspots", "世界のニュースホットスポット"),
  newsByCountryTitle: r("新闻（按国家聚合）", "News by country", "国別ニュース"),
  outagesTitle: r("互联网中断", "Internet outages", "インターネット遮断"),
  cameraFallback: r("摄像头", "Camera", "カメラ"),
  volcanoFallback: r("火山", "Volcano", "火山"),
  cableFallback: r("海底光缆", "Submarine cable", "海底ケーブル"),

  // ── 弹窗内链接与脚注 ──
  readSource: r("阅读原文 ↗", "Read the source ↗", "原文を読む ↗"),
  newsCountLabel: r("条数", "Items", "件数"),
  newsBestTierLabel: r("最高可信等级", "Best source tier", "最高信頼度"),
  newsSourceCountLabel: r("报道来源数", "Outlets reporting", "報道機関数"),
  newsLatestLabel: r("最新报道", "Latest item", "最新の報道"),
  newsTier1: r("可信等级 1：通讯社或官方机构", "Tier 1: wire service or official body", "信頼度レベル 1：通信社・公式機関"),
  newsTier2: r("可信等级 2：主流媒体", "Tier 2: mainstream media", "信頼度レベル 2：主要メディア"),
  newsTier3: r("可信等级 3：专业、地区媒体或智库", "Tier 3: specialist, regional media or think tank", "信頼度レベル 3：専門・地域メディア、シンクタンク"),
  newsTier4: r("可信等级 4：聚合或博客", "Tier 4: aggregator or blog", "信頼度レベル 4：アグリゲーター・ブログ"),
  newsFilterButton: r("查看该国新闻", "View this country's news", "この国のニュースを見る"),
  newsLayerNote: r("点大小=条数 · 颜色=最高可信等级 · 点击国家点筛选新闻面板", "Dot size = items · color = best source tier · click to filter the news panel", "点の大きさ＝件数 · 色＝最高信頼度 · クリックでニュースパネルに絞り込み"),
  viewOriginalPost: r("查看原帖 ↗", "View the original post ↗", "元の投稿を見る ↗"),
  launchSourceNote: r("来源 Launch Library 2 (The Space Devs)", "Source: Launch Library 2 (The Space Devs)", "出典：Launch Library 2 (The Space Devs)"),
  staticNote: r("静态资料 · 非实时位置", "Static reference · not a live position", "静的資料・リアルタイム位置ではありません"),

  // ── 监控画面弹窗 ──
  liveVideoTitle: r("直播画面", "Live feed", "ライブ映像"),
  playInWindow: r("窗口化播放", "Play in window", "ウィンドウで再生"),
  enlargeHistory: r("放大 / 历史", "Enlarge / history", "拡大・履歴"),
  downloadSnapshot: r("下载", "Download", "ダウンロード"),
  liveSourceNote: r(
    "直播画面归属原始信源(YouTube 官方嵌入)·非本平台运营",
    "Live video belongs to the original source (official YouTube embed); not operated by this platform",
    "ライブ映像は元の情報源（YouTube 公式埋め込み）に帰属し、本プラットフォームの運営ではありません",
  ),
  snapshotSourceNote: r(
    "放大窗口内可下载与查看历史影像",
    "Enlarge the window to download and view historical imagery",
    "拡大ウィンドウでダウンロードと過去映像の閲覧ができます",
  ),

  // ── US AQI 等级 ──
  aqiGood: r("优", "Good", "良好"),
  aqiModerate: r("良", "Moderate", "普通"),
  aqiSensitive: r("轻度污染", "Unhealthy for sensitive groups", "敏感な人には不健康"),
  aqiUnhealthy: r("中度污染", "Unhealthy", "不健康"),
  aqiVeryUnhealthy: r("重度污染", "Very unhealthy", "非常に不健康"),
  aqiHazardous: r("严重污染", "Hazardous", "危険"),
};
