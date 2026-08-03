/** Aircraft data hook — fetches the current viewport (dense regional adsb.lol via
 *  backend) + WebSocket refresh. Must run inside the MapContext provider. */

import { useCallback, useEffect, useRef } from "react";
import { fetchLiveAircraft, fetchAircraftStats } from "../api/aircraft";
import { useDataStore } from "../store/dataStore";
import { useMap } from "../components/MapView/MapView";

const WS_BASE = `${window.location.protocol === "https:" ? "wss:" : "ws:"}//${window.location.host}/ws`;
const POLL_INTERVAL = 12000;

export function useAircraft() {
  const map = useMap();
  const { setAircraft, setAircraftStats, setWsConnected, setError, aircraft } = useDataStore();

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout>>();
  const pollRef = useRef<ReturnType<typeof setInterval>>();

  const fetchData = useCallback(async () => {
    try {
      let bbox: string | undefined;
      if (map) {
        const b = map.getBounds();
        bbox = [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()].join(",");
      }
      const [positions, stats] = await Promise.all([
        fetchLiveAircraft(bbox, 3000),
        fetchAircraftStats().catch(() => null),
      ]);
      // 仅在拿到数据时更新；空结果保留上一批，避免平移瞬间整屏消失
      if (positions.length > 0) setAircraft(positions);
      if (stats) setAircraftStats(stats);
      setError(null);
    } catch (err) {
      console.error("aircraft fetch:", err);
    }
  }, [map, setAircraft, setAircraftStats, setError]); // eslint-disable-line react-hooks/exhaustive-deps

  // WebSocket (refresh trigger) + polling + refetch on map move
  useEffect(() => {
    let disposed = false;
    let attempts = 0;

    const connect = () => {
      if (disposed || wsRef.current?.readyState === WebSocket.OPEN) return;
      try {
        const ws = new WebSocket(`${WS_BASE}/aircraft/live`);
        wsRef.current = ws;
        ws.onopen = () => { attempts = 0; setWsConnected(true); };
        ws.onmessage = () => { /* throttle: rely on poll/move */ };
        ws.onclose = () => {
          setWsConnected(false); wsRef.current = null;
          if (!disposed) { const d = Math.min(1000 * 2 ** attempts, 30000); attempts++; reconnectTimerRef.current = setTimeout(connect, d); }
        };
        ws.onerror = () => {};
      } catch { if (!disposed) reconnectTimerRef.current = setTimeout(connect, 5000); }
    };
    connect();

    fetchData();
    pollRef.current = setInterval(fetchData, POLL_INTERVAL);

    let moveTimer: ReturnType<typeof setTimeout>;
    const onMoveEnd = () => { clearTimeout(moveTimer); moveTimer = setTimeout(fetchData, 400); };
    if (map) map.on("moveend", onMoveEnd);

    return () => {
      disposed = true;
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      if (pollRef.current) clearInterval(pollRef.current);
      clearTimeout(moveTimer);
      if (map) map.off("moveend", onMoveEnd);
      if (wsRef.current) { wsRef.current.onclose = null; wsRef.current.close(); wsRef.current = null; }
    };
  }, [map, fetchData, setWsConnected]);

  return { aircraft, refresh: fetchData };
}
