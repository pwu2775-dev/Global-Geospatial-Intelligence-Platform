/**
 * 地表细节（globe.maximumScreenSpaceError）随相机高度变化（纯函数）。
 *
 * 问题：Cesium 默认阈值 2 在全球/半球视角（6,500 km）只渲染第 2–3 级瓦片，而影像层级跟着地形层级走，
 * 10 m 精度的 Sentinel-2 被放大后成了颗粒状、发糊（实测：该视角下层级越高，画面高频能量越低——
 * 颗粒是低层级放大的伪影，不是调色造成的）。把阈值降到 0.7 后同视角渲染第 4–5 级，画面明显干净清晰。
 * 代价：该视角瓦片 44 → 229 块，其余高度 35–90 块，可接受；近地（< 20 km）影像本来就够用，回到默认 2，不多请求瓦片。
 */

export const SSE_FAR = 0.7;
export const SSE_NEAR = 2;
/** 高度 ≥ 此值用 SSE_FAR */
export const SSE_FAR_FROM_M = 300_000;
/** 高度 ≤ 此值用 SSE_NEAR */
export const SSE_NEAR_BELOW_M = 20_000;

export function sseForHeight(heightM: number): number {
  if (!Number.isFinite(heightM) || heightM <= SSE_NEAR_BELOW_M) return SSE_NEAR;
  if (heightM >= SSE_FAR_FROM_M) return SSE_FAR;
  // 对数高度上做 smoothstep：越近阈值越大
  const x = Math.log(heightM / SSE_NEAR_BELOW_M) / Math.log(SSE_FAR_FROM_M / SSE_NEAR_BELOW_M);
  const t = x * x * (3 - 2 * x);
  return SSE_NEAR + (SSE_FAR - SSE_NEAR) * t;
}
