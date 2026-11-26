/**
 * 静止卫星云图（NASA GIBS）：目录、帧时刻序列、瓦片 URL。纯函数，便于测试。
 * 瓦片为网络墨卡托 WMTS（GoogleMapsCompatible），浏览器直连 GIBS，无需密钥。
 * 帧间隔 10 分钟；GIBS 相对实际拍摄约有 1 小时延迟，最新时刻由后端 /weather/geosat/latest 给出。
 *
 * 卫星/通道的展示名与说明属于用户可见文案，统一放在 i18n/catalogs/geoSatUi 的三语表里，
 * 本文件只保留 id、瓦片图层名与缩放上限；渲染期用 satellitesFor(language) 取当前语言。
 */

import { SAT_PRODUCT_TEXT, SAT_REGION_TEXT, SAT_TEXT } from "../i18n/catalogs/geoSatUi";
import type { Trio } from "../i18n/catalog";
import type { Language } from "../i18n/types";

export type SatId = "goes-east" | "goes-west" | "himawari";
export type ProductId = "geocolor" | "visible" | "cleanir" | "airmass";

export const STEP_MIN = 10;
const STEP_MS = STEP_MIN * 60_000;

export interface SatProduct { id: ProductId; label: string; hint: string; layer: string; maxZoom: number }
export interface Satellite { id: SatId; label: string; region: string; products: SatProduct[] }

/** 与语言无关的结构：瓦片图层名与缩放上限。 */
interface ProductShape { id: ProductId; layer: string; maxZoom: number }
interface SatShape { id: SatId; products: ProductShape[] }

const pick = (row: Trio | undefined, language: Language): string => (!row ? "" : row[language] || row["zh-CN"]);

const SAT_SHAPES: SatShape[] = [
  {
    id: "goes-east",
    products: [
      { id: "geocolor", layer: "GOES-East_ABI_GeoColor", maxZoom: 7 },
      { id: "visible", layer: "GOES-East_ABI_Band2_Red_Visible_1km", maxZoom: 7 },
      { id: "cleanir", layer: "GOES-East_ABI_Band13_Clean_Infrared", maxZoom: 6 },
      { id: "airmass", layer: "GOES-East_ABI_Air_Mass", maxZoom: 6 },
    ],
  },
  {
    id: "goes-west",
    products: [
      { id: "geocolor", layer: "GOES-West_ABI_GeoColor", maxZoom: 7 },
      { id: "visible", layer: "GOES-West_ABI_Band2_Red_Visible_1km", maxZoom: 7 },
      { id: "cleanir", layer: "GOES-West_ABI_Band13_Clean_Infrared", maxZoom: 6 },
      { id: "airmass", layer: "GOES-West_ABI_Air_Mass", maxZoom: 6 },
    ],
  },
  {
    id: "himawari",
    products: [
      { id: "visible", layer: "Himawari_AHI_Band3_Red_Visible_1km", maxZoom: 7 },
      { id: "cleanir", layer: "Himawari_AHI_Band13_Clean_Infrared", maxZoom: 6 },
      { id: "airmass", layer: "Himawari_AHI_Air_Mass", maxZoom: 6 },
    ],
  },
];

const satText = SAT_TEXT as Record<string, Trio | undefined>;
const regionText = SAT_REGION_TEXT as Record<string, Trio | undefined>;
const productText = SAT_PRODUCT_TEXT as Record<string, { label: Trio; hint: Trio } | undefined>;

/** 按语言展开卫星目录（默认 zh-CN，与既有显示一致）。 */
export function satellitesFor(language: Language = "zh-CN"): Satellite[] {
  return SAT_SHAPES.map((sat) => ({
    id: sat.id,
    label: pick(satText[sat.id], language),
    region: pick(regionText[sat.id], language),
    products: sat.products.map((product) => {
      const text = productText[`${sat.id}.${product.id}`];
      return {
        id: product.id,
        layer: product.layer,
        maxZoom: product.maxZoom,
        label: pick(text?.label, language),
        hint: pick(text?.hint, language),
      };
    }),
  }));
}

/** 卫星目录（zh-CN 基准）。 */
export const SATELLITES: Satellite[] = satellitesFor("zh-CN");

export const findSat = (id: SatId, language: Language = "zh-CN") => satellitesFor(language).find((s) => s.id === id)!;
export const findProduct = (sat: SatId, prod: ProductId, language: Language = "zh-CN") =>
  findSat(sat, language).products.find((x) => x.id === prod);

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
