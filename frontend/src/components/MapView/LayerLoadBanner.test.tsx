/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import LayerLoadBanner, { LAYER_WARN_AUTO_CLOSE_MS, LAYER_WARN_THRESHOLD } from "./LayerLoadBanner";
import { useMapStore } from "../../store/mapStore";

const ids = (n: number) => Array.from({ length: n }, (_, i) => `layer-${i}`);
const setActive = (n: number) => act(() => { useMapStore.setState({ activeLayerIds: new Set(ids(n)) }); });

beforeEach(() => { vi.useFakeTimers(); useMapStore.setState({ availableLayers: [], activeLayerIds: new Set(ids(2)) }); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("LayerLoadBanner", () => {
  it("少于阈值不显示，达到阈值弹出并写明数量", () => {
    render(<LayerLoadBanner />);
    expect(screen.queryByRole("status")).toBeNull();
    setActive(LAYER_WARN_THRESHOLD - 1);
    expect(screen.queryByRole("status")).toBeNull();
    setActive(LAYER_WARN_THRESHOLD);
    expect(screen.getByRole("status").textContent).toContain(`已同时开启 ${LAYER_WARN_THRESHOLD} 个图层`);
    expect(screen.getByRole("status").textContent).toContain("建议按需开启图层");
  });
  it("10 秒后自动关闭，之后继续增加图层也不再重复弹出", () => {
    render(<LayerLoadBanner />);
    setActive(35);
    act(() => { vi.advanceTimersByTime(LAYER_WARN_AUTO_CLOSE_MS - 1); });
    expect(screen.queryByRole("status")).not.toBeNull();
    act(() => { vi.advanceTimersByTime(2); });
    expect(screen.queryByRole("status")).toBeNull();
    setActive(40);
    expect(screen.queryByRole("status")).toBeNull();
  });
  it("回落到阈值以下后再次超过会重新提示", () => {
    render(<LayerLoadBanner />);
    setActive(35);
    act(() => { vi.advanceTimersByTime(LAYER_WARN_AUTO_CLOSE_MS + 1); });
    setActive(10);
    setActive(32);
    expect(screen.queryByRole("status")).not.toBeNull();
  });
  it("鼠标悬停暂停倒计时并出现 ×，点 × 立即关闭", () => {
    render(<LayerLoadBanner />);
    setActive(35);
    const banner = screen.getByRole("status");
    expect(screen.queryByRole("button", { name: "关闭提示" })).toBeNull();
    fireEvent.mouseEnter(banner);
    act(() => { vi.advanceTimersByTime(LAYER_WARN_AUTO_CLOSE_MS * 3); });
    expect(screen.queryByRole("status")).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "关闭提示" }));
    expect(screen.queryByRole("status")).toBeNull();
  });
  it("移开鼠标后重新计时 10 秒", () => {
    render(<LayerLoadBanner />);
    setActive(35);
    fireEvent.mouseEnter(screen.getByRole("status"));
    fireEvent.mouseLeave(screen.getByRole("status"));
    act(() => { vi.advanceTimersByTime(LAYER_WARN_AUTO_CLOSE_MS + 1); });
    expect(screen.queryByRole("status")).toBeNull();
  });
});
