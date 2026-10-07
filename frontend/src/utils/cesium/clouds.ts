/**
 * 三维远景云层（对标谷歌地球：缩小到全球视角时地球上有云，放大后消失）。
 * 数据：Live Cloud Maps（clouds.matteason.co.uk），EUMETSAT 卫星数据合成的全球云图，每 3 小时更新，
 * 免费可用于任何用途（站点声明），CORS 放开；灰度图，亮度 = 云量。非实时（约数小时延迟）。
 */

export const CLOUD_BASE_URL = "https://clouds.matteason.co.uk/images/4096x2048/clouds.jpg";
export const CLOUD_REFRESH_MS = 3 * 3600 * 1000;

/** 时间槽 = 3 小时：同槽内 URL 不变（命中 HTTP 缓存），跨槽换一个查询参数拿新图。 */
export function cloudImageUrl(nowMs: number): string {
  return `${CLOUD_BASE_URL}?slot=${Math.floor(nowMs / CLOUD_REFRESH_MS)}`;
}

/** 云层外壳离地高度（米）：略高于地表、低于任何会用到的相机最低可见高度。 */
export const CLOUD_SHELL_HEIGHT_M = 20_000;

/**
 * 渐隐区间（相机离地高度，米）：低于 START 完全看不到云，高于 END 全显示。
 * 谷歌地球实测：约 28,000 km 云很明显、约 14,700 km 只剩很淡的一层、约 9,900 km 基本没有。
 * 我们的最远缩放是 25,000 km，所以区间取 6,000–16,000 km，保证"缩到全球视角才有云"又能在最远处看清。
 */
export const CLOUD_FADE_START_M = 6_000_000;
export const CLOUD_FADE_END_M = 16_000_000;
export const CLOUD_MAX_OPACITY = 0.92;

/** 相机高度 → 云层不透明度（smoothstep，非法输入按 0）。 */
export function cloudOpacity(heightM: number): number {
  if (!Number.isFinite(heightM) || heightM <= CLOUD_FADE_START_M) return 0;
  if (heightM >= CLOUD_FADE_END_M) return CLOUD_MAX_OPACITY;
  const t = (heightM - CLOUD_FADE_START_M) / (CLOUD_FADE_END_M - CLOUD_FADE_START_M);
  return CLOUD_MAX_OPACITY * t * t * (3 - 2 * t);
}
