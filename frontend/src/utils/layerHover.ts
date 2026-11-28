/**
 * 图层悬停（替代 MapLibre 的 map.on("mouseenter"/"mouseleave"/"mousemove", layerId, fn)）。
 *
 * 为什么（OPT-002，见 docs/performance-optimizations.md）：MapLibre 的图层委托事件在**每一次**
 * mousemove 上同步调用 queryRenderedFeatures——包括拖拽/俯仰/缩放过程中。开着三维地形时
 * queryRenderedFeatures → tilesIn → terrain.pointCoordinate 会对每个数据源的查询框角点做一次
 * 同步 GPU readPixels（管线停顿），50+ 图层时 CPU Profiler 实测占中键俯仰主线程 ~37%。
 *
 * 做法：一个普通 mousemove 监听；相机在动或有鼠标键按下时不查询（拖拽中光标形状/悬停弹窗本来就
 * 不可见或无意义）；静止时按 rAF 合并，每帧最多一次查询。进入/离开/移动的回调语义与原委托事件一致。
 */
import type maplibregl from "maplibre-gl";
import { isCameraBusy } from "./cameraGesture";

export interface LayerHoverEvent {
  features: maplibregl.MapGeoJSONFeature[];
  lngLat: maplibregl.LngLat;
  point: maplibregl.Point;
}
export interface LayerHoverHandlers {
  enter?: (e: LayerHoverEvent) => void;
  leave?: () => void;
  /** 指针在要素上移动（对应委托 mousemove） */
  move?: (e: LayerHoverEvent) => void;
}
type Raf = { request: (fn: () => void) => number; cancel: (id: number) => void };
const browserRaf: Raf = { request: (fn) => requestAnimationFrame(fn), cancel: (id) => cancelAnimationFrame(id) };

export function onLayerHover(
  map: maplibregl.Map,
  layers: string[] | (() => string[]),
  h: LayerHoverHandlers,
  raf: Raf = browserRaf,
): () => void {
  let inside = false;
  let frame: number | null = null;
  let pending: maplibregl.Point | null = null;
  const busy = (ev?: MouseEvent) =>
    (ev?.buttons ?? 0) !== 0 || isCameraBusy(map) || map.isZooming() || map.isRotating();
  const doLeave = () => { if (inside) { inside = false; h.leave?.(); } };

  const run = () => {
    frame = null;
    const point = pending; pending = null;
    if (!point || busy()) return;
    const ids = (typeof layers === "function" ? layers() : layers).filter((id) => map.getLayer(id));
    const features = ids.length ? map.queryRenderedFeatures(point, { layers: ids }) : [];
    if (!features.length) { doLeave(); return; }
    const ev: LayerHoverEvent = { features, point, lngLat: map.unproject(point) };
    if (!inside) { inside = true; h.enter?.(ev); }
    h.move?.(ev);
  };
  const onMove = (e: maplibregl.MapMouseEvent) => {
    if (busy(e.originalEvent)) return;
    pending = e.point;
    if (frame === null) frame = raf.request(run);
  };
  const onOut = () => {
    if (frame !== null) raf.cancel(frame);
    frame = null; pending = null;
    doLeave();
  };
  map.on("mousemove", onMove);
  map.on("mouseout", onOut);
  return () => {
    if (frame !== null) raf.cancel(frame);
    frame = null;
    try { map.off("mousemove", onMove); map.off("mouseout", onOut); } catch { /* 地图已销毁 */ }
  };
}

/** 点查询的容差框：queryRenderedFeatures 用 point 严格命中，细线/小图标要给一圈 pad 才点得到。 */
export function boxAround(pt: maplibregl.Point, pad: number): [maplibregl.PointLike, maplibregl.PointLike] {
  return [[pt.x - pad, pt.y - pad], [pt.x + pad, pt.y + pad]];
}
