/**
 * 粒子画布共用的帧调度器：整个页面只排一个 requestAnimationFrame，风场/海流/海浪都挂在上面。
 *
 *   - 地图在动（拖动/缩放/倾斜/旋转）：每个 rAF 都回调，画布才能跟上相机；
 *   - 地图静止：降到 idleIntervalMs（默认约 30Hz）——粒子照样流动，但不再对 120/144Hz 屏每帧重画
 *     几千条轨迹；
 *   - 回调拿到的 dt 单位是 1/60 秒，覆盖"自上次回调以来"的全部时间，所以降频不会让粒子变慢；
 *   - dt 有上限，标签页切回来时不会一次推进几万帧。
 */

const FRAME_MS = 1000 / 60;
const MAX_DT = 6;

export interface SchedulerDeps {
  raf: (cb: (t: number) => void) => number;
  caf: (id: number) => void;
}

interface Sub {
  cb: (dtFrames: number) => void;
  isMoving: () => boolean;
  lastT: number;   // NaN = 还没回调过
}

const browserDeps: SchedulerDeps = {
  raf: (cb) => requestAnimationFrame(cb),
  caf: (id) => cancelAnimationFrame(id),
};

export function createFrameScheduler(deps: SchedulerDeps = browserDeps, idleIntervalMs = 33) {
  const subs = new Set<Sub>();
  let id = 0;
  let running = false;

  const tick = (t: number) => {
    id = deps.raf(tick);   // 先排下一帧：回调里退订/抛错都不会让循环断掉
    for (const s of [...subs]) {
      const first = Number.isNaN(s.lastT);
      const elapsed = first ? FRAME_MS : t - s.lastT;
      if (!first && !s.isMoving() && elapsed < idleIntervalMs) continue;
      s.lastT = t;
      try { s.cb(Math.min(MAX_DT, elapsed / FRAME_MS)); } catch (e) { console.warn("粒子帧回调:", e); }
    }
  };

  return {
    subscribe(cb: (dtFrames: number) => void, isMoving: () => boolean): () => void {
      const sub: Sub = { cb, isMoving, lastT: NaN };
      subs.add(sub);
      if (!running) { running = true; id = deps.raf(tick); }
      return () => {
        subs.delete(sub);
        if (subs.size === 0 && running) { running = false; deps.caf(id); }
      };
    },
  };
}

/** 全页共用的实例。 */
export const particleScheduler = createFrameScheduler();
