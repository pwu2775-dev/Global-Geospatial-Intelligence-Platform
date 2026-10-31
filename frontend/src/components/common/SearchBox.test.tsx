/** @vitest-environment jsdom */

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  searchPlaces: vi.fn(),
  searchPlacesAll: vi.fn(),
  flyTo: vi.fn(),
  setSearchMarker: vi.fn(),
  fitBounds: vi.fn(),
  getBounds: vi.fn(),
  once: vi.fn(),
  toggleLayer: vi.fn(),
  activeLayerIds: new Set<string>(),
}));

vi.mock("../../api/map", () => ({
  searchPlaces: mocks.searchPlaces,
  searchPlacesAll: mocks.searchPlacesAll,
}));
vi.mock("../../store/mapStore", () => ({
  useMapStore: Object.assign((selector?: any) => {
    const state = { flyTo: mocks.flyTo, setSearchMarker: mocks.setSearchMarker,
      activeLayerIds: mocks.activeLayerIds, toggleLayer: mocks.toggleLayer };
    return selector ? selector(state) : state;
  }, { getState: () => ({ activeLayerIds: mocks.activeLayerIds, toggleLayer: mocks.toggleLayer }) }),
}));
vi.mock("../MapView/MapView", () => ({
  useMap: () => ({ getBounds: mocks.getBounds, fitBounds: mocks.fitBounds, once: mocks.once }),
}));

import SearchBox from "./SearchBox";

const place = (name: string, overrides: Partial<Record<string, any>> = {}) => ({
  display_name: name,
  lat: 1,
  lon: 2,
  category: "city",
  place_type: "city",
  importance: 1,
  bbox: null,
  ...overrides,
});

const searchAllResponse = (places: ReturnType<typeof place>[]) => ({
  results: places.map(p => ({
    source: "nominatim",
    display_name: p.display_name,
    latitude: p.lat,
    longitude: p.lon,
    category: p.category,
    place_type: p.place_type,
    importance: p.importance,
    bbox: p.bbox,
    country_code: null,
    hazard_tags: (p as any).is_disaster ? (p as any).hazard_tags : null,
  })),
  sources: [{ id: "nominatim", name: "OSM (Nominatim)", status: "ok" as const, count: places.length }],
  note: "测试响应",
});

const bounds = (w = -10, s = -10, e = 10, n = 10) => ({
  getWest: () => w, getSouth: () => s, getEast: () => e, getNorth: () => n,
});

describe("SearchBox request lifecycle", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    mocks.getBounds.mockReturnValue(bounds());
  });
  afterEach(() => { cleanup(); vi.useRealTimers(); });

  it("灾害标注只在地图飞行结束后自动开启图层", async () => {
    let onMoveEnd!: () => void;
    mocks.activeLayerIds.clear();
    mocks.toggleLayer.mockImplementation(() => mocks.activeLayerIds.add("osint-disaster-extents"));
    mocks.once.mockImplementation((_event, callback) => { onMoveEnd = callback; });
    mocks.searchPlacesAll.mockResolvedValue(searchAllResponse([place("Rasuwa", {
      is_disaster: true, hazard_tags: { hazard: "landslide", "damage:event": "2026 Nepal Floods" },
    })]));
    render(<SearchBox />);
    fireEvent.change(screen.getByPlaceholderText("搜索地点、坐标（31.2, 121.5）…"), { target: { value: "rasuwa" } });
    await act(async () => { await vi.advanceTimersByTimeAsync(300); });
    expect(screen.getByText("灾害标注")).toBeTruthy();
    const resultButton = screen.getAllByRole("option").find((el) => el.tagName === "BUTTON");
    expect(resultButton).toBeTruthy();
    fireEvent.click(resultButton!);
    expect(mocks.once).toHaveBeenCalledWith("moveend", expect.any(Function));
    expect(mocks.toggleLayer).not.toHaveBeenCalled();
    onMoveEnd();
    expect(mocks.toggleLayer).toHaveBeenCalledWith("osint-disaster-extents");
  });

  it("输入后等待 300ms 才搜索", async () => {
    mocks.searchPlacesAll.mockResolvedValue(searchAllResponse([place("Shanghai")]));
    render(<SearchBox />);
    fireEvent.change(screen.getByPlaceholderText("搜索地点、坐标（31.2, 121.5）…"), { target: { value: "sh" } });

    await vi.advanceTimersByTimeAsync(299);
    expect(mocks.searchPlacesAll).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(mocks.searchPlacesAll).toHaveBeenCalledTimes(1);
  });

  it("旧请求晚返回不能覆盖新查询", async () => {
    let resolveOld!: (value: any) => void;
    let resolveNew!: (value: any) => void;
    mocks.searchPlacesAll
      .mockImplementationOnce(() => new Promise((resolve) => { resolveOld = resolve; }))
      .mockImplementationOnce(() => new Promise((resolve) => { resolveNew = resolve; }));
    render(<SearchBox />);
    const input = screen.getByPlaceholderText("搜索地点、坐标（31.2, 121.5）…");

    fireEvent.change(input, { target: { value: "sh" } });
    await act(async () => { await vi.advanceTimersByTimeAsync(300); });
    fireEvent.change(input, { target: { value: "sha" } });
    await act(async () => { await vi.advanceTimersByTimeAsync(300); });

    await act(async () => { resolveNew(searchAllResponse([place("Shanghai")])); });
    expect(screen.getByText((_, el) => el?.textContent === "Shanghai")).toBeTruthy();
    await act(async () => { resolveOld(searchAllResponse([place("Old result")])); });
    expect(screen.queryByText((_, el) => el?.textContent === "Old result")).toBeNull();
  });

  it("附带当前地图视图作为排序偏向（未开启仅当前视图时不硬限定）", async () => {
    mocks.searchPlacesAll.mockResolvedValue(searchAllResponse([]));
    render(<SearchBox />);
    fireEvent.change(screen.getByPlaceholderText("搜索地点、坐标（31.2, 121.5）…"), { target: { value: "sh" } });
    await act(async () => { await vi.advanceTimersByTimeAsync(300); });

    const opts = mocks.searchPlacesAll.mock.calls[0][1];
    expect(opts.viewbox).toEqual([-10, -10, 10, 10]);
    expect(opts.bounded).toBe(false);
    expect(opts.language).toContain("zh");
  });

  it("点击「当前视图」按钮后请求带 bounded=true", async () => {
    mocks.searchPlacesAll.mockResolvedValue(searchAllResponse([]));
    render(<SearchBox />);
    fireEvent.click(screen.getByTitle("仅在当前地图视图范围内检索"));
    fireEvent.change(screen.getByPlaceholderText("搜索地点、坐标（31.2, 121.5）…"), { target: { value: "sh" } });
    await act(async () => { await vi.advanceTimersByTimeAsync(300); });

    expect(mocks.searchPlacesAll.mock.calls[0][1].bounded).toBe(true);
  });
});

