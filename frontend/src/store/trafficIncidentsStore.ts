import { create } from "zustand";
import type { TrafficIncident } from "../types";

interface TrafficIncidentsState {
  incidents: TrafficIncident[];
  configured: boolean;
  setIncidents: (incidents: TrafficIncident[]) => void;
  setConfigured: (configured: boolean) => void;
}

export const useTrafficIncidentsStore = create<TrafficIncidentsState>((set) => ({
  incidents: [],
  configured: true,
  setIncidents: (incidents) => set({ incidents }),
  setConfigured: (configured) => set({ configured }),
}));
