/**
 * 历史轨迹回放的播放状态（时间轴游标/播放中/倍速/可回放范围）。
 *
 * 不持久化——回放范围完全取决于各信源后端内存录制器当前的滚动窗口（航班约
 * 45 分钟/船舶约 1 小时，重启即清空），刷新页面后继续假装"游标停在上次的
 * 时刻"没有意义。
 *
 * 每个信源独立汇报自己的可回放范围（`setDomainBounds`，由
 * hooks/useAircraftReplay.ts / useShipReplay.ts 定期查询各自的
 * `GET /.../replay/bounds` 后写入），对外呈现的 startTs/endTs 是所有当前
 * 可用信源范围的并集——只开了航班图层时只看航班的窗口，两个都开则取更宽的
 * 那个（游标划到某个信源自己窗口之外时，该信源的快照取数会因为
 * tolerance 超时自然返回空，不会渲染出"冻结的幽灵"）。本 store 只管播放
 * 状态机本身，不发任何网络请求。
 */

import { create } from "zustand";

export type ReplaySpeed = 1 | 2 | 8;
export type ReplayDomain = "aircraft" | "ships";

interface Bounds { startTs: number; endTs: number }

interface ReplayState {
  /** 回放模式是否开启（开启后地图应显示历史快照而非实时数据） */
  active: boolean;
  /** 是否至少有一个信源握有可回放范围 */
  available: boolean;
  /** 各信源各自的范围，用于推导出下面的并集 startTs/endTs */
  domains: Partial<Record<ReplayDomain, Bounds>>;
  startTs: number | null;
  endTs: number | null;
  /** 当前播放头（Unix 秒） */
  currentTs: number | null;
  playing: boolean;
  speed: ReplaySpeed;

  setDomainBounds: (domain: ReplayDomain, bounds: Bounds | null) => void;
  enter: () => void;
  exit: () => void;
  play: () => void;
  pause: () => void;
  setSpeed: (speed: ReplaySpeed) => void;
  seek: (ts: number) => void;
  /** 由播放循环（rAF/interval）驱动，deltaSeconds 为真实流逝时间，内部按 speed 换算 */
  tick: (deltaSeconds: number) => void;
}

function clamp(ts: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, ts));
}

export const useReplayStore = create<ReplayState>((set, get) => ({
  active: false,
  available: false,
  domains: {},
  startTs: null,
  endTs: null,
  currentTs: null,
  playing: false,
  speed: 1,

  setDomainBounds: (domain, bounds) => {
    const domains = { ...get().domains };
    if (bounds) domains[domain] = bounds; else delete domains[domain];
    const entries = Object.values(domains) as Bounds[];
    if (entries.length === 0) {
      set({ domains, available: false, startTs: null, endTs: null, currentTs: null, playing: false });
      return;
    }
    set({
      domains,
      available: true,
      startTs: Math.min(...entries.map((e) => e.startTs)),
      endTs: Math.max(...entries.map((e) => e.endTs)),
    });
  },

  enter: () => {
    const s = get();
    set({
      active: true,
      currentTs: s.currentTs ?? (s.available ? s.endTs : null),
    });
  },

  exit: () => set({ active: false, playing: false }),

  play: () => {
    if (!get().available) return;
    set({ playing: true });
  },

  pause: () => set({ playing: false }),

  setSpeed: (speed) => set({ speed }),

  seek: (ts) => {
    const s = get();
    const clamped = s.available && s.startTs != null && s.endTs != null
      ? clamp(ts, s.startTs, s.endTs)
      : ts;
    set({ currentTs: clamped, playing: false });
  },

  tick: (deltaSeconds) => {
    const s = get();
    if (!s.playing || !s.available || s.currentTs == null || s.startTs == null || s.endTs == null) return;
    const next = s.currentTs + deltaSeconds * s.speed;
    if (next >= s.endTs) {
      set({ currentTs: s.endTs, playing: false });
      return;
    }
    set({ currentTs: Math.max(s.startTs, next) });
  },
}));
