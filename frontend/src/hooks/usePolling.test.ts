/**
 * @vitest-environment jsdom
 *
 * usePolling 的行为断言。
 *
 * 这个 hook 的价值全在"什么时候**不**发请求"上，而漏发/多发在肉眼观察下都不明显
 * （只体现为月底的 API 配额），因此必须由测试固化。
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook } from "@testing-library/react";
import { usePolling } from "./usePolling";

/** 伪造 document.visibilityState 并触发 visibilitychange */
function setVisibility(state: "visible" | "hidden") {
  Object.defineProperty(document, "visibilityState", {
    value: state, configurable: true,
  });
  document.dispatchEvent(new Event("visibilitychange"));
}

describe("usePolling", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("默认挂载即执行一次，随后按周期执行", () => {
    const fn = vi.fn();
    renderHook(() => usePolling(fn, 1000));
    expect(fn).toHaveBeenCalledTimes(1);          // immediate
    vi.advanceTimersByTime(3000);
    expect(fn).toHaveBeenCalledTimes(4);
  });

  it("immediate:false 时挂载不执行", () => {
    const fn = vi.fn();
    renderHook(() => usePolling(fn, 1000, { immediate: false }));
    expect(fn).toHaveBeenCalledTimes(0);
    vi.advanceTimersByTime(1000);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("enabled:false 时完全不执行", () => {
    const fn = vi.fn();
    renderHook(() => usePolling(fn, 1000, { enabled: false }));
    vi.advanceTimersByTime(10000);
    expect(fn).toHaveBeenCalledTimes(0);
  });

  it("页面隐藏后停止发请求 —— 这是本 hook 的核心目的", () => {
    const fn = vi.fn();
    renderHook(() => usePolling(fn, 1000));
    expect(fn).toHaveBeenCalledTimes(1);

    setVisibility("hidden");
    vi.advanceTimersByTime(60_000);               // 隐藏一分钟
    expect(fn).toHaveBeenCalledTimes(1);          // 一次都没再发
  });

  it("重新可见且已过期 → 立即补一次并恢复周期", () => {
    const fn = vi.fn();
    renderHook(() => usePolling(fn, 1000));
    fn.mockClear();

    setVisibility("hidden");
    vi.advanceTimersByTime(5000);
    expect(fn).toHaveBeenCalledTimes(0);

    setVisibility("visible");
    expect(fn).toHaveBeenCalledTimes(1);          // 立即补，不必等下一个周期
    vi.advanceTimersByTime(1000);
    expect(fn).toHaveBeenCalledTimes(2);          // 周期已恢复
  });

  it("重新可见但未过期 → 不重复请求", () => {
    const fn = vi.fn();
    renderHook(() => usePolling(fn, 10_000));
    fn.mockClear();

    setVisibility("hidden");
    vi.advanceTimersByTime(500);                  // 远未到一个周期
    setVisibility("visible");
    expect(fn).toHaveBeenCalledTimes(0);          // 不应因来回切标签页而额外打请求
  });

  it("挂载时若页面已隐藏，不启动计时器", () => {
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    const fn = vi.fn();
    renderHook(() => usePolling(fn, 1000, { immediate: false }));
    vi.advanceTimersByTime(10_000);
    expect(fn).toHaveBeenCalledTimes(0);
  });

  it("卸载后不再执行，且移除 visibilitychange 监听", () => {
    const fn = vi.fn();
    const { unmount } = renderHook(() => usePolling(fn, 1000));
    fn.mockClear();
    unmount();
    vi.advanceTimersByTime(10_000);
    setVisibility("hidden");
    setVisibility("visible");
    expect(fn).toHaveBeenCalledTimes(0);
  });

  it("回调标识变化不会重建计时器（避免周期被无限推迟）", () => {
    let calls = 0;
    const { rerender } = renderHook(
      // 每次渲染都传入新的函数字面量，模拟未 useCallback 包裹的调用方
      () => usePolling(() => { calls++; }, 1000, { immediate: false }),
    );
    vi.advanceTimersByTime(900);
    rerender();
    rerender();
    vi.advanceTimersByTime(100);
    expect(calls).toBe(1);   // 若每次 rerender 都重建计时器，这里会是 0
  });
});
