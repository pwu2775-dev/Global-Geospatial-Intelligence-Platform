/**
 * 右键菜单事件总线：二维（MapLibre，MapContextMenu 自己监听 map 事件）与三维（Cesium，自己检测右键点击）
 * 共用同一个菜单组件。三维那边只需要 openContextMenu / closeContextMenu。
 * engine = "cesium" 时菜单隐藏三维里没有对应图层的几项（添加图钉、附近要素统计、雨滴流向），其余照常。
 */

export interface ContextMenuRequest {
  /** 菜单位置（页面坐标，px） */
  screenX: number;
  screenY: number;
  lon: number;
  lat: number;
  engine: "maplibre" | "cesium";
}

type OpenFn = (r: ContextMenuRequest) => void;
type CloseFn = () => void;
const subs = new Set<{ open: OpenFn; close: CloseFn }>();

export function subscribeContextMenu(open: OpenFn, close: CloseFn): () => void {
  const s = { open, close };
  subs.add(s);
  return () => { subs.delete(s); };
}

export function openContextMenu(r: ContextMenuRequest) { for (const s of [...subs]) s.open(r); }
export function closeContextMenu() { for (const s of [...subs]) s.close(); }
