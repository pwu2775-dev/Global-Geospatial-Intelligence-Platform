/**
 * 全局唯一弹窗单例。
 *
 * 背景：MapLibre 对每个 `map.on("click", 图层ID, cb)` 都是独立触发的——同一次点击
 * 若同时命中多个已注册图层的要素（典型场景：AirspaceLayer 覆盖全球陆地/海域的
 * FIR 底衬多边形，其下几乎必然叠着其他任意点状要素），各图层组件此前各自
 * `new maplibregl.Popup()` 并 `.addTo(map)`，互不知晓彼此，导致画面上同时出现
 * 多个弹窗、彼此重叠，体验很差。
 *
 * 改为所有"点击开弹窗"的图层共用同一个 Popup 实例：无论哪个 handler 最终执行，
 * 画面上永远只有一个弹窗 DOM 节点——不会重叠。若同一次点击内多个 handler 依次
 * 同步触发，后触发者的内容会覆盖前者（等同于"后者优先"，比"两个都显示"好得多）。
 * 对真正需要"点更具体的要素时，大面积底衬图层完全不弹窗"的场景（FIR/天气预警区），
 * 见 foregroundClickLayers.ts 的 hasForegroundFeatureAt() 判断。
 *
 * owner 标记用于避免误关闭：图层关闭/组件卸载时不能无脑 remove()，
 * 否则可能把恰好由另一个图层刚打开的弹窗关掉。只在"当前显示的就是自己开的那个"
 * 时才真正移除。
 */

import maplibregl from "maplibre-gl";

let popup: maplibregl.Popup | null = null;
let currentOwner: string | null = null;

export interface SharedPopupOptions {
  offset?: maplibregl.Offset;
  maxWidth?: string;
}

/** 显示（或复用现有单例更新内容）一个弹窗。owner 为调用方的唯一标识，用于后续 close 时判断归属。 */
export function showSharedPopup(
  map: maplibregl.Map,
  lngLat: maplibregl.LngLatLike,
  html: string,
  owner: string,
  options?: SharedPopupOptions,
): void {
  if (!popup) {
    popup = new maplibregl.Popup({ closeButton: true });
  }
  if (options?.offset !== undefined) popup.setOffset(options.offset);
  if (options?.maxWidth) popup.setMaxWidth(options.maxWidth);
  popup.setLngLat(lngLat).setHTML(html);
  if (!popup.isOpen()) popup.addTo(map);
  currentOwner = owner;
}

/**
 * 关闭弹窗。传入 owner 时仅在当前显示内容确实归属该 owner 才会真正关闭——
 * 防止图层 A 关闭时误关掉图层 B 刚打开的弹窗。不传 owner 则无条件关闭
 * （用于地图卸载等确定性场景）。
 */
export function closeSharedPopup(owner?: string): void {
  if (owner !== undefined && currentOwner !== owner) return;
  popup?.remove();
  currentOwner = null;
}

/**
 * 当前显示的弹窗是否仍归属这个 owner。
 * 用于"先展示占位内容、异步取回真实数据后再更新"的场景（如潮汐弹窗先显示
 * "加载中"，水位数据到达后再补全）：数据到达前用户完全可能已经点开了别的要素，
 * 共享弹窗此时归属已经变了——这时不能再用旧数据覆盖当前正在展示的别人的弹窗。
 */
export function isSharedPopupOwnedBy(owner: string): boolean {
  return currentOwner === owner;
}

/**
 * 弹窗当前的 DOM 容器（若已打开）。用于极少数需要在弹窗内容里挂交互
 * 元素（如"删除"按钮）的场景——调用方在 showSharedPopup 之后立即取用，
 * 在其中 querySelector 自己刚写入的元素并挂监听器，不侵入本模块的字符串
 * 内容契约。
 */
export function getSharedPopupElement(): HTMLElement | null {
  return popup?.getElement() ?? null;
}
