import { describe, expect, it } from "vitest";
import { createDisasterStore } from "./disasterSimFactory";

interface P { foo: number }
interface R { bar: string }

describe("createDisasterStore", () => {
  it("starts with no ground zero, no result, and stepValue null", () => {
    const useStore = createDisasterStore<P, R>({ foo: 1 });
    const s = useStore.getState();
    expect(s.groundZero).toBeNull();
    expect(s.result).toBeNull();
    expect(s.stepValue).toBeNull();
  });

  it("setStepValue records a time-step selection independent of params/result", () => {
    const useStore = createDisasterStore<P, R>({ foo: 1 });
    useStore.getState().setResult({ bar: "x" });
    useStore.getState().setStepValue(6);
    const s = useStore.getState();
    expect(s.stepValue).toBe(6);
    expect(s.result).toEqual({ bar: "x" }); // 设置时间步不应清空已有结果
  });

  it("reset clears stepValue along with the rest of the sim state", () => {
    const useStore = createDisasterStore<P, R>({ foo: 1 });
    useStore.getState().setStepValue(6);
    useStore.getState().reset();
    expect(useStore.getState().stepValue).toBeNull();
  });

  it("changing params clears the previous result but leaves stepValue untouched", () => {
    // stepValue 代表"进度条位置"这一显示偏好，不是推演参数的一部分；
    // 改参数会让旧结果失效（既有行为），但用户刚拖到的进度条位置没道理跟着清零
    const useStore = createDisasterStore<P, R>({ foo: 1 });
    useStore.getState().setStepValue(6);
    useStore.getState().setParams({ foo: 2 });
    expect(useStore.getState().stepValue).toBe(6);
    expect(useStore.getState().result).toBeNull();
  });
});
