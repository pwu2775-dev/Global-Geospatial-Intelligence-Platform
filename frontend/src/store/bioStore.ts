/**
 * 「生物」域共享状态（zustand）：跨面板/地图共享，不持久化。
 *
 *   · selectedTaxon：生物面板当前选中的分类（GBIF taxon key + 学名）。
 *     GBIF 观测密度瓦片图层（BioDensityLayer）据此参数化瓦片 URL——
 *     图层开启而面板未选中任何分类时为 null，图层按「全部物种」渲染，
 *     两者互不依赖（图层不开、面板照常用；面板选中、图层未开也不报错）。
 *   · nearbyRequest：地图右键「查询附近物种」的一次性请求（BioNearbyPopup
 *     消费后清空），跟 mapStore.pointQueryRequest 同一条「右键即查」路径。
 *   · pendingSelection：右键弹窗「查看详情」要打开的生物面板分类（一次性）。
 */

import { create } from "zustand";

export interface BioTaxonRef {
  /** GBIF 分类单元 key；0 是合法值。 */
  key: number;
  /** 学名（面包屑同源），供图层/弹窗展示。 */
  label: string;
}

export interface NearbyRequest {
  lat: number;
  lon: number;
  radius_km: number;
}

interface BioState {
  selectedTaxon: BioTaxonRef | null;
  setSelectedTaxon: (t: BioTaxonRef | null) => void;

  nearbyRequest: NearbyRequest | null;
  requestNearby: (lat: number, lon: number, radiusKm: number) => void;
  clearNearbyRequest: () => void;

  pendingSelection: BioTaxonRef | null;
  setPendingSelection: (t: BioTaxonRef | null) => void;
}

export const useBioStore = create<BioState>((set) => ({
  selectedTaxon: null,
  setSelectedTaxon: (selectedTaxon) => set({ selectedTaxon }),

  nearbyRequest: null,
  requestNearby: (lat, lon, radius_km) =>
    set({ nearbyRequest: { lat, lon, radius_km } }),
  clearNearbyRequest: () => set({ nearbyRequest: null }),

  pendingSelection: null,
  setPendingSelection: (pendingSelection) => set({ pendingSelection }),
}));
