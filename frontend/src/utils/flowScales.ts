/**
 * 风场 / 海流 / 海浪粒子的固定物理色阶——画布着色和图例共用这一份，不会再出现"图例一套颜色、画布另一套"。
 *
 * 之前按"本视野最大值"归一化：同样的 5 km/h 微风在静风区是橙红、在台风区是深蓝，颜色没有跨视野可比性；
 * 现在上限是固定的物理量。
 */

export type RGB = [number, number, number];

/** 线性插值取色（ratio 钳制到 [0,1)）。 */
export function rampColor(ramp: RGB[], ratio: number): RGB {
  const t = Math.max(0, Math.min(0.9999, ratio)) * (ramp.length - 1);
  const lo = Math.floor(t), f = t - lo;
  const [r1, g1, b1] = ramp[lo], [r2, g2, b2] = ramp[lo + 1];
  return [Math.round(r1 + (r2 - r1) * f), Math.round(g1 + (g2 - g1) * f), Math.round(b1 + (b2 - b1) * f)];
}

/** 色阶 → CSS 渐变色标（供图例使用）。 */
export const rampStops = (ramp: RGB[]): string[] => ramp.map(([r, g, b]) => `rgb(${r},${g},${b})`);

/** 风速色阶上限（km/h，约 25 m/s ≈ 10 级风）。 */
export const WIND_MAX_KMH = 90;
/** 流速色阶上限（km/h）。7.2 km/h = 2 m/s，约等于墨西哥湾流/黑潮核心流速。 */
export const OCEAN_MAX_KMH = 7.2;
/** 浪高色阶上限（m）。 */
export const WAVE_MAX_M = 5;

// 风：低速冷蓝，高速暖橙红（借鉴 windy）
export const WIND_RAMP: RGB[] = [
  [ 60, 110, 165], [ 70, 150, 205], [ 90, 200, 220],
  [120, 220, 180], [165, 225, 130], [210, 220,  95],
  [240, 200,  70], [245, 150,  55], [240, 100,  50],
  [225,  70,  70], [210,  90, 120],
];

// 海流：钴蓝 → 青白。起点要在深色底图上看得见（之前的 [20,60,120] 几乎和海面融为一体）
export const OCEAN_RAMP: RGB[] = [
  [58, 112, 190], [48, 140, 215], [44, 172, 226],
  [80, 206, 230], [150, 234, 238], [212, 247, 251],
];

// 海浪：0.5m 钴蓝 → 2m 青 → 4m+ 青白
export const WAVE_RAMP: RGB[] = [
  [56, 100, 170], [44, 132, 196], [72, 184, 216],
  [134, 222, 228], [202, 241, 246], [236, 250, 255],
];
