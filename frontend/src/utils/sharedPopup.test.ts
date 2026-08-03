/**
 * @vitest-environment jsdom
 *
 * sharedPopup 的行为断言。
 *
 * 这个模块解决的问题：MapLibre 对每个 map.on("click", 图层ID, cb) 独立触发，
 * 同一次点击若命中多个图层的要素，各自 new maplibregl.Popup() 会导致画面上
 * 同时出现多个弹窗、彼此重叠。改为共享单例后，正确性完全取决于"owner 判断"
 * 是否可靠——这类状态机 bug 在肉眼测试里极难复现（需要精确的时序），必须用测试锁定。
 *
 * maplibregl.Popup 的 remove() 是构造时绑定的实例箭头函数（非 prototype 方法），
 * 且 addTo() 内部依赖真实地图的事件总线/容器等一整套设施。这里直接 mock 掉
 * "maplibre-gl" 整个模块，只保留一个可链式调用、可计数的最小 Popup 替身——
 * 只验证本模块自己的逻辑（单例复用、owner 归属判断），不依赖 MapLibre 内部实现。
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

const addToCalls = vi.fn();
const removeCalls = vi.fn();

vi.mock("maplibre-gl", () => {
  class FakePopup {
    private open = false;
    setLngLat() { return this; }
    setHTML() { return this; }
    setOffset() { return this; }
    setMaxWidth() { return this; }
    isOpen() { return this.open; }
    addTo() { this.open = true; addToCalls(); return this; }
    remove() { this.open = false; removeCalls(); return this; }
  }
  return { default: { Popup: FakePopup } };
});

const { showSharedPopup, closeSharedPopup, isSharedPopupOwnedBy } = await import("./sharedPopup");

describe("sharedPopup", () => {
  const map = {} as any;

  beforeEach(() => {
    closeSharedPopup();       // 清空模块内单例状态
    addToCalls.mockClear();
    removeCalls.mockClear();
  });

  it("同一次点击内多个 handler 依次触发时，画面上只有一个弹窗 DOM 实例", () => {
    showSharedPopup(map, [0, 0], "<div>A</div>", "layer-a");
    showSharedPopup(map, [1, 1], "<div>B</div>", "layer-b");
    // 全程只 addTo 了一次（第二次调用复用同一个已打开的实例，只更新内容）
    expect(addToCalls).toHaveBeenCalledTimes(1);
  });

  it("后触发的 handler 内容覆盖先触发的——不会同时看到两份内容", () => {
    showSharedPopup(map, [0, 0], "<div>先到</div>", "layer-a");
    showSharedPopup(map, [1, 1], "<div>后到</div>", "layer-b");
    expect(isSharedPopupOwnedBy("layer-b")).toBe(true);
    expect(isSharedPopupOwnedBy("layer-a")).toBe(false);
  });

  it("closeSharedPopup 传入 owner 时，只关闭确实属于自己的弹窗", () => {
    showSharedPopup(map, [0, 0], "<div>B的内容</div>", "layer-b");
    // layer-a 图层关闭/卸载时调用，但当前显示的是 layer-b 打开的——不该被误关
    closeSharedPopup("layer-a");
    expect(removeCalls).not.toHaveBeenCalled();
    expect(isSharedPopupOwnedBy("layer-b")).toBe(true);
  });

  it("closeSharedPopup 传入正确 owner 时才真正关闭", () => {
    showSharedPopup(map, [0, 0], "<div>x</div>", "layer-a");
    closeSharedPopup("layer-a");
    expect(removeCalls).toHaveBeenCalledTimes(1);
    expect(isSharedPopupOwnedBy("layer-a")).toBe(false);
  });

  it("不传 owner 时无条件关闭（用于地图卸载等确定性场景）", () => {
    showSharedPopup(map, [0, 0], "<div>x</div>", "layer-a");
    closeSharedPopup();
    expect(removeCalls).toHaveBeenCalledTimes(1);
    expect(isSharedPopupOwnedBy("layer-a")).toBe(false);
  });

  it("异步更新场景：数据到达前用户已点开别的要素，旧数据不应覆盖新弹窗", () => {
    // 模拟 TideLayer 的模式：先占位，异步取回数据后检查归属再决定是否更新
    showSharedPopup(map, [0, 0], "<div>潮汐站 · 加载中…</div>", "tide");
    expect(isSharedPopupOwnedBy("tide")).toBe(true);

    // 用户在数据返回前点开了另一个要素
    showSharedPopup(map, [2, 2], "<div>电厂详情</div>", "power-grid");

    // 潮汐数据这时才异步返回；调用方必须先检查归属
    expect(isSharedPopupOwnedBy("tide")).toBe(false);   // 不该再用潮汐数据覆盖电厂弹窗
  });

  it("已关闭后再次 show 会重新 addTo（弹窗被用户手动关闭按钮关掉后，下次点击仍能正常打开）", () => {
    showSharedPopup(map, [0, 0], "<div>A</div>", "layer-a");
    closeSharedPopup("layer-a");
    showSharedPopup(map, [1, 1], "<div>B</div>", "layer-b");
    expect(addToCalls).toHaveBeenCalledTimes(2);
  });
});
