import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

/**
 * 「气候」侧栏外壳（ClimatePanel.tsx：子页标签、现役热带气旋列表、懒加载兜底）
 * 与「大气」子页（Atmosphere.tsx：城市空气质量排名、卫星与遥感图层开关）的三语目录。
 * 渲染期用 useCatalog(CLIMATE_SECTIONS_UI, "climateSections")，模块顶层不调用。
 *
 * 约定：
 * - 气象/环境术语按标准译名：热带气旋 → tropical cyclone → 熱帯低気圧；
 *   空气质量 → air quality → 大気質；PM2.5 保留；AQI 等级用 US EPA 标准译名；
 * - 后端返回的原始内容（城市 name_zh、country、观测时间、错误 detail、来源名）
 *   保留为数据，原样显示；
 * - 台风等级代码按 CYC_CAT_ID（detailPanelUi）查译名，查不到回退后端 catname；
 * - 数字与单位（城、km/h、μg/m³、分钟）走 Intl，占位符由调用方格式化后传入。
 */

/** US AQI 等级（按 us_aqi 阈值现算，与 backend climate.aqi_level 的分档一致）。 */
export const AQI_LEVEL_KEYS = ["aqiGood", "aqiModerate", "aqiSensitive", "aqiUnhealthy", "aqiVeryUnhealthy", "aqiHazardous"] as const;

/** us_aqi → AQI_LEVEL_KEYS 下标；缺失/非有限值 → -1。 */
export function aqiLevelIndex(usAqi: number | null | undefined): number {
  if (usAqi == null || !Number.isFinite(usAqi)) return -1;
  if (usAqi <= 50) return 0;
  if (usAqi <= 100) return 1;
  if (usAqi <= 150) return 2;
  if (usAqi <= 200) return 3;
  if (usAqi <= 300) return 4;
  return 5;
}

