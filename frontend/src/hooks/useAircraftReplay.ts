/**
 * 历史轨迹回放的数据驱动：不依赖地图实例，跟 useAircraft/useShips 一样挂在
 * MapWorkspace 的 DataDrivers 里。三件事：
 *  ① 持续轮询可回放范围（无论回放是否开启，好让时间轴按钮知道有没有数据可放）；
 *  ② 播放中用 rAF 按真实流逝时间推进播放头（tick 内部按 speed 换算）；
 *  ③ 播放头变化时（防抖 250ms，避免连续拖动/播放时打爆后端）取该时刻快照，
 *    写入 dataStore——地图图层完全复用渲染实时航班的同一段代码，无需改动。
 *
 * 回放退出后不需要在这里做任何清理：useAircraft.ts 的实时轮询在
 * replayStore.active 变回 false 的同一时刻会自动恢复取数并覆盖 dataStore。
 */

import { useEffect, useRef } from "react";
import { fetchReplayBounds, fetchReplaySnapshot } from "../api/aircraft";
import { snapshotToAircraft } from "../utils/replaySnapshot";
import { useDataStore } from "../store/dataStore";
import { useReplayStore } from "../store/replayStore";
import { usePolling } from "./usePolling";

const BOUNDS_POLL_MS = 15000;
const SNAPSHOT_DEBOUNCE_MS = 250;

export function useAircraftReplay() {
  const active = useReplayStore((s) => s.active);
  const playing = useReplayStore((s) => s.playing);
  const currentTs = useReplayStore((s) => s.currentTs);
  const setAircraft = useDataStore((s) => s.setAircraft);

  usePolling(async () => {
    try {
      const b = await fetchReplayBounds();
      useReplayStore.getState().setDomainBounds("aircraft", b.available ? { startTs: b.startTs!, endTs: b.endTs! } : null);
    } catch { /* 静默：时间轴按钮保持"暂无数据"即可 */ }
  }, BOUNDS_POLL_MS);

  useEffect(() => {
    if (!active || !playing) return;
    let raf = 0;
    let last = performance.now();
    const loop = (now: number) => {
      const dt = (now - last) / 1000;
      last = now;
      useReplayStore.getState().tick(dt);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [active, playing]);

  const abortRef = useRef<AbortController | null>(null);
  useEffect(() => {
    if (!active || currentTs == null) return;
    const timer = setTimeout(() => {
      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      fetchReplaySnapshot(currentTs, ctrl.signal)
        .then((items) => { if (!ctrl.signal.aborted) setAircraft(snapshotToAircraft(items)); })
        .catch(() => {});
    }, SNAPSHOT_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [active, currentTs, setAircraft]);
}
