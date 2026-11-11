/** @vitest-environment jsdom */
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import SolarCatalog from "./SolarCatalog";
import type { SolarCatalogProps } from "./SolarCatalog";
import type { Approach, Body, CatalogCategory } from "./solarTypes";

afterEach(() => cleanup());

const bodies: Body[] = [
  { id: 399, name: "地球", position_au: [1, 0, 0], center: "body" },
  { id: 499, name: "火星", position_au: [0, 1.5, 0], center: "barycenter" },
];
const craft: Body[] = [{ id: -31, name: "旅行者 1 号", position_au: [0, 0, 150], center: "spacecraft" }];
const events: Approach[] = [
  { des: "2026 VT3", fullname: "       (2026 VT3)", cd: "2026-Nov-10 10:04", dist: "0.0111", dist_min: "0.0109", dist_max: "0.0113" },
];
const catalog: CatalogCategory[] = [
  { key: "planets", label: "行星与月球", count: 3, items: [
    { id: 399, name: "地球", type: "planet" },
    { id: "io", name: "木卫一 Io", en: "Io", type: "moon", parent: "木星", radius_km: 1821.6 },
    { id: "europa", name: "木卫二 Europa", en: "Europa", type: "moon", parent: "木星", radius_km: 1560.8 },
  ] },
  { key: "small", label: "矮行星与小行星", count: 2, items: [
    { id: "pluto", name: "冥王星 Pluto", en: "Pluto", type: "dwarf", radius_km: 1188.3 },
    { id: "bennu", name: "贝努 101955 Bennu", en: "Bennu", type: "asteroid", radius_km: 0.245 },
  ] },
  { key: "comets", label: "彗星", count: 1, items: [
    { id: "halley", name: "哈雷彗星 1P/Halley", en: "Halley", type: "comet", period_years: 76 },
  ] },
  { key: "spacecraft", label: "航天器", count: 2, items: [
    { id: -31, name: "旅行者 1 号", en: "Voyager 1", type: "spacecraft", horizons_id: -31 },
    { id: "juno", name: "朱诺号", en: "Juno", type: "spacecraft", status: "木星轨道" },
  ] },
];

function makeProps(overrides: Partial<SolarCatalogProps> = {}): SolarCatalogProps {
  return {
    open: true, onClose: vi.fn(), query: "", onQuery: vi.fn(),
    bodies, craft, catalog, events: null, eventKind: null, eventBusy: false, eventError: "", mode: "space",
    onFocus: vi.fn(), onSelectEntry: vi.fn(), onLocate: vi.fn(), onLoadEvents: vi.fn(), onStory: vi.fn(), onMode: vi.fn(),
    ...overrides,
  };
}

describe("目标目录浮层", () => {
  it("关闭时不渲染；打开时呈现五列目录、实时目标与目录条目", () => {
    const props = makeProps({ open: false });
    const { rerender } = render(<SolarCatalog {...props} />);
    expect(screen.queryByRole("dialog")).toBeNull();
    rerender(<SolarCatalog {...props} open />);
    for (const title of ["导览故事", "行星与月球", "矮行星与小行星", "彗星", "航天器与表面"]) {
      expect(screen.getByRole("heading", { name: title })).toBeTruthy();
    }
    expect(screen.getByText("地球")).toBeTruthy();
    expect(screen.getAllByText("旅行者 1 号").length).toBeGreaterThan(0);
    // 目录卫星与目录航天器（无实时轨道）出现在对应列
    expect(screen.getByText("木卫一 Io")).toBeTruthy();
    expect(screen.getByText("朱诺号")).toBeTruthy();
    // 实时轨道里的旅行者 1 号不重复出现目录条目：页面上只有航天器列一条 + 顶部「旅行者的伟大旅程」读数一条
    expect(screen.getAllByText("旅行者 1 号").length).toBe(2);
    expect(screen.getByRole("heading", { name: "旅行者的伟大旅程" })).toBeTruthy();
  });

  it("搜索过滤目标，点击行星触发聚焦并关闭目录", () => {
    const onFocus = vi.fn(), onClose = vi.fn();
    const props = makeProps({ onFocus, onClose });
    function Wrapper() {
      const [query, setQuery] = useState("");
      return <SolarCatalog {...props} query={query} onQuery={setQuery} />;
    }
    render(<Wrapper />);
    fireEvent.change(screen.getByLabelText("搜索目标"), { target: { value: "火星" } });
    expect(screen.queryByText("地球")).toBeNull();
    expect(screen.getByText("火星")).toBeTruthy();
    fireEvent.click(screen.getByText("火星"));
    expect(onFocus).toHaveBeenCalledWith(bodies[1]);
    expect(onClose).toHaveBeenCalled();
  });

  it("支持英文名搜索目录条目", () => {
    const props = makeProps();
    function Wrapper() {
      const [query, setQuery] = useState("");
      return <SolarCatalog {...props} query={query} onQuery={setQuery} />;
    }
    render(<Wrapper />);
    fireEvent.change(screen.getByLabelText("搜索目标"), { target: { value: "europa" } });
    expect(screen.getByText("木卫二 Europa")).toBeTruthy();
    expect(screen.queryByText("木卫一 Io")).toBeNull();
  });

  it("点击目录条目打开详情卡而不聚焦；点击实时目标仍聚焦", () => {
    const props = makeProps();
    render(<SolarCatalog {...props} />);
    fireEvent.click(screen.getByText("冥王星 Pluto"));
    expect(props.onSelectEntry).toHaveBeenCalledWith(catalog[1].items[0]);
    expect(props.onFocus).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("木卫一 Io"));
    expect(props.onSelectEntry).toHaveBeenCalledWith(catalog[0].items[1]);
  });

  it("导览卡片只跳转时间；接近事件按钮按类型查询", () => {
    const props = makeProps();
    render(<SolarCatalog {...props} />);
    fireEvent.click(screen.getByText("新视野号飞掠冥王星"));
    expect(props.onStory).toHaveBeenCalledWith(expect.objectContaining({ title: "新视野号飞掠冥王星", date: "2015-07-14T11:49", target: -98, rate: 3600 }));
    expect(props.onClose).toHaveBeenCalled();
    fireEvent.click(screen.getByText("查询近期接近"));
    expect(props.onLoadEvents).toHaveBeenCalledWith("all");
    fireEvent.click(screen.getByText("查询彗星接近"));
    expect(props.onLoadEvents).toHaveBeenCalledWith("comet");
  });

  it("彗星事件列只在对应筛选下显示事件，空结果不报错", () => {
    render(<SolarCatalog {...makeProps({ eventKind: "comet", events: [] })} />);
    expect(screen.getAllByText("该范围内暂无返回记录").length).toBe(1);
    expect(screen.queryByText("2026 VT3")).toBeNull();
  });

  it("有彗星事件时点击可定位目标", () => {
    const props = makeProps({ eventKind: "comet", events });
    render(<SolarCatalog {...props} />);
    fireEvent.click(screen.getByText("2026 VT3"));
    expect(props.onLocate).toHaveBeenCalledWith(events[0]);
  });

  it("目录缺失时列退化为空态而不报错", () => {
    render(<SolarCatalog {...makeProps({ catalog: null })} />);
    expect(screen.getAllByText("目录尚未载入").length).toBeGreaterThan(0);
    expect(screen.queryByText("木卫一 Io")).toBeNull();
  });
});
