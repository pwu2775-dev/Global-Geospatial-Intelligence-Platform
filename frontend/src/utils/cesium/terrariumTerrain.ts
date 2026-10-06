/**
 * 把 Terrarium 高程瓦片（Mapterhorn / AWS）适配成 Cesium 地形（原型）。
 *
 * Cesium 的 CesiumTerrainProvider 只吃 quantized-mesh / heightmap 的 layer.json 服务，
 * 不认 Terrain-RGB / Terrarium。这里用 CustomHeightmapTerrainProvider：每个瓦片回调里
 * 取 Terrarium 瓦片 -> 解码成米 -> 按经纬度采样成 (SAMPLES x SAMPLES) 高度图交给 Cesium 建网格。
 *
 * 瓦片方案用**经纬度**（GeographicTilingScheme，level 0 为 2x1、覆盖 ±90°），而不是 Web Mercator：
 * 地形提供者的瓦片方案决定了地球网格本身覆盖到哪里，Mercator 方案只到 ±85.05°，两极会留下一个
 * 透出太空的圆洞（拾取不到地表，鼠标也无法拖进去）。代价是每个经纬度瓦片要按经纬度去
 * Mercator 源瓦片里取样（tilesForGeoTile / heightsForGeoTile），源瓦片做了缓存复用。
 * 85.05° 以外没有源数据：从边界值线性过渡到极点高程（polarBlend），保证极点处收敛成一个点。
 *
 * 已知限制（原型）：
 *  - 相邻瓦片共享边上的样本取自同一位置，数值一致；但双线性与 Cesium skirt 并存，高分辨率下仍可能有细小台阶；
 *  - 无顶点法线（光照用椭球法线，起伏阴影弱）、无水面掩膜；
 *  - z≤12 用 Mapterhorn（全球覆盖、更快），z13 用 AWS；Mapterhorn 更深的高精度数据需要逐瓦片探测覆盖，原型没接；
 *  - 极冠（|纬度|>85.05°）没有真实高程，只是平滑过渡到常数。
 */

import { CustomHeightmapTerrainProvider, GeographicTilingScheme } from "cesium";
import { loadGeoid, type Geoid } from "./geoid";

/** 来自 components/MapView/TerrainLayer.tsx:29-38（awsDemSpec）：AWS Terrarium 瓦片模板 */
export const TERRARIUM_URL = "https://elevation-tiles-prod.s3.amazonaws.com/terrarium/{z}/{x}/{y}.png";
/**
 * 源瓦片最深 Mercator 级别：Mapterhorn z12（全球覆盖、平滑，约 19 m/像素）。不再用 AWS z13：
 * 东京实测 AWS z13 相邻像素最大差 42 m、高程最高 90 m（Mapterhorn z12 为 15 m / 35 m），噪声让影像贴在地形上"融化"。
 */
export const TERRARIUM_MAX_LEVEL = 12;
/** 经纬度最深 level：比源图再细一级（从 z12 源图双线性取样，网格更密、不引入噪声；每瓦片 65 样点，level 13 约 37 m 间距） */
export const GEO_MAX_LEVEL = TERRARIUM_MAX_LEVEL + 1;
/** 每瓦片高度图边长（Cesium 推荐 2^n+1） */
export const HEIGHTMAP_SAMPLES = 65;
/**
 * Mapterhorn（与二维 utils/demSource 同源，同为 Terrarium 编码、512px webp）在 z12 及以下全球覆盖，
 * 走 Cloudflare CDN：实测（2026-10-06，浏览器内绕缓存）单瓦片 ~400ms，AWS S3 ~650ms。
 * 地形瓦片是影像贴图的前置（该级地形到了才贴该级影像），这段延迟直接叠加在"转动后变清晰"的等待上。
 * z13 起 Mapterhorn 只在部分地区有数据且 404 不回退，所以 z13 仍用 AWS。
 */
export const MAPTERHORN_URL = "https://tiles.mapterhorn.com/{z}/{x}/{y}.webp";
export const MAPTERHORN_GLOBAL_MAX_LEVEL = 12;
/**
 * 同时在途的（经纬度）瓦片请求上限；超出时回调返回 undefined，Cesium 会稍后重试（CustomHeightmapTerrainProvider.requestTileGeometry 的约定）。
 * 原先 8：单瓦片 0.4–0.7s 时每秒只能取 ~12 张，全球视角一屏要几十张，地形会排队好几秒。
 */
