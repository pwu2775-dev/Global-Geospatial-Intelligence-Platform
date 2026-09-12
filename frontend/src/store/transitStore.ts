import { create } from "zustand";
import type { TransitFeed } from "../types";

interface TransitState {
  feeds: TransitFeed[]; setFeeds: (f: TransitFeed[]) => void;
  selectedFeedId: string | null; setSelectedFeedId: (id: string | null) => void;
  network: GeoJSON.FeatureCollection | null; setNetwork: (n: GeoJSON.FeatureCollection | null) => void;
  stops: GeoJSON.FeatureCollection | null; setStops: (s: GeoJSON.FeatureCollection | null) => void;
  networkNote: string | null; setNetworkNote: (n: string | null) => void;
  vehicles: GeoJSON.FeatureCollection | null; setVehicles: (v: GeoJSON.FeatureCollection | null) => void;
  hasRealtime: boolean; setHasRealtime: (h: boolean) => void;
}

export const useTransitStore = create<TransitState>((set) => ({
  feeds: [], setFeeds: (feeds) => set({ feeds }),
  selectedFeedId: null, setSelectedFeedId: (selectedFeedId) => set({ selectedFeedId }),
  network: null, setNetwork: (network) => set({ network }),
  stops: null, setStops: (stops) => set({ stops }),
  networkNote: null, setNetworkNote: (networkNote) => set({ networkNote }),
  vehicles: null, setVehicles: (vehicles) => set({ vehicles }),
  hasRealtime: false, setHasRealtime: (hasRealtime) => set({ hasRealtime }),
}));
