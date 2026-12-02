import { describe, expect, it } from "vitest";
import { collectTourSteps, FIRST_RUN_TOUR_STEPS, maxStepSince } from "./firstRunTourSteps";

describe("首次启动指引步骤", () => {
  it("从未看过时播放全部步骤，且首尾是居中卡片", () => {
    const all = collectTourSteps(0);
    expect(all).toEqual(FIRST_RUN_TOUR_STEPS);
    expect(all[0].id).toBe("welcome");
    expect(all[all.length - 1].id).toBe("done");
  });

  it("已看过当前版本时不播放", () => {
    expect(collectTourSteps(1)).toEqual([]);
  });

  it("每个步骤 id 唯一、selector 非空字符串或 null、since 为正数", () => {
    const ids = new Set<string>();
    for (const s of FIRST_RUN_TOUR_STEPS) {
      expect(ids.has(s.id)).toBe(false);
      ids.add(s.id);
      if (s.selector !== null) expect(s.selector.length).toBeGreaterThan(0);
      expect(s.since).toBeGreaterThan(0);
    }
  });

  it("maxStepSince 返回最大版本", () => {
    expect(maxStepSince(FIRST_RUN_TOUR_STEPS)).toBe(1);
    expect(maxStepSince([])).toBe(0);
  });
});
