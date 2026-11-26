/**
 * 关注城市、地区与城市栏天气的三语显示名。
 * 城市用通行译名；没有通行日文汉字时用片假名，不自造简体字形。
 * id 与 utils/cityWatch.ts、utils/cityLandmarks.ts 的键一致。
 * 地标名不在这张表里：见 catalogs/cityLandmarks.ts（稳定 id + 三语映射）。
 */

import type { Language } from "../types";
import { textOf, type Trio } from "../catalog";

type CityRow = Trio & { region: string };

export const CITIES: Record<string, CityRow> = {
  beijing: { "zh-CN": "北京", en: "Beijing", ja: "北京", region: "cn" },
  shanghai: { "zh-CN": "上海", en: "Shanghai", ja: "上海", region: "cn" },
  guangzhou: { "zh-CN": "广州", en: "Guangzhou", ja: "広州", region: "cn" },
  shenzhen: { "zh-CN": "深圳", en: "Shenzhen", ja: "深セン", region: "cn" },
  hongkong: { "zh-CN": "香港", en: "Hong Kong", ja: "香港", region: "cn" },
  macau: { "zh-CN": "澳门", en: "Macau", ja: "マカオ", region: "cn" },
  taipei: { "zh-CN": "台北", en: "Taipei", ja: "台北", region: "cn" },
  chengdu: { "zh-CN": "成都", en: "Chengdu", ja: "成都", region: "cn" },
  chongqing: { "zh-CN": "重庆", en: "Chongqing", ja: "重慶", region: "cn" },
  wuhan: { "zh-CN": "武汉", en: "Wuhan", ja: "武漢", region: "cn" },
  hangzhou: { "zh-CN": "杭州", en: "Hangzhou", ja: "杭州", region: "cn" },
  nanjing: { "zh-CN": "南京", en: "Nanjing", ja: "南京", region: "cn" },
  xian: { "zh-CN": "西安", en: "Xi'an", ja: "西安", region: "cn" },
  tianjin: { "zh-CN": "天津", en: "Tianjin", ja: "天津", region: "cn" },
  qingdao: { "zh-CN": "青岛", en: "Qingdao", ja: "青島", region: "cn" },
  urumqi: { "zh-CN": "乌鲁木齐", en: "Urumqi", ja: "ウルムチ", region: "cn" },
  tokyo: { "zh-CN": "东京", en: "Tokyo", ja: "東京", region: "jp" },
  seoul: { "zh-CN": "首尔", en: "Seoul", ja: "ソウル", region: "kr" },
  singapore: { "zh-CN": "新加坡", en: "Singapore", ja: "シンガポール", region: "sg" },
  bangkok: { "zh-CN": "曼谷", en: "Bangkok", ja: "バンコク", region: "th" },
  kualalumpur: { "zh-CN": "吉隆坡", en: "Kuala Lumpur", ja: "クアラルンプール", region: "my" },
  hanoi: { "zh-CN": "河内", en: "Hanoi", ja: "ハノイ", region: "vn" },
  manila: { "zh-CN": "马尼拉", en: "Manila", ja: "マニラ", region: "ph" },
  jakarta: { "zh-CN": "雅加达", en: "Jakarta", ja: "ジャカルタ", region: "id" },
  delhi: { "zh-CN": "新德里", en: "New Delhi", ja: "ニューデリー", region: "in" },
  mumbai: { "zh-CN": "孟买", en: "Mumbai", ja: "ムンバイ", region: "in" },
  kathmandu: { "zh-CN": "加德满都", en: "Kathmandu", ja: "カトマンズ", region: "np" },
  dubai: { "zh-CN": "迪拜", en: "Dubai", ja: "ドバイ", region: "ae" },
  riyadh: { "zh-CN": "利雅得", en: "Riyadh", ja: "リヤド", region: "sa" },
  istanbul: { "zh-CN": "伊斯坦布尔", en: "Istanbul", ja: "イスタンブール", region: "tr" },
  moscow: { "zh-CN": "莫斯科", en: "Moscow", ja: "モスクワ", region: "ru" },
  london: { "zh-CN": "伦敦", en: "London", ja: "ロンドン", region: "gb" },
  paris: { "zh-CN": "巴黎", en: "Paris", ja: "パリ", region: "fr" },
  berlin: { "zh-CN": "柏林", en: "Berlin", ja: "ベルリン", region: "de" },
  rome: { "zh-CN": "罗马", en: "Rome", ja: "ローマ", region: "it" },
  madrid: { "zh-CN": "马德里", en: "Madrid", ja: "マドリード", region: "es" },
  newyork: { "zh-CN": "纽约", en: "New York", ja: "ニューヨーク", region: "us" },
  losangeles: { "zh-CN": "洛杉矶", en: "Los Angeles", ja: "ロサンゼルス", region: "us" },
  sanfrancisco: { "zh-CN": "旧金山", en: "San Francisco", ja: "サンフランシスコ", region: "us" },
  chicago: { "zh-CN": "芝加哥", en: "Chicago", ja: "シカゴ", region: "us" },
  toronto: { "zh-CN": "多伦多", en: "Toronto", ja: "トロント", region: "ca" },
  vancouver: { "zh-CN": "温哥华", en: "Vancouver", ja: "バンクーバー", region: "ca" },
  mexicocity: { "zh-CN": "墨西哥城", en: "Mexico City", ja: "メキシコシティ", region: "mx" },
  saopaulo: { "zh-CN": "圣保罗", en: "São Paulo", ja: "サンパウロ", region: "br" },
  buenosaires: { "zh-CN": "布宜诺斯艾利斯", en: "Buenos Aires", ja: "ブエノスアイレス", region: "ar" },
  cairo: { "zh-CN": "开罗", en: "Cairo", ja: "カイロ", region: "eg" },
  nairobi: { "zh-CN": "内罗毕", en: "Nairobi", ja: "ナイロビ", region: "ke" },
  johannesburg: { "zh-CN": "约翰内斯堡", en: "Johannesburg", ja: "ヨハネスブルグ", region: "za" },
  capetown: { "zh-CN": "开普敦", en: "Cape Town", ja: "ケープタウン", region: "za" },
  sydney: { "zh-CN": "悉尼", en: "Sydney", ja: "シドニー", region: "au" },
  melbourne: { "zh-CN": "墨尔本", en: "Melbourne", ja: "メルボルン", region: "au" },
  auckland: { "zh-CN": "奥克兰", en: "Auckland", ja: "オークランド", region: "nz" },
};

