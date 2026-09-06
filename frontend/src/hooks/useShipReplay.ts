/**
 * 历史轨迹回放的船舶数据驱动，与 useAircraftReplay.ts 完全对称：轮询可回放
 * 范围（写入 replayStore 的 "ships" 域）、播放头变化时防抖取快照写入
 * dataStore.ships——地图渲染代码（ShipLayer.tsx）零改动，因为它本来就只认
 * dataStore.ships。
 */

import { useEffect, useRef } from "react";
import { fetchShipReplayBounds, fetchShipReplaySnapshot } from "../api/ships";
import { snapshotToShips } from "../utils/replaySnapshot";
import { useDataStore } from "../store/dataStore";
import { useReplayStore } from "../store/replayStore";
import { usePolling } from "./usePolling";

const BOUNDS_POLL_MS = 15000;
const SNAPSHOT_DEBOUNCE_MS = 250;

export function useShipReplay() {
  const active = useReplayStore((s) => s.active);
  const currentTs = useReplayStore((s) => s.currentTs);
  const setShips = useDataStore((s) => s.setShips);

  usePolling(async () => {
    try {
      const b = await fetchShipReplayBounds();
      useReplayStore.getState().setDomainBounds("ships", b.available ? { startTs: b.startTs!, endTs: b.endTs! } : null);
    } catch { /* 静默：时间轴按钮保持"暂无数据"即可 */ }
  }, BOUNDS_POLL_MS);

  const abortRef = useRef<AbortController | null>(null);
  useEffect(() => {
    if (!active || currentTs == null) return;
    const timer = setTimeout(() => {
      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      fetchShipReplaySnapshot(currentTs, ctrl.signal)
        .then((items) => { if (!ctrl.signal.aborted) setShips(snapshotToShips(items)); })
        .catch(() => {});
    }, SNAPSHOT_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [active, currentTs, setShips]);
}
