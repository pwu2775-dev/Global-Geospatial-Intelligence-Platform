import type { Language } from "../i18n/types";
import { currentLanguage } from "../i18n/store";
import { localeTag } from "../i18n/format";
import { cityEnglish, cityName, regionZh, weatherText } from "../i18n/catalogs/cities";

export interface WatchCity { id: string; name: string; english: string; region: string; lat: number; lon: number; timeZone: string }
export const MAX_WATCH_CITIES = 6;
// City-centre coordinates; IANA zones deliberately preserve DST and fractional offsets.
// 显示名不写在这里：按 id 到 i18n/catalogs/cities.ts 取三语名称。name/english/region 仍填中文与英文，供既有调用方与中文测试使用。
const rows: [string, number, number, string][] = [
  ["beijing", 39.9042, 116.4074, "Asia/Shanghai"],
  ["shanghai", 31.2304, 121.4737, "Asia/Shanghai"],
  ["guangzhou", 23.1291, 113.2644, "Asia/Shanghai"],
  ["shenzhen", 22.5431, 114.0579, "Asia/Shanghai"],
  ["hongkong", 22.3193, 114.1694, "Asia/Hong_Kong"],
  ["macau", 22.1987, 113.5439, "Asia/Macau"],
  ["taipei", 25.0330, 121.5654, "Asia/Taipei"],
  ["chengdu", 30.5728, 104.0668, "Asia/Shanghai"],
  ["chongqing", 29.5630, 106.5516, "Asia/Shanghai"],
  ["wuhan", 30.5928, 114.3055, "Asia/Shanghai"],
  ["hangzhou", 30.2741, 120.1551, "Asia/Shanghai"],
  ["nanjing", 32.0603, 118.7969, "Asia/Shanghai"],
  ["xian", 34.3416, 108.9398, "Asia/Shanghai"],
  ["tianjin", 39.3434, 117.3616, "Asia/Shanghai"],
  ["qingdao", 36.0671, 120.3826, "Asia/Shanghai"],
  ["urumqi", 43.8256, 87.6168, "Asia/Shanghai"],
  ["tokyo", 35.6762, 139.6503, "Asia/Tokyo"],
  ["seoul", 37.5665, 126.9780, "Asia/Seoul"],
  ["singapore", 1.3521, 103.8198, "Asia/Singapore"],
  ["bangkok", 13.7563, 100.5018, "Asia/Bangkok"],
  ["kualalumpur", 3.1390, 101.6869, "Asia/Kuala_Lumpur"],
  ["hanoi", 21.0278, 105.8342, "Asia/Ho_Chi_Minh"],
  ["manila", 14.5995, 120.9842, "Asia/Manila"],
  ["jakarta", -6.2088, 106.8456, "Asia/Jakarta"],
  ["delhi", 28.6139, 77.2090, "Asia/Kolkata"],
  ["mumbai", 19.0760, 72.8777, "Asia/Kolkata"],
  ["kathmandu", 27.7172, 85.3240, "Asia/Kathmandu"],
  ["dubai", 25.2048, 55.2708, "Asia/Dubai"],
  ["riyadh", 24.7136, 46.6753, "Asia/Riyadh"],
  ["istanbul", 41.0082, 28.9784, "Europe/Istanbul"],
  ["moscow", 55.7558, 37.6173, "Europe/Moscow"],
  ["london", 51.5074, -0.1278, "Europe/London"],
  ["paris", 48.8566, 2.3522, "Europe/Paris"],
  ["berlin", 52.5200, 13.4050, "Europe/Berlin"],
  ["rome", 41.9028, 12.4964, "Europe/Rome"],
  ["madrid", 40.4168, -3.7038, "Europe/Madrid"],
  ["newyork", 40.7128, -74.0060, "America/New_York"],
  ["losangeles", 34.0522, -118.2437, "America/Los_Angeles"],
  ["sanfrancisco", 37.7749, -122.4194, "America/Los_Angeles"],
  ["chicago", 41.8781, -87.6298, "America/Chicago"],
  ["toronto", 43.6532, -79.3832, "America/Toronto"],
  ["vancouver", 49.2827, -123.1207, "America/Vancouver"],
  ["mexicocity", 19.4326, -99.1332, "America/Mexico_City"],
  ["saopaulo", -23.5505, -46.6333, "America/Sao_Paulo"],
  ["buenosaires", -34.6037, -58.3816, "America/Argentina/Buenos_Aires"],
  ["cairo", 30.0444, 31.2357, "Africa/Cairo"],
  ["nairobi", -1.2921, 36.8219, "Africa/Nairobi"],
  ["johannesburg", -26.2041, 28.0473, "Africa/Johannesburg"],
  ["capetown", -33.9249, 18.4241, "Africa/Johannesburg"],
  ["sydney", -33.8688, 151.2093, "Australia/Sydney"],
  ["melbourne", -37.8136, 144.9631, "Australia/Melbourne"],
  ["auckland", -36.8485, 174.7633, "Pacific/Auckland"],
];
export const CITY_CATALOG: WatchCity[] = rows.map(([id, lat, lon, timeZone]) => ({
  id,
  name: cityName(id, "zh-CN"),
  english: cityEnglish(id),
  region: regionZh(id),
  lat, lon, timeZone,
}));
export const CITY_BY_ID: Record<string, WatchCity> = Object.fromEntries(CITY_CATALOG.map(c => [c.id, c]));
export function normalizeCityIds(value: unknown): string[] {
  return Array.isArray(value) ? [...new Set(value.filter((id): id is string => typeof id === "string" && Object.prototype.hasOwnProperty.call(CITY_BY_ID, id)))].slice(0, MAX_WATCH_CITIES) : [];
}
const formats = new Map<string, { time: Intl.DateTimeFormat; date: Intl.DateTimeFormat; offset: Intl.DateTimeFormat }>();
export function cityClock(timeZone: string, now: number, lang: Language = currentLanguage()) {
  const cacheKey = `${lang}\0${timeZone}`;
  let f = formats.get(cacheKey);
  if (!f) {
    const tag = localeTag(lang);
    f = {
      time: new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }),
      date: new Intl.DateTimeFormat(tag, { timeZone, year: "numeric", month: "numeric", day: "numeric", weekday: "short" }),
      offset: new Intl.DateTimeFormat("en-GB", { timeZone, timeZoneName: "shortOffset" }),
    };
    formats.set(cacheKey, f);
  }
  return { time: f.time.format(now), date: f.date.format(now), offset: (f.offset.formatToParts(now).find(p => p.type === "timeZoneName")?.value ?? "").replace("GMT", "UTC") };
}
export function weatherLabel(code: number | null | undefined, lang: Language = currentLanguage()): string {
  return weatherText(code, lang);
}
