/** @vitest-environment jsdom */

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MarsDustLegend, MarsDustPanel, MarsDustToggleRow } from "./SolarMarsDustPanel";
import { DEFAULT_DUST, type MarsDust } from "./useMarsDust";
import { marsDate } from "./solarMarsTime";

const date = marsDate(Date.UTC(2018, 6, 1));
const dust: MarsDust = {
  meta: null, map: null, status: "ready", error: null, loadingKey: null,
  pick: { kind: "obs", my: 34, scenario: null, soy: 411, ls: date.ls, date },
};

afterEach(cleanup);

describe("火星沙尘界面：三个独立组件", () => {
  it("图层面板里只有一行开关，不带任何统计", () => {
    const onChange = vi.fn();
    const { container } = render(<MarsDustToggleRow enabled={false} onChange={onChange} />);
    fireEvent.click(screen.getByLabelText("沙尘专题"));
    expect(onChange).toHaveBeenCalledWith(true);
    expect(container.querySelectorAll("input").length).toBe(1);
    expect(container.textContent).not.toMatch(/Ls|MY34|色标/);
  });

  it("地图左下角的色标图例单独成组件，含当前火星年与 Ls", () => {
    render(<MarsDustLegend dust={dust} />);
    const legend = screen.getByLabelText("沙尘色标");
    expect(legend.className).toContain("solar-dust-map-legend");
    expect(legend.textContent).toContain("MY34");
    expect(legend.textContent).toContain("6+");
  });

  it("专题面板：数据来源可切换、可关闭，色标不在面板里", () => {
    const onChange = vi.fn(), onClose = vi.fn();
    const { container } = render(<MarsDustPanel state={DEFAULT_DUST} onChange={onChange} dust={dust} cursor={null} onOpenChart={() => {}} onClose={onClose} />);
    fireEvent.click(screen.getByRole("radio", { name: "暖情景" }));
    expect(onChange).toHaveBeenCalledWith({ ...DEFAULT_DUST, source: "warm" });
    fireEvent.click(screen.getByLabelText("关闭沙尘专题"));
    expect(onClose).toHaveBeenCalled();
    expect(container.querySelector(".solar-dust-legend-bar")).toBeNull();
    expect(container.textContent).toContain("MY34 · Ls");
    expect(container.textContent).toContain("观测重建");
  });

  it("没选地点时「打开」按钮不可用；选了地点后打开曲线", () => {
    const onOpen = vi.fn();
    const withMeta = { ...dust, meta: { my_range: [24, 36], sols: 669, vis_factor: 2.6, cached: [], ls: [], source: { name: "x", url: "u", license: "l", citation: [] }, coverage_note: "", notes: [], updated: "" } as unknown as MarsDust["meta"] };
    render(<MarsDustPanel state={DEFAULT_DUST} onChange={() => {}} dust={withMeta} cursor={[137.4, -4.5]} onOpenChart={onOpen} onClose={() => {}} />);
    const open = screen.getByRole("button", { name: "打开" });
    expect((open as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("沙尘季节曲线的地点"), { target: { value: "cursor" } });
    expect((open as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(open);
    expect(onOpen).toHaveBeenCalledWith({ lon: 137.4, lat: -4.5, label: "光标位置" });
  });
});
