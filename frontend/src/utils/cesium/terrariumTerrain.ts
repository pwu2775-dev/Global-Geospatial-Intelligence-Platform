/**
 * 把 AWS Terrarium PNG 瓦片适配成 Cesium 地形（原型）。
 *
 * Cesium 的 CesiumTerrainProvider 只吃 quantized-mesh / heightmap 的 layer.json 服务，
 * 不认 Terrain-RGB / Terrarium。这里用 CustomHeightmapTerrainProvider：每个瓦片回调里
 * 取 PNG -> 解码成米 -> 重采样成 (SAMPLES x SAMPLES) 高度图交给 Cesium 建网格。
 *
 * 瓦片坐标：Terrarium 是 Web Mercator XYZ（y=0 在北）。Cesium WebMercatorTilingScheme 的
 * tileXYToNativeRectangle 里 north = 顶 - y*瓦片高（@cesium/engine/Source/Core/WebMercatorTilingScheme.js:198），
 * 即 y=0 同样在北、level 0 为 1x1，所以 (x, y, level) 与 XYZ 一一对应，无需翻转（测试里有断言）。
 *
 * 已知限制（原型）：
 *  - 高度图相邻瓦片边缘样本各取各的（本瓦片边缘处的重采样值），同一条边两侧数值来自不同源瓦片，
 *    且双线性与 Cesium 自带 skirt 并存时，高分辨率下接缝处可能有轻微台阶；
 *  - 无顶点法线（光照用椭球法线，起伏阴影弱）、无水面掩膜；
 *  - z≤12 用 Mapterhorn（全球覆盖、更快），z13 用 AWS；Mapterhorn 更深的高精度数据需要逐瓦片探测覆盖，原型没接；
 *  - 每瓦片 65x65 采样，源图 256x256 被降采样，细节低于二维 MapLibre 的地形。
 */

import { CustomHeightmapTerrainProvider, WebMercatorTilingScheme } from "cesium";

/** 来自 components/MapView/TerrainLayer.tsx:29-38（awsDemSpec）：AWS Terrarium 瓦片模板 */
export const TERRARIUM_URL = "https://elevation-tiles-prod.s3.amazonaws.com/terrarium/{z}/{x}/{y}.png";
/** Terrarium 数据实际最深 z15；二维 awsDemSpec 声明 maxzoom 13，三维先取 13 与二维一致（更深只会多请求、收益小） */
export const TERRARIUM_MAX_LEVEL = 13;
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
 * 同时在途的瓦片请求上限；超出时回调返回 undefined，Cesium 会稍后重试（CustomHeightmapTerrainProvider.requestTileGeometry 的约定）。
 * 原先 8：单瓦片 0.4–0.7s 时每秒只能取 ~12 张，全球视角一屏要几十张，地形会排队好几秒。
 */
export const MAX_CONCURRENT = 24;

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

/**
 * 双线性重采样到 outSize x outSize（行主序，第 0 行在北）。
 * 对齐约定：输出样本 i 落在瓦片的几何位置 i/(outSize-1)（0=瓦片边缘，1=对侧边缘，
 * Cesium 高度图第一/最后样本正好在瓦片边上）；源像素 j 的中心在几何位置 (j+0.5)/srcW。
 * 故源坐标 u = i/(outSize-1)*srcW - 0.5，并夹到 [0, srcW-1]：
 *   - 四个输出角点精确等于源图四角像素值；
 *   - outSize 为奇数时中点 = 源图中心（srcW 偶数时为中间两像素的平均）。
 * 非有限值（NaN/Infinity）按 0 处理，避免污染 Cesium 网格包围盒。
 */
export function resampleHeights(src: Float32Array, srcW: number, srcH: number, outSize: number): Float32Array {
  if (!(outSize >= 2) || !Number.isInteger(outSize)) throw new Error("resampleHeights: outSize 必须是 >=2 的整数");
  if (srcW < 1 || srcH < 1 || src.length < srcW * srcH) throw new Error("resampleHeights: 源尺寸与数据长度不符");
  const out = new Float32Array(outSize * outSize);
  const at = (x: number, y: number) => {
    const v = src[y * srcW + x];
    return Number.isFinite(v) ? v : 0;
  };
  const clamp = (v: number, hi: number) => (v < 0 ? 0 : v > hi ? hi : v);
  for (let j = 0; j < outSize; j++) {
    const v = clamp((j / (outSize - 1)) * srcH - 0.5, srcH - 1);
    const y0 = Math.floor(v), y1 = Math.min(y0 + 1, srcH - 1), fy = v - y0;
    for (let i = 0; i < outSize; i++) {
      const u = clamp((i / (outSize - 1)) * srcW - 0.5, srcW - 1);
      const x0 = Math.floor(u), x1 = Math.min(x0 + 1, srcW - 1), fx = u - x0;
      const top = at(x0, y0) * (1 - fx) + at(x1, y0) * fx;
      const bot = at(x0, y1) * (1 - fx) + at(x1, y1) * fx;
      out[j * outSize + i] = top * (1 - fy) + bot * fy;
    }
  }
  return out;
}

export interface TilePixels { rgba: Uint8ClampedArray; width: number; height: number }

/**
 * 加载并解码一张 PNG。404 -> null（该处无数据，按平地处理）；网络错误/其他状态码 -> 抛错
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
  maxLevel?: number;
  samples?: number;
  maxConcurrent?: number;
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

/** 创建 Terrarium 地形提供者。全程不依赖 Cesium ion。 */
export function createTerrariumTerrainProvider(opts: TerrariumOptions = {}): CustomHeightmapTerrainProvider {
  const urlOf = opts.urlTemplate
    ? (x: number, y: number, z: number) => tileUrl(opts.urlTemplate!, x, y, z)
    : defaultTileUrl;
  const maxLevel = opts.maxLevel ?? TERRARIUM_MAX_LEVEL;
  const samples = opts.samples ?? HEIGHTMAP_SAMPLES;
  const maxConcurrent = opts.maxConcurrent ?? MAX_CONCURRENT;
  const load = opts.load ?? ((u: string) => loadTilePixels(u));
  let inflight = 0;

  const provider = new CustomHeightmapTerrainProvider({
    width: samples,
    height: samples,
    tilingScheme: new WebMercatorTilingScheme(),
    credit: "© Mapterhorn · © AWS Terrain Tiles",
    callback: (x, y, level) => {
      // 返回 undefined = "请求过多，稍后重试"（同一 d.ts：requestTileGeometry 注释）
      if (inflight >= maxConcurrent) return undefined;
      inflight++;
      return load(urlOf(x, y, level))
        .then((px) => {
          if (!px) return new Float32Array(samples * samples); // 404：无数据，平地
          return resampleHeights(decodeTerrarium(px.rgba, px.width, px.height), px.width, px.height, samples);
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
