// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
const get = vi.hoisted(() => vi.fn());
vi.mock("../../api/client", () => ({ default: { get } }));
import TransportSourceExtensions from "./TransportSourceExtensions";
import NavaidsView from "../Aviation/NavaidsView";
import { useMapStore } from "../../store/mapStore";
afterEach(cleanup);
beforeEach(() => get.mockReset());

it("loads only on demand, displays zero and missing separately, and clears old results after changing metric", async () => {
  get.mockResolvedValue({ data: { dataset: "avia_paoa", time: ["2025-01", "2025-02"], values: [0, null], unit_label: "人次", note: "非实时", attribution: "Eurostat" } });
  render(<TransportSourceExtensions mode="airport" />);
  expect(get).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("查询"));
  await waitFor(() => expect(screen.getByText("2025-01")).toBeTruthy());
  expect(screen.getByText("0")).toBeTruthy();
  expect(screen.getByText("—")).toBeTruthy();
  expect(get.mock.calls[0][0]).toBe("/eurostat/airport");
  expect(get.mock.calls[0][1].params.airport).toBe("DE_EDDF");
  fireEvent.change(screen.getByLabelText("Eurostat 机场月度/季度统计指标"), { target: { value: "freight" } });
  expect(screen.queryByText("2025-01")).toBeNull();
});

it("uses the port performance metric without mixing it with fleet counts", async () => {
  get.mockResolvedValue({ data: { dataset: "US.PortCalls", time: [], values: [], unit_label: "天", note: "经济体年度中位数", attribution: "UNCTAD" } });
  render(<TransportSourceExtensions mode="unctad" />);
  fireEvent.change(screen.getByLabelText("UNCTAD 商船队与在港绩效指标"), { target: { value: "median-time" } });
  fireEvent.click(screen.getByText("查询"));
  await waitFor(() => expect(get).toHaveBeenCalled());
  expect(get.mock.calls[0][1].params).toEqual({ country: "156", kind: "port", metric: "median-time" });
  await waitFor(() => expect(screen.getByText("该实体暂无对应记录。")).toBeTruthy());
});

it("navaid selection locates the point without changing the user's layers", async () => {
  const layers = new Set(["weather-wind"]);
  useMapStore.setState({ activeLayerIds: layers, searchMarker: null });
  get.mockResolvedValue({ data: { total: 1, stale: false, note: "参考数据", items: [{ id: "1", ident: "ABC", name: "Beacon", type: "VOR-DME", latitude: 22, longitude: 114, frequency_khz: 113000 }] } });
  render(<NavaidsView />);
  fireEvent.click(screen.getByText("查询"));
  await waitFor(() => expect(screen.getByText("ABC · Beacon")).toBeTruthy());
  fireEvent.click(screen.getByText("ABC · Beacon"));
  expect(useMapStore.getState().searchMarker?.lon).toBe(114);
  expect(useMapStore.getState().activeLayerIds).toEqual(layers);
});