export const MAX_CONCURRENT = 24;
/** 已解码源瓦片的缓存条数（Mapterhorn 512² Float32 约 1MB/张） */
export const SOURCE_CACHE_SIZE = 160;

/** Web Mercator 纬度上限 */
export const MERCATOR_MAX_LAT = 85.0511287798;
/** 极点高程：北极是海（海冰），南极点冰面约 2835 m */
export const POLE_HEIGHT_NORTH = 0;
export const POLE_HEIGHT_SOUTH = 2800;

/**
 * Terrarium 解码：高程(m) = R*256 + G + B/256 - 32768。
 * rgba 为 RGBA 顺序像素（canvas getImageData），长度须 >= width*height*4。
 */
export function decodeTerrarium(rgba: Uint8ClampedArray, width: number, height: number): Float32Array {
  const n = width * height;
  if (!Number.isInteger(n) || n < 0 || rgba.length < n * 4) {
    throw new Error(`decodeTerrarium: 像素数据长度 ${rgba.length} 不足 ${width}x${height}x4`);
  }
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const o = i * 4;
    out[i] = rgba[o] * 256 + rgba[o + 1] + rgba[o + 2] / 256 - 32768;
  }
  return out;
}

// ── 经纬度瓦片 ↔ Mercator 源瓦片（纯函数）──────────────────────────────────────

/** 经纬度瓦片范围（度），与 Cesium GeographicTilingScheme 一致：level L 为 2^(L+1) x 2^L，y=0 在北。 */
export function geoTileRect(x: number, y: number, level: number) {
  const span = 180 / 2 ** level;
  const west = -180 + x * span;
  const north = 90 - y * span;
  return { west, east: west + span, north, south: north - span };
}

/**
 * 取样用的 Mercator 级别：经纬度 level L 与 Mercator z=L+1 经度跨度相同；高纬 Mercator 瓦片在纬度方向
 * 被拉伸（每张覆盖的纬度约为经度跨度×cos），按 log2(1/cos) 降级，避免一张经纬度瓦片要取十几行源瓦片。
 */
export function mercatorZoomFor(level: number, centerLat: number, maxZoom: number): number {
  const c = Math.max(Math.cos((centerLat * Math.PI) / 180), 1e-6);
  const k = Math.floor(Math.log2(1 / c));
  return Math.max(0, Math.min(maxZoom, level + 1 - k));
}

/** 经纬度 -> Mercator 瓦片号与瓦片内比例（fx 向东、fy 向南，0..1）；纬度夹到 Mercator 范围。 */
export function mercatorLocate(lon: number, lat: number, z: number) {
  const n = 2 ** z;
  const la = Math.max(-MERCATOR_MAX_LAT, Math.min(MERCATOR_MAX_LAT, lat));
  const wx = ((lon + 180) / 360) * n;
  const wy = ((1 - Math.asinh(Math.tan((la * Math.PI) / 180)) / Math.PI) / 2) * n;
  const tx = Math.max(0, Math.min(n - 1, Math.floor(wx)));
  const ty = Math.max(0, Math.min(n - 1, Math.floor(wy)));
  return { tx, ty, fx: wx - tx, fy: wy - ty };
}

export interface HeightTile { heights: Float32Array; size: number }

/** 瓦片内双线性取样：像素中心在 (i+0.5)/size，越界夹到边缘像素；非有限值按 0。 */
export function sampleTile(t: HeightTile, fx: number, fy: number): number {
  const s = t.size;
  const clamp = (v: number) => (v < 0 ? 0 : v > s - 1 ? s - 1 : v);
  const u = clamp(fx * s - 0.5), v = clamp(fy * s - 0.5);
  const x0 = Math.floor(u), y0 = Math.floor(v);
  const x1 = Math.min(x0 + 1, s - 1), y1 = Math.min(y0 + 1, s - 1);
  const ax = u - x0, ay = v - y0;
  const at = (x: number, y: number) => { const h = t.heights[y * s + x]; return Number.isFinite(h) ? h : 0; };
  const top = at(x0, y0) * (1 - ax) + at(x1, y0) * ax;
  const bot = at(x0, y1) * (1 - ax) + at(x1, y1) * ax;
  return top * (1 - ay) + bot * ay;
}

