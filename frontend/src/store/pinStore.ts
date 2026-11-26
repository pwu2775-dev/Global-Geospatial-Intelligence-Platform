/**
 * 用户手动放置的地图图钉（右键菜单"添加图钉"产生）——纯标注，无查询/无来源，
 * 持久化到 localStorage（跟 RECON 那种"查询结果 pin，刷新就该消失"的语义不同，
 * 用户手放的图钉理应跨会话保留，直到用户自己删除）。
 *
 * 首个图钉落图时自动打开 user-pins 图层（已开则不动用户的开关状态），
 * 跟 reconStore 对 osint-recon 图层的处理方式一致。
 */

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { useMapStore } from "./mapStore";
import { fill, textOf } from "../i18n/catalog";
import { P6D_MISC_TEXT } from "../i18n/catalogs/p6dMisc";
import { currentLanguage } from "../i18n/store";

const defaultName = (n: number) => fill(textOf(currentLanguage(), P6D_MISC_TEXT.pinDefaultName, "p6dMisc", "pinDefaultName"), { n });

export const PIN_LAYER_ID = "user-pins";

export interface MapPin {
  id: string;
  lon: number;
  lat: number;
  label: string;
  createdAt: number;
}

interface PinState {
  pins: MapPin[];
  addPin: (lon: number, lat: number, label?: string) => MapPin;
  removePin: (id: string) => void;
  renamePin: (id: string, label: string) => void;
  clearPins: () => void;
}

function activatePinLayer(): void {
  const ms = useMapStore.getState();
  if (!ms.activeLayerIds.has(PIN_LAYER_ID)) {
    ms.setActiveLayers([...ms.activeLayerIds, PIN_LAYER_ID]);
  }
}

export const usePinStore = create<PinState>()(persist((set, get) => ({
  pins: [],

  addPin: (lon, lat, label) => {
    const n = get().pins.length + 1;
    const pin: MapPin = {
      id: `pin-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      lon, lat,
      label: label?.trim() || defaultName(n),
      createdAt: Date.now(),
    };
    set({ pins: [...get().pins, pin] });
    activatePinLayer();
    return pin;
  },

  removePin: (id) => set({ pins: get().pins.filter((p) => p.id !== id) }),

  renamePin: (id, label) => set({
    pins: get().pins.map((p) => (p.id === id ? { ...p, label } : p)),
  }),

  clearPins: () => set({ pins: [] }),
}), {
  name: "ggip-user-pins",
  version: 1,
}));
