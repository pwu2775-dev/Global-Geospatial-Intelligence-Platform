export interface WatchCity { id: string; name: string; english: string; region: string; lat: number; lon: number; timeZone: string }
export const MAX_WATCH_CITIES = 8;
// City-centre coordinates; IANA zones deliberately preserve DST and fractional offsets.
const rows: [string, string, string, string, number, number, string][] = [
  ["beijing", "北京", "Beijing", "中国", 39.9042, 116.4074, "Asia/Shanghai"],
  ["shanghai", "上海", "Shanghai", "中国", 31.2304, 121.4737, "Asia/Shanghai"],
  ["guangzhou", "广州", "Guangzhou", "中国", 23.1291, 113.2644, "Asia/Shanghai"],
  ["shenzhen", "深圳", "Shenzhen", "中国", 22.5431, 114.0579, "Asia/Shanghai"],
  ["hongkong", "香港", "Hong Kong", "中国", 22.3193, 114.1694, "Asia/Hong_Kong"],
  ["macau", "澳门", "Macau", "中国", 22.1987, 113.5439, "Asia/Macau"],
  ["taipei", "台北", "Taipei", "中国", 25.0330, 121.5654, "Asia/Taipei"],
  ["chengdu", "成都", "Chengdu", "中国", 30.5728, 104.0668, "Asia/Shanghai"],
  ["chongqing", "重庆", "Chongqing", "中国", 29.5630, 106.5516, "Asia/Shanghai"],
  ["wuhan", "武汉", "Wuhan", "中国", 30.5928, 114.3055, "Asia/Shanghai"],
  ["hangzhou", "杭州", "Hangzhou", "中国", 30.2741, 120.1551, "Asia/Shanghai"],
  ["nanjing", "南京", "Nanjing", "中国", 32.0603, 118.7969, "Asia/Shanghai"],
  ["xian", "西安", "Xi'an", "中国", 34.3416, 108.9398, "Asia/Shanghai"],
  ["tianjin", "天津", "Tianjin", "中国", 39.3434, 117.3616, "Asia/Shanghai"],
  ["qingdao", "青岛", "Qingdao", "中国", 36.0671, 120.3826, "Asia/Shanghai"],
  ["urumqi", "乌鲁木齐", "Urumqi", "中国", 43.8256, 87.6168, "Asia/Shanghai"],
  ["tokyo", "东京", "Tokyo", "日本", 35.6762, 139.6503, "Asia/Tokyo"],
  ["seoul", "首尔", "Seoul", "韩国", 37.5665, 126.9780, "Asia/Seoul"],
  ["singapore", "新加坡", "Singapore", "新加坡", 1.3521, 103.8198, "Asia/Singapore"],
  ["bangkok", "曼谷", "Bangkok", "泰国", 13.7563, 100.5018, "Asia/Bangkok"],
  ["kualalumpur", "吉隆坡", "Kuala Lumpur", "马来西亚", 3.1390, 101.6869, "Asia/Kuala_Lumpur"],
  ["hanoi", "河内", "Hanoi", "越南", 21.0278, 105.8342, "Asia/Ho_Chi_Minh"],
  ["manila", "马尼拉", "Manila", "菲律宾", 14.5995, 120.9842, "Asia/Manila"],
  ["jakarta", "雅加达", "Jakarta", "印度尼西亚", -6.2088, 106.8456, "Asia/Jakarta"],
  ["delhi", "新德里", "New Delhi", "印度", 28.6139, 77.2090, "Asia/Kolkata"],
  ["mumbai", "孟买", "Mumbai", "印度", 19.0760, 72.8777, "Asia/Kolkata"],
  ["kathmandu", "加德满都", "Kathmandu", "尼泊尔", 27.7172, 85.3240, "Asia/Kathmandu"],
  ["dubai", "迪拜", "Dubai", "阿联酋", 25.2048, 55.2708, "Asia/Dubai"],
  ["riyadh", "利雅得", "Riyadh", "沙特阿拉伯", 24.7136, 46.6753, "Asia/Riyadh"],
  ["istanbul", "伊斯坦布尔", "Istanbul", "土耳其", 41.0082, 28.9784, "Europe/Istanbul"],
  ["moscow", "莫斯科", "Moscow", "俄罗斯", 55.7558, 37.6173, "Europe/Moscow"],
  ["london", "伦敦", "London", "英国", 51.5074, -0.1278, "Europe/London"],
  ["paris", "巴黎", "Paris", "法国", 48.8566, 2.3522, "Europe/Paris"],
  ["berlin", "柏林", "Berlin", "德国", 52.5200, 13.4050, "Europe/Berlin"],
  ["rome", "罗马", "Rome", "意大利", 41.9028, 12.4964, "Europe/Rome"],
  ["madrid", "马德里", "Madrid", "西班牙", 40.4168, -3.7038, "Europe/Madrid"],
  ["newyork", "纽约", "New York", "美国", 40.7128, -74.0060, "America/New_York"],
  ["losangeles", "洛杉矶", "Los Angeles", "美国", 34.0522, -118.2437, "America/Los_Angeles"],
  ["sanfrancisco", "旧金山", "San Francisco", "美国", 37.7749, -122.4194, "America/Los_Angeles"],
  ["chicago", "芝加哥", "Chicago", "美国", 41.8781, -87.6298, "America/Chicago"],
  ["toronto", "多伦多", "Toronto", "加拿大", 43.6532, -79.3832, "America/Toronto"],
  ["vancouver", "温哥华", "Vancouver", "加拿大", 49.2827, -123.1207, "America/Vancouver"],
  ["mexicocity", "墨西哥城", "Mexico City", "墨西哥", 19.4326, -99.1332, "America/Mexico_City"],
  ["saopaulo", "圣保罗", "São Paulo", "巴西", -23.5505, -46.6333, "America/Sao_Paulo"],
  ["buenosaires", "布宜诺斯艾利斯", "Buenos Aires", "阿根廷", -34.6037, -58.3816, "America/Argentina/Buenos_Aires"],
  ["cairo", "开罗", "Cairo", "埃及", 30.0444, 31.2357, "Africa/Cairo"],
  ["nairobi", "内罗毕", "Nairobi", "肯尼亚", -1.2921, 36.8219, "Africa/Nairobi"],
  ["johannesburg", "约翰内斯堡", "Johannesburg", "南非", -26.2041, 28.0473, "Africa/Johannesburg"],
  ["capetown", "开普敦", "Cape Town", "南非", -33.9249, 18.4241, "Africa/Johannesburg"],
  ["sydney", "悉尼", "Sydney", "澳大利亚", -33.8688, 151.2093, "Australia/Sydney"],
  ["melbourne", "墨尔本", "Melbourne", "澳大利亚", -37.8136, 144.9631, "Australia/Melbourne"],
  ["auckland", "奥克兰", "Auckland", "新西兰", -36.8485, 174.7633, "Pacific/Auckland"],
];
export const CITY_CATALOG: WatchCity[] = rows.map(([id, name, english, region, lat, lon, timeZone]) => ({ id, name, english, region, lat, lon, timeZone }));
export const CITY_BY_ID: Record<string, WatchCity> = Object.fromEntries(CITY_CATALOG.map(c => [c.id, c]));
export function normalizeCityIds(value: unknown): string[] {
  return Array.isArray(value) ? [...new Set(value.filter((id): id is string => typeof id === "string" && Object.prototype.hasOwnProperty.call(CITY_BY_ID, id)))].slice(0, MAX_WATCH_CITIES) : [];
}
const formats = new Map<string, { time: Intl.DateTimeFormat; date: Intl.DateTimeFormat; offset: Intl.DateTimeFormat }>();
export function cityClock(timeZone: string, now: number) {
  let f = formats.get(timeZone);
  if (!f) {
    f = {
      time: new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }),
      date: new Intl.DateTimeFormat("zh-CN", { timeZone, year: "numeric", month: "numeric", day: "numeric", weekday: "short" }),
      offset: new Intl.DateTimeFormat("en-GB", { timeZone, timeZoneName: "shortOffset" }),
    };
    formats.set(timeZone, f);
  }
  return { time: f.time.format(now), date: f.date.format(now), offset: (f.offset.formatToParts(now).find(p => p.type === "timeZoneName")?.value ?? "").replace("GMT", "UTC") };
}
export function weatherLabel(code: number | null | undefined): string {
  if (code == null) return "天气未知";
  if (code === 0) return "晴";
  if (code === 1) return "大致晴朗";
  if (code === 2) return "局部多云";
  if (code === 3) return "阴天";
  if (code === 45 || code === 48) return "雾";
  if ([51, 53, 55].includes(code)) return "毛毛雨";
  if ([56, 57, 66, 67].includes(code)) return "冻雨";
  if ([61, 63, 65].includes(code)) return "雨";
  if ([71, 73, 75, 77].includes(code)) return "雪";
  if ([80, 81, 82].includes(code)) return "阵雨";
  if ([85, 86].includes(code)) return "阵雪";
  if ([95, 96, 99].includes(code)) return "雷暴";
  return "天气未知";
}
