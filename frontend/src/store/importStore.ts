/**
 * 导入图层数据（用户从外部 GeoJSON / 路网文件导入的图层）。
 *
 * 与 plotStore（战术标绘）并列：标绘是"自己画的、逐要素手工编辑"的态势标注，
 * 这里是"整个文件作为图层导入"，按图层管理（显隐 / 改名 / 样式 / 删除 / 定位），
 * 并可逐要素查看属性、按属性字段着色。两者互不混用。
 *
 * 持久化到 localStorage。超大文件可能超出浏览器配额（约 5 MB）：此时本次会话内
 * 依然可用，刷新后可能丢失——这是浏览器本地存储的固有限制，UI 会如实提示。
 */

import { create } from "zustand";
import { persist, createJSONStorage, type StateStorage } from "zustand/middleware";
import { useMapStore } from "./mapStore";

export const IMPORT_LAYER_ID = "user-import";

export interface ImportLayer {
  id: string;
  name: string;
  visible: boolean;
  /** 统一样式（未按字段着色时生效） */
  color: string;
  lineWidth: number;
  fillOpacity: number;
  pointRadius: number;
  /** 按哪个属性字段着色（null = 统一颜色） */
  styledBy: string | null;
  /** 点的文字标注字段（null = 不标注） */
  labelField: string | null;
  data: GeoJSON.FeatureCollection;
  count: number;
  bounds: [number, number, number, number] | null;
  geomTypes: string[];
  propertyKeys: string[];
  createdAt: number;
}

type Update = Partial<
  Pick<ImportLayer, "name" | "visible" | "color" | "lineWidth" | "fillOpacity" | "pointRadius" | "styledBy" | "labelField">
>;

interface ImportState {
  layers: ImportLayer[];
  selectedId: string | null;
  /** 面板开关（不持久化） */
  panelOpen: boolean;
  /** 本次会话因配额而未能写入 localStorage 的图层数（用于提示） */
  persistWarned: boolean;
  add: (layer: ImportLayer) => void;
  update: (id: string, patch: Update) => void;
  toggleVisible: (id: string) => void;
  remove: (id: string) => void;
  select: (id: string | null) => void;
  setPanelOpen: (open: boolean) => void;
  setPersistWarned: (w: boolean) => void;
}

function activateLayer(): void {
  const ms = useMapStore.getState();
  if (!ms.activeLayerIds.has(IMPORT_LAYER_ID)) {
    ms.setActiveLayers([...ms.activeLayerIds, IMPORT_LAYER_ID]);
  }
}

/** 包裹 localStorage：写入超配额时吞掉异常（内存态仍可用，UI 通过 persistWarned 提示）。 */
const safeLocalStorage: StateStorage = {
  getItem: (name) => {
    try {
      return localStorage.getItem(name);
    } catch {
      return null;
    }
  },
  setItem: (name, value) => {
    try {
      localStorage.setItem(name, value);
    } catch {
      // 配额超限：不崩溃，数据留在内存。
    }
  },
  removeItem: (name) => {
    try {
      localStorage.removeItem(name);
    } catch {
      /* noop */
    }
  },
};

export const useImportStore = create<ImportState>()(
  persist(
    (set, get) => ({
      layers: [],
      selectedId: null,
      panelOpen: false,
      persistWarned: false,
      add: (layer) => {
        set({ layers: [...get().layers, layer], selectedId: layer.id });
        activateLayer();
      },
      update: (id, patch) =>
        set({ layers: get().layers.map((x) => (x.id === id ? { ...x, ...patch, id } : x)) }),
      toggleVisible: (id) =>
        set({ layers: get().layers.map((x) => (x.id === id ? { ...x, visible: !x.visible } : x)) }),
      remove: (id) =>
        set({
          layers: get().layers.filter((x) => x.id !== id),
          selectedId: get().selectedId === id ? null : get().selectedId,
        }),
      select: (selectedId) => set({ selectedId }),
      setPanelOpen: (panelOpen) => set({ panelOpen }),
      setPersistWarned: (persistWarned) => set({ persistWarned }),
    }),
    {
      name: "ggip-user-import",
      version: 1,
      storage: createJSONStorage(() => safeLocalStorage),
      partialize: (s) => ({ layers: s.layers }),
    },
  ),
);