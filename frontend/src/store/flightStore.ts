import { create } from 'zustand';
import type { AircraftPreset, FlightState } from '../utils/flight/model';
import type { Runway } from '../utils/flight/runway';
export type FlightPhase = 'idle' | 'preparing' | 'flying' | 'paused';
export interface FlightConfig { preset: AircraftPreset; agl: number; heading: number; assist: boolean; invert: boolean; trueScale: boolean; mouse: boolean; metric: boolean; unlockRoll?: boolean; fov?: number; startMode?: 'air' | 'runway'; runway?: Runway | null }
export const useFlightStore = create<{
  setup: boolean; phase: FlightPhase; config: FlightConfig; telemetry: FlightState | null; agl: number | null; message: string;
}>(() => ({ setup: false, phase: 'idle', telemetry: null, agl: null, message: '', config: { preset: 'prop', agl: 1000, heading: 0, assist: true, invert: false, trueScale: false, mouse: true, metric: false, unlockRoll: false, fov: 60 } }));
export const flightActive = () => useFlightStore.getState().phase !== 'idle';
