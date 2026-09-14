import { create } from "zustand";

export interface PowerUsRegion { id: string; name: string; lon: number; lat: number; }
export interface PowerUsData {
  enabled: boolean;
  ba?: string;
  demand?: { value: number; period: string; unit: string } | null;
  generation?: { fuel: string; name: string; value: number }[];
  note?: string;
}
export interface PowerUkData {
  enabled: boolean;
  intensity?: { forecast: number; actual: number; index: string } | null;
  period?: { from: string; to: string };
  generation?: { fuel: string; perc: number }[];
  note?: string;
}
export interface PowerZone { zoneKey: string; zoneName: string; countryCode: string | null; }

interface PowerState {
  regions: PowerUsRegion[];
  setRegions: (regions: PowerUsRegion[]) => void;
  /** "US:<ba代码>" 或 "UK"，联动地图标注高亮与面板展开项 */
  selected: string | null;
  setSelected: (selected: string | null) => void;
  usData: Record<string, PowerUsData>;
  setUsData: (ba: string, data: PowerUsData) => void;
  ukData: PowerUkData | null;
  setUkData: (data: PowerUkData) => void;
  zones: PowerZone[];
  zonesLoaded: boolean;
  setZones: (zones: PowerZone[]) => void;
}

// 不持久化：全部字段都是"每次打开面板/图层重新拉取"的实时数据缓存，
// 刷新后应该重新请求而不是复用上次会话的陈旧值（同 trafficIncidentsStore/
// transitStore 的既有约定）。
export const usePowerStore = create<PowerState>((set) => ({
  regions: [],
  setRegions: (regions) => set({ regions }),
  selected: null,
  setSelected: (selected) => set({ selected }),
  usData: {},
  setUsData: (ba, data) => set((s) => ({ usData: { ...s.usData, [ba]: data } })),
  ukData: null,
  setUkData: (ukData) => set({ ukData }),
  zones: [],
  zonesLoaded: false,
  setZones: (zones) => set({ zones, zonesLoaded: true }),
}));
