import { beforeEach, describe, expect, it } from "vitest";
import { markThermalClickConsumed, resetThermalClickGuard, thermalClickClaimed } from "./clickGuard";
import { useUrbanThermalStore } from "../../store/urbanThermalStore";

describe("thermalClickClaimed", () => {
  beforeEach(() => { resetThermalClickGuard(); useUrbanThermalStore.getState().clear(); });
  it("空闲时不认领", () => expect(thermalClickClaimed()).toBe(false));
  it("选点/画线模式下认领", () => {
    useUrbanThermalStore.getState().setPickingCenter(true);
    expect(thermalClickClaimed()).toBe(true);
    useUrbanThermalStore.getState().setDrawingTransect(true);
    expect(thermalClickClaimed()).toBe(true);
  });
  it("图层已把模式置回 false 后，同一次点击仍被认领", () => {
    markThermalClickConsumed();
    useUrbanThermalStore.getState().setPickingCenter(false);
    expect(thermalClickClaimed()).toBe(true);
  });
  it("窗口过后恢复", () => {
    markThermalClickConsumed();
    const real = Date.now;
    Date.now = () => real() + 1000;
    try { expect(thermalClickClaimed()).toBe(false); } finally { Date.now = real; }
  });
});