/** 越过 Mercator 边界后，从边界高程线性过渡到极点高程（极点处所有经度收敛成同一个值）。 */
export function polarBlend(h: number, lat: number): number {
  const a = Math.abs(lat);
  if (a <= MERCATOR_MAX_LAT) return h;
  const t = Math.min(1, (a - MERCATOR_MAX_LAT) / (90 - MERCATOR_MAX_LAT));
  const pole = lat > 0 ? POLE_HEIGHT_NORTH : POLE_HEIGHT_SOUTH;
  return h * (1 - t) + pole * t;
}

/** 遍历经纬度瓦片的 samples x samples 采样点（行主序，第 0 行在北），给出所在源瓦片。 */
function forEachSample(
  x: number, y: number, level: number, samples: number, maxZoom: number,
  fn: (idx: number, lat: number, tx: number, ty: number, fx: number, fy: number, z: number, lon: number) => void,
) {
  const r = geoTileRect(x, y, level);
  const z = mercatorZoomFor(level, (r.north + r.south) / 2, maxZoom);
  const span = r.east - r.west;
  // 边上的样本向瓦片内侧挪一点点再定位源瓦片：正好落在源瓦片边界上的点归属内侧那张，
  // 否则会为一列/一行边界样本多取一整张源瓦片（取值仍在该瓦片边缘，结果相同）
  const eps = span * 1e-9;
  const n = samples - 1;
  for (let j = 0; j < samples; j++) {
    const lat = r.north - (j / n) * span;
    const latIn = Math.min(r.north - eps, Math.max(r.south + eps, lat));
    for (let i = 0; i < samples; i++) {
      const lon = r.west + (i / n) * span;
      const lonIn = Math.min(r.east - eps, Math.max(r.west + eps, lon));
      const p = mercatorLocate(lonIn, latIn, z);
      // 源瓦片内比例用真实（未挪动）的位置重算，保证共享边上的样本两侧取值一致
      const q = mercatorLocate(lon, lat, z);
      const fx = q.fx + (q.tx - p.tx), fy = q.fy + (q.ty - p.ty);
      fn(j * samples + i, lat, p.tx, p.ty, fx, fy, z, lon);
    }
  }
}

/** 一张经纬度瓦片需要的 Mercator 源瓦片（去重）。 */
export function tilesForGeoTile(x: number, y: number, level: number, samples: number, maxZoom: number) {
  const seen = new Map<string, { x: number; y: number; z: number }>();
  forEachSample(x, y, level, samples, maxZoom, (_i, _lat, tx, ty, _fx, _fy, z) => {
    const k = `${z}/${tx}/${ty}`;
    if (!seen.has(k)) seen.set(k, { x: tx, y: ty, z });
  });
  return [...seen.values()];
}

/**
 * 由已取到的源瓦片算出经纬度瓦片的高度图；getTile 返回 null（404/缺失）时该处按 0。
 * geoid：大地水准面起伏 N(经度, 纬度)。Terrarium 是海拔，Cesium 要椭球高，椭球高 = 海拔 + N（见 utils/cesium/geoid）。
 */
export function heightsForGeoTile(
  x: number, y: number, level: number, samples: number, maxZoom: number,
  getTile: (tx: number, ty: number, z: number) => HeightTile | null,
  geoid: Geoid = () => 0,
): Float32Array {
  const out = new Float32Array(samples * samples);
  forEachSample(x, y, level, samples, maxZoom, (idx, lat, tx, ty, fx, fy, z, lon) => {
    const t = getTile(tx, ty, z);
    out[idx] = polarBlend(t ? sampleTile(t, fx, fy) : 0, lat) + geoid(lon, lat);
  });
  return out;
}

// ── 取数 ─────────────────────────────────────────────────────────────────────

export interface TilePixels { rgba: Uint8ClampedArray; width: number; height: number }

/**
 * 加载并解码一张瓦片图片。404 -> null（该处无数据，按平地处理）；网络错误/其他状态码 -> 抛错
 * （Cesium 会把该瓦片标失败并用父级瓦片上采样，比塌成海平面更接近真实）。
 */
