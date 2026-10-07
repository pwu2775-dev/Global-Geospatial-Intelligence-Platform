/**
 * 三维地球"远景观感"（对标谷歌地球小缩放的样子，2026-10-07 同机位逐像素对比）：
 *  - 谷歌地球远看海洋是偏紫的蓝（约 110,135,190），陆地发灰发亮；Esri 影像远看是青绿海 + 饱和绿陆地，
 *    所以按相机高度渐进套用色相/饱和度/亮度（拉近到 2000 km 以内完全是原图色，不影响细看）；
 *  - 谷歌地球的地球有固定的"左上方打光"：右下方柔和过渡到黑夜，而不是整球均匀发亮。
 *    光源方向跟着相机走（不跟真实太阳走），所以无论怎么转，总是左上亮、右下暗。
 */

export const LOOK_NEAR_M = 1_500_000;
export const LOOK_FAR_M = 8_000_000;

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export interface ImageryGrade { hue: number; saturation: number; brightness: number; gamma: number; contrast: number }

/**
 * 相机离地高度 → 影像调色。远景底图是 Sentinel-2 无云镶嵌：色调自然但偏暗偏灰，海成了深藏青，
 * 远看不如谷歌地球那种明亮的蓝。数值是在真实浏览器里对着 7.5 Mm 视角逐步调出来的（量像素：海 (100,138,186)，谷歌地球约 (115,146,202)）。
 * 注意 Cesium 的 gamma > 1 才是提亮（着色器里是 pow(c, 1/gamma)）；hue 负值把青绿推向蓝。
 * 1.5 Mm 以内完全是原图色，不影响细看。
 */
export function gradeFor(heightM: number): ImageryGrade {
  const t = Number.isFinite(heightM) ? smooth(LOOK_NEAR_M, LOOK_FAR_M, heightM) : 0;
  return { hue: -0.05 * t, saturation: 1 + 0.5 * t, brightness: 1 + 0.15 * t, gamma: 1 + 0.55 * t, contrast: 1 - 0.08 * t };
}

type V3 = [number, number, number];

/**
 * 光线传播方向（世界系，单位向量）：光从相机视野的左上方照向地球，所以朝前、朝右、略朝下。
 * 视野中心的地表法线朝向相机，点积为正（亮）；右侧边缘法线朝右，点积为负（暗）。
 */
export function lightDirection(forward: V3, right: V3, up: V3): V3 {
  const d: V3 = [0, 0, 0];
  for (let i = 0; i < 3; i++) d[i] = forward[i] * 0.8 + right[i] * 0.5 - up[i] * 0.2;
  const n = Math.hypot(d[0], d[1], d[2]) || 1;
  return [d[0] / n, d[1] / n, d[2] / n];
}
