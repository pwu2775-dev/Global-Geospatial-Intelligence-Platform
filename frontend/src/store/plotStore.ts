/**
 * 战术标绘数据（军标 / 路径 / 选区 / 文字）——用户自己画的态势标注，跟 pinStore 的
 * "一个点+一句话"不同：多种要素类型、可编辑样式、可显隐、可 GeoJSON 导入导出。
 * 持久化到 localStorage，首次落图自动打开 user-plot 图层（与 pinStore 同一套语义）。
 */

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { useMapStore } from "./mapStore";
import { textOf } from "../i18n/catalog";
import { P6D_MISC_TEXT } from "../i18n/catalogs/p6dMisc";
import { currentLanguage } from "../i18n/store";

const invalidFeatureCollection = () => textOf(currentLanguage(), P6D_MISC_TEXT.plotInvalidFeatureCollection, "p6dMisc", "plotInvalidFeatureCollection");

export const PLOT_LAYER_ID = "user-plot";

export type LngLat = [number, number];
export type PlotKind = "symbol" | "line" | "polygon" | "text";

export interface PlotItem {
  id: string;
  kind: PlotKind;
  /** symbol/text: 单点；line/polygon: 顶点序列（polygon 不含闭合点） */
  coords: LngLat[];
  label: string;
  note?: string;
  color: string;
  hidden?: boolean;
  /** symbol：20 位 APP-6/2525D SIDC */
  sidc?: string;
  /** line：末端箭头 / 虚线 / 线宽 */
  arrow?: boolean;
  dashed?: boolean;
  width?: number;
  /** polygon：填充不透明度 */
  fillOpacity?: number;
  createdAt: number;
}

type Style = Partial<Pick<PlotItem, "label" | "note" | "color" | "arrow" | "dashed" | "width" | "fillOpacity">>;

interface PlotState {
  items: PlotItem[];
  selectedId: string | null;
  addSymbol: (at: LngLat, o: { sidc: string; label?: string } & Style) => PlotItem;
  addText: (at: LngLat, label: string, o?: Style) => PlotItem | null;
  addLine: (pts: LngLat[], o?: Style) => PlotItem | null;
  addPolygon: (pts: LngLat[], o?: Style) => PlotItem | null;
  addMany: (items: PlotItem[]) => void;
  update: (id: string, patch: Partial<PlotItem>) => void;
  toggleHidden: (id: string) => void;
  remove: (id: string) => void;
  select: (id: string | null) => void;
  clear: () => void;
}

const DEFAULT_COLOR = "#ffd24d";
const newId = () => `plot-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

function activateLayer(): void {
  const ms = useMapStore.getState();
  if (!ms.activeLayerIds.has(PLOT_LAYER_ID)) ms.setActiveLayers([...ms.activeLayerIds, PLOT_LAYER_ID]);
}

export const usePlotStore = create<PlotState>()(persist((set, get) => {
  const push = (item: PlotItem) => {
    set({ items: [...get().items, item], selectedId: item.id });
    activateLayer();
    return item;
  };
  const base = (kind: PlotKind, coords: LngLat[], o: Style = {}): PlotItem => ({
    id: newId(), kind, coords, label: o.label?.trim() ?? "", note: o.note,
    color: o.color ?? DEFAULT_COLOR, arrow: o.arrow, dashed: o.dashed, width: o.width,
    fillOpacity: o.fillOpacity, createdAt: Date.now(),
  });
  return {
    items: [],
    selectedId: null,
    addSymbol: (at, o) => push({ ...base("symbol", [at], o), sidc: o.sidc }),
    addText: (at, label, o) => (label.trim() ? push(base("text", [at], { ...o, label })) : null),
    addLine: (pts, o) => (pts.length >= 2 ? push(base("line", pts, o)) : null),
    addPolygon: (pts, o) => (pts.length >= 3 ? push({ ...base("polygon", pts, o), fillOpacity: o?.fillOpacity ?? 0.25 }) : null),
    addMany: (items) => {
      if (!items.length) return;
      set({ items: [...get().items, ...items] });
      activateLayer();
    },
    update: (id, patch) => set({ items: get().items.map((x) => (x.id === id ? { ...x, ...patch, id } : x)) }),
    toggleHidden: (id) => set({ items: get().items.map((x) => (x.id === id ? { ...x, hidden: !x.hidden } : x)) }),
    remove: (id) => set({ items: get().items.filter((x) => x.id !== id), selectedId: get().selectedId === id ? null : get().selectedId }),
    select: (selectedId) => set({ selectedId }),
    clear: () => set({ items: [], selectedId: null }),
  };
}, { name: "ggip-user-plot", version: 1, partialize: (s) => ({ items: s.items }) }));

// ── GeoJSON 导出 / 导入 ────────────────────────────────────────────────────────

const closeRing = (pts: LngLat[]): LngLat[] => {
  const a = pts[0], b = pts[pts.length - 1];
  return a[0] === b[0] && a[1] === b[1] ? pts : [...pts, a];
};

export function toFeatureCollection(items: PlotItem[], opts: { includeHidden?: boolean } = {}): GeoJSON.FeatureCollection {
  const features: GeoJSON.Feature[] = [];
  for (const it of items) {
    if (it.hidden && !opts.includeHidden) continue;
    const props = {
      ggip: 1, id: it.id, kind: it.kind, label: it.label, note: it.note, color: it.color,
      sidc: it.sidc, arrow: it.arrow, dashed: it.dashed, width: it.width, fillOpacity: it.fillOpacity,
      hidden: it.hidden,
    };
    const geometry: GeoJSON.Geometry =
      it.kind === "line" ? { type: "LineString", coordinates: it.coords }
      : it.kind === "polygon" ? { type: "Polygon", coordinates: [closeRing(it.coords)] }
      : { type: "Point", coordinates: it.coords[0] };
    features.push({ type: "Feature", geometry, properties: props });
  }
  return { type: "FeatureCollection", features };
}

export function parsePlotGeoJSON(json: unknown): PlotItem[] {
  const fc = json as GeoJSON.FeatureCollection | undefined;
  if (!fc || fc.type !== "FeatureCollection" || !Array.isArray(fc.features)) {
    throw new Error(invalidFeatureCollection());
  }
  const out: PlotItem[] = [];
  for (const f of fc.features) {
    const g = f?.geometry;
    const p = (f?.properties ?? {}) as Record<string, any>;
    if (!g) continue;
    const common = {
      id: newId(), label: String(p.label ?? p.name ?? ""), note: p.note, color: p.color ?? DEFAULT_COLOR,
      hidden: p.hidden, createdAt: Date.now(),
    };
    if (g.type === "LineString" && g.coordinates.length >= 2) {
      out.push({ ...common, kind: "line", coords: g.coordinates.map((c) => [c[0], c[1]] as LngLat), arrow: p.arrow, dashed: p.dashed, width: p.width });
    } else if (g.type === "Polygon" && g.coordinates[0]?.length >= 4) {
      const ring = g.coordinates[0].slice(0, -1).map((c) => [c[0], c[1]] as LngLat);
      out.push({ ...common, kind: "polygon", coords: ring, fillOpacity: p.fillOpacity ?? 0.25 });
    } else if (g.type === "Point") {
      const at: LngLat = [g.coordinates[0], g.coordinates[1]];
      out.push(p.ggip && p.kind === "symbol" && p.sidc
        ? { ...common, kind: "symbol", coords: [at], sidc: p.sidc }
        : { ...common, kind: "text", coords: [at] });
    }
  }
  return out;
}