export async function loadTilePixels(url: string, signal?: AbortSignal): Promise<TilePixels | null> {
  const res = await fetch(url, { signal });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Terrarium ${res.status}`);
  const blob = await res.blob();
  // 关闭色彩转换/预乘，否则 RGB 编码的高程会被破坏
  const bmp = await createImageBitmap(blob, { premultiplyAlpha: "none", colorSpaceConversion: "none" });
  try {
    const canvas = new OffscreenCanvas(bmp.width, bmp.height);
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("OffscreenCanvas 2d 不可用");
    ctx.drawImage(bmp, 0, 0);
    const img = ctx.getImageData(0, 0, bmp.width, bmp.height);
    return { rgba: img.data, width: bmp.width, height: bmp.height };
  } finally {
    bmp.close();
  }
}

export interface TerrariumOptions {
  urlTemplate?: string;
  /** 经纬度瓦片最深 level */
  maxLevel?: number;
  samples?: number;
  maxConcurrent?: number;
  /** 大地水准面（测试可注入），默认加载 EGM96 */
  geoid?: () => Promise<Geoid>;
  /** 注入像素加载器（测试用），默认 loadTilePixels */
  load?: (url: string) => Promise<TilePixels | null>;
}

export function tileUrl(template: string, x: number, y: number, z: number): string {
  return template.replace("{z}", String(z)).replace("{x}", String(x)).replace("{y}", String(y));
}

/** 默认按级别选源：z≤12 Mapterhorn，更深 AWS（见 MAPTERHORN_URL 注释）。 */
export function defaultTileUrl(x: number, y: number, level: number): string {
  return tileUrl(level <= MAPTERHORN_GLOBAL_MAX_LEVEL ? MAPTERHORN_URL : TERRARIUM_URL, x, y, level);
}

/** 创建 Terrarium 地形提供者（经纬度瓦片方案，覆盖两极）。全程不依赖 Cesium ion。 */
export function createTerrariumTerrainProvider(opts: TerrariumOptions = {}): CustomHeightmapTerrainProvider {
  const urlOf = opts.urlTemplate
    ? (x: number, y: number, z: number) => tileUrl(opts.urlTemplate!, x, y, z)
    : defaultTileUrl;
  const maxLevel = opts.maxLevel ?? GEO_MAX_LEVEL;
  const samples = opts.samples ?? HEIGHTMAP_SAMPLES;
  const maxConcurrent = opts.maxConcurrent ?? MAX_CONCURRENT;
  const load = opts.load ?? ((u: string) => loadTilePixels(u));
  const geoidOf = opts.geoid ?? loadGeoid;
  let inflight = 0;

  // 源瓦片缓存（Map 按插入顺序，命中时挪到最后 = 简单 LRU）。失败的不缓存，下次可重试。
  const cache = new Map<string, Promise<HeightTile | null>>();
  const getSource = (x: number, y: number, z: number): Promise<HeightTile | null> => {
    const key = `${z}/${x}/${y}`;
    const hit = cache.get(key);
    if (hit) { cache.delete(key); cache.set(key, hit); return hit; }
    const p = load(urlOf(x, y, z)).then((px) => px
      ? { heights: decodeTerrarium(px.rgba, px.width, px.height), size: px.width }
      : null);
    p.catch(() => cache.delete(key));
    cache.set(key, p);
    while (cache.size > SOURCE_CACHE_SIZE) cache.delete(cache.keys().next().value!);
    return p;
  };

  const provider = new CustomHeightmapTerrainProvider({
    width: samples,
    height: samples,
    tilingScheme: new GeographicTilingScheme(),
    credit: "© Mapterhorn · © AWS Terrain Tiles",
    callback: (x, y, level) => {
      // 返回 undefined = "请求过多，稍后重试"（同一 d.ts：requestTileGeometry 注释）
      if (inflight >= maxConcurrent) return undefined;
      inflight++;
      const need = tilesForGeoTile(x, y, level, samples, TERRARIUM_MAX_LEVEL);
      return Promise.all([geoidOf(), Promise.all(need.map((t) => getSource(t.x, t.y, t.z)))])
        .then(([geoid, tiles]) => {
          const byKey = new Map(need.map((t, i) => [`${t.z}/${t.x}/${t.y}`, tiles[i]]));
          return heightsForGeoTile(x, y, level, samples, TERRARIUM_MAX_LEVEL,
            (tx, ty, z) => byKey.get(`${z}/${tx}/${ty}`) ?? null, geoid);
        })
        .finally(() => { inflight--; });
    },
  });

  // 超过数据最深级别：声明"无数据"，Cesium 直接用父级瓦片上采样，不再向下请求
  // （自定义提供者默认 getTileDataAvailable 返回 undefined = 不知道，会一路请求到不存在的级别）。
  // 依据 GlobeSurfaceTile.prepareNewTile：available === false -> 直接 FAILED 并上采样。
  provider.getTileDataAvailable = (_x: number, _y: number, level: number) => level <= maxLevel;
  return provider;
}
