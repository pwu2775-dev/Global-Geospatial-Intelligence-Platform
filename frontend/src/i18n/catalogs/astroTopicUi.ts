import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

/**
 * 航天「天文观测」浮窗工作台（AstroTopic.tsx）的目录文案。
 * 已知中文枚举（后端/本地历算返回）→ 稳定 id 的映射也在此导出，
 * 渲染期按 id 取译名；未知枚举原样显示。
 */

export const ASTRO_TOPIC_TEXT: Record<string, Trio> = {
  // ── 顶部说明 ──
  analysisTarget: r(
    "分析对象：当前视野中心 {{coords}}；移动地图后自动重算。",
    "Analysis target: current map center {{coords}}. Recalculates automatically when the map moves.",
    "分析対象：現在の地図中心 {{coords}}。地図を動かすと自動的に再計算します。",
  ),
  locating: r("定位中…", "locating…", "位置取得中…"),

  // ── 今日天象 KPI ──
  kpiMoonPhase: r("月相", "Moon phase", "月相"),
  subIllumAge: r("照亮 {{illum}}% · 月龄 {{age}} 天", "Illuminated {{illum}}% · moon age {{age}} d", "照明 {{illum}}% · 月齢 {{age}} 日"),
  kpiSunriseSunset: r("日出 / 日落", "Sunrise / Sunset", "日の出 / 日の入り"),
  subDaylight: r("日长 {{h}} h · 本地历算", "Day length {{h}} h · local calculation", "昼長 {{h}} h · ローカル暦算"),
  kpiLightPollution: r("光污染", "Light pollution", "光害"),
  sampling: r("采样中…", "Sampling…", "サンプリング中…"),
  lpUnavailable: r("光污染数据暂时不可用", "Light-pollution data temporarily unavailable", "光害データは一時的に利用できません"),
  kpiStargazing: r("观星指数", "Stargazing index", "観星指数"),
  subTonightDark: r("今晚暗窗 {{h}} h · 暗窗云量 {{cloud}}", "Tonight's dark window {{h}} h · dark-window cloud {{cloud}}", "今夜の暗窩 {{h}} h · 暗窩雲量 {{cloud}}"),
  cloudUnknown: r("未知", "unknown", "不明"),
  noDarkTonight: r("今晚无天文暗窗", "No astronomical dark window tonight", "今夜は天文暗窩なし"),

  // ── 官方日月事件 ──
  officialEventsTitle: r("官方日月事件 · {{date}}", "Official solar & lunar events · {{date}}", "公式の日月イベント · {{date}}"),
  hEvent: r("事件", "Event", "事象"),
  hTime: r("时间", "Time", "時刻"),
  hAzimuth: r("方位", "Azimuth", "方位"),
  hElevation: r("高度", "Elevation", "高度"),
  hVisibility: r("可见性", "Visibility", "可視性"),
  evSunrise: r("日出", "Sunrise", "日の出"),
  evSunset: r("日落", "Sunset", "日の入り"),
  evSolarNoon: r("太阳中天", "Solar noon", "太陽中天"),
  evSolarMidnight: r("太阳子夜", "Solar midnight", "太陽真夜中"),
  evMoonrise: r("月出", "Moonrise", "月出"),
  evMoonset: r("月落", "Moonset", "月没"),
  evHighMoon: r("月亮中天", "Moon transit", "月中天"),
  evLowMoon: r("月亮下中天", "Moon lower transit", "月下中天"),
  visVisible: r("可见", "Visible", "可視"),
  visInvisible: r("不可见", "Not visible", "非可視"),
  visMissing: r("无此事件", "No such event", "イベントなし"),
  officialUnavailable: r(
    "官方日月事件暂不可用（MET Norway 上游或代理波动）。下方本地历算不受影响。",
    "Official solar & lunar events temporarily unavailable (MET Norway upstream or proxy fluctuation). Local calculations below are unaffected.",
    "公式の日月イベントは一時的に利用できません（MET Norway 上流またはプロキシの変動）。以下のローカル暦算には影響しません。",
  ),
  timePerOffset: r("；时间按 {{offset}} 显示。", "; times shown in {{offset}}.", "；時刻は {{offset}} で表示。"),
  officialMoonPhase: r("官方月相", "Official moon phase", "公式の月相"),

  // ── 晨昏蒙影 ──
  twilightTitle: r("本地晨昏蒙影（±2 分钟级）", "Local twilight (±2 min accuracy)", "ローカル薄明（±2分精度）"),
  hStage: r("阶段", "Stage", "段階"),
  hDawn: r("晨影始", "Dawn begins", "明け始め"),
  hDusk: r("昏影终", "Dusk ends", "暮れ終わり"),
  stageCivil: r("民用（−6°）", "Civil (−6°)", "市民薄明（−6°）"),
  stageNautical: r("航海（−12°）", "Nautical (−12°)", "航海薄明（−12°）"),
  stageAstro: r("天文（−18°）", "Astronomical (−18°)", "天文薄明（−18°）"),
  noAstroDark: r(
    "当前纬度/季节无天文黑夜（高纬夏季），暗窗不适用。",
    "No astronomical night at this latitude/season (high-latitude summer); dark window not applicable.",
    "現在の緯度/季節では天文夜がありません（高緯度の夏）。暗窩は適用外です。",
  ),
  tonightWindow: r(
    "今晚天文暗窗：{{h}} h（天文昏影终 → 次日天文晨影始）。",
    "Tonight's astronomical dark window: {{h}} h (astronomical dusk end → next day's astronomical dawn start).",
    "今夜の天文暗窩：{{h}} h（天文薄明終 → 翌日の天文薄明始）。",
  ),
  lpLine: r(
    " 光污染：{{cls}}（{{bortle}}），Black Marble 2016 调色估算、非现场测量。",
    " Light pollution: {{cls}} ({{bortle}}); Black Marble 2016 color-scale estimate, not in-situ measurement.",
    " 光害：{{cls}}（{{bortle}}）、Black Marble 2016 色調推定、現地実測ではありません。",
  ),
  cloudLine: r(
    " 暗窗内夜间均云量 {{c}}%（Open-Meteo 逐小时预报），观星指数已计入该天气因子。",
    " Mean night cloud inside the dark window {{c}}% (Open-Meteo hourly forecast); the stargazing index already includes this weather factor.",
    " 暗窩内の夜間平均雲量 {{c}}%（Open-Meteo 逐時予報）。観星指数にこの気象因子を織り込み済み。",
  ),
  cloudUnavailableLine: r(
    " 暗窗云量暂不可用（预报未覆盖或上游波动），指数未计入天气。",
    " Dark-window cloud unavailable (forecast gap or upstream fluctuation); weather not included in the index.",
    " 暗窩雲量は一時的に利用できません（予報未覆盖または上流変動）。指数に気象を織り込んでいません。",
  ),
  dustLine: r(
    " 透明度参考：沙尘气溶胶 {{d}} µg/m³（空气质量 API）。",
    " Transparency reference: dust aerosol {{d}} µg/m³ (air quality API).",
    " 透明度参考：ダストエアロゾル {{d}} µg/m³（大気質API）。",
  ),
  futurePhasesTitle: r("未来主相位（本地历算）", "Upcoming major phases (local calculation)", "今後の主要月相（ローカル暦算）"),

  // ── 行星天象 ──
  sortAltHigh: r("高度 高→低", "Altitude high→low", "高度 高→低"),
  sortPlanetDefault: r("默认行星序", "Default planet order", "既定の惑星順"),
  viewInSolarSystem: r("在太阳系中查看", "View in the Solar System", "太陽系で表示"),
  exportCsv: r("导出 CSV", "Export CSV", "CSV をエクスポート"),
  planetsLoading: r(
    "正在本地计算行星视位置…（DE440 星历，约百毫秒）",
    "Computing planetary apparent positions locally… (DE440 ephemeris, ~100 ms)",
    "惑星視位置をローカル計算中…（DE440 星暦、約100ミリ秒）",
  ),
  planetsErrorFallback: r(
    "行星视位置暂不可用（本地星历文件缺失或 skyfield 未安装）。请到「本地数据」页「航天」分组下载「JPL DE440 行星星历」（约 114MB），下载后本分区立即恢复；其余功能不受影响。",
    "Planetary apparent positions unavailable (local ephemeris file missing or skyfield not installed). Download the \"JPL DE440 planetary ephemeris\" (~114 MB) in the \"Space\" group of the \"Local Data\" page; this tab recovers immediately afterwards, other features unaffected.",
    "惑星視位置は利用できません（ローカル星暦ファイルの欠損または skyfield 未導入）。「ローカルデータ」ページの「宇宙」グループから「JPL DE440 惑星星暦」（約114MB）をダウンロードしてください。ダウンロード後すぐに復旧します。他の機能には影響しません。",
  ),
  kpiVisibleNow: r("当前可见", "Currently visible", "現在可視"),
  subAboveHorizon: r("地平线以上天体数", "Bodies above the horizon", "地平線上の天体数"),
  kpiHighest: r("最高天体", "Highest body", "最高天体"),
  subAltitude: r("高度 {{alt}}°", "Altitude {{alt}}°", "高度 {{alt}}°"),
  none: r("无", "None", "なし"),
  kpiBrightest: r("最亮可见", "Brightest visible", "最も明るい可視天体"),
  subMagnitude: r("视星等 {{mag}}", "Apparent magnitude {{mag}}", "視等級 {{mag}}"),
  kpiEphemeris: r("星历", "Ephemeris", "星暦"),
  subBodyCenters: r("本体段 {{n}}/10 · 本地离线", "Body centers {{n}}/10 · local offline", "本体セグメント {{n}}/10 · ローカルオフライン"),
  planetsTitle: r(
    "行星视位置（点击行定位星下点）",
    "Planetary apparent positions (click a row to locate the subpoint)",
    "惑星視位置（行をクリックして星下点へ）",
  ),
  hBody: r("天体", "Celestial body", "天体"),
  hRa: r("赤经", "RA", "赤経"),
  hDec: r("赤纬", "Dec", "赤緯"),
  hIllum: r("照亮 %", "Illum %", "照明 %"),
  hMag: r("星等", "Mag", "等級"),
  hDistAu: r("距地 AU", "Dist AU", "距離 AU"),
  hVisible: r("可见", "Visible", "可視"),
  centerBody: r("行星本体", "Planet body", "惑星本体"),
  centerBary: r("系统质心", "System barycenter", "系重心"),
  chipBary: r("质心", "Barycenter", "重心"),
  yes: r("是", "Yes", "はい"),
  no: r("否", "No", "いいえ"),
  obsPoint: r("观测点 {{lat}}°, {{lon}}°", "Observation point {{lat}}°, {{lon}}°", "観測点 {{lat}}°, {{lon}}°"),
  computedAt: r("计算于 {{t}} UTC", "Computed at {{t}} UTC", "{{t}} UTC に計算"),
  clickRowSubpoint: r(
    "点击行飞往星下点（天体正对地面的位置）。",
    "Click a row to fly to the subpoint (where the body faces the ground).",
    "行をクリックすると星下点（天体が地面の真下にある位置）へ飛びます。",
  ),

  // ── 时序统计 ──
  nextDays: r("未来 {{d}} 天", "Next {{d}} days", "今後 {{d}} 日"),
  kpiMeanDark: r("平均暗窗", "Mean dark window", "平均暗窩"),
  subDaysMean: r("{{n}} 天均值", "{{n}}-day mean", "{{n}} 日平均"),
  kpiMaxDark: r("最长暗窗", "Longest dark window", "最長暗窩"),
  subDailyMax: r("逐日最大值", "Daily maximum", "日々の最大値"),
  kpiGoodNights: r("宜观星夜晚", "Good stargazing nights", "観星適夜"),
  subGoodNights: r("{{n}} 天", "{{n}} nights", "{{n}} 夜"),
  subGoodCriteria: r("月照 ≤25% ∩ 云量 ≤30%", "Illumination ≤25% ∩ cloud ≤30%", "月照 ≤25% ∩ 雲量 ≤30%"),
  kpiMeanNightCloud: r("平均夜间云量", "Mean night cloud", "平均夜間雲量"),
  subNewMoonWindow: r("新月窗口 {{n}} 天", "New-moon window {{n}} d", "新月期間 {{n}} 日"),
  subCloudExcluded: r("云量未知不计入", "Unknown cloud excluded", "雲量不明は除外"),
  kpiMeanDaylight: r("平均日长", "Mean day length", "平均昼長"),
  subNoDarkNights: r("无天文夜 {{n}} 天", "{{n}} nights without astronomical night", "天文夜なし {{n}} 夜"),
  illumCurveTitle: r("月照比例曲线（%）", "Moon illumination curve (%)", "月照曲線（%）"),
  chartIllumLabel: r("未来 {{d}} 天月照比例", "Moon illumination, next {{d}} days", "今後 {{d}} 日の月照"),
  chartIllumSource: r("GGIP 本地天文历算 · 月相线性模型", "GGIP local astronomy · linear moon-phase model", "GGIP ローカル暦算 · 月相線形モデル"),
  dailyTitle: r(
    "逐日天文时间表（表格与 CSV 同源，绿色行为宜观星夜晚）",
    "Daily astronomy timetable (same source as the CSV; green rows are good stargazing nights)",
    "日別天文時刻表（表と CSV は同源、緑色行が観星適夜）",
  ),
  hDate: r("日期", "Date", "日付"),
  hWeekday: r("星期", "Weekday", "曜日"),
  hSunrise: r("日出", "Sunrise", "日の出"),
  hSunset: r("日落", "Sunset", "日の入り"),
  hDaylightH: r("日长 h", "Day length h", "昼長 h"),
  hAstroDuskEnd: r("天文昏影终", "Astro dusk end", "天文薄明終"),
  hAstroDawnStart: r("天文晨影始", "Astro dawn start", "天文薄明始"),
  hDarkWindowH: r("暗窗 h", "Dark window h", "暗窩 h"),
  hNightCloudPct: r("夜间云量 %", "Night cloud %", "夜間雲量 %"),
  hMoonIllumPct: r("月照 %", "Moon illum %", "月照 %"),
  hMoonPhase: r("月相", "Moon phase", "月相"),
  hGoodNight: r("宜观星", "Good night", "観星適"),
  rowGoodTitle: r(
    "新月窗口 + 暗窗云量 ≤30%：适合观星",
    "New-moon window + dark-window cloud ≤30%: good for stargazing",
    "新月期間 + 暗窩雲量 ≤30%：観星に適します",
  ),
  seriesNote: r(
    "日出日落与晨昏蒙影为 GGIP 本地天文历算（±2 分钟级，标准折射近似），月照为线性月相模型；夜间云量为 Open-Meteo 逐小时预报在暗窗内的均值（时区已按地点换算，预报仅覆盖 168 小时，未覆盖的夜记为空值而非 0%）；「宜观星」= 有暗窗 ∩ 月照 ≤25% ∩ 云量 ≤30%。与官方 MET Norway 事件口径不同，数值差异属正常。",
    "Sunrise/sunset and twilight come from GGIP local astronomy (±2 min, standard refraction approximation); moon illumination from a linear moon-phase model; night cloud is the Open-Meteo hourly mean inside the dark window (time zone converted to the site, forecast covers only 168 h, uncovered nights are left empty rather than 0%); \"good stargazing night\" = dark window ∩ illumination ≤25% ∩ cloud ≤30%. Different in scope from official MET Norway events; numerical differences are normal.",
    "日の出・日の入りと薄明は GGIP ローカル暦算（±2分、標準屈折近似）、月照は線形月相モデル。夜間雲量は Open-Meteo 逐時予報の暗窩内平均（タイムゾーンは地点側に換算、予報は168時間のみ覆盖、未覆盖の夜は 0% ではなく空値）。「観星適」= 暗窩あり ∩ 月照 ≤25% ∩ 雲量 ≤30%。公式の MET Norway イベントとは口径が異なり、数値の差異は正常です。",
  ),

  // ── 台址光污染 ──
  kindAll: r("全部", "All", "すべて"),
  kindOptical: r("光学", "Optical", "光学"),
  kindRadio: r("射电/深空网", "Radio/DSN", "電波/DSN"),
  typeOptical: r("光学", "Optical", "光学"),
  typeRadioDsn: r("射电/DSN", "Radio/DSN", "電波/DSN"),
  sortDarkToBright: r("暗 → 亮", "Dark → bright", "暗い → 明るい"),
  sortBrightToDark: r("亮 → 暗", "Bright → dark", "明るい → 暗い"),
  sitesLoading: r(
    "正在并发采样全球台址夜光亮度…（首次约需数秒，之后 6 小时命中缓存）",
    "Sampling night-light brightness of global sites concurrently… (a few seconds on first load, cached for 6 hours afterwards)",
    "世界の台址夜間光輝度を並行サンプリング中…（初回は数秒、以後6時間はキャッシュ）",
  ),
  sitesError: r(
    "台址光污染统计暂不可用（NASA GIBS 上游或代理波动），请稍后重试",
    "Site light-pollution statistics temporarily unavailable (NASA GIBS upstream or proxy fluctuation); please retry later.",
    "台址光害統計は一時的に利用できません（NASA GIBS 上流またはプロキシの変動）。後ほどお試しください。",
  ),
  kpiTotalSites: r("台址总数", "Total sites", "台址総数"),
  subAvailCounts: r("可用 {{a}} · 不可用 {{u}}", "Available {{a}} · unavailable {{u}}", "利用可能 {{a}} · 利用不可 {{u}}"),
  kpiPristine: r("原始暗夜", "Pristine dark", "原始暗夜"),
  subPristine: r("B1–2 暗夜台址", "B1–2 dark-sky sites", "B1–2 暗夜台址"),
  kpiMeanLuminance: r("平均亮度", "Mean brightness", "平均輝度"),
  subColorGray: r("0–255 调色灰度", "0–255 color-scale gray", "0–255 色調グレースケール"),
  kpiDarkest: r("最暗台址", "Darkest site", "最暗台址"),
  classDistTitle: r("光污染等级分布", "Light-pollution class distribution", "光害等級分布"),
  classCountTitle: r("{{cls}}：{{n}} 处", "{{cls}}: {{n}} sites", "{{cls}}：{{n}} 箇所"),
  compareTitle: r("台址对比表（点击行定位台址）", "Site comparison (click a row to locate the site)", "台址比較表（行をクリックして台址へ）"),
  hSite: r("台址", "Site", "台址"),
  hType: r("类型", "Type", "種別"),
  hBrightness: r("亮度", "Brightness", "輝度"),
  hClass: r("等级", "Class", "等級"),
  hBortle: r("Bortle", "Bortle", "Bortle"),
  hStargazing: r("观星", "Stargazing", "観星"),
  dataUnavailable: r("数据不可用", "Data unavailable", "データなし"),
  generatedAtUtc: r("生成于 {{t}} UTC", "Generated {{t}} UTC", "{{t}} UTC に生成"),
  cachedSuffix: r("（缓存）", " (cached)", "（キャッシュ）"),
  sitesScoreNote: r(
    "观星指数按导出时刻月照 {{illum}}% 与台址 Bortle 估算，仅作横向比较。",
    "The stargazing index is estimated from moon illumination {{illum}}% at export time and each site's Bortle class, for cross-site comparison only.",
    "観星指数はエクスポート時点の月照 {{illum}}% と台址の Bortle から推定し、横断比較のみに使用します。",
  ),

  // ── 页脚 ──
  foot: r(
    "数据来源：官方日月事件 © MET Norway / Yr（Sunrise 3.0，CC BY 4.0 / NLOD）；光污染 NASA GIBS / VIIRS Black Marble 2016 年度合成（调色估算、非现场测量、非实时灯光）；月相与晨昏蒙影为 GGIP 本地天文历算（±2 分钟级）；行星视位置为 NASA/JPL DE440 星历本地计算（skyfield，公有领域，火星~冥王星为系统质心口径）；夜间云量与沙尘参考 Open-Meteo Forecast / Air Quality API（免费，逐小时模式预报）；台址清单与地图「射电望远镜/天文台」图层、航天面板「科研」分区同源于半静态预设表，坐标为近似位置。各源口径不同，数值差异属正常。",
    "Data sources: official solar & lunar events © MET Norway / Yr (Sunrise 3.0, CC BY 4.0 / NLOD); light pollution from the NASA GIBS / VIIRS Black Marble 2016 annual composite (color-scale estimate, not in-situ, not real-time lights); moon phase and twilight from GGIP local astronomy (±2 min); planetary apparent positions computed locally from the NASA/JPL DE440 ephemeris (skyfield, public domain; Mars–Pluto use system-barycenter frames); night cloud and dust from the Open-Meteo Forecast / Air Quality API (free, hourly forecast mode); the site list shares the semi-static preset table with the map's \"Radio telescope/Observatory\" layer and the space panel's \"Research\" section; coordinates are approximate. Sources differ in scope; numerical differences are normal.",
    "データ源：公式の日月イベント © MET Norway / Yr（Sunrise 3.0、CC BY 4.0 / NLOD）；光害は NASA GIBS / VIIRS Black Marble 2016 年次合成（色調推定、現地実測・リアルタイム灯火ではない）；月相と薄明は GGIP ローカル暦算（±2分）；惑星視位置は NASA/JPL DE440 星暦のローカル計算（skyfield、パブリックドメイン、火星〜冥王星は系重心口径）；夜間雲量とダストは Open-Meteo Forecast / Air Quality API（無料・逐時予報モード）；台址リストは地図「電波望遠鏡/天文台」レイヤー・宇宙パネル「研究」セクションと同一の半静的プリセット表に由来し、座標は概略値。各源の口径が異なるため、数値の差異は正常です。",
  ),

  // ── CSV 导出 ──
  csvSeriesMeta1: r(
    "GGIP 天文时序导出 · 视野中心 {{c}}",
    "GGIP astronomy series export · map center {{c}}",
    "GGIP 天文時系列エクスポート · 地図中心 {{c}}",
  ),
  csvSeriesMeta2: r(
    "数据源：GGIP 本地天文历算（±2 分钟级）+ Open-Meteo 逐小时云量（暗窗均值，覆盖 168 小时）",
    "Sources: GGIP local astronomy (±2 min) + Open-Meteo hourly cloud (dark-window mean, 168 h coverage)",
    "データ源：GGIP ローカル暦算（±2分）+ Open-Meteo 逐時雲量（暗窩平均、168時間覆盖）",
  ),
  csvSeriesMeta3: r(
    "宜观星 = 有天文暗窗 ∩ 月照 ≤25% ∩ 暗窗云量 ≤30%",
    "Good stargazing night = astronomical dark window ∩ illumination ≤25% ∩ dark-window cloud ≤30%",
    "観星適 = 天文暗窩あり ∩ 月照 ≤25% ∩ 暗窩雲量 ≤30%",
  ),
  csvMissingEmpty: r("缺失值导出为空，不按零填充", "Missing values exported as empty, never filled with zero", "欠損値は空でエクスポートし、ゼロ埋めしません"),
  csvSitesMeta1: r("GGIP 全球地面天文科研台址光污染统计导出", "GGIP global ground-based observatory light-pollution statistics export", "GGIP 世界の地上天文研究台址光害統計エクスポート"),
  csvSitesMetaSource: r("数据源：{{src}}", "Source: {{src}}", "データ源：{{src}}"),
  csvSitesMeta4: r(
    "观星指数同时计入导出时刻的月照；不可用台址导出为空值",
    "The stargazing index also includes moon illumination at export time; unavailable sites export as empty values",
    "観星指数にはエクスポート時点の月照も含みます。利用不可の台址は空値でエクスポート",
  ),
  csvPlanetsMeta1: r(
    "GGIP 行星天象导出 · 观测点 {{c}}",
    "GGIP planetary events export · observation point {{c}}",
    "GGIP 惑星現象エクスポート · 観測点 {{c}}",
  ),
  csvColClass: r("等级", "Class", "等級"),
  csvColGoodNight: r("宜观星", "Good night", "観星適"),
  subpointLabel: r("星下点", "subpoint", "星下点"),
  // CSV 专有表头
  countryRegion: r("国家/地区", "Country/Region", "国・地域"),
  altitude: r("海拔", "Altitude", "標高"),
  latitudeCol: r("纬度", "Latitude", "緯度"),
  longitudeCol: r("经度", "Longitude", "経度"),
  luminanceCol: r("亮度(0-255)", "Brightness (0-255)", "輝度 (0-255)"),
  hAvailableCol: r("可用", "Available", "利用可能"),
  csvTypeCol: r("分类", "Category", "分類"),
  csvCenterScopeCol: r("口径", "Frame", "口径"),
  csvDecCol: r("赤纬(°)", "Dec (°)", "赤緯 (°)"),
  csvAltCol: r("高度(°)", "Altitude (°)", "高度 (°)"),
  csvAzCol: r("方位(°)", "Azimuth (°)", "方位 (°)"),
  csvDistCol: r("距地(AU)", "Distance (AU)", "距離 (AU)"),
  csvVisibleNowCol: r("当前可见", "Currently visible", "現在可視"),
  csvSubLatCol: r("星下点纬", "Subpoint lat", "星下点緯度"),
  csvSubLonCol: r("星下点经", "Subpoint lon", "星下点経度"),
};

