/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import LayerLoadBanner, { LAYER_WARN_AUTO_CLOSE_MS, LAYER_WARN_THRESHOLD } from "./LayerLoadBanner";
import NoticeStack, { NOTICE_EXIT_MS } from "../Notifications/NoticeStack";
import { useMapStore } from "../../store/mapStore";
import { useNoticeStore } from "../../store/noticeStore";

const ids = (n: number) => Array.from({ length: n }, (_, i) => `layer-${i}`);
const setActive = (n: number) => act(() => { useMapStore.setState({ activeLayerIds: new Set(ids(n)) }); });
const banner = () => screen.queryByText(/个图层/);
const passExit = () => act(() => { vi.advanceTimersByTime(NOTICE_EXIT_MS + 50); });
const ui = () => render(<><LayerLoadBanner /><NoticeStack /></>);

beforeEach(() => {
  vi.useFakeTimers();
  useNoticeStore.getState().clear();
  useMapStore.setState({ availableLayers: [], activeLayerIds: new Set(ids(2)) });
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("LayerLoadBanner → 右下角通知横幅", () => {
  it("少于阈值不显示，达到阈值弹出并写明数量", () => {
    ui();
    setActive(LAYER_WARN_THRESHOLD - 1);
    expect(banner()).toBeNull();
    setActive(LAYER_WARN_THRESHOLD);
    expect(banner()?.textContent).toContain(`已同时开启 ${LAYER_WARN_THRESHOLD} 个图层`);
    expect(screen.getByText(/建议按需开启图层/)).toBeTruthy();
  });
  it("10 秒后滑出关闭，之后继续增加图层也不再重复弹出", () => {
    ui();
    setActive(35);
    act(() => { vi.advanceTimersByTime(LAYER_WARN_AUTO_CLOSE_MS - 1); });
    expect(banner()).not.toBeNull();
    act(() => { vi.advanceTimersByTime(2); });
    // 先进入离场动画，再移除
    expect(document.querySelector(".ggip-notice[data-leaving]")).not.toBeNull();
    passExit();
    expect(banner()).toBeNull();
    setActive(40);
    expect(banner()).toBeNull();
  });
  it("回落到阈值以下后再次超过会重新提示", () => {
    ui();
    setActive(35);
    act(() => { vi.advanceTimersByTime(LAYER_WARN_AUTO_CLOSE_MS + 1); });
    passExit();
    setActive(10);
    setActive(32);
    expect(banner()).not.toBeNull();
  });
  it("鼠标悬停暂停倒计时并出现 ×，点 × 滑出关闭", () => {
    ui();
    setActive(35);
    const card = document.querySelector(".ggip-notice") as HTMLElement;
    expect(screen.queryByRole("button", { name: "关闭提示" })).toBeNull();
    fireEvent.mouseEnter(card);
    act(() => { vi.advanceTimersByTime(LAYER_WARN_AUTO_CLOSE_MS * 3); });
    expect(banner()).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "关闭提示" }));
    passExit();
    expect(banner()).toBeNull();
  });
  it("移开鼠标后按剩余时间继续倒计时", () => {
    ui();
    setActive(35);
    const card = document.querySelector(".ggip-notice") as HTMLElement;
    fireEvent.mouseEnter(card);
    fireEvent.mouseLeave(card);
    act(() => { vi.advanceTimersByTime(LAYER_WARN_AUTO_CLOSE_MS + 1); });
    passExit();
    expect(banner()).toBeNull();
  });
});
