/** Hook for ship AIS data polling (active only when the ship layer is on). */

import { useEffect, useRef, useCallback } from "react";
import { fetchLiveShips, fetchShipStats } from "../api/ships";
import { useDataStore } from "../store/dataStore";
import { useMapStore } from "../store/mapStore";
import { useMap } from "../components/MapView/MapView";
import { usePolling } from "./usePolling";

const POLL_INTERVAL = 15000;

export function useShips() {
  const map = useMap();
  const showShips = useMapStore((s) => s.activeLayerIds.has("ships"));
  const { setShips, setShipStats } = useDataStore();
  // 与航班同理：moveend 会连续触发取数，需取消在途请求以防旧视野结果后到覆盖新数据
  const abortRef = useRef<AbortController | null>(null);

  const fetchData = useCallback(async () => {
    if (!map) return;
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    try {
      const b = map.getBounds();
      const bbox = [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()].join(",");
      const [liveResult, statsResult] = await Promise.allSettled([
        fetchLiveShips(bbox, 6000, ctrl.signal),
        fetchShipStats(),
      ]);
      if (ctrl.signal.aborted) return;
      if (liveResult.status === "fulfilled") {
        setShips(liveResult.value.ships, {
          truncated: liveResult.value.truncated,
          matched: liveResult.value.matched,
        });
      } else {
        throw liveResult.reason;
      }
      if (statsResult.status === "fulfilled") {
        setShipStats(statsResult.value);
      } else {
        console.warn("Ship stats fetch:", statsResult.reason);
      }
    } catch (err: any) {
      if (err?.name === "CanceledError" || err?.code === "ERR_CANCELED") return;
      console.warn("Ship fetch:", err);
    }
  }, [map, setShips, setShipStats]);

  // 图层关闭或页面不可见时都不轮询
  usePolling(fetchData, POLL_INTERVAL, { enabled: !!map && showShips });

  useEffect(() => {
    if (!map || !showShips) {
      setShips([]);
      return;
    }
    const onMoveEnd = () => fetchData();
    map.on("moveend", onMoveEnd);
    return () => {
      map.off("moveend", onMoveEnd);
      abortRef.current?.abort();
    };
  }, [map, showShips, fetchData, setShips]);
}