/** 光污染五级：后端中文等级名 → 稳定 id（仅映射已知枚举，未知原样显示）。 */
export const LP_CLASS_ZH_TO_ID: Record<string, string> = {
  "原始暗夜": "pristine",
  "乡村暗区": "rural",
  "县域辉光": "county",
  "城市近郊辉光": "suburban",
  "城市核心亮区": "urbanCore",
};

export const LP_CLASS_ID_TO_ZH: Record<string, string> = Object.fromEntries(
  Object.entries(LP_CLASS_ZH_TO_ID).map(([zh, id]) => [id, zh]),
);

export const LP_CLASS_TEXT: Record<string, Trio> = {
  pristine: r("原始暗夜", "Pristine dark sky", "原始暗夜"),
  rural: r("乡村暗区", "Rural dark zone", "農村暗域"),
  county: r("县域辉光", "County glow", "町域グロー"),
  suburban: r("城市近郊辉光", "Suburban glow", "市郊グロー"),
  urbanCore: r("城市核心亮区", "Urban core bright zone", "都市中心明域"),
};

/** 月相八相（本地历算与后端 phase_name 共用）→ 稳定 id。 */
export const MOON_PHASE_ZH_TO_ID: Record<string, string> = {
  "新月": "new", "娥眉月": "waxingCrescent", "上弦月": "firstQuarter", "盈凸月": "waxingGibbous",
  "满月": "full", "亏凸月": "waningGibbous", "下弦月": "lastQuarter", "残月": "waningCrescent",
};

