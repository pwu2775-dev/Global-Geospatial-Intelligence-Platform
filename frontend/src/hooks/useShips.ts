/** Hook for ship AIS data polling (active only when the ship layer is on). */

import { useEffect, useRef, useCallback } from "react";
import { fetchLiveShips, fetchShipStats } from "../api/ships";
import { useDataStore } from "../store/dataStore";
import { useMapStore } from "../store/mapStore";
import { useMap } from "../components/MapView/MapView";

const POLL_INTERVAL = 15000;

export function useShips() {
  const map = useMap();
  const showShips = useMapStore((s) => s.activeLayerIds.has("ships"));
  const { setShips, setShipStats } = useDataStore();
  const pollRef = useRef<ReturnType<typeof setInterval>>();

  const fetchData = useCallback(async () => {
    if (!map) return;
    try {
      const b = map.getBounds();
      const bbox = [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()].join(",");
      const [live, stats] = await Promise.all([
        fetchLiveShips(bbox, 6000),
        fetchShipStats(),
      ]);
      setShips(live.ships);
      setShipStats(stats);
    } catch (err) {
      console.warn("Ship fetch:", err);
    }
  }, [map, setShips, setShipStats]);

  useEffect(() => {
    if (!map || !showShips) {
      setShips([]);
      return;
    }
    fetchData();
    pollRef.current = setInterval(fetchData, POLL_INTERVAL);
    const onMoveEnd = () => fetchData();
    map.on("moveend", onMoveEnd);
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
      map.off("moveend", onMoveEnd);
    };
  }, [map, showShips, fetchData, setShips]);
}
