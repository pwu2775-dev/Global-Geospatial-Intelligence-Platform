/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import PresetSwitcher from "./PresetSwitcher";
import { BasemapSummary, LayersSubTabs } from "./LayersTabViews";
import { useMapStore } from "../../store/mapStore";
import { DEFAULTS, useAppearanceStore } from "../../store/appearanceStore";

const initialMap = useMapStore.getState();
beforeEach(() => {
  useMapStore.setState({ activeLayerIds: new Set(["terrain-hillshade", "aircraft", "osint-quakes"]) });
});
afterEach(() => { cleanup(); useAppearanceStore.setState(DEFAULTS); useMapStore.setState(initialMap); });

const layers = () => useMapStore.getState().activeLayerIds;

describe("顶栏图层组合", () => {
  // .header-tools > :first-child 为了英文/日文按钮过长设了 overflow-x: auto，
  // 按 CSS 规则纵向也会被裁切；弹层若挂在这一行里面就会整块被切掉（63682aa 起所有风格都看不到）。
  it("悬停清单和点击弹层都挂到 body，不在会裁切的按钮行里", () => {
    useAppearanceStore.setState({ uiStyle: "hud" });
    const { container } = render(<PresetSwitcher />);
    const row = container.querySelector(".ggip-preset-row")!;
    const wrap = screen.getByRole("button", { name: "灾害" }).parentElement!;
    fireEvent.mouseEnter(wrap);
    const pop = document.querySelector(".ggip-preset-pop")!;
    expect(pop).toBeTruthy();
    expect(row.contains(pop)).toBe(false);
    expect(pop.textContent).toContain("1 / 6");
    fireEvent.click(screen.getByRole("button", { name: "灾害" }));
    const dlg = screen.getByRole("dialog", { name: "灾害图层组合" });
    expect(row.contains(dlg)).toBe(false);
    expect((dlg as HTMLElement).style.position).toBe("fixed");
  });

  it("经典风格保留原「叠加 / 替换」对话框", () => {
    useAppearanceStore.setState({ uiStyle: "classic" });
    render(<PresetSwitcher />);
    fireEvent.click(screen.getByRole("button", { name: "灾害" }));
    expect(screen.getByRole("dialog", { name: "选择预设应用方式" })).toBeTruthy();
    expect(screen.queryByRole("dialog", { name: "灾害图层组合" })).toBeNull();
  });

  it("新风格：按钮标出部分开启；弹层逐项显示开关状态，补齐只开缺的并可撤销", () => {
    useAppearanceStore.setState({ uiStyle: "tactical" });
    render(<PresetSwitcher />);
    const btn = screen.getByRole("button", { name: "灾害" });
    expect(btn.dataset.state).toBe("part");
    fireEvent.click(btn);
    const dlg = screen.getByRole("dialog", { name: "灾害图层组合" });
    expect(dlg.textContent).toContain("1 / 6 已开");
    fireEvent.click(screen.getByRole("button", { name: "补齐这组（再开 5 个）" }));
    expect(layers().has("aircraft")).toBe(true);
    expect(layers().has("osint-volcanoes")).toBe(true);
    expect(screen.getByRole("button", { name: "灾害" }).dataset.state).toBe("full");
    fireEvent.click(screen.getByRole("button", { name: "撤销" }));
    expect(layers().has("osint-volcanoes")).toBe(false);
    expect(layers().has("aircraft")).toBe(true);
  });

  it("新风格：只保留这组关闭其他图层；关闭这组只关组内", () => {
    useAppearanceStore.setState({ uiStyle: "hud" });
    render(<PresetSwitcher />);
    fireEvent.click(screen.getByRole("button", { name: "灾害" }));
    fireEvent.click(screen.getByRole("button", { name: "只保留这组" }));
    expect(layers().has("aircraft")).toBe(false);
    expect(layers().has("terrain-hillshade")).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "航空" }));
    fireEvent.click(screen.getByRole("button", { name: "打开这组（3 个）" }));
    fireEvent.click(screen.getByRole("button", { name: "灾害" }));
    fireEvent.click(screen.getByRole("button", { name: "关闭这组" }));
    expect(layers().has("osint-quakes")).toBe(false);
    expect(layers().has("aircraft")).toBe(true);
  });

  it("新风格：点弹层外部或 Esc 关闭弹层", () => {
    useAppearanceStore.setState({ uiStyle: "tactical" });
    render(<PresetSwitcher />);
    fireEvent.click(screen.getByRole("button", { name: "气象" }));
    expect(screen.getByRole("dialog", { name: "气象图层组合" })).toBeTruthy();
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole("dialog", { name: "气象图层组合" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "气象" }));
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "气象图层组合" })).toBeNull();
  });
});

describe("图层子视图", () => {
  it("子标签显示已开 / 全部，点击切换", () => {
    useMapStore.setState({ availableLayers: [{ id: "aircraft" }, { id: "ships" }, { id: "osint-quakes" }] as never });
    let v = "layers";
    render(<LayersSubTabs value="layers" onChange={(x) => { v = x; }} />);
    expect(screen.getByRole("tab", { name: /数据图层/ }).textContent).toContain("2 / 3");
    fireEvent.click(screen.getByRole("tab", { name: "底图与视图" }));
    expect(v).toBe("base");
  });

  it("底图摘要显示底层名称、投影与叠加层数，点击进入底图与视图", () => {
    useMapStore.setState({ activeBasemapId: "esri-satellite", basemapOverlays: ["carto-voyager-raster"], projection: "globe" });
    let opened = false;
    render(<BasemapSummary onOpen={() => { opened = true; }} />);
    const b = screen.getByRole("button");
    expect(b.textContent).toContain("Esri World Imagery");
    expect(b.textContent).toContain("三维地球 · 叠加 1 层");
    fireEvent.click(b);
    expect(opened).toBe(true);
  });
});