export const MOON_PHASE_TEXT: Record<string, Trio> = {
  new: r("新月", "New Moon", "新月"),
  waxingCrescent: r("娥眉月", "Waxing Crescent", "三日月"),
  firstQuarter: r("上弦月", "First Quarter", "上弦の月"),
  waxingGibbous: r("盈凸月", "Waxing Gibbous", "十三夜月"),
  full: r("满月", "Full Moon", "満月"),
  waningGibbous: r("亏凸月", "Waning Gibbous", "寝待月"),
  lastQuarter: r("下弦月", "Last Quarter", "下弦の月"),
  waningCrescent: r("残月", "Waning Crescent", "有明月"),
};

/** 星期（本地历算 weekday「周X」）→ 稳定 id。 */
export const WEEKDAY_ZH_TO_ID: Record<string, string> = {
  "周日": "sun", "周一": "mon", "周二": "tue", "周三": "wed",
  "周四": "thu", "周五": "fri", "周六": "sat",
};

export const WEEKDAY_TEXT: Record<string, Trio> = {
  sun: r("周日", "Sun", "日曜"),
  mon: r("周一", "Mon", "月曜"),
  tue: r("周二", "Tue", "火曜"),
  wed: r("周三", "Wed", "水曜"),
  thu: r("周四", "Thu", "木曜"),
  fri: r("周五", "Fri", "金曜"),
  sat: r("周六", "Sat", "土曜"),
};

