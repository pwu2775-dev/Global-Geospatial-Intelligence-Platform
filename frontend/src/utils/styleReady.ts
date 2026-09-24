/**
 * 图层挂载门：样式本体（style JSON）是否已加载完、可以安全 addSource/addLayer。
 *
 * 不用 map.isStyleLoaded()：它要求"样式 + 所有源的瓦片"都加载完，三维地形/倾斜视角/卫星底图
 * 瓦片持续流式加载时会长期为 false，拿它当门的图层就一直建不出来（本项目多次踩坑，
 * 2026-09-24 实测倾斜视角下 45 个图层里 20 多个的源迟迟挂不上）。MapLibre 内部
 * `_checkLoaded()` 只在 style._loaded 为 false 时才会抛 "Style is not done loading"，
 * 所以只需判断这一项。
 */

import type maplibregl from "maplibre-gl";

export function styleReady(map: maplibregl.Map | null | undefined): boolean {
  if (!map) return false;
  const style = (map as any).style;
  if (style && typeof style._loaded === "boolean") return style._loaded;
  return typeof map.isStyleLoaded === "function" ? !!map.isStyleLoaded() : false;
}
