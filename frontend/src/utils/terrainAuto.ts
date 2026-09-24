/**
 * 三维地形"按需渲染"判定：用户开着「三维地形」时，只在地形真正可见时才让引擎走地形管线。
 *
 * 背景（2026-09-24 实测）：开地形后 MapLibre 要把每个图层逐个渲染进每块地形瓦片的纹理
 * （render-to-texture），45 图层时平移每帧多出 ~26ms；而大陆/全球级正俯视时，地形起伏在屏幕上
 * 的位移为 0、开关地形引起的缩放变化也不到 1px——这部分开销完全看不见。
 *
 * 可见程度取两者较大值（均按全球最高起伏 RELIEF_MAX_ELEV_M 保守估计）：
 *   - 起伏位移：relief × sin(俯仰) ÷ 米/像素
 *   - 开关跳变：有地形时相机距离从地表起算，关掉后从海平面起算，画面缩放会跳一下；
 *     跳变幅度 ≈ relief ÷ 相机距离 × 半屏高，相机距离 ≈ 1.5 × 屏高 × 米/像素（默认视场角），
 *     化简为 relief ÷ (3 × 米/像素)，与屏幕尺寸无关。
 * 用滞回（>2px 开、<1.2px 关）避免在阈值附近来回切换闪烁。
 */

export const RELIEF_MAX_ELEV_M = 9000;

export function terrainVisiblePx(p: { zoom: number; pitch: number; lat: number; exaggeration: number }): number {
  // 512px 瓦片下的米/像素
  const mpp = (78271.517 * Math.cos((p.lat * Math.PI) / 180)) / 2 ** p.zoom;
  if (!(mpp > 0)) return Infinity;
  const relief = RELIEF_MAX_ELEV_M * p.exaggeration;
  const displacement = (relief * Math.sin((p.pitch * Math.PI) / 180)) / mpp;
  const toggleJump = relief / (3 * mpp);
  return Math.max(displacement, toggleJump);
}

export function shouldRenderTerrain(visiblePx: number, currentlyOn: boolean): boolean {
  return currentlyOn ? visiblePx >= 1.2 : visiblePx > 2;
}