describe("SearchBox 坐标直接定位", () => {
  beforeEach(() => { vi.useFakeTimers(); vi.clearAllMocks(); mocks.getBounds.mockReturnValue(bounds()); });
  afterEach(() => { cleanup(); vi.useRealTimers(); });

  it("输入坐标形状的文本立即（不等待 debounce）出现坐标选项", () => {
    mocks.searchPlacesAll.mockResolvedValue(searchAllResponse([]));
    render(<SearchBox />);
    fireEvent.change(screen.getByPlaceholderText("搜索地点、坐标（31.2, 121.5）…"), { target: { value: "31.2, 121.5" } });
    expect(screen.getByText(/识别为坐标/)).toBeTruthy();
  });

  it("选中坐标选项直接飞过去，不依赖网络结果", () => {
    mocks.searchPlacesAll.mockResolvedValue(searchAllResponse([]));
    render(<SearchBox />);
    fireEvent.change(screen.getByPlaceholderText("搜索地点、坐标（31.2, 121.5）…"), { target: { value: "31.2, 121.5" } });
    fireEvent.click(screen.getByText(/识别为坐标/));
    expect(mocks.flyTo).toHaveBeenCalledWith(31.2, 121.5, 14);
  });

  it("选中坐标选项会在地图上放置命中标记", () => {
    mocks.searchPlacesAll.mockResolvedValue(searchAllResponse([]));
    render(<SearchBox />);
    fireEvent.change(screen.getByPlaceholderText("搜索地点、坐标（31.2, 121.5）…"), { target: { value: "31.2, 121.5" } });
    fireEvent.click(screen.getByText(/识别为坐标/));
    expect(mocks.setSearchMarker).toHaveBeenCalledWith(
      expect.objectContaining({ lat: 31.2, lon: 121.5 }),
    );
  });

  it("非坐标文本不出现坐标选项", async () => {
    mocks.searchPlacesAll.mockResolvedValue(searchAllResponse([place("Shanghai")]));
    render(<SearchBox />);
    fireEvent.change(screen.getByPlaceholderText("搜索地点、坐标（31.2, 121.5）…"), { target: { value: "shanghai" } });
    expect(screen.queryByText(/识别为坐标/)).toBeNull();
    await act(async () => { await vi.advanceTimersByTimeAsync(300); });
  });

  it("清空搜索框会撤下地图上的命中标记", () => {
    mocks.searchPlacesAll.mockResolvedValue(searchAllResponse([]));
    render(<SearchBox />);
    const input = screen.getByPlaceholderText("搜索地点、坐标（31.2, 121.5）…");
    fireEvent.change(input, { target: { value: "31.2, 121.5" } });
    fireEvent.click(screen.getByText(/识别为坐标/));
    mocks.setSearchMarker.mockClear();
    fireEvent.change(input, { target: { value: "" } });
    expect(mocks.setSearchMarker).toHaveBeenCalledWith(null);
  });
});

