/**
 * 每张地图共享同一个 deck.gl MapboxOverlay。
 *
 * deck.gl 的 interleaved MapboxOverlay 是往 MapLibre style 里插入一个名为
 * `deck-layer-group-*` 的 custom layer 来渲染的。一张地图上同时存在多个
 * interleaved overlay 实例时，它们会争抢同一个层位：实测两个实例并存时，
 * style 里只留下一个 deck 层组，另一个实例的 deck 虽然 props 收到了 layers，
 * 它的 layerManager 却永远停在 0 层、GPU 占用恒为 0——表现为"图层开了但地图上
 * 什么都没有"，而且不抛任何错误、控制台干净，极难定位。
 *
 * 所以三维相关图层不各建各的 overlay，统一往这里注册自己那一组图层，由本模块
 * 合并后用唯一的一个 overlay 提交。
 *
 * overlay 在组件挂载时就要 ensureDeckOverlay() 建好，**不能**拖到用户勾选图层时
 * 再建：实测推迟创建会让 deck 的 layerManager 一直停在 0 层、什么都不渲染（而且
 * 不报错）。地图刚建好时 addControl 反而是可靠的。
 */

import type maplibregl from "maplibre-gl";

type DeckLayer = unknown;

interface Entry {
  overlay: any;
  groups: Map<string, DeckLayer[]>;
  loading: Promise<void> | null;
}

const registry = new WeakMap<maplibregl.Map, Entry>();

function entryFor(map: maplibregl.Map): Entry {
  let entry = registry.get(map);
  if (!entry) {
    entry = { overlay: null, groups: new Map(), loading: null };
    registry.set(map, entry);
  }
  return entry;
}

function flush(entry: Entry, map: maplibregl.Map) {
  if (!entry.overlay) return;
  const layers: DeckLayer[] = [];
  for (const group of entry.groups.values()) layers.push(...group);
  entry.overlay.setProps({ layers });
  // interleaved overlay 的 deck 只在 MapLibre 的渲染帧里同步层；地图静止时
  // setProps 不会立刻生效，主动踢一次重绘（地图正在动时这是个廉价的空操作）。
  try { map.triggerRepaint(); } catch { /* 地图已销毁 */ }
}

/** 建好共享 overlay 并挂到地图上（幂等）。组件挂载时就该调用一次。 */
export async function ensureDeckOverlay(map: maplibregl.Map): Promise<void> {
  const entry = entryFor(map);
  if (entry.overlay) return;
  if (!entry.loading) {
    entry.loading = import("@deck.gl/mapbox")
      .then((mapbox) => {
        if (entry.overlay) return;
        // deck.gl 默认 getCursor 会在每次指针事件里把画布光标写成 grab/grabbing，
        // 叠加层挂载即创建后，这会覆盖全应用其他工具设置的光标（测距十字、要素悬停手型等）。
        // 这里让它原样返回画布当前的行内光标——等于不改写，光标完全由其他工具决定。
        const overlay = new mapbox.MapboxOverlay({
          interleaved: true,
          layers: [],
          getCursor: () => map.getCanvas().style.cursor,
        });
        entry.overlay = overlay;
        map.addControl(overlay as unknown as maplibregl.IControl);
      })
      .catch(() => { /* deck.gl 不可用：保持地图可用，三维图层静默缺席 */ })
      .finally(() => { entry.loading = null; });
  }
  await entry.loading;
}

/**
 * 注册/更新某一组图层。`key` 用于区分调用方（每个图层组件一个固定 key）。
 * 传空数组即为撤下该组。
 */
export async function setDeckLayerGroup(
  map: maplibregl.Map,
  key: string,
  layers: DeckLayer[],
): Promise<void> {
  const entry = entryFor(map);
  entry.groups.set(key, layers);
  await ensureDeckOverlay(map);
  flush(entry, map);
}

/** 组件卸载时调用：撤下该组图层；所有组都空了就把 overlay 一并摘掉。 */
export function removeDeckLayerGroup(map: maplibregl.Map, key: string): void {
  const entry = registry.get(map);
  if (!entry) return;
  entry.groups.delete(key);
  const hasAny = [...entry.groups.values()].some((group) => group.length > 0);
  if (!hasAny && entry.overlay) {
    try { map.removeControl(entry.overlay as unknown as maplibregl.IControl); } catch { /* 地图已销毁 */ }
    entry.overlay = null;
    return;
  }
  flush(entry, map);
}
