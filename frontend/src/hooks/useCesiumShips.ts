/** Cesium 版船舶取数 hook —— 语义同 useShips：15 秒轮询 + 视野变化后 400ms 防抖、取消旧请求，结果写入 dataStore。视野来源同 useCesiumAircraft。 */

import { useCallback, useEffect, useRef } from "react";
import type { Viewer } from "cesium";
import { fetchLiveShips, fetchShipStats } from "../api/ships";
import type { ShipPosition } from "../types";
import { useDataStore } from "../store/dataStore";
import { useReplayStore } from "../store/replayStore";
import { usePolling } from "./usePolling";
import { rectangleToBboxes } from "../utils/cesium/viewBbox";

const POLL_INTERVAL = 15000;
const LIMIT = 6000;

export function useCesiumShips(viewer: Viewer | null, enabled = true) {
  const { setShips, setShipStats } = useDataStore();
  const replayActive = useReplayStore((s) => s.active);
  const abortRef = useRef<AbortController | null>(null);

  const fetchData = useCallback(async () => {
    if (!viewer || viewer.isDestroyed()) return;
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    try {
      let boxes: string[] | undefined;
      try { boxes = rectangleToBboxes(viewer.camera.computeViewRectangle()); } catch { boxes = undefined; }
      const parts = await Promise.all((boxes ?? [undefined]).map((b) => fetchLiveShips(b, LIMIT, ctrl.signal)));
      if (ctrl.signal.aborted) return;
      const byMmsi = new Map<number, ShipPosition>();
      for (const p of parts) for (const s of p.ships) byMmsi.set(s.mmsi, s);
      setShips([...byMmsi.values()], {
        truncated: parts.some((p) => p.truncated),
        matched: parts.every((p) => p.matched != null) ? parts.reduce((s, p) => s + p.matched, 0) : null,
      });
      fetchShipStats().then((st) => { if (!ctrl.signal.aborted) setShipStats(st); }).catch(() => { /* 统计失败不影响图层 */ });
    } catch (err: unknown) {
      const e = err as { name?: string; code?: string };
      if (e?.name === "CanceledError" || e?.code === "ERR_CANCELED") return;
      console.warn("Cesium ship fetch:", err);
    }
  }, [viewer, setShips, setShipStats]);

  usePolling(fetchData, POLL_INTERVAL, { enabled: !!viewer && enabled && !replayActive });

  useEffect(() => {
    if (!viewer || viewer.isDestroyed() || replayActive) return;
    if (!enabled) { setShips([]); return; }
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onMoveEnd = () => { clearTimeout(timer); timer = setTimeout(fetchData, 400); };
    viewer.camera.moveEnd.addEventListener(onMoveEnd);
    return () => {
      clearTimeout(timer);
      if (!viewer.isDestroyed()) viewer.camera.moveEnd.removeEventListener(onMoveEnd);
      abortRef.current?.abort();
    };
  }, [viewer, enabled, fetchData, setShips, replayActive]);
}
