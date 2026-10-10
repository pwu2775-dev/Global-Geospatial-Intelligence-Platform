/** @vitest-environment jsdom */

/**
 * Argo / GBIF / NWIS 三个自然观测区块的底线：
 *   · 页面出现后端 note（"有延迟"/"非实时船位"、"聚合库"、"仅美国"）。
 *   · 上游失败 → 显示错误，**绝不渲染假数字**（"0 个浮标"/"0"）。
 *   · GBIF `count = -1` → 「未精确计数」，不是 0。
 *   · 无坐标记录标「无坐标」且点击不飞（flyTo 不被调用）。
 *   · NWIS `value === null`（结冰等）→ `—`，不显示 0。
 */

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  fetchArgoFloats: vi.fn(),
  fetchArgoProfiles: vi.fn(),
  fetchGbifSearch: vi.fn(),
  fetchGbifSpecies: vi.fn(),
  fetchNwisCurrent: vi.fn(),
  fetchNwisSites: vi.fn(),
}));
const mapState = vi.hoisted(() => ({ flyTo: vi.fn(), latitude: 10.0, longitude: 20.0 }));

vi.mock("../../api/naturalObservations", () => api);
vi.mock("../../store/mapStore", () => ({ useMapStore: { getState: () => mapState } }));

import ArgoView from "./ArgoView";
import BiodiversitySection from "../Analysis/BiodiversitySection";
import HydrologySection from "../Analysis/HydrologySection";

const ARGO_NOTE = "Argo 浮标仅在上浮阶段才回传剖面，因此数据有延迟；坐标不是实时船位，仅为剖面位置的近似。";

beforeEach(() => {
  for (const fn of Object.values(api)) fn.mockReset();
  mapState.flyTo.mockReset();
});

afterEach(() => {
  cleanup();
});

describe("ArgoView（Argo 剖面）", () => {
  it("显示后端 note（有延迟 / 非实时船位）与活跃浮标数", async () => {
    api.fetchArgoFloats.mockResolvedValue({
      count: 1,
      floats: [{ wmo: "1901514", lat: 1.628, lon: 44.64, ocean: "Indian", last_date: "2026-10-04T07:23:24Z", institution: "AO" }],
      source: "ERDDAP", attribution: "Argo 计划", note: ARGO_NOTE,
    });
    render(<ArgoView />);
    await waitFor(() => expect(screen.getByText(/有延迟/)).toBeTruthy());
    expect(screen.getByText(/实时船位/)).toBeTruthy();
    expect(screen.getByText(/1901514/)).toBeTruthy();
  });

  it("上游失败显示错误，绝不显示「0 个浮标」", async () => {
    api.fetchArgoFloats.mockRejectedValue({ response: { data: { error: "Argo 数据不可用：timeout" } } });
    render(<ArgoView />);
    await waitFor(() => expect(screen.getByText(/不可用/)).toBeTruthy());
    expect(screen.queryByText(/0 个浮标/)).toBeNull();
  });
});

describe("BiodiversitySection（GBIF）", () => {
  const SEARCH_OK = {
    results: [{
      key: 1, scientificName: "Canis lupus chanco Gray, 1863", rank: "SUBSPECIES",
      kingdom: "Animalia", phylum: "Chordata", class: "Mammalia", order: "Carnivora",
      family: "Canidae", genus: "Canis", lat: null, lon: null, country: "China",
      eventDate: "2020-05-01", basisOfRecord: "PRESERVED_SPECIMEN", occurrenceStatus: "PRESENT",
    }],
    count: -1, endOfRecords: false, offset: 0, limit: 50,
    attribution: "GBIF", note: "开放观测记录的聚合库，不代表完整分布。",
  };

  it("count=-1 显示「未精确计数」而非 0；无坐标行标「无坐标」且不调 flyTo", async () => {
    api.fetchGbifSearch.mockResolvedValue(SEARCH_OK);
    render(<BiodiversitySection />);

    fireEvent.change(screen.getByLabelText("学名"), { target: { value: "Canis lupus" } });
    fireEvent.click(screen.getByText("检索出现记录"));

    await waitFor(() => expect(screen.getByText(/Canis lupus chanco/)).toBeTruthy());
    expect(screen.getByText(/未精确计数/)).toBeTruthy();
    expect(screen.queryByText(/^0$/)).toBeNull();

    expect(screen.getByText("无坐标")).toBeTruthy();
    fireEvent.click(screen.getByText(/Canis lupus chanco/));
    expect(mapState.flyTo).not.toHaveBeenCalled();
  });

  it("失败态显示错误且不渲染假数字", async () => {
    api.fetchGbifSearch.mockRejectedValue({ response: { data: { error: "GBIF 数据不可用：502" } } });
    render(<BiodiversitySection />);
    fireEvent.change(screen.getByLabelText("学名"), { target: { value: "Canis lupus" } });
    fireEvent.click(screen.getByText("检索出现记录"));
    await waitFor(() => expect(screen.getByText(/不可用/)).toBeTruthy());
    expect(screen.queryByText(/^0$/)).toBeNull();
  });
});

describe("HydrologySection（NWIS）", () => {
  it("value===null（结冰等）显示 —，页面不出现 0", async () => {
    api.fetchNwisCurrent.mockResolvedValue({
      sites: [{
        site: "01646500", name: "POTOMAC RIVER NEAR WASH", parameter: "00060", param_label: "流量",
        unit: "cfs", value: null, qualifiers: ["Ice"], dateTime: "2026-10-10T16:50:00-04:00",
        geolocation: { lat: 38.94977778, lon: -77.12763889 },
      }],
      parameter: "00060", param_label: "流量", unit: "cfs",
      attribution: "USGS NWIS", note: "仅覆盖美国；00065 水位是当地标尺读数，不是绝对高程。",
    });
    render(<HydrologySection />);

    fireEvent.change(screen.getByLabelText("站点号"), { target: { value: "01646500" } });
    fireEvent.click(screen.getByText("查询"));

    await waitFor(() => expect(screen.getByText(/POTOMAC RIVER/)).toBeTruthy());
    expect(screen.getAllByText("—").length).toBeGreaterThan(0);
    expect(screen.queryByText(/^0$/)).toBeNull();
  });

  it("失败态显示错误且不渲染假数字", async () => {
    api.fetchNwisCurrent.mockRejectedValue({ response: { data: { error: "NWIS 数据不可用：timeout" } } });
    render(<HydrologySection />);
    fireEvent.change(screen.getByLabelText("站点号"), { target: { value: "01646500" } });
    fireEvent.click(screen.getByText("查询"));
    await waitFor(() => expect(screen.getByText(/不可用/)).toBeTruthy());
    expect(screen.queryByText(/^0$/)).toBeNull();
  });
});
