import apiClient from "./client";
import type { AircraftPosition, ShipPosition } from "../types";
export interface LocalReceiverInput { kind: "adsb" | "ais"; name: string; url: string; enabled: boolean; poll_seconds: number; latitude: number | null; longitude: number | null }
export interface LocalReceiver extends LocalReceiverInput { id: string }
export interface ReceiverStatus extends LocalReceiver {
  state: "connected" | "disabled" | "error" | "stale"; error?: string | null;
  plotted?: number; total_seen?: number; without_position?: number; expired?: number;
  checked_at?: number; snapshot_time?: number; messages?: number | null; demo: boolean;
}
export interface LocalSnapshot { aircraft: AircraftPosition[]; ships: ShipPosition[]; receivers: ReceiverStatus[]; updated_at: string; demo: boolean }
export const localReceiversApi = {
  list: async (): Promise<LocalReceiver[]> => (await apiClient.get("/local-receivers/receivers")).data.receivers,
  save: async (input: LocalReceiverInput, id?: string): Promise<LocalReceiver> => (id ? await apiClient.put(`/local-receivers/receivers/${id}`, input) : await apiClient.post("/local-receivers/receivers", input)).data,
  remove: async (id: string): Promise<void> => { await apiClient.delete(`/local-receivers/receivers/${id}`); },
  probe: async (input: LocalReceiverInput): Promise<ReceiverStatus> => (await apiClient.post("/local-receivers/probe", input)).data,
  snapshot: async (): Promise<LocalSnapshot> => (await apiClient.get("/local-receivers/snapshot")).data,
};
