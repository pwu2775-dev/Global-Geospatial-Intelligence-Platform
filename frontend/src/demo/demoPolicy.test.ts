/** 应用演示图层策略：从 activeLayerIds 里清掉隐藏图层（非演示构建下为空操作）。 */
import { describe, expect, it, vi } from "vitest";

describe("applyDemoLayerPolicy", () => {
  it("非演示构建（isDemo=false）下不改任何状态", async () => {
    const { applyDemoLayerPolicy, isDemo } = await import("./index");
    expect(isDemo).toBe(false);
    const setActiveLayers = vi.fn();
    const state = { activeLayerIds: new Set(["mil-bases", "aircraft"]) };
    applyDemoLayerPolicy({ getState: () => ({ ...state, setActiveLayers }), setActiveLayers } as any);
    expect(setActiveLayers).not.toHaveBeenCalled();
  });

  it("演示构建下移除隐藏图层、保留其余并保持顺序；没有隐藏项时不写 store", async () => {
    vi.doMock("./flags", () => ({ DEMO_ENABLED: true, DEMO_RECORD: false, demoState: { current: null } }));
    vi.resetModules();
    const { applyDemoLayerPolicy } = await import("./index");
    const setActiveLayers = vi.fn();
    const state = { activeLayerIds: new Set(["terrain-hillshade", "mil-bases", "aircraft", "conflict-events"]) };
    applyDemoLayerPolicy({ getState: () => ({ ...state, setActiveLayers }), setActiveLayers } as any);
    expect(setActiveLayers).toHaveBeenCalledWith(["terrain-hillshade", "aircraft"]);

    const noop = vi.fn();
    const clean = { activeLayerIds: new Set(["terrain-hillshade", "aircraft"]) };
    applyDemoLayerPolicy({ getState: () => ({ ...clean, setActiveLayers: noop }), setActiveLayers: noop } as any);
    expect(noop).not.toHaveBeenCalled();
    vi.doUnmock("./flags");
  });
});
