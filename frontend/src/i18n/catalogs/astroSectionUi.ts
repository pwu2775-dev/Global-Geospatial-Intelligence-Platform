import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const ASTRO_SECTION_TEXT: Record<string, Trio> = {
  astronomyAndLightPollutionAnalysis: r("天文与光污染分析", "Astronomy and light pollution analysis", "天文学と光害分析"),
  analysisTarget: r("分析对象 = 当前视野中心。移动地图后自动重算。", "Analysis target = current map center. Recalculates automatically when map is moved.", "分析対象 = 現在の地図中心。地図を動かすと自動的に再計算されます。"),
  moonPhase: r("月相 · 照亮 {{v1}}%", "Moon phase · illuminated {{v1}}%", "月相 · 照明 {{v1}}%"),
  lightPollutionBrightness: r("光污染亮度{{v1}}", "Light pollution brightness {{v1}}", "光害の明るさ {{v1}}"),
  starGazingIndex: r("观星指数", "Stargazing Index", "観星指数"),
  lightPollutionLevel: r("光污染等级", "Light pollution level", "光害レベル"),
  blackMarble2016: r("Black Marble 2016 夜光估算（调色口径，非现场测量）——区域分布可开启「夜光/光污染」叠加层查看", "Black Marble 2016 night light estimate (color scale, not actual measurement) — distribution can be viewed in the “Night Light/Light Pollution” overlay layer", "Black Marble 2016 夜光推定（色調範囲、実測値ではない）——分布は「夜光/光害」オーバーレイレイヤーで確認できます"),
  astronomicalTwilight: r("今晚暗窗（天文晨昏之间）", "Tonight's dark window (astronomical twilight)", "本日の天文的明け方・日没（天文的明るさの間）"),
  none: r("无", "None", "なし"),
  astronomicalTwilightStartEnd: r("天文晨影始 / 昏影终", "Astronomical dawn / dusk", "天文的明け方 / 日没"),
  noAstronomicalTwilight: r("无（高纬夏季）", "None (high latitude summer)", "なし（高緯度の夏）"),
  officialLunarSolarEvent: r("官方日月事件（MET Norway · JPL 星历）", "Official Lunar-Solar Events (MET Norway · JPL Ephemeris)", "公式の日月イベント（MET Norway · JPL 星暦）"),
  moonriseMoonset: r("月出 / 月落", "Moonrise / Moonset", "月出 / 月没"),
  moonriseMoonsetAzimuth: r("月出 / 月落方位", "Moonrise / Moonset Azimuth", "月出 / 月没方位"),
  officialLunarPhase: r("官方月相", "Official Lunar Phase", "公式の月相"),
  moonTransit: r("月亮中天", "Moon Transit", "月中天"),
  sunTransit: r("太阳中天", "Sun Transit", "日中天"),
  sunriseSunsetAzimuth: r("日出 / 日落方位", "Sunrise / Sunset Azimuth", "日出 / 日没方位"),
  timeFormat: r("；时间按", "; Time in", "；時間は"),
  displayApproximation: r("显示，与上方本地近似历算口径不同，数值差异属正常", "Display, and above local approximate calculation aperture differs, numerical difference is normal", "表示、上部のローカル近似計算口径が異なる場合、数値の差異は正常です"),
  future30DaysMoonIlluminationCurve: r("未来 30 天月照曲线（%)", "Future 30 Days Moon Illumination Curve (%)", "未来30日間の月の照度曲線（%）"),
  moonIlluminationPercentage: r("{{v1}}：照亮 {{v2}}%", "{{v1}}: Illuminating {{v2}}%", "{{v1}}：{{v2}}% 照明"),
  today: r("今天", "Today", "今日"),
  messageDays: r("天", "days", "日"),
  futureMajorPhases: r("未来主相位（点击定位视野中心时刻）", "Future Major Phases (click to center view at the moment)", "未来の主要な位相（クリックしてビューの中心をその瞬間に設定）"),
  lunarPhaseTwilight: r("月相与晨昏蒙影为本地天文历算（±2 分钟级）；官方日月事件来自 MET Norway Sunrise 3.0（CC BY 4.0 / NLOD）；光污染为 Black Marble 2016 夜光估算。", "Lunar phase and twilight are local astronomical calculations (±2 minute level); official lunar-solar events from MET Norway Sunrise 3.0 (CC BY 4.0 / NLOD); light pollution is Black Marble 2016 night light estimation.", "月相と昏明期はローカルの天文学的計算（±2分程度）；公式の日月イベントはMET Norway Sunrise 3.0（CC BY 4.0 / NLOD）から；光害はBlack Marble 2016の夜間照明推定です。"),
};