export const REGIONS: Record<string, Trio> = {
  cn: { "zh-CN": "中国", en: "China", ja: "中国" },
  jp: { "zh-CN": "日本", en: "Japan", ja: "日本" },
  kr: { "zh-CN": "韩国", en: "South Korea", ja: "韓国" },
  sg: { "zh-CN": "新加坡", en: "Singapore", ja: "シンガポール" },
  th: { "zh-CN": "泰国", en: "Thailand", ja: "タイ" },
  my: { "zh-CN": "马来西亚", en: "Malaysia", ja: "マレーシア" },
  vn: { "zh-CN": "越南", en: "Vietnam", ja: "ベトナム" },
  ph: { "zh-CN": "菲律宾", en: "Philippines", ja: "フィリピン" },
  id: { "zh-CN": "印度尼西亚", en: "Indonesia", ja: "インドネシア" },
  in: { "zh-CN": "印度", en: "India", ja: "インド" },
  np: { "zh-CN": "尼泊尔", en: "Nepal", ja: "ネパール" },
  ae: { "zh-CN": "阿联酋", en: "United Arab Emirates", ja: "アラブ首長国連邦" },
  sa: { "zh-CN": "沙特阿拉伯", en: "Saudi Arabia", ja: "サウジアラビア" },
  tr: { "zh-CN": "土耳其", en: "Turkey", ja: "トルコ" },
  ru: { "zh-CN": "俄罗斯", en: "Russia", ja: "ロシア" },
  gb: { "zh-CN": "英国", en: "United Kingdom", ja: "イギリス" },
  fr: { "zh-CN": "法国", en: "France", ja: "フランス" },
  de: { "zh-CN": "德国", en: "Germany", ja: "ドイツ" },
  it: { "zh-CN": "意大利", en: "Italy", ja: "イタリア" },
  es: { "zh-CN": "西班牙", en: "Spain", ja: "スペイン" },
  us: { "zh-CN": "美国", en: "United States", ja: "アメリカ" },
  ca: { "zh-CN": "加拿大", en: "Canada", ja: "カナダ" },
  mx: { "zh-CN": "墨西哥", en: "Mexico", ja: "メキシコ" },
  br: { "zh-CN": "巴西", en: "Brazil", ja: "ブラジル" },
  ar: { "zh-CN": "阿根廷", en: "Argentina", ja: "アルゼンチン" },
  eg: { "zh-CN": "埃及", en: "Egypt", ja: "エジプト" },
  ke: { "zh-CN": "肯尼亚", en: "Kenya", ja: "ケニア" },
  za: { "zh-CN": "南非", en: "South Africa", ja: "南アフリカ" },
  au: { "zh-CN": "澳大利亚", en: "Australia", ja: "オーストラリア" },
  nz: { "zh-CN": "新西兰", en: "New Zealand", ja: "ニュージーランド" },
};

