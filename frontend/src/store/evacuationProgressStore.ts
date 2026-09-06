/**
 * 人员疏散推演的"播放进度"——独立于 evacuationStore（该 store 走
 * createDisasterStore 的通用骨架：groundZero/pickMode/params/result，
 * 进度播放跟这几个字段的生命周期不一样，混进去只会让工厂类型更难维护）。
 *
 * 语义：新结果刚出来时 elapsedS=0——所有路线完整显示，还没有人"走"过
 * （用户要求"开始时就要显示所有疏散路径"）。播放开始后 elapsedS 增长，
 * 每条候选按自己的 duration_s 独立换算走过比例（耗时短的候选先"到达"）。
 */

import { create } from "zustand";

interface EvacuationProgressState {
  elapsedS: number;
  /** 滑块上限——当前结果里最长候选的 duration_s；无结果时为 0 */
  maxElapsedS: number;
  playing: boolean;
  /** 模拟秒 / 真实秒——疏散耗时常以小时计，需要远快于 1x 才能在合理时间看完 */
  speed: number;

  setMax: (v: number) => void;
  play: () => void;
  pause: () => void;
  seek: (v: number) => void;
  setSpeed: (v: number) => void;
  tick: (deltaRealSeconds: number) => void;
  reset: () => void;
}

export const SPEED_OPTIONS = [60, 300, 1200] as const;

export const useEvacuationProgressStore = create<EvacuationProgressState>((set, get) => ({
  elapsedS: 0,
  maxElapsedS: 0,
  playing: false,
  speed: SPEED_OPTIONS[0],

  setMax: (v) => set({ maxElapsedS: Math.max(0, v) }),

  play: () => {
    if (get().maxElapsedS <= 0) return;
    set({ playing: true });
  },
  pause: () => set({ playing: false }),

  seek: (v) => {
    const max = get().maxElapsedS;
    set({ elapsedS: Math.min(max, Math.max(0, v)), playing: false });
  },

  setSpeed: (speed) => set({ speed }),

  tick: (deltaRealSeconds) => {
    const s = get();
    if (!s.playing || s.maxElapsedS <= 0) return;
    const next = s.elapsedS + deltaRealSeconds * s.speed;
    if (next >= s.maxElapsedS) {
      set({ elapsedS: s.maxElapsedS, playing: false });
      return;
    }
    set({ elapsedS: next });
  },

  reset: () => set({ elapsedS: 0, playing: false }),
}));
