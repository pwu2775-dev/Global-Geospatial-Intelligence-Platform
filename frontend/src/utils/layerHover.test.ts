import { describe, expect, it, vi } from "vitest";
import { onLayerHover } from "./layerHover";

function fakeMap(hits: () => unknown[]) {
  const handlers: Record<string, ((e?: any) => void)[]> = {};
  const state = { moving: false };
  const map = {
    on: (t: string, fn: any) => { (handlers[t] ??= []).push(fn); },
    off: (t: string, fn: any) => { handlers[t] = (handlers[t] ?? []).filter((f) => f !== fn); },
    isMoving: () => state.moving, isZooming: () => false, isRotating: () => false,
    getLayer: (id: string) => (id === "missing" ? undefined : {}),
    queryRenderedFeatures: vi.fn(() => hits()),
    unproject: (p: any) => ({ lng: p.x, lat: p.y }),
  };
  const fire = (t: string, e?: any) => (handlers[t] ?? []).forEach((f) => f(e));
  return { map: map as any, fire, state, handlers };
}
const raf = () => {
  const q: (() => void)[] = [];
  return { r: { request: (fn: () => void) => q.push(fn), cancel: () => {} }, flush: () => { while (q.length) q.shift()!(); } };
};
const mv = (x: number, buttons = 0) => ({ point: { x, y: 0 }, originalEvent: { buttons } });

describe("onLayerHover：替代图层委托悬停事件", () => {
  it("同一帧内多次 mousemove 只查询一次，并按命中触发 enter/move/leave", () => {
    let hit: unknown[] = [{ id: 1 }];
    const { map, fire } = fakeMap(() => hit);
    const { r, flush } = raf();
    const enter = vi.fn(), leave = vi.fn(), move = vi.fn();
    onLayerHover(map, ["a", "missing"], { enter, leave, move }, r);
    fire("mousemove", mv(1)); fire("mousemove", mv(2)); fire("mousemove", mv(3));
    flush();
    expect(map.queryRenderedFeatures).toHaveBeenCalledTimes(1);
    expect(map.queryRenderedFeatures).toHaveBeenCalledWith({ x: 3, y: 0 }, { layers: ["a"] });
    expect(enter).toHaveBeenCalledTimes(1);
    expect(move.mock.calls[0][0].lngLat).toEqual({ lng: 3, lat: 0 });
    hit = [];
    fire("mousemove", mv(4)); flush();
    expect(leave).toHaveBeenCalledTimes(1);
  });

  it("拖拽中（按着鼠标键或相机在动）完全不查询——这是三维地形下逐帧 readPixels 停顿的来源", () => {
    const { map, fire, state } = fakeMap(() => [{}]);
    const { r, flush } = raf();
    onLayerHover(map, ["a"], {}, r);
    fire("mousemove", mv(1, 4)); flush();          // 中键按下
    state.moving = true; fire("mousemove", mv(2)); flush();
    expect(map.queryRenderedFeatures).not.toHaveBeenCalled();
  });

  it("移出画布触发 leave；解绑后不再响应", () => {
    const { map, fire, handlers } = fakeMap(() => [{}]);
    const { r, flush } = raf();
    const leave = vi.fn();
    const off = onLayerHover(map, () => ["a"], { leave }, r);
    fire("mousemove", mv(1)); flush();
    fire("mouseout"); expect(leave).toHaveBeenCalledTimes(1);
    off();
    expect(handlers.mousemove.length).toBe(0);
  });
});