export const WEATHER: Record<string, Trio> = {
  unknown: { "zh-CN": "天气未知", en: "Weather unknown", ja: "天気不明" },
  clear: { "zh-CN": "晴", en: "Clear", ja: "快晴" },
  mainly: { "zh-CN": "大致晴朗", en: "Mainly clear", ja: "ほぼ晴れ" },
  partly: { "zh-CN": "局部多云", en: "Partly cloudy", ja: "所により曇り" },
  overcast: { "zh-CN": "阴天", en: "Overcast", ja: "曇り" },
  fog: { "zh-CN": "雾", en: "Fog", ja: "霧" },
  drizzle: { "zh-CN": "毛毛雨", en: "Drizzle", ja: "霧雨" },
  freezing: { "zh-CN": "冻雨", en: "Freezing rain", ja: "凍雨" },
  rain: { "zh-CN": "雨", en: "Rain", ja: "雨" },
  snow: { "zh-CN": "雪", en: "Snow", ja: "雪" },
  showers: { "zh-CN": "阵雨", en: "Rain showers", ja: "にわか雨" },
  snowShowers: { "zh-CN": "阵雪", en: "Snow showers", ja: "にわか雪" },
  thunder: { "zh-CN": "雷暴", en: "Thunderstorm", ja: "雷雨" },
};

/** 城市栏界面文案（不含城市专名）。 */
export const CITY_UI: Record<string, Trio> = {
  ariaLocate: { "zh-CN": "定位{{name}}，查看当地时间和天气", en: "Locate {{name}} and view local time and weather", ja: "{{name}}へ移動し、現地時刻と天気を見る" },
  stale: { "zh-CN": "旧", en: "stale", ja: "古い" },
  wxUnavailable: { "zh-CN": "天气暂不可用", en: "Weather unavailable", ja: "天気を取得できません" },
  wxLoading: { "zh-CN": "天气加载中", en: "Loading weather", ja: "天気を読み込み中" },
  ariaLocal: { "zh-CN": "{{name}}当地情况", en: "Local conditions in {{name}}", ja: "{{name}}の現地状況" },
  wxFetching: { "zh-CN": "正在获取天气…", en: "Fetching weather…", ja: "天気を取得しています…" },
  feels: { "zh-CN": "体感温度", en: "Feels like", ja: "体感温度" },
  humidity: { "zh-CN": "相对湿度", en: "Humidity", ja: "相対湿度" },
  wind: { "zh-CN": "风速", en: "Wind", ja: "風速" },
  windDir: { "zh-CN": "风向", en: "Wind direction", ja: "風向" },
  gust: { "zh-CN": "阵风", en: "Gusts", ja: "突風" },
  precip: { "zh-CN": "降水", en: "Precipitation", ja: "降水" },
  pressure: { "zh-CN": "气压", en: "Pressure", ja: "気圧" },
  cloud: { "zh-CN": "云量", en: "Cloud cover", ja: "雲量" },
  refreshFailed: { "zh-CN": "刷新失败，显示上次数据", en: "Refresh failed; showing the last reading", ja: "更新に失敗しました。前回の値を表示しています" },
  noWx: { "zh-CN": "暂未获取到天气数据", en: "No weather data yet", ja: "まだ天気データがありません" },
  fetchedAt: { "zh-CN": "获取于 {{time}}", en: "Fetched at {{time}}", ja: "{{time}} に取得" },
  waiting: { "zh-CN": "等待天气数据", en: "Waiting for weather", ja: "天気データを待っています" },
  retryWx: { "zh-CN": "重试天气", en: "Retry weather", ja: "天気を再試行" },
  refreshWx: { "zh-CN": "刷新天气", en: "Refresh weather", ja: "天気を更新" },
  fetching: { "zh-CN": "获取中…", en: "Fetching…", ja: "取得中…" },
  retry: { "zh-CN": "重试", en: "Retry", ja: "再試行" },
  refresh: { "zh-CN": "刷新", en: "Refresh", ja: "更新" },
  nearCenter: { "zh-CN": "每 5 分钟刷新 · 城市中心附近", en: "Refreshes every 5 min · near the city centre", ja: "5 分ごとに更新 · 都心付近" },
  photoCredit: { "zh-CN": "地标照片来源", en: "Landmark photo credit", ja: "ランドマーク写真の出典" },
  locate: { "zh-CN": "定位城市", en: "Locate city", ja: "都市へ移動" },
  unfollow: { "zh-CN": "取消关注", en: "Unwatch", ja: "ウォッチ解除" },
  unfollowName: { "zh-CN": "取消关注{{name}}", en: "Unwatch {{name}}", ja: "{{name}}のウォッチを解除" },
  bar: { "zh-CN": "关注城市", en: "Watched cities", ja: "ウォッチ中の都市" },
  manage: { "zh-CN": "管理关注城市", en: "Manage watched cities", ja: "ウォッチ都市を管理" },
  manageTitle: { "zh-CN": "添加城市 / 设置城市栏", en: "Add a city / city bar settings", ja: "都市を追加 / 都市バーの設定" },
  cities: { "zh-CN": "城市", en: "Cities", ja: "都市" },
  addCity: { "zh-CN": "添加城市", en: "Add city", ja: "都市を追加" },
  barHidden: { "zh-CN": "城市栏已隐藏", en: "City bar hidden", ja: "都市バーは非表示" },
  pick: { "zh-CN": "选择关注城市", en: "Choose watched cities", ja: "ウォッチする都市を選ぶ" },
  closePick: { "zh-CN": "关闭城市选择", en: "Close city picker", ja: "都市の選択を閉じる" },
  showBar: { "zh-CN": "显示城市栏", en: "Show city bar", ja: "都市バーを表示" },
  searchAria: { "zh-CN": "搜索城市", en: "Search cities", ja: "都市を検索" },
  searchPh: { "zh-CN": "搜索城市（中文 / English）", en: "Search cities", ja: "都市を検索" },
  watch: { "zh-CN": "关注", en: "Watch", ja: "ウォッチ" },
  watchName: { "zh-CN": "{{verb}}{{name}}", en: "{{verb}} {{name}}", ja: "{{name}}を{{verb}}" },
  noMatch: { "zh-CN": "没有匹配的城市，试试中文或英文名称。", en: "No matching city. Try another name.", ja: "一致する都市がありません。別の名称を試してください。" },
  note: { "zh-CN": "选择会保存在本机。点击标签定位，悬停查看详情。最多关注 6 个城市（再多会被挤出顶栏）。", en: "Choices stay on this device. Click a chip to locate it; hover for details. At most 6 cities fit in the header.", ja: "選択はこの端末に保存されます。チップをクリックで移動、ホバーで詳細。ヘッダーには最大 6 都市です。" },
};

