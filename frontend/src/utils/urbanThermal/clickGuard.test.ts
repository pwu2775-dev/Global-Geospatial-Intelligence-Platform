import { beforeEach, describe, expect, it } from "vitest";
import { markThermalClickConsumed, resetThermalClickGuard, thermalCellHit, thermalClickClaimed } from "./clickGuard";
import { useUrbanThermalStore } from "../../store/urbanThermalStore";
import { makeSyntheticInputs } from "./fixtures";
import { cellIndexAt } from "./gridGeometry";
import { computeThermal } from "./model";
import { DEFAULT_SCENARIO } from "./types";

/** 灌入一份带结果的分析（bbox = [116.3, 39.85, 116.5, 39.97]，12×12 格），可选掩膜。 */
function loadFixture(mask?: Uint8Array) {
  const base = makeSyntheticInputs(12, 12);
  const inputs = mask ? { ...base, mask } : base;
  useUrbanThermalStore.setState({ inputs, result: computeThermal(inputs, DEFAULT_SCENARIO), status: "ready" });
  return inputs;
}

describe("thermalClickClaimed（模式）", () => {
  beforeEach(() => { resetThermalClickGuard(); useUrbanThermalStore.getState().clear(); });
  it("空闲时不认领", () => expect(thermalClickClaimed()).toBe(false));
  it("选点/画线模式下认领", () => {
    useUrbanThermalStore.getState().setPickingCenter(true);
    expect(thermalClickClaimed()).toBe(true);
    useUrbanThermalStore.getState().setDrawingTransect(true);
    expect(thermalClickClaimed()).toBe(true);
  });
  it("框选范围（rect/polygon）绘制期间认领，退出后不再认领", () => {
    useUrbanThermalStore.getState().setDrawingArea("rect");
    expect(thermalClickClaimed()).toBe(true);
    useUrbanThermalStore.getState().setDrawingArea("polygon");
    expect(thermalClickClaimed()).toBe(true);
    useUrbanThermalStore.getState().setDrawingArea(null);
    expect(thermalClickClaimed()).toBe(false);
  });
  it("绘制结束（模式已退出）后的同一次点击仍被认领", () => {
    useUrbanThermalStore.getState().setDrawingArea("rect");
    markThermalClickConsumed();
    useUrbanThermalStore.getState().setDrawingArea(null);
    expect(thermalClickClaimed()).toBe(true);
  });
});

describe("点击格网时让位（与事件执行顺序无关）", () => {
  beforeEach(() => { resetThermalClickGuard(); useUrbanThermalStore.getState().clear(); });
  const inside = { lng: 116.4, lat: 39.91 };
  const outside = { lng: 117.5, lat: 39.91 };

  it("没有分析结果时，点哪里都不认领", () => {
    expect(thermalClickClaimed(inside)).toBe(false);
    expect(thermalCellHit(inside.lng, inside.lat)).toBe(false);
  });
  it("有结果时，点在格网内认领（不再触发气象侧栏/位置检查器）", () => {
    loadFixture();
    expect(thermalClickClaimed(inside)).toBe(true);
  });
  it("有结果时，点在格网外不认领，其他点击处理器照常工作", () => {
    loadFixture();
    expect(thermalClickClaimed(outside)).toBe(false);
  });
  it("不传位置（悬停光标判断）时，格网存在也不认领——悬停格网不应变成十字光标", () => {
    loadFixture();
    expect(thermalClickClaimed()).toBe(false);
  });
  it("掩膜外的格不认领，掩膜内的格认领", () => {
    const mask = new Uint8Array(144).fill(1);
    // 点 (116.4, 39.91) 落在 12×12 格网中心附近；把它所在的格置 0
    const probe = loadFixture(mask);
    const idx = cellIndexAt(probe.grid, inside.lng, inside.lat)!;
    expect(thermalClickClaimed(inside)).toBe(true);
    mask[idx] = 0;
    expect(thermalClickClaimed(inside)).toBe(false);
  });
  it("退出分析（clear）后不再认领", () => {
    loadFixture();
    expect(thermalClickClaimed(inside)).toBe(true);
    useUrbanThermalStore.getState().clear();
    expect(thermalClickClaimed(inside)).toBe(false);
  });
});

describe("clear（退出分析）", () => {
  beforeEach(() => { resetThermalClickGuard(); useUrbanThermalStore.getState().clear(); });
  it("退出：清除结果、选区边框、圆形中心、绘制模式并关闭看板，但保留半径/日期/情景偏好", () => {
    loadFixture();
    const s = useUrbanThermalStore.getState();
    s.setDashboardOpen(true);
    s.setDrawnArea({ kind: "rect", bbox: [116.3, 39.85, 116.5, 39.97], ring: [[116.3, 39.85], [116.5, 39.85], [116.5, 39.97], [116.3, 39.97]] });
    s.setCenter({ lat: 39.9, lon: 116.4 });
    s.setRadiusKm(15);
    s.setScenario({ green_delta: 0.2 });
    s.setDrawingArea("polygon");
    s.clear();
    const after = useUrbanThermalStore.getState();
    expect(after.result).toBeNull();
    expect(after.inputs).toBeNull();
    expect(after.status).toBe("idle");
    expect(after.dashboardOpen).toBe(false);
    expect(after.drawingArea).toBeNull();
    expect(after.drawnArea).toBeNull();
    expect(after.center).toBeNull();
    expect(after.radiusKm).toBe(15);
    expect(after.scenario.green_delta).toBe(0.2);
  });
});
