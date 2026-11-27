/**
 * 外观「页面缩放」在 <html> 上设 CSS zoom（见 hooks/useAppearance.ts）。
 *
 * Chromium 标准化 zoom 之后：鼠标事件的 clientX/clientY、getBoundingClientRect()、
 * window.innerWidth/innerHeight 都是**视觉像素**；而写进被缩放元素的 left/top/width/height
 * 是 **CSS 像素**，渲染时会再乘一次 zoom。两者混用会让浮层偏离鼠标、拖动只跟手 90%、
 * 贴边夹取差一截。凡是把视觉像素写回样式的地方，先用这里的函数换算成 CSS 像素。
 *
 * 只做「视觉像素 → CSS 像素」的比例换算；纯比例计算（(clientX - rect.left) / rect.width）不受影响，不需要改。
 */

/** 当前页面缩放比例（1 = 100%）。读内联样式，避免在 pointermove 里反复 getComputedStyle。 */
export function pageZoom(): number {
  if (typeof document === "undefined") return 1;
  const z = parseFloat(document.documentElement.style.zoom);
  return Number.isFinite(z) && z > 0 ? z : 1;
}

/** 视觉像素（clientX、getBoundingClientRect、innerWidth 等）换算成 CSS 像素。 */
export function toCssPx(px: number): number {
  return px / pageZoom();
}

/** 视口宽度（CSS 像素）。用于在被缩放的页面里做贴边夹取。 */
export function viewportW(): number {
  return typeof window === "undefined" ? 1280 : window.innerWidth / pageZoom();
}

/** 视口高度（CSS 像素）。 */
export function viewportH(): number {
  return typeof window === "undefined" ? 800 : window.innerHeight / pageZoom();
}
