/**
 * 静止卫星云图（NASA GIBS）图层状态：卫星/产品/时间跨度、播放进度、透明度。
 * 最新可用时刻来自后端 /weather/geosat/latest（读 GIBS GetCapabilities 并缓存）。
 */

import { create } from "zustand";
import { persist } from "zustand/middleware";
import apiClient from "../api/client";
import { findProduct, frameTimes, productOrDefault, type ProductId, type SatId } from "../utils/geoSat";
import { textOf } from "../i18n/catalog";
import { P6D_MISC_TEXT } from "../i18n/catalogs/p6dMisc";
import { currentLanguage } from "../i18n/store";

const tx = (id: string) => textOf(currentLanguage(), P6D_MISC_TEXT[id], "p6dMisc", id);

export const GEOSAT_LAYER_ID = "weather-geosat";

interface State {
  sat: SatId;
  product: ProductId;
  spanH: 1 | 3 | 6;
  opacity: number;
  speedMs: number;
  playing: boolean;
  index: number;                          // 当前帧下标（frames 内）
  latest: Record<string, string>;         // GIBS 图层 id → 最新时刻
  attribution: string;
  stale: boolean;
  error: string | null;
  loadedCount: number;                    // 已加载完成的帧数（图层组件回填）
  loadLatest: () => Promise<void>;
  setSat: (s: SatId) => void;
  setProduct: (p: ProductId) => void;
  setSpan: (h: 1 | 3 | 6) => void;
  setOpacity: (v: number) => void;
  setSpeed: (ms: number) => void;
  setPlaying: (v: boolean) => void;
  setIndex: (i: number) => void;
  step: (d: number) => void;
  setLoadedCount: (n: number) => void;
}

/** 当前选择对应的帧时刻（升序）；最新时刻未知时为空。 */
export function currentFrames(s: Pick<State, "sat" | "product" | "spanH" | "latest">): string[] {
  const prod = findProduct(s.sat, s.product);
  const latest = prod ? s.latest[prod.layer] : undefined;
  return latest ? frameTimes(latest, s.spanH) : [];
}

export const useGeoSatStore = create<State>()(persist((set, get) => ({
  sat: "goes-east", product: "geocolor", spanH: 3, opacity: 1, speedMs: 500, playing: false,
  index: 0, latest: {}, attribution: "", stale: false, error: null, loadedCount: 0,

  loadLatest: async () => {
    try {
      const r = await apiClient.get("/weather/geosat/latest");
      const frames = currentFrames({ ...get(), latest: r.data.latest });
      // 首次加载停在最新一帧；之后刷新保持用户所处的相对位置不易表达，直接回到最新
      set({ latest: r.data.latest, attribution: r.data.attribution, stale: !!r.data.stale, error: null, index: Math.max(0, frames.length - 1) });
    } catch (e: any) {
      set({ error: e?.response?.data?.error ?? tx("geosatTimingUnavailable") });
    }
  },

  setSat: (sat) => {
    const product = productOrDefault(sat, get().product);
    const frames = currentFrames({ ...get(), sat, product });
    set({ sat, product, playing: false, index: Math.max(0, frames.length - 1), loadedCount: 0 });
  },
  setProduct: (product) => {
    const frames = currentFrames({ ...get(), product });
    set({ product, playing: false, index: Math.max(0, frames.length - 1), loadedCount: 0 });
  },
  setSpan: (spanH) => {
    const frames = currentFrames({ ...get(), spanH });
    set({ spanH, playing: false, index: Math.max(0, frames.length - 1), loadedCount: 0 });
  },
  setOpacity: (opacity) => set({ opacity }),
  setSpeed: (speedMs) => set({ speedMs }),
  setPlaying: (playing) => set({ playing }),
  setIndex: (i) => {
    const n = currentFrames(get()).length;
    set({ index: Math.min(Math.max(0, i), Math.max(0, n - 1)) });
  },
  step: (d) => {
    const n = currentFrames(get()).length;
    if (!n) return;
    set({ index: (get().index + d + n) % n, playing: false });
  },
  setLoadedCount: (loadedCount) => set({ loadedCount }),
}), { name: "ggip-geosat", version: 1, partialize: (s) => ({ sat: s.sat, product: s.product, spanH: s.spanH, opacity: s.opacity, speedMs: s.speedMs }) }));
