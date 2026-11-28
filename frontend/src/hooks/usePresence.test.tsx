/** @vitest-environment jsdom */
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { usePresence } from "./usePresence";

const animEnd = (self: boolean) => {
  const el = {};
  return { target: self ? el : {}, currentTarget: el } as unknown as React.AnimationEvent<HTMLElement>;
};

describe("usePresence：关闭时先播退场动画再卸载", () => {
  it("打开即挂载；关闭后保持挂载并标记 closing，自身动画结束才卸载", () => {
    const { result, rerender } = renderHook(({ open }) => usePresence(open), { initialProps: { open: true } });
    expect(result.current.mounted).toBe(true);
    expect(result.current.closing).toBe(false);

    rerender({ open: false });
    expect(result.current.mounted).toBe(true);
    expect(result.current.closing).toBe(true);

    // 子元素冒泡上来的动画结束事件不算
    act(() => result.current.onAnimationEnd(animEnd(false)));
    expect(result.current.mounted).toBe(true);

    act(() => result.current.onAnimationEnd(animEnd(true)));
    expect(result.current.mounted).toBe(false);
  });

  it("初始关闭不挂载；退场途中重新打开则取消卸载", () => {
    const { result, rerender } = renderHook(({ open }) => usePresence(open), { initialProps: { open: false } });
    expect(result.current.mounted).toBe(false);

    rerender({ open: true });
    expect(result.current.mounted).toBe(true);
    rerender({ open: false });
    rerender({ open: true });
    expect(result.current.closing).toBe(false);
    act(() => result.current.onAnimationEnd(animEnd(true)));
    expect(result.current.mounted).toBe(true);
  });
});