/** 行星天象分区天体名（后端固定返回中文名的已知枚举）→ 稳定 id；未知原样显示。 */
export const BODY_ZH_TO_ID: Record<string, string> = {
  "太阳": "sun", "月亮": "moon", "月球": "moon", "水星": "mercury", "金星": "venus",
  "火星": "mars", "木星": "jupiter", "土星": "saturn", "天王星": "uranus",
  "海王星": "neptune", "冥王星": "pluto",
};

export const BODY_TEXT: Record<string, Trio> = {
  sun: r("太阳", "Sun", "太陽"),
  moon: r("月亮", "Moon", "月"),
  mercury: r("水星", "Mercury", "水星"),
  venus: r("金星", "Venus", "金星"),
  mars: r("火星", "Mars", "火星"),
  jupiter: r("木星", "Jupiter", "木星"),
  saturn: r("土星", "Saturn", "土星"),
  uranus: r("天王星", "Uranus", "天王星"),
  neptune: r("海王星", "Neptune", "海王星"),
  pluto: r("冥王星", "Pluto", "冥王星"),
};

/** 天体分类（后端已知枚举）→ 稳定 id。 */
export const BODY_KIND_ZH_TO_ID: Record<string, string> = {
  "行星": "planet", "恒星": "star", "卫星": "satellite",
};

export const BODY_KIND_TEXT: Record<string, Trio> = {
  planet: r("行星", "Planet", "惑星"),
  star: r("恒星", "Star", "恒星"),
  satellite: r("卫星", "Satellite", "衛星"),
};