describe("SearchBox 键盘导航", () => {
  beforeEach(() => { vi.useFakeTimers(); vi.clearAllMocks(); mocks.getBounds.mockReturnValue(bounds()); });
  afterEach(() => { cleanup(); vi.useRealTimers(); });

  it("ArrowDown 依次高亮结果，Enter 选中当前高亮项", async () => {
    mocks.searchPlacesAll.mockResolvedValue(searchAllResponse([place("Alpha", { lat: 10, lon: 20 }), place("Beta", { lat: 30, lon: 40 })]));
    render(<SearchBox />);
    const input = screen.getByPlaceholderText("搜索地点、坐标（31.2, 121.5）…");
    fireEvent.change(input, { target: { value: "al" } });
    await act(async () => { await vi.advanceTimersByTimeAsync(300); });

    // 默认高亮第一项
    expect(input.getAttribute("aria-activedescendant")).toBe("place-search-option-0");
    fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(input.getAttribute("aria-activedescendant")).toBe("place-search-option-1");
    fireEvent.keyDown(input, { key: "Enter" });
    expect(mocks.flyTo).toHaveBeenCalledWith(30, 40, 12);
  });

  it("ArrowUp 在首项时回绕到末项", async () => {
    mocks.searchPlacesAll.mockResolvedValue(searchAllResponse([place("Alpha"), place("Beta")]));
    render(<SearchBox />);
    const input = screen.getByPlaceholderText("搜索地点、坐标（31.2, 121.5）…");
    fireEvent.change(input, { target: { value: "al" } });
    await act(async () => { await vi.advanceTimersByTimeAsync(300); });

    fireEvent.keyDown(input, { key: "ArrowUp" });
    expect(input.getAttribute("aria-activedescendant")).toBe("place-search-option-1");
  });

  it("Escape 关闭结果列表", async () => {
    mocks.searchPlacesAll.mockResolvedValue(searchAllResponse([place("Alpha")]));
    render(<SearchBox />);
    const input = screen.getByPlaceholderText("搜索地点、坐标（31.2, 121.5）…");
    fireEvent.change(input, { target: { value: "al" } });
    await act(async () => { await vi.advanceTimersByTimeAsync(300); });
    expect(input.getAttribute("aria-expanded")).toBe("true");

    fireEvent.keyDown(input, { key: "Escape" });
    expect(input.getAttribute("aria-expanded")).toBe("false");
  });
});

describe("SearchBox 区域结果定位", () => {
  beforeEach(() => { vi.useFakeTimers(); vi.clearAllMocks(); mocks.getBounds.mockReturnValue(bounds()); });
  afterEach(() => { cleanup(); vi.useRealTimers(); });

  it("大范围 bbox 结果用 fitBounds 而不是固定缩放飞过去", async () => {
    mocks.searchPlacesAll.mockResolvedValue(searchAllResponse([
      place("France", { bbox: [41, 51, -5, 10] }), // 跨度远大于 0.02°
    ]));
    render(<SearchBox />);
    fireEvent.change(screen.getByPlaceholderText("搜索地点、坐标（31.2, 121.5）…"), { target: { value: "fr" } });
    await act(async () => { await vi.advanceTimersByTimeAsync(300); });
    fireEvent.click(screen.getByText((_, el) => el?.textContent === "France"));

    expect(mocks.fitBounds).toHaveBeenCalled();
    expect(mocks.flyTo).not.toHaveBeenCalled();
    expect(mocks.setSearchMarker).toHaveBeenCalledWith(
      expect.objectContaining({ lat: 1, lon: 2, label: "France" }),
    );
  });

  it("bbox 跨度很小（POI 量级）时仍用固定缩放飞过去", async () => {
    mocks.searchPlacesAll.mockResolvedValue(searchAllResponse([
      place("Small Shop", { lat: 1, lon: 2, bbox: [0.999, 1.001, 1.999, 2.001] }),
    ]));
    render(<SearchBox />);
    fireEvent.change(screen.getByPlaceholderText("搜索地点、坐标（31.2, 121.5）…"), { target: { value: "shop" } });
    await act(async () => { await vi.advanceTimersByTimeAsync(300); });
    fireEvent.click(screen.getByText((_, el) => el?.textContent === "Small Shop"));

    expect(mocks.fitBounds).not.toHaveBeenCalled();
    expect(mocks.flyTo).toHaveBeenCalledWith(1, 2, 14);
  });

  it("没有 bbox 的结果照常固定缩放飞过去", async () => {
    mocks.searchPlacesAll.mockResolvedValue(searchAllResponse([place("Plain Point", { lat: 5, lon: 6, bbox: null })]));
    render(<SearchBox />);
    fireEvent.change(screen.getByPlaceholderText("搜索地点、坐标（31.2, 121.5）…"), { target: { value: "plain" } });
    await act(async () => { await vi.advanceTimersByTimeAsync(300); });
    fireEvent.click(screen.getByText((_, el) => el?.textContent === "Plain Point"));

    expect(mocks.flyTo).toHaveBeenCalledWith(5, 6, 12);
  });
});
