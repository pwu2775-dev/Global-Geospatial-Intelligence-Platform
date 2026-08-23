/** Data state management for aircraft and weather data. */

import { create } from "zustand";
import type {
  AircraftPosition, AircraftStats, CurrentWeather, ShipPosition, ShipStats, Selected, Cyclone, SatelliteInfo,
} from "../types";

interface DataState {
  // Aircraft data
  aircraft: AircraftPosition[];
  selectedAircraft: AircraftPosition | null;
  aircraftStats: AircraftStats | null;
  lastAircraftUpdate: string | null;
  // 当前视野内目标数是否被 limit 截断——密集空域会静默丢弃超出部分，
  // 不披露的话地图看起来"就是全部"，实际不是。
  aircraftTruncated: boolean;
  aircraftMatched: number | null;

  // Ship data
  ships: ShipPosition[];
  shipStats: ShipStats | null;
  lastShipUpdate: string | null;
  shipsTruncated: boolean;
  shipsMatched: number | null;

  // Weather data
  currentWeather: CurrentWeather | null;
  lastWeatherUpdate: string | null;

  // Selected entity (drives right detail panel)
  selected: Selected;

  // Accumulated track of the selected entity (for trajectory line + charts)
  selectedTrack: { coords: number[][]; alt: number[]; spd: number[]; t: number[] } | null;

  // Active tropical cyclones (global list)
  cyclones: Cyclone[];

  // Live snapshot of the selected satellite (for detail panel)
  selectedSat: SatelliteInfo | null;

  // 三维卫星位置快照（deck.gl 在三维地球按真实轨道高度渲染）
  sat3d: { lon: number; lat: number; altKm: number; color: string; norad: string; name: string; sel: boolean }[];

  // Overpass(任意 OSM 查询)结果 GeoJSON
  overpass: GeoJSON.FeatureCollection | null;

  // WebSocket
  wsConnected: boolean;

  // Error
  error: string | null;

  // Actions
  setSelected: (sel: Selected) => void;
  setSelectedTrack: (t: DataState["selectedTrack"]) => void;
  setCyclones: (c: Cyclone[]) => void;
  setSelectedSat: (s: SatelliteInfo | null) => void;
  setSat3d: (s: DataState["sat3d"]) => void;
  setOverpass: (fc: GeoJSON.FeatureCollection | null) => void;
  setAircraft: (aircraft: AircraftPosition[], disclosure?: { truncated: boolean; matched: number | null }) => void;
  setSelectedAircraft: (aircraft: AircraftPosition | null) => void;
  setAircraftStats: (stats: AircraftStats) => void;
  setShips: (ships: ShipPosition[], disclosure?: { truncated: boolean; matched: number | null }) => void;
  setShipStats: (stats: ShipStats) => void;
  setCurrentWeather: (weather: CurrentWeather | null) => void;
  setWsConnected: (connected: boolean) => void;
  setError: (error: string | null) => void;
  clearData: () => void;
}

export const useDataStore = create<DataState>((set) => ({
  aircraft: [],
  selectedAircraft: null,
  aircraftStats: null,
  lastAircraftUpdate: null,
  aircraftTruncated: false,
  aircraftMatched: null,

  ships: [],
  shipStats: null,
  lastShipUpdate: null,
  shipsTruncated: false,
  shipsMatched: null,

  currentWeather: null,
  lastWeatherUpdate: null,

  selected: null,
  selectedTrack: null,
  cyclones: [],
  selectedSat: null,
  sat3d: [],
  overpass: null,

  wsConnected: false,

  error: null,

  setSelected: (selected) => set({ selected }),
  setSelectedTrack: (selectedTrack) => set({ selectedTrack }),
  setCyclones: (cyclones) => set({ cyclones }),
  setSelectedSat: (selectedSat) => set({ selectedSat }),
  setSat3d: (sat3d) => set({ sat3d }),
  setOverpass: (overpass) => set({ overpass }),

  setAircraft: (aircraft, disclosure) =>
    set({
      aircraft,
      lastAircraftUpdate: new Date().toISOString(),
      aircraftTruncated: disclosure?.truncated ?? false,
      aircraftMatched: disclosure?.matched ?? null,
    }),

  setSelectedAircraft: (selectedAircraft) => set({ selectedAircraft }),

  setAircraftStats: (stats) => set({ aircraftStats: stats }),

  setShips: (ships, disclosure) =>
    set({
      ships,
      lastShipUpdate: new Date().toISOString(),
      shipsTruncated: disclosure?.truncated ?? false,
      shipsMatched: disclosure?.matched ?? null,
    }),

  setShipStats: (shipStats) => set({ shipStats }),

  setCurrentWeather: (weather) =>
    set({
      currentWeather: weather,
      lastWeatherUpdate: weather ? new Date().toISOString() : null,
    }),

  setWsConnected: (connected) => set({ wsConnected: connected }),

  setError: (error) => set({ error }),

  clearData: () =>
    set({
      aircraft: [],
      selectedAircraft: null,
      aircraftTruncated: false,
      aircraftMatched: null,
      ships: [],
      shipsTruncated: false,
      shipsMatched: null,
      currentWeather: null,
      error: null,
    }),
}));
