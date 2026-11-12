// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { useStoredState } from "./solarPrefs";

describe("太阳系设置持久化", () => {
  beforeEach(() => window.localStorage.clear());

  it("写入后重新挂载仍能恢复", () => {
    const first = renderHook(() => useStoredState("bloom", true));
    act(() => first.result.current[1](false));
    first.unmount();
    const second = renderHook(() => useStoredState("bloom", true));
    expect(second.result.current[0]).toBe(false);
  });

  it("对象型设置与默认值合并，新增字段不会丢", () => {
    window.localStorage.setItem("ggip-solar-layers", JSON.stringify({ orbits: false }));
    const { result } = renderHook(() => useStoredState("layers", { orbits: true, sats: true }));
    expect(result.current[0]).toEqual({ orbits: false, sats: true });
  });

  it("类型不符或 JSON 损坏时退回默认值", () => {
    window.localStorage.setItem("ggip-solar-units", JSON.stringify(3));
    expect(renderHook(() => useStoredState("units", "au")).result.current[0]).toBe("au");
    window.localStorage.setItem("ggip-solar-flood", "{broken");
    expect(renderHook(() => useStoredState("flood", false)).result.current[0]).toBe(false);
  });
});
