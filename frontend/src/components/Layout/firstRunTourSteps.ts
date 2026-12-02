/**
 * 首次启动指引的步骤定义。纯数据，便于单测。
 * selector 指向界面上带 data-tour / data-tab-id 的锚点；since 用于「新功能亮点」只播放新增步骤。
 */

export interface TourStep {
  id: string;
  /** 目标元素选择器；null 表示居中卡片，不高亮 */
  selector: string | null;
  /** 该步骤首次出现的指引版本 */
  since: number;
  /** 卡片优先摆放的一侧 */
  side: "right" | "bottom" | "center";
}

export const FIRST_RUN_TOUR_STEPS: TourStep[] = [
  { id: "welcome", selector: null, since: 1, side: "center" },
  { id: "workspace", selector: "[data-tour=\"workspace-cesium\"]", since: 1, side: "right" },
  { id: "sidebar", selector: ".ggip-rail", since: 1, side: "right" },
  { id: "presets", selector: ".ggip-preset-row", since: 1, side: "bottom" },
  { id: "alerts", selector: "[data-tour=\"alerts\"]", since: 1, side: "bottom" },
  { id: "news", selector: "[data-tab-id=\"news\"]", since: 1, side: "right" },
  { id: "agent", selector: "[data-tab-id=\"agent\"]", since: 1, side: "right" },
  { id: "keys", selector: "[data-tab-id=\"keys\"]", since: 1, side: "right" },
  { id: "done", selector: null, since: 1, side: "center" },
];

/** 返回应该播放的步骤：seen=0（从未看过）播放全部；否则只播放 since > seen 的步骤。 */
export function collectTourSteps(seen: number): TourStep[] {
  if (seen <= 0) return FIRST_RUN_TOUR_STEPS;
  const fresh = FIRST_RUN_TOUR_STEPS.filter((s) => s.since > seen && s.selector !== null);
  return fresh.length ? [...fresh, FIRST_RUN_TOUR_STEPS[FIRST_RUN_TOUR_STEPS.length - 1]] : [];
}

export const FIRST_RUN_TOUR_KEY = "ggip-first-run-tour";
export const FIRST_RUN_TOUR_VERSION = 1;

export function tourSeenVersion(): number {
  try {
    const v = parseInt(localStorage.getItem(FIRST_RUN_TOUR_KEY) ?? "", 10);
    return Number.isFinite(v) ? v : 0;
  } catch {
    return 0;
  }
}

export function writeTourSeen(v: number): void {
  try { localStorage.setItem(FIRST_RUN_TOUR_KEY, String(v)); } catch { /* 隐私模式：本次关闭即可 */ }
}

/** 步骤里最大的 since，看完后写入存储。 */
export function maxStepSince(steps: TourStep[]): number {
  return steps.reduce((m, s) => Math.max(m, s.since), 0);
}
