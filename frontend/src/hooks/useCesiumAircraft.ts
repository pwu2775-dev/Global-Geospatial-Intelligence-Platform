/**
 * Cesium 版飞机取数 hook —— 语义同 useAircraft：12 秒轮询 + 视野变化后 400ms 防抖、
 * 取消旧请求、回放模式暂停、结果写入 dataStore。区别只在视野来源：
 * 用 viewer.camera.computeViewRectangle() 换算 bbox，监听 camera.moveEnd。
 *
 * 跨日期变更线：后端 bbox 不支持 west>east（见 utils/cesium/viewBbox.ts），
 * 这里对拆出的每段各请求一次，按 icao24 去重合并。
 * 拿不到视野矩形（看向天空/太空）→ 不带 bbox 取全球（limit 仍 3000）。
 */

import { useCallback, useEffect, useRef } from "react";
import type { Viewer } from "cesium";
import { fetchLiveAircraft, fetchAircraftStats, type LiveAircraftResult } from "../api/aircraft";
import { useDataStore } from "../store/dataStore";
import { useReplayStore } from "../store/replayStore";
import { usePolling } from "./usePolling";
import { rectangleToBboxes } from "../utils/cesium/viewBbox";

const POLL_INTERVAL = 12000;
const LIMIT = 3000;

function currentBboxes(viewer: Viewer): string[] | undefined {
  try {
    return rectangleToBboxes(viewer.camera.computeViewRectangle());
  } catch {
    return undefined;
  }
}

function mergeResults(parts: LiveAircraftResult[]): LiveAircraftResult {
  if (parts.length === 1) return parts[0];
  const seen = new Map<string, LiveAircraftResult["aircraft"][number]>();
  for (const p of parts) for (const a of p.aircraft) seen.set(a.icao24, a);
  return {
    aircraft: [...seen.values()],
    matched: parts.every((p) => p.matched != null) ? parts.reduce((s, p) => s + (p.matched as number), 0) : null,
    truncated: parts.some((p) => p.truncated),
  };
}

/** enabled 为 false（飞机图层关闭）时不取数。 */
export function useCesiumAircraft(viewer: Viewer | null, enabled = true) {
  const { setAircraft, setAircraftStats, setError } = useDataStore();
  const replayActive = useReplayStore((s) => s.active);
  const abortRef = useRef<AbortController | null>(null);

  const fetchData = useCallback(async () => {
    if (!viewer || viewer.isDestroyed()) return;
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    try {
      const boxes = currentBboxes(viewer);
      const [live, stats] = await Promise.all([
        Promise.all((boxes ?? [undefined]).map((b) => fetchLiveAircraft(b, LIMIT, ctrl.signal))).then(mergeResults),
        fetchAircraftStats().catch(() => null),
      ]);
      if (ctrl.signal.aborted) return;
      // 200 响应是当前视野的权威快照，空数组也要清掉旧目标；仅请求失败才保留旧数据
      setAircraft(live.aircraft, { truncated: live.truncated, matched: live.matched });
      if (stats) setAircraftStats(stats);
      setError(null);
    } catch (err: any) {
      if (err?.name === "CanceledError" || err?.code === "ERR_CANCELED") return;
      console.error("aircraft fetch (cesium):", err);
    }
  }, [viewer, setAircraft, setAircraftStats, setError]);

  usePolling(fetchData, POLL_INTERVAL, { enabled: !!viewer && enabled && !replayActive });

  // 视野变化（相机停下）后防抖重取
  useEffect(() => {
    if (!viewer || !enabled) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onMoveEnd = () => {
      if (useReplayStore.getState().active) return;
      clearTimeout(timer);
      timer = setTimeout(fetchData, 400);
    };
    const remove = viewer.camera.moveEnd.addEventListener(onMoveEnd);
    return () => {
      clearTimeout(timer);
      remove();
      abortRef.current?.abort();
    };
  }, [viewer, enabled, fetchData]);

  return { refresh: fetchData };
}
