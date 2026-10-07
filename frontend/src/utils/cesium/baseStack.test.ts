import { describe, it, expect } from "vitest";
import { staleBaseLayers } from "./baseStack";

describe("staleBaseLayers：切换底图时要移除哪些旧图层", () => {
  const viewerA = { id: "A" }, viewerB = { id: "B" };

  it("首次进入：移除 Viewer 创建时自带的第 0 层", () => {
    expect(staleBaseLayers(null, viewerA, ["initial"])).toEqual(["initial"]);
  });

  it("同一个 viewer 内切换底图：移除上一整套（主底图 + 叠加层）", () => {
    expect(staleBaseLayers({ owner: viewerA, layers: ["main", "esri"] }, viewerA, ["whatever"])).toEqual(["main", "esri"]);
  });

  it("viewer 被重建后（开发模式 StrictMode）：上一套属于已销毁的旧 viewer，必须仍然移除新 viewer 自带的初始层，否则它会盖在叠加层之上", () => {
    // 回归：此前只按引用里的旧栈移除，新 viewer 的初始 S2 层留在栈顶，把近景 Esri 叠加层整个盖住（近景变成被放大的 10 m 像素）
    expect(staleBaseLayers({ owner: viewerA, layers: ["oldMain", "oldEsri"] }, viewerB, ["initialOfB"])).toEqual(["initialOfB"]);
  });

  it("没有任何旧图层时返回空", () => {
    expect(staleBaseLayers(null, viewerA, [])).toEqual([]);
  });
});