export function cityName(id: string, lang: Language): string {
  const row = CITIES[id];
  return textOf(lang, row, "cities", id, id);
}

export function cityRegion(id: string, lang: Language): string {
  const regionId = CITIES[id]?.region;
  return textOf(lang, regionId ? REGIONS[regionId] : undefined, "regions", regionId ?? id, "");
}

export function cityEnglish(id: string): string {
  return CITIES[id]?.en ?? id;
}

export function regionZh(id: string): string {
  const regionId = CITIES[id]?.region;
  return REGIONS[regionId]?.["zh-CN"] ?? "";
}

export function weatherKey(code: number | null | undefined): string {
  if (code == null) return "unknown";
  if (code === 0) return "clear";
  if (code === 1) return "mainly";
  if (code === 2) return "partly";
  if (code === 3) return "overcast";
  if (code === 45 || code === 48) return "fog";
  if (code === 51 || code === 53 || code === 55) return "drizzle";
  if (code === 56 || code === 57 || code === 66 || code === 67) return "freezing";
  if (code === 61 || code === 63 || code === 65) return "rain";
  if (code === 71 || code === 73 || code === 75 || code === 77) return "snow";
  if (code === 80 || code === 81 || code === 82) return "showers";
  if (code === 85 || code === 86) return "snowShowers";
  if (code === 95 || code === 96 || code === 99) return "thunder";
  return "unknown";
}

export function weatherText(code: number | null | undefined, lang: Language): string {
  const key = weatherKey(code);
  return textOf(lang, WEATHER[key], "weather", key);
}

/** 搜索框匹配：中文名、英文名、日文名、地区三语、id。 */
export function citySearchBlob(id: string): string {
  const c = CITIES[id];
  if (!c) return id;
  const r = REGIONS[c.region];
  return `${c["zh-CN"]} ${c.en} ${c.ja} ${r?.["zh-CN"] ?? ""} ${r?.en ?? ""} ${r?.ja ?? ""} ${id}`;
}
