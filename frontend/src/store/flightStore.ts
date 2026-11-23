import { create } from 'zustand';
import type { AircraftPreset, FlightState } from '../utils/flight/model';
import type { Runway } from '../utils/flight/runway';
export type FlightPhase = 'idle' | 'preparing' | 'flying' | 'paused';
export interface FlightConfig { preset: AircraftPreset; agl: number; heading: number; assist: boolean; invert: boolean; trueScale: boolean; mouse: boolean; metric: boolean; unlockRoll?: boolean; fov?: number; startMode?: 'air' | 'runway'; runway?: Runway | null }
export const useFlightStore = create<{
  setup: boolean; phase: FlightPhase; config: FlightConfig; telemetry: FlightState | null; agl: number | null; message: string;
  /** 外部入口（地球工作区右上工具条）每请求一次打开设置就 +1，FlightSimulator 监听它调用自己的 open()。 */
  entryRequest: number;
}>(() => ({ setup: false, phase: 'idle', telemetry: null, agl: null, message: '', entryRequest: 0, config: { preset: 'prop', agl: 1000, heading: 0, assist: true, invert: false, trueScale: false, mouse: true, metric: false, unlockRoll: false, fov: 60 } }));
export const flightActive = () => useFlightStore.getState().phase !== 'idle';
/** 从外部入口请求打开模拟飞行设置（FlightSimulator 以当前画面中心为默认起点）。 */
export const requestFlightSetup = () => useFlightStore.setState((s) => ({ entryRequest: s.entryRequest + 1 }));
