import { describe, expect, it, vi } from "vitest";
import { COST_WINDOW, UNATTRIBUTED, createCostCollector, installPainterProbe, isCostProbeActive, reportAppCost } from "./layerCost";

const owners: Record<string, string> = { "a-fill": "layer-a", "a-line": "layer-a", "b-circle": "layer-b" };
const ownerOf = (id: string) => owners[id] ?? null;

describe("逐图层绘制耗时采集", () => {
  it("同一图层的多个样式图层、多次通道在一帧内累加，再按帧求均值", () => {
    const c = createCostCollector(ownerOf);
    for (let f = 0; f < 4; f++) { c.record("a-fill", 1); c.record("a-line", 0.5); c.record("a-fill", 0.5); c.record("b-circle", 2); c.endFrame(6); }
    const s = c.snapshot();
    expect(s.frames).toBe(4);
    expect(s.rows.get("layer-a")!.meanMs).toBeCloseTo(2);
    expect(s.rows.get("layer-b")!.meanMs).toBeCloseTo(2);
    expect(s.frameMeanMs).toBeCloseTo(6);
  });

  it("未归因 = 整帧 − 已归因（含底图、地形等非图层开销）", () => {
    const c = createCostCollector(ownerOf);
    c.record("a-fill", 1); c.record("water", 0.5); c.endFrame(5);
    const s = c.snapshot();
    expect(s.rows.get("layer-a")!.meanMs).toBeCloseTo(1);
    expect(s.rows.get(UNATTRIBUTED)!.meanMs).toBeCloseTo(4);
  });

  it("只保留最近窗口内的帧，P95 反映尖峰", () => {
    const c = createCostCollector(ownerOf);
    for (let i = 0; i < COST_WINDOW + 30; i++) { c.record("b-circle", i === 70 ? 50 : 1); c.endFrame(2); }
    const r = c.snapshot().rows.get("layer-b")!;
    expect(r.samples).toBe(COST_WINDOW);
    expect(r.p95Ms).toBeLessThan(50);
    expect(r.meanMs).toBeGreaterThan(1);
  });

  it("画布类图层（粒子）通过 reportAppCost 上报；无采集器时是空操作", () => {
    reportAppCost("weather-wind", 3);   // 没有活动采集器：不抛错、不记录
    const c = createCostCollector(ownerOf);
    const map: any = { painter: { renderLayer: vi.fn(), render: vi.fn() } };
    const off = installPainterProbe(map, c)!;
    expect(isCostProbeActive()).toBe(true);
    reportAppCost("weather-wind", 3); reportAppCost("weather-wind", 5);
    expect(c.snapshot().rows.get("weather-wind")!.meanMs).toBeCloseTo(4);
    off();
    expect(isCostProbeActive()).toBe(false);
  });

  it("painter 探针：给 renderLayer/render 计时、保持 this 与返回值，关闭后还原", () => {
    const proto = { calls: 0, renderLayer(this: any, _p: unknown, _t: unknown, layer: { id: string }) { this.calls++; return layer.id; }, render(this: any) { this.renderLayer(this, null, { id: "a-fill" }); return "ok"; } };
    const painter = Object.create(proto);
    const c = createCostCollector(ownerOf);
    const off = installPainterProbe({ painter } as any, c)!;
    expect(painter.render()).toBe("ok");
    expect(painter.calls).toBe(1);
    const s = c.snapshot();
    expect(s.frames).toBe(1);
    expect(s.rows.has("layer-a")).toBe(true);
    off();
    expect(Object.prototype.hasOwnProperty.call(painter, "renderLayer")).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(painter, "render")).toBe(false);
    expect(painter.render()).toBe("ok");
    expect(c.snapshot().frames).toBe(1);   // 还原后不再计时
  });

  it("拿不到 painter（MapLibre 内部变更）时返回 null 而不是抛错", () => {
    expect(installPainterProbe({} as any, createCostCollector(ownerOf))).toBeNull();
  });
});
