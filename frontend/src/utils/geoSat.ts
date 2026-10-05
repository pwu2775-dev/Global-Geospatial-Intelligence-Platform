/**
 * 静止卫星云图（NASA GIBS）：目录、帧时刻序列、瓦片 URL。纯函数，便于测试。
 * 瓦片为网络墨卡托 WMTS（GoogleMapsCompatible），浏览器直连 GIBS，无需密钥。
 * 帧间隔 10 分钟；GIBS 相对实际拍摄约有 1 小时延迟，最新时刻由后端 /weather/geosat/latest 给出。
 */

export type SatId = "goes-east" | "goes-west" | "himawari";
export type ProductId = "geocolor" | "visible" | "cleanir" | "airmass";

export const STEP_MIN = 10;
const STEP_MS = STEP_MIN * 60_000;

export interface SatProduct { id: ProductId; label: string; hint: string; layer: string; maxZoom: number }
export interface Satellite { id: SatId; label: string; region: string; products: SatProduct[] }

const p = (id: ProductId, label: string, hint: string, layer: string, maxZoom: number): SatProduct => ({ id, label, hint, layer, maxZoom });

export const SATELLITES: Satellite[] = [
  {
    id: "goes-east", label: "GOES-East", region: "美洲东部与大西洋（约 75°W）",
    products: [
      p("geocolor", "真彩色", "日间真彩、夜间红外合成", "GOES-East_ABI_GeoColor", 7),
      p("visible", "可见光", "红光波段 1 km，仅日间有图", "GOES-East_ABI_Band2_Red_Visible_1km", 7),
      p("cleanir", "干净红外", "Band 13，云顶温度，昼夜皆可", "GOES-East_ABI_Band13_Clean_Infrared", 6),
      p("airmass", "空气质量合成", "Air Mass RGB，气团/急流/气旋", "GOES-East_ABI_Air_Mass", 6),
    ],
  },
  {
    id: "goes-west", label: "GOES-West", region: "东太平洋与美洲西部（约 137°W）",
    products: [
      p("geocolor", "真彩色", "日间真彩、夜间红外合成", "GOES-West_ABI_GeoColor", 7),
      p("visible", "可见光", "红光波段 1 km，仅日间有图", "GOES-West_ABI_Band2_Red_Visible_1km", 7),
      p("cleanir", "干净红外", "Band 13，云顶温度，昼夜皆可", "GOES-West_ABI_Band13_Clean_Infrared", 6),
      p("airmass", "空气质量合成", "Air Mass RGB，气团/急流/气旋", "GOES-West_ABI_Air_Mass", 6),
    ],
  },
  {
    id: "himawari", label: "Himawari-9（葵花）", region: "西太平洋、东亚与澳洲（约 140.7°E）",
    products: [
      p("visible", "可见光", "红光波段 1 km，仅日间有图", "Himawari_AHI_Band3_Red_Visible_1km", 7),
      p("cleanir", "干净红外", "Band 13，云顶温度，昼夜皆可", "Himawari_AHI_Band13_Clean_Infrared", 6),
      p("airmass", "空气质量合成", "Air Mass RGB，气团/急流/气旋", "Himawari_AHI_Air_Mass", 6),
    ],
  },
];

export const findSat = (id: SatId) => SATELLITES.find((s) => s.id === id)!;
export const findProduct = (sat: SatId, prod: ProductId) => findSat(sat).products.find((x) => x.id === prod);

/** 换卫星后若当前产品不存在（如 Himawari 没有真彩色）则退到第一个产品 */
export const productOrDefault = (sat: SatId, prod: ProductId): ProductId => findProduct(sat, prod)?.id ?? findSat(sat).products[0].id;

/** 从最新时刻往前 spanHours 小时，按 10 分钟一帧，返回升序 ISO 列表（含最新一帧）。 */
export function frameTimes(latestIso: string, spanHours: number): string[] {
  const end = Date.parse(latestIso);
  if (!Number.isFinite(end)) return [];
  const n = Math.max(1, Math.round((spanHours * 60) / STEP_MIN));
  const out: string[] = [];
  for (let k = n - 1; k >= 0; k--) out.push(new Date(end - k * STEP_MS).toISOString().replace(".000Z", "Z"));
  return out;
}

/**
 * 哪些帧此刻需要真的加载瓦片。
 *
 * 每帧一个 raster 源+图层，原先不管播不播放，跨度内全部帧（最多 36 个）都保持可见、只是透明度为 0，
 * MapLibre 仍会为每个源逐个请求/上传瓦片——平移一下就是几十份瓦片负载（实测它是 26 个栅格图层里最大的一块开销）。
 * 现在：播放时全部帧（预加载，才不会卡在空白帧）；暂停时只要当前帧及前后各 radius 帧（单步、拖时间轴不闪）。
 * 单步按模 n 循环，所以窗口也首尾回绕。返回与帧等长的布尔数组。
 */
export function frameWindow(index: number, n: number, playing: boolean, radius = 1): boolean[] {
  if (n <= 0) return [];
  if (playing) return new Array(n).fill(true);
  const cur = Math.min(Math.max(0, Math.round(index)), n - 1);
  return Array.from({ length: n }, (_, i) => {
    const d = Math.abs(i - cur);
    return Math.min(d, n - d) <= radius;
  });
}

export function tileUrl(product: SatProduct, timeIso: string): string {
  return `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/${product.layer}/default/${timeIso}/GoogleMapsCompatible_Level${product.maxZoom}/{z}/{y}/{x}.png`;
}

/** "2026-09-26T14:10:00Z" → "09-26 14:10 UTC" */
export function fmtUtc(iso: string): string {
  return `${iso.slice(5, 10)} ${iso.slice(11, 16)} UTC`;
}
