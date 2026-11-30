/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const get = vi.hoisted(() => vi.fn());
vi.mock("../../api/client", () => ({ default: { get } }));
const playCue = vi.hoisted(() => vi.fn(() => true));
vi.mock("../../utils/sound", async (orig) => ({ ...(await orig<typeof import("../../utils/sound")>()), playCue }));

import AlertBell, { ALERT_POLL_MS } from "./AlertBell";
import { useNoticeStore } from "../../store/noticeStore";
import { useUIStore } from "../../store/uiStore";
import { ALERT_KIND_COLOR } from "../../utils/alertKinds";

const now = Math.floor(Date.now() / 1000);
const item = (id: string, kind: string, level = "high", extra = {}) =>
  ({ id, title: `T-${id}`, source: "gdacs", source_name: "GDACS", kind, level, priority: level === "critical" ? 90 : 60, time_ts: now - 120, lat: 10, lon: 20, reasons: ["A 级信源"], ...extra });
const resp = (items: unknown[], sources: unknown[] = []) => Promise.resolve({ data: { items, sources } });

beforeEach(() => {
  vi.useFakeTimers();
  get.mockReset(); playCue.mockClear();
  useNoticeStore.getState().clear();
  sessionStorage.clear();
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

async function flush() { await act(async () => { await Promise.resolve(); await Promise.resolve(); }); }

describe("AlertBell", () => {
  it("首次加载只建立基线：显示未读数，但不响铃、不弹横幅", async () => {
    get.mockReturnValueOnce(resp([item("a", "conflict", "critical"), item("b", "weather")]));
    render(<AlertBell />);
    await flush();
    expect(screen.getByRole("button", { name: /2 条未读/ })).toBeTruthy();
    expect(playCue).not.toHaveBeenCalled();
    expect(useNoticeStore.getState().notices).toHaveLength(0);
  });

  it("下一轮出现新的紧急警报：按类型响铃，并推一条带强调色类型的横幅", async () => {
    get.mockReturnValueOnce(resp([item("a", "weather")]))
      .mockReturnValueOnce(resp([item("n", "humanitarian", "critical"), item("a", "weather")]));
    render(<AlertBell />);
    await flush();
    await act(async () => { vi.advanceTimersByTime(ALERT_POLL_MS); });
    await flush();
    expect(playCue).toHaveBeenCalledWith("humanitarian");
    const n = useNoticeStore.getState().notices[0];
    expect(n).toMatchObject({ tone: "alert", kind: "humanitarian", title: "T-n" });
  });

  it("悬停展开列表：类型、等级、定位与权重依据；全部标为已读后角标消失", async () => {
    get.mockReturnValueOnce(resp([item("a", "conflict", "critical"), item("b", "disaster")], [{ id: "acled", name: "ACLED", status: "not_configured" }]));
    render(<AlertBell />);
    await flush();
    fireEvent.mouseEnter(document.querySelector(".ggip-alert-bell")!);
    const dialog = screen.getByRole("dialog");
    expect(dialog.textContent).toContain("冲突");
    expect(dialog.textContent).toContain("紧急");
    expect(dialog.textContent).toContain("ACLED");
    const row = dialog.querySelector('[data-kind="conflict"]') as HTMLElement;
    expect(row.style.borderLeft).toContain(hexToRgb(ALERT_KIND_COLOR.conflict));
    expect(screen.getAllByRole("button", { name: "定位" })).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "全部标为已读" }));
    expect(screen.getByRole("button", { name: "实时警报" })).toBeTruthy();
  });

  it("接口失败时提示并保留铃铛", async () => {
    get.mockReturnValueOnce(Promise.reject(new Error("x")));
    render(<AlertBell />);
    await flush();
    fireEvent.mouseEnter(document.querySelector(".ggip-alert-bell")!);
    expect(screen.getByRole("dialog").textContent).toContain("警报获取失败");
  });

  it("点「问 AI」把该条标题写进 agentPrompt", async () => {
    useUIStore.setState({ agentPrompt: null, sidebarTab: null });
    get.mockReturnValueOnce(resp([item("z", "conflict")]));
    render(<AlertBell />);
    await flush();
    fireEvent.mouseEnter(document.querySelector(".ggip-alert-bell")!);
    fireEvent.click(screen.getByRole("button", { name: "问 AI" }));
    expect(useUIStore.getState().agentPrompt).toContain("T-z");
    expect(useUIStore.getState().sidebarTab).toBe("agent");
  });
});

function hexToRgb(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`;
}