export const CLIMATE_SECTIONS_UI: Record<string, Trio> = {
  // ── 侧栏外壳：子页 ──
  pagesAria: r("气候子页", "Climate sub-pages", "気候サブページ"),
  pageOverview: r("概览", "Overview", "概要"),
  pageTrends: r("趋势", "Trends", "傾向"),
  pageAtmosphere: r("大气", "Atmosphere", "大気"),
  pageTyphoon: r("台风", "Typhoons", "台風"),
  pageLightning: r("雷电", "Lightning", "落雷"),
  solarAnalysisLabel: r("日照与太阳活动分析", "Sunlight and solar activity analysis", "日照と太陽活動の分析"),
  loadingLightning: r("正在加载雷电模块…", "Loading the lightning module…", "落雷モジュールを読み込み中…"),
  loadingTyphoon: r("正在加载历史台风模块…", "Loading the historical typhoon module…", "履歴台風モジュールを読み込み中…"),
  moduleFailed: r("雷电/历史台风模块加载失败", "Failed to load the lightning / historical typhoon module", "落雷・履歴台風モジュールの読み込みに失敗"),

  // ── 侧栏外壳：现役热带气旋 ──
  activeCyclones: r("现役热带气旋", "Active tropical cyclones", "現在の熱帯低気圧"),
  noCyclones: r(
    "当前没有现役热带气旋（或尚未开启「台风/飓风」图层加载）",
    "No active tropical cyclones right now (or the “Typhoons / hurricanes” layer is not enabled)",
    "現在活動中の熱帯低気圧はありません（「台風・ハリケーン」レイヤーが未読み込みの場合も含む）",
  ),
  globalCyclones: r("全球热带气旋 ({{n}})", "Global tropical cyclones ({{n}})", "世界の熱帯低気圧（{{n}}）"),
  peakWind: r("峰值 {{wind}} km/h", "peak {{wind}} km/h", "ピーク {{wind}} km/h"),

  // ── 大气：城市空气质量 ──
  airQualityTitle: r("城市空气质量", "Urban air quality", "都市の大気質"),
  airQualityToggle: r("在地图上显示城市空气质量", "Show urban air quality on the map", "地図に都市の大気質を表示"),
  airQualityToggleDesc: r(
    "主要城市 PM2.5 / US AQI 点位(Open-Meteo，与图层面板的「空气质量」为同一图层)",
    "PM2.5 / US AQI points for major cities (Open-Meteo; the same layer as “Air quality” in the layer panel)",
    "主要都市の PM2.5 / US AQI 地点（Open-Meteo。レイヤーパネルの「大気質」と同じレイヤー）",
  ),
  airQualityLoading: r("正在获取 {{n}} 城空气质量…", "Fetching air quality for {{n}} cities…", "{{n}} 都市の大気質を取得中…"),
  airQualityFailed: r("空气质量加载失败：{{error}}", "Failed to load air quality: {{error}}", "大気質の読み込みに失敗：{{error}}"),
  sortMetricLabel: r("排序指标", "Sort metric", "並べ替え指標"),
  rankTitlePm: r("{{n}} 城 PM2.5 排名（μg/m³）", "PM2.5 ranking across {{n}} cities (μg/m³)", "{{n}} 都市の PM2.5 ランキング（μg/m³）"),
  rankTitleAqi: r("{{n}} 城 US AQI 排名（指数）", "US AQI ranking across {{n}} cities (index)", "{{n}} 都市の US AQI ランキング（指数）"),
  rankSubtitle: r(
    "条色 = US EPA AQI 等级；点击城市飞到该处",
    "Bar colour = US EPA AQI category; click a city to fly there",
    "バーの色 = US EPA AQI 区分。都市をクリックするとその地点へ移動します",
  ),
  valueHeadPm: r("PM2.5 μg/m³ · 等级", "PM2.5 μg/m³ · category", "PM2.5 μg/m³・区分"),
  valueHeadAqi: r("US AQI · 等级", "US AQI · category", "US AQI・区分"),
  airQualityFootnote: r(
    "实时模型值，非官方监测站读数；后端缓存约 {{min}} 分钟",
    "Real-time model values, not official monitoring-station readings; cached on the backend for about {{min}} minutes",
    "リアルタイムのモデル値であり、公式観測局の実測値ではありません。バックエンドで約 {{min}} 分キャッシュされます",
  ),
  noValue: r("无数据", "No data", "データなし"),
  cityDetail: r(
    "{{city}}（{{country}}）PM2.5 {{pm}} μg/m³，US AQI {{aqi}}（{{level}}），观测时间 {{time}}。点击飞到该城",
    "{{city}} ({{country}}) PM2.5 {{pm}} μg/m³, US AQI {{aqi}} ({{level}}), observed {{time}}. Click to fly to this city",
    "{{city}}（{{country}}）PM2.5 {{pm}} μg/m³、US AQI {{aqi}}（{{level}}）、観測時刻 {{time}}。クリックでこの都市へ移動します",
  ),

  // ── 大气：AQI 等级（US EPA 标准译名）──
  aqiGood: r("优", "Good", "良好"),
  aqiModerate: r("中等", "Moderate", "普通"),
  aqiSensitive: r("对敏感人群不健康", "Unhealthy for sensitive groups", "敏感な人には不健康"),
  aqiUnhealthy: r("不健康", "Unhealthy", "不健康"),
  aqiVeryUnhealthy: r("非常不健康", "Very unhealthy", "非常に不健康"),
  aqiHazardous: r("有害", "Hazardous", "危険"),

  // ── 大气：卫星与遥感图层 ──
  satelliteSection: r("卫星与遥感图层", "Satellite and remote-sensing layers", "衛星・リモートセンシングレイヤー"),
  satelliteNote: r(
    "与图层面板同步；温度/降水/云量/气压同一时间只能开一个",
    "Synced with the layer panel; only one of temperature / precipitation / cloud cover / pressure can be on at a time",
    "レイヤーパネルと同期します。気温・降水・雲量・気圧は同時に 1 つだけ有効にできます",
  ),
};
