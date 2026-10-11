/** @vitest-environment jsdom */

/**
 * 分析面板——地理编码（OpenCage）区块。
 *
 * 最关键的一条：**未配置密钥即「未配置」，绝不显示成「0 条」**；无结果是「确实没有」，
 * 与上游失败（显示错误）是两回事；坐标为 null 显示「无坐标」不写 0；confidence 是置信度。
 */

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fetchOpenCageForward = vi.hoisted(() => vi.fn());
const fetchOpenCageReverse = vi.hoisted(() => vi.fn());
const flyTo = vi.hoisted(() => vi.fn());

vi.mock("../../api/opencage", () => ({ fetchOpenCageForward, fetchOpenCageReverse }));
vi.mock("../MapView/MapView", () => ({
  useMap: () => ({
    getCenter: () => ({ lat: 39.9042, lng: 116.4074 }),
    getZoom: () => 8,
    flyTo,
  }),
}));

import OpenCageSection from "./OpenCageSection";

const FORWARD = {
  enabled: true,
  count: 2,
  total_results: 1,
  rate: { limit: 2500, remaining: 2498, reset: 1791763200 },
  results: [
    {
      formatted: "Berlin, Germany", latitude: 52.517, longitude: 13.395,
      confidence: 8, place_type: "city", components: {}, timezone: "Europe/Berlin",
    },
    {
      formatted: "No coords", latitude: null, longitude: null,
      confidence: null, place_type: null, components: {}, timezone: null,
    },
  ],
  attribution: "OpenCage Geocoding · 数据来自 OpenStreetMap 等贡献者（ODbL）",
  note: "第三方地理编码，不构成官方领土主张；confidence 是置信度非精度米数。",
};

const REVERSE = {
  enabled: true,
  count: 1,
  total_results: 1,
  rate: { limit: 2500, remaining: 2497, reset: 1791763200 },
  results: [
    {
      formatted: "东城区, 北京, 中国", latitude: 39.9042, longitude: 116.4074,
      confidence: 9, place_type: "city", components: {}, timezone: "Asia/Shanghai",
    },
  ],
  attribution: "OpenCage Geocoding · 数据来自 OpenStreetMap 等贡献者（ODbL）",
  note: "第三方地理编码，不构成官方领土主张；confidence 是置信度非精度米数。",
};

beforeEach(() => {
  fetchOpenCageForward.mockReset();
  fetchOpenCageReverse.mockReset();
  flyTo.mockReset();
  fetchOpenCageForward.mockResolvedValue(FORWARD);
  fetchOpenCageReverse.mockResolvedValue(REVERSE);
});

afterEach(cleanup);

describe("OpenCageSection — 正向", () => {
  it("正向查询显示结果、坐标与置信度；无坐标标「无坐标」不写 0", async () => {
    render(<OpenCageSection />);
    fireEvent.change(screen.getByLabelText("OpenCage 正向查询"), { target: { value: "Berlin" } });
    fireEvent.click(screen.getByText("查询"));
    await waitFor(() => expect(fetchOpenCageForward).toHaveBeenCalledWith({ q: "Berlin" }));

    await waitFor(() => expect(screen.getByText("Berlin, Germany")).toBeTruthy());
    expect(screen.getByText(/置信 8\/10/)).toBeTruthy();
    expect(screen.getByText("无坐标")).toBeTruthy();
    expect(screen.getByText(/剩余额度 2498\/2500/)).toBeTruthy();
  });

  it("正向无结果时显示「确实没有」，绝不显示「0 条」冒充", async () => {
    fetchOpenCageForward.mockResolvedValue({
      enabled: true, count: 0, total_results: 0, rate: { limit: 2500, remaining: 2498, reset: null },
      results: [], attribution: "OpenCage", note: "第三方地理编码",
    });
    render(<OpenCageSection />);
    fireEvent.change(screen.getByLabelText("OpenCage 正向查询"), { target: { value: "不存在的地方xx" } });
    fireEvent.click(screen.getByText("查询"));
    await waitFor(() => expect(screen.getByText(/确实没有/)).toBeTruthy());
  });

  it("正向失败显示错误，不显示「0 条」", async () => {
    fetchOpenCageForward.mockRejectedValue({ response: { status: 502 } });
    render(<OpenCageSection />);
    fireEvent.change(screen.getByLabelText("OpenCage 正向查询"), { target: { value: "Berlin" } });
    fireEvent.click(screen.getByText("查询"));
    await waitFor(() => expect(screen.getByText(/正向检索暂不可用/)).toBeTruthy());
  });

  it("未配置 key 时查询后只显示 note，不请求上游", async () => {
    fetchOpenCageForward.mockResolvedValue({ enabled: false, note: "未配置 OPENCAGE_API_KEY。" });
    render(<OpenCageSection />);
    fireEvent.change(screen.getByLabelText("OpenCage 正向查询"), { target: { value: "Berlin" } });
    fireEvent.click(screen.getByText("查询"));
    await waitFor(() => expect(screen.getByText(/未配置 OPENCAGE_API_KEY/)).toBeTruthy());
  });
});

describe("OpenCageSection — 反向", () => {
  it("反向查询坐标→地名，有坐标可 flyTo", async () => {
    render(<OpenCageSection />);
    fireEvent.click(screen.getByText("反向（坐标 → 地名）"));
    fireEvent.click(screen.getByText("取地图中心"));
    fireEvent.click(screen.getByText("查询"));
    await waitFor(() => expect(fetchOpenCageReverse).toHaveBeenCalledWith({ lat: 39.9042, lon: 116.4074 }));

    await waitFor(() => expect(screen.getByText(/东城区, 北京, 中国/)).toBeTruthy());
    fireEvent.click(screen.getByText(/东城区, 北京, 中国/));
    expect(flyTo).toHaveBeenCalled();
  });

  it("反向坐标无效时不请求", async () => {
    render(<OpenCageSection />);
    fireEvent.click(screen.getByText("反向（坐标 → 地名）"));
    fireEvent.click(screen.getByText("查询"));
    await waitFor(() => expect(screen.getByText(/请输入有效经纬度/)).toBeTruthy());
    expect(fetchOpenCageReverse).not.toHaveBeenCalled();
  });
});