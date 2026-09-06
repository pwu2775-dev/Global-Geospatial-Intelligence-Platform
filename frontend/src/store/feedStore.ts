/**
 * "变化增量"引擎（Sweep Delta）：把 ACLED/ReliefWeb/WHO 三个持续轮询的信源
 * 每一轮抓取结果跟上一轮比较，只记录「新增/升级/降级/消失」四类变化，
 * 供侧栏「动态」面板按时间倒序呈现——而不是像图层本身那样每轮整包刷新
 * （信噪比低，参见 docs/roadmap.md 的"变化增量引擎"条目）。
 *
 * 比对逻辑本身在 utils/sweepDelta.ts（纯函数，无状态）；这里只负责：
 * ① 按信源保存"上一轮的 id→item"快照；② 首轮只建立基线、不产生事件
 * （否则页面首次打开就会把几百条历史事件当成"新增"炸出来）；③ 事件日志
 * 按最新在前排列，超过上限裁掉最旧的。
 */

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { diffSweep, type SweepChangeKind, type SweepItem } from "../utils/sweepDelta";

export type FeedSourceKey = "conflict-events" | "osint-humanitarian" | "osint-outbreaks";

export interface FeedEvent {
  id: string;
  source: FeedSourceKey;
  kind: SweepChangeKind;
  label: string;
  lat?: number | null;
  lon?: number | null;
  url?: string | null;
  /** 发现变化的本机时刻（非信源自带时间戳） */
  at: number;
}

const MAX_LOG = 200;

interface SourceSnapshot {
  byId: Record<string, SweepItem>;
}

interface FeedState {
  bySource: Partial<Record<FeedSourceKey, SourceSnapshot>>;
  events: FeedEvent[];
  recordSnapshot: (source: FeedSourceKey, items: SweepItem[]) => void;
  clearEvents: () => void;
}

export const useFeedStore = create<FeedState>()(persist((set, get) => ({
  bySource: {},
  events: [],

  recordSnapshot: (source, items) => {
    const state = get();
    const prevEntry = state.bySource[source];
    const isFirstRound = prevEntry === undefined;
    const { changes, nextById } = diffSweep(prevEntry?.byId ?? {}, items);

    const bySource = { ...state.bySource, [source]: { byId: nextById } };

    if (isFirstRound || changes.length === 0) {
      set({ bySource });
      return;
    }

    const now = Date.now();
    const newEvents: FeedEvent[] = changes.map((c) => ({
      id: `${source}:${c.item.id}:${c.kind}:${now}:${Math.random().toString(36).slice(2, 7)}`,
      source,
      kind: c.kind,
      label: c.item.label,
      lat: c.item.lat, lon: c.item.lon, url: c.item.url,
      at: now,
    }));

    set({
      bySource,
      events: [...newEvents, ...state.events].slice(0, MAX_LOG),
    });
  },

  clearEvents: () => set({ events: [] }),
}), {
  name: "ggip-feed-sweep",
  version: 1,
}));
