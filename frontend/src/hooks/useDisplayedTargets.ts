import { useMemo } from "react";
import { useDataStore } from "../store/dataStore";
import { useMapStore } from "../store/mapStore";
import { useLocalReceiversStore } from "../store/localReceiversStore";
import { LOCAL_ADSB_LAYER, LOCAL_AIS_LAYER, mergeAircraft, mergeShips } from "../utils/localTargets";
import { usePolling } from "./usePolling";
import { useUIStore } from "../store/uiStore";
import { useReplayStore } from "../store/replayStore";
import type { AircraftPosition, ShipPosition } from "../types";
const EMPTY: AircraftPosition[] = [];
const EMPTY_SHIPS: ShipPosition[] = [];
export function useDisplayedAircraft() {
  const online = useDataStore(s => s.aircraft);
  const local = useLocalReceiversStore(s => s.snapshot?.aircraft ?? EMPTY);
  const showOnline = useMapStore(s => s.activeLayerIds.has("aircraft"));
  const showLocal = useMapStore(s => s.activeLayerIds.has(LOCAL_ADSB_LAYER));
  const replay = useReplayStore(s => s.active);
  return useMemo(() => mergeAircraft(online, local, showOnline, showLocal && !replay), [online, local, showOnline, showLocal, replay]);
}
export function getDisplayedAircraft() {
  const layers = useMapStore.getState().activeLayerIds;
  return mergeAircraft(useDataStore.getState().aircraft, useLocalReceiversStore.getState().snapshot?.aircraft ?? EMPTY, layers.has("aircraft"), layers.has(LOCAL_ADSB_LAYER) && !useReplayStore.getState().active);
}
export function useLocalReceiversFeed() {
  const enabled = useMapStore(s => s.activeLayerIds.has(LOCAL_ADSB_LAYER) || s.activeLayerIds.has(LOCAL_AIS_LAYER));
  const view = useUIStore(s => s.view);
  const refresh = useLocalReceiversStore(s => s.refresh);
  const replay = useReplayStore(s => s.active);
  usePolling(refresh, 2000, { enabled: enabled && view === "map" && !replay });
}
export function useDisplayedShips() {
  const online = useDataStore(s => s.ships);
  const local = useLocalReceiversStore(s => s.snapshot?.ships ?? EMPTY_SHIPS);
  const showOnline = useMapStore(s => s.activeLayerIds.has("ships"));
  const showLocal = useMapStore(s => s.activeLayerIds.has(LOCAL_AIS_LAYER));
  const replay = useReplayStore(s => s.active);
  return useMemo(() => mergeShips(online, local, showOnline, showLocal && !replay), [online, local, showOnline, showLocal, replay]);
}
