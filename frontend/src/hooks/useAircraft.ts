/** Aircraft data hook — fetches the current viewport (dense regional adsb.lol via
 *  backend) + WebSocket refresh. Must run inside the MapContext provider. */

import { useCallback, useEffect, useRef } from "react";
import { fetchLiveAircraft, fetchAircraftStats } from "../api/aircraft";
import { useDataStore } from "../store/dataStore";
import { useReplayStore } from "../store/replayStore";
import { useMap } from "../components/MapView/MapView";
import { usePolling } from "./usePolling";
import { isDemo } from "../demo";

const WS_BASE = `${window.location.protocol === "https:" ? "wss:" : "ws:"}//${window.location.host}/ws`;
const POLL_INTERVAL = 12000;

export function useAircraft() {
  const map = useMap();
  const { setAircraft, setAircraftStats, setWsConnected, setError, aircraft } = useDataStore();
  // 历史轨迹回放开启时地图显示的是回放快照（见 useAircraftReplay），实时轮询
  // 必须让位，否则两边都在写 dataStore.aircraft 会互相覆盖、画面来回跳变
  const replayActive = useReplayStore((s) => s.active);

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout>>();
  // 取消尚未返回的上一次请求：快速平移时会连续触发取数，
  // 若不取消，先发出的旧视野结果可能后返回并覆盖掉新视野的数据。
  const abortRef = useRef<AbortController | null>(null);

  const fetchData = useCallback(async () => {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    try {
      let bbox: string | undefined;
      if (map) {
        const b = map.getBounds();
        bbox = [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()].join(",");
      }
      const [live, stats] = await Promise.all([
        fetchLiveAircraft(bbox, 3000, ctrl.signal),
        fetchAircraftStats().catch(() => null),
      ]);
      if (ctrl.signal.aborted) return;
      // HTTP 200 响应是当前视野的权威快照；空数组必须清除旧目标。
      // 只有请求失败时才保留上一批数据，不能把“成功为空”伪装成陈旧目标仍在线。
      setAircraft(live.aircraft, { truncated: live.truncated, matched: live.matched });
      if (stats) setAircraftStats(stats);
      setError(null);
    } catch (err: any) {
      // 主动取消不是错误，不该记录也不该清空数据
      if (err?.name === "CanceledError" || err?.code === "ERR_CANCELED") return;
      console.error("aircraft fetch:", err);
    }
  }, [map, setAircraft, setAircraftStats, setError]); // eslint-disable-line react-hooks/exhaustive-deps

  // 轮询：页面不可见时暂停（ADS-B 12 秒一次，后台标签页照跑纯属浪费配额）；
  // 回放模式开启时同样暂停——enabled 从 false 变回 true 的那次会立即补一次
  // 实时取数（usePolling 的 immediate 语义），退出回放不会残留旧快照
  usePolling(fetchData, POLL_INTERVAL, { enabled: !replayActive });

  // WebSocket（仅作刷新触发）+ 地图移动后重新取数
  // 演示模式没有后端：不建连接，数据只靠上面的轮询读快照
  useEffect(() => {
    if (isDemo) return;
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

    let moveTimer: ReturnType<typeof setTimeout>;
    const onMoveEnd = () => {
      if (useReplayStore.getState().active) return;
      clearTimeout(moveTimer); moveTimer = setTimeout(fetchData, 400);
    };
    if (map) map.on("moveend", onMoveEnd);

    return () => {
      disposed = true;
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      clearTimeout(moveTimer);
      abortRef.current?.abort();
      if (map) map.off("moveend", onMoveEnd);
      if (wsRef.current) { wsRef.current.onclose = null; wsRef.current.close(); wsRef.current = null; }
    };
  }, [map, fetchData, setWsConnected]);

  return { aircraft, refresh: fetchData };
}
