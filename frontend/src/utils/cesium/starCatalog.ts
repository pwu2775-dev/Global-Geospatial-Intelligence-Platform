/**
 * 三维星空的数据与样式（纯函数）：不用任何星空图片。做法与 NASA「Eyes on the Solar System」一致——
 * 真实星表（HYG：Hipparcos/Yale/Gliese 合并，约 10 万颗，J2000 赤经赤纬 + 视星等 + 色指数）画成锐利的点，
 * 银河弥散光不是贴图而是用星表自身的密度算出来的。图片贴图在高分屏上放大后必然发糊，点永远锐利。
 *
 * 二进制格式见 scripts/star_catalog.py：8 字节头（'STAR' + uint32 数量）+ 每颗 6 字节
 * （uint16 赤经、int16 赤纬、uint8 (星等+2)*20、uint8 (色指数+0.5)*80），按星等从亮到暗排序。
 */

export const CATALOG_HEADER_BYTES = 8;
export const RECORD_BYTES = 6;
/** ?v= 是星表版本号（更新星表时递增，穿透 HTTP 缓存）；同时避开 Vite 开发服务器对"启动后才新增的公共文件"返回 204 的坑 */
export const CATALOG_URL = "/stars/hyg-star.bin?v=1";

export interface StarCatalog {
  count: number;
  /** 赤经（弧度，0..2π） */ ra: Float32Array;
  /** 赤纬（弧度） */ dec: Float32Array;
  /** 视星等 */ mag: Float32Array;
  /** B-V 色指数 */ ci: Float32Array;
}

export function decodeCatalog(buf: ArrayBuffer): StarCatalog {
  if (buf.byteLength < CATALOG_HEADER_BYTES) throw new Error("星表文件太短");
  const dv = new DataView(buf);
  const magic = String.fromCharCode(dv.getUint8(0), dv.getUint8(1), dv.getUint8(2), dv.getUint8(3));
  if (magic !== "STAR") throw new Error("不是星表文件（头不匹配）");
  const count = dv.getUint32(4, true);
  if (buf.byteLength !== CATALOG_HEADER_BYTES + count * RECORD_BYTES) throw new Error("星表长度与头里的数量不符");
  const ra = new Float32Array(count), dec = new Float32Array(count), mag = new Float32Array(count), ci = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const o = CATALOG_HEADER_BYTES + i * RECORD_BYTES;
    ra[i] = (dv.getUint16(o, true) / 65535) * 2 * Math.PI;
    dec[i] = (dv.getInt16(o + 2, true) / 32767) * (Math.PI / 2);
    mag[i] = dv.getUint8(o + 4) / 20 - 2;
    ci[i] = dv.getUint8(o + 5) / 80 - 0.5;
  }
  return { count, ra, dec, mag, ci };
}

/** 已按星等排序：二分求"不暗于 maxMag 的前缀"有多长。 */
export function countUpToMag(cat: StarCatalog, maxMag: number): number {
  let lo = 0, hi = cat.count;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (cat.mag[mid] <= maxMag) lo = mid + 1; else hi = mid;
  }
  return lo;
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** B-V 色指数 → 黑体色温（Ballesteros 公式）→ 近似 sRGB（Tanner Helland 拟合），分量 0..1。 */
export function bvToRgb(bv: number): [number, number, number] {
  const b = Number.isFinite(bv) ? Math.max(-0.4, Math.min(2.0, bv)) : 0.65;
  const T = 4600 * (1 / (0.92 * b + 1.7) + 1 / (0.92 * b + 0.62));
  const t = Math.max(10, Math.min(400, T / 100));
  const r = t <= 66 ? 255 : 329.698727446 * (t - 60) ** -0.1332047592;
  const g = t <= 66 ? 99.4708025861 * Math.log(t) - 161.1195681661 : 288.1221695283 * (t - 60) ** -0.0755148492;
  const bl = t >= 66 ? 255 : t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307;
  return [clamp01(r / 255), clamp01(g / 255), clamp01(bl / 255)];
}

/** 视星等 → 点的像素大小与不透明度；暗星最小 1 px、仍可见。 */
export function starStyle(mag: number, bv: number): { size: number; alpha: number; rgb: [number, number, number] } {
  const k = clamp01((7.5 - mag) / 9);             // 0（7.5 等）… 1（-1.5 等）
  return {
    size: 1 + 4.6 * k ** 1.6,
    alpha: mag <= -1 ? 1 : clamp01(0.2 + 0.8 * k ** 0.7),
    rgb: bvToRgb(bv),
  };
}

/** 赤经赤纬（弧度）→ 单位方向，J2000 赤道系：x 指向春分点，z 指向北天极。 */
export function directionOf(ra: number, dec: number): [number, number, number] {
  const c = Math.cos(dec);
  return [c * Math.cos(ra), c * Math.sin(ra), Math.sin(dec)];
}

/**
 * 银河弥散光：把全部恒星的流量（10^(-0.4·(mag-6))）按赤经赤纬累加到 W×H 网格（行 0 在北），
 * 轻度模糊后用高分位归一化到 0..1。银河带就是星最密的地方，所以密度图自然呈银河形状。
 * 局限：只有星的密度，没有暗尘带，银河不如照片精细——但永远不糊。
 */
export function glowGrid(cat: StarCatalog, W: number, H: number): Float32Array {
  // 按"颗数"而不是亮度流量累加：流量被亮星主导，一颗天狼星就是一团光斑（早先的"灰蓝大团块"）；
  // 银河是大量暗星的集合，数暗星的密度才能得到平滑的带。最亮的几百颗（< 4 等）已经画成点，不参与。
  let g = new Float32Array(W * H);
  for (let i = 0; i < cat.count; i++) {
    if (cat.mag[i] < 4) continue;
    const x = Math.min(W - 1, Math.floor((cat.ra[i] / (2 * Math.PI)) * W));
    const y = Math.min(H - 1, Math.max(0, Math.floor(((Math.PI / 2 - cat.dec[i]) / Math.PI) * H)));
    // 极区的格子在天球上更小：按单位立体角折算
    g[y * W + x] += 1 / Math.max(0.2, Math.cos(cat.dec[i]));
  }
  // 三次 3×3 平滑 ≈ 高斯模糊（经度环绕），把统计噪声抹成连续的带
  for (let pass = 0; pass < 3; pass++) {
    const s = new Float32Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let sum = 0, w = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const yy = y + dy; if (yy < 0 || yy >= H) continue;
        const k = dx === 0 && dy === 0 ? 4 : dx === 0 || dy === 0 ? 2 : 1;
        sum += g[yy * W + ((x + dx + W) % W)] * k; w += k;
      }
      s[y * W + x] = sum / w;
    }
    g = s;
  }
  const sorted = Float32Array.from(g).sort();
  const ref = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.99))];
  if (!(ref > 0)) return new Float32Array(W * H);
  for (let i = 0; i < g.length; i++) g[i] = clamp01(g[i] / ref);
  return g;
}
