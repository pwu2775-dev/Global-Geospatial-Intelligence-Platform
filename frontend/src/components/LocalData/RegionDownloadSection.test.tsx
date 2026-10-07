/** @vitest-environment jsdom */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";

vi.mock("../../api/client", () => ({
  default: { get: vi.fn(), post: vi.fn(), delete: vi.fn() },
}));
import apiClient from "../../api/client";
import RegionDownloadSection from "./RegionDownloadSection";
import { useLocalDataStore } from "../../store/localDataStore";
import { useRegionExportStore } from "../../store/regionExportStore";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const api = apiClient as unknown as { get: any; post: any; delete: any };
const createRegion = vi.fn().mockResolvedValue(undefined);

beforeEach(() => {
  api.get.mockReset(); api.post.mockReset(); api.delete.mockReset();
  createRegion.mockClear();
  // 组件通过 selector 从 store 取 createRegion，替换 state 即可注入 spy
  useLocalDataStore.setState({ createRegion });
  useRegionExportStore.setState({ bbox: null, polygon: null, drawMode: "off" });
});
afterEach(cleanup);

const searchFor = async (term: string, hits: unknown[]) => {
  api.get.mockResolvedValueOnce({ data: hits });
  render(<RegionDownloadSection />);
  fireEvent.change(screen.getByPlaceholderText(/搜索地名/), { target: { value: term } });
  fireEvent.click(screen.getByLabelText("搜索地名"));
};

describe("RegionDownloadSection", () => {
  it("地名搜索选中的 bbox 要从 Nominatim 的 [s,n,w,e] 换序成 [w,s,e,n]", async () => {
    await searchFor("深圳", [
      { display_name: "深圳市, 广东省, 中国", lat: 22.54, lon: 114.06, bbox: [22.4, 22.9, 113.7, 114.6] },
    ]);
    fireEvent.click(await screen.findByText("深圳市, 广东省, 中国"));

    await waitFor(() => expect(screen.getByText(/113\.700, 22\.400 ~ 114\.600, 22\.900/)).toBeTruthy());
    expect(screen.getByText(/跨度 0\.90°/)).toBeTruthy();

    fireEvent.click(screen.getByLabelText("按选区下载到本地"));
    await waitFor(() => expect(createRegion).toHaveBeenCalledWith({
      data_type: "roads", bbox: [113.7, 22.4, 114.6, 22.9], polygon: null, place: "深圳市",
    }));
  });

  it("搜索结果没有 bbox 时退化为该点周围的小框，而不是不可用", async () => {
    await searchFor("某点", [{ display_name: "某点", lat: 30, lon: 120, bbox: null }]);
    fireEvent.click(await screen.findByText("某点"));
    await waitFor(() => expect(screen.getByText(/119\.950, 29\.950 ~ 120\.050, 30\.050/)).toBeTruthy());
    expect(screen.getByLabelText("按选区下载到本地").hasAttribute("disabled")).toBe(false);
  });

  it("跨度超过 3° 时拦住并说明原因，绝不发请求", async () => {
    await searchFor("大区域", [{ display_name: "大区域", lat: 0, lon: 0, bbox: [-10, 10, -10, 10] }]);
    fireEvent.click(await screen.findByText("大区域"));

    await waitFor(() => expect(screen.getByRole("alert").textContent).toMatch(/超过 3° 上限/));
    const submit = screen.getByLabelText("按选区下载到本地");
    expect(submit.hasAttribute("disabled")).toBe(true);
    fireEvent.click(submit);
    expect(createRegion).not.toHaveBeenCalled();
  });

  it("没有选区时下载按钮不可用", () => {
    render(<RegionDownloadSection />);
    expect(screen.getByLabelText("按选区下载到本地").hasAttribute("disabled")).toBe(true);
    expect(screen.getByText(/尚未选择区域/)).toBeTruthy();
  });

  it("可勾选「行政区划边界（天地图）」，以 admin_tdt 类别提交", async () => {
    useRegionExportStore.setState({ bbox: { west: 113.75, south: 22.45, east: 114.15, north: 22.8 }, polygon: null });
    render(<RegionDownloadSection />);

    fireEvent.click(screen.getByLabelText("行政区划边界（天地图）"));
    fireEvent.click(screen.getByLabelText("路网"));      // 默认勾选路网，取消它只留天地图
    fireEvent.click(screen.getByLabelText("按选区下载到本地"));
    await waitFor(() => expect(createRegion).toHaveBeenCalledTimes(1));
    expect(createRegion).toHaveBeenCalledWith(expect.objectContaining({ data_type: "admin_tdt" }));
  });

  it("使用地图框选，并按勾选的类别逐类提交", async () => {
    useRegionExportStore.setState({ bbox: { west: 113, south: 23, east: 113.5, north: 23.5 }, polygon: null });
    render(<RegionDownloadSection />);
    expect(screen.getByText(/113\.000, 23\.000 ~ 113\.500, 23\.500/)).toBeTruthy();

    fireEvent.click(screen.getByLabelText("高程网格"));
    fireEvent.click(screen.getByLabelText("按选区下载到本地"));

    await waitFor(() => expect(createRegion).toHaveBeenCalledTimes(2));
    expect(createRegion).toHaveBeenNthCalledWith(1, {
      data_type: "roads", bbox: [113, 23, 113.5, 23.5], polygon: null, place: null,
    });
    expect(createRegion).toHaveBeenNthCalledWith(2, {
      data_type: "elevation", bbox: [113, 23, 113.5, 23.5], polygon: null, place: null,
    });
  });

  it("地图多边形选区会一并带上（供高程按形状裁切）", async () => {
    const polygon = [[113, 23], [113.5, 23], [113.5, 23.5]];
    useRegionExportStore.setState({ bbox: { west: 113, south: 23, east: 113.5, north: 23.5 }, polygon });
    render(<RegionDownloadSection />);
    fireEvent.click(screen.getByLabelText("按选区下载到本地"));
    await waitFor(() => expect(createRegion).toHaveBeenCalledWith({
      data_type: "roads", bbox: [113, 23, 113.5, 23.5], polygon, place: null,
    }));
    expect(screen.getByText(/多边形，高程按形状裁切/)).toBeTruthy();
  });

  it("点「在地图上框选」复用既有的区域框选模式", () => {
    render(<RegionDownloadSection />);
    fireEvent.click(screen.getByLabelText("在地图上框选区域"));
    expect(useRegionExportStore.getState().drawMode).toBe("rect");
  });

  it("至少保留一个类别：全部取消勾选时不能提交", () => {
    render(<RegionDownloadSection />);
    fireEvent.click(screen.getByLabelText("路网"));   // 默认只勾了路网
    expect(screen.getByLabelText("按选区下载到本地").hasAttribute("disabled")).toBe(true);
  });
});
