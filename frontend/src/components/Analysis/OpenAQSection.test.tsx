/** @vitest-environment jsdom */

/**
 * 分析面板——空气质量（OpenAQ v3）区块。
 *
 * 最关键的一条：**未配置密钥即「未配置」，绝不显示成「0」**；缺失值显示 `—` 不写 0；
 * 不同污染物数值不跨污染物比大小（不换算 AQI）；上游失败是「暂不可用」，与「命中 0 条」
 * 是两回事。
 */

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fetchOpenaqParameters = vi.hoisted(() => vi.fn());
const fetchOpenaqLocations = vi.hoisted(() => vi.fn());
const fetchOpenaqLocationLatest = vi.hoisted(() => vi.fn());
const flyTo = vi.hoisted(() => vi.fn());

vi.mock("../../api/openaq", () => ({
  fetchOpenaqParameters, fetchOpenaqLocations, fetchOpenaqLocationLatest,
}));
vi.mock("../MapView/MapView", () => ({
  useMap: () => ({
    getCenter: () => ({ lat: 39.9, lng: 116.4 }),
    getZoom: () => 8,
    flyTo,
  }),
}));

import OpenAQSection from "./OpenAQSection";

const PARAMETERS = {
  enabled: true,
  count: 2,
  parameters: [
    { id: 2, name: "pm25", units: "µg/m³", display_name: "PM2.5", description: null },
    { id: 5, name: "no2", units: "µg/m³", display_name: "NO₂ mass", description: null },
  ],
  attribution: "OpenAQ v3 · 全球实测空气质量聚合平台（openaq.org）",
  note: "污染物参数参考表。",
};

const LOCATIONS = {
  enabled: true,
  count: 2,
  locations: [
    { id: 151, name: "Tower Hamlets - Mile End Road", locality: "London", timezone: "Europe/London",
      country_code: "GB", country_name: "United Kingdom", provider: "London Air",
      is_mobile: false, is_monitor: true, latitude: 51.52, longitude: -0.04, sensor_count: 2 },
    { id: 152, name: "No Coords Station", locality: null, timezone: "UTC",
      country_code: "GB", country_name: "United Kingdom", provider: null,
      is_mobile: true, is_monitor: false, latitude: null, longitude: null, sensor_count: 0 },
  ],
  query: { lat: 51.5, lon: -0.12, radius: 10000, iso: null, parameters_id: null },
  attribution: "OpenAQ v3 · 全球实测空气质量聚合平台（openaq.org）",
  note: "全球实测站点聚合；覆盖随上报而异，某区域查不到站点不等于该处空气达标。",
};

const LATEST = {
  enabled: true,
  location_id: 151,
  count: 2,
  measurements: [
    { sensors_id: 12915957, parameter: "pm25", units: "µg/m³", display_name: "PM2.5", parameter_id: 2,
      value: 7.0, datetime_utc: "2026-10-11T06:00:00Z", latitude: 51.52, longitude: -0.04 },
    { sensors_id: 234, parameter: "no2", units: "µg/m³", display_name: "NO₂ mass", parameter_id: 5,
      value: null, datetime_utc: "2026-10-11T06:00:00Z", latitude: 51.52, longitude: -0.04 },
  ],
  attribution: "OpenAQ v3 · 全球实测空气质量聚合平台（openaq.org）",
  note: "value 单位随污染物不同；不同污染物数值不可跨污染物比大小或换算 AQI。",
};

beforeEach(() => {
  fetchOpenaqParameters.mockReset();
  fetchOpenaqLocations.mockReset();
  fetchOpenaqLocationLatest.mockReset();
  flyTo.mockReset();
  fetchOpenaqParameters.mockResolvedValue(PARAMETERS);
  fetchOpenaqLocations.mockResolvedValue(LOCATIONS);
  fetchOpenaqLocationLatest.mockResolvedValue(LATEST);
});

afterEach(cleanup);

describe("OpenAQSection — 未配置密钥", () => {
  it("parameters 返回 enabled:false 时只显示 note，绝不显示 0", async () => {
    fetchOpenaqParameters.mockResolvedValue({
      enabled: false,
      note: "未配置 OPENAQ_API_KEY。免费申请：https://explore.openaq.org/ 。",
    });
    render(<OpenAQSection />);
    await waitFor(() => expect(screen.getByText(/未配置 OPENAQ_API_KEY/)).toBeTruthy());
    expect(screen.queryByText(/命中 0/)).toBeNull();
    expect(screen.queryByText(/^0$/)).toBeNull();
  });
});

describe("OpenAQSection — 站点检索与最新读数", () => {
  it("原样显示 note，未配置时不请求站点/读数", async () => {
    fetchOpenaqParameters.mockResolvedValue({ enabled: false, note: "未配置 OPENAQ_API_KEY。" });
    render(<OpenAQSection />);
    await waitFor(() => expect(screen.getByText(/未配置 OPENAQ_API_KEY/)).toBeTruthy());
    const btn = screen.getByText("查询站点") as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
    expect(fetchOpenaqLocations).not.toHaveBeenCalled();
  });

  it("显示站点列表；无坐标标「无坐标」、移动站标「移动站」；展开拉最新读数（value null 显示 —）", async () => {
    render(<OpenAQSection />);
    await waitFor(() => expect(screen.getByText(/PM2.5/)).toBeTruthy());

    // 用地图中心填充经纬度后查询
    fireEvent.click(screen.getByText("取地图中心"));
    fireEvent.click(screen.getByText("查询站点"));
    await waitFor(() => expect(screen.getByText(/Tower Hamlets/)).toBeTruthy());

    expect(screen.getByText(/命中 2 个站点/)).toBeTruthy();
    expect(screen.getByText("无坐标")).toBeTruthy();
    expect(screen.getByText("移动站")).toBeTruthy();

    // 展开第一个站点 → 拉最新读数
    fireEvent.click(screen.getByText(/Tower Hamlets/));
    await waitFor(() => expect(fetchOpenaqLocationLatest).toHaveBeenCalledWith(151, 20));

    // PM2.5 = 7 正常显示；NO₂ value null → —（不写 0）
    await waitFor(() => expect(screen.getAllByText(/NO₂ mass/).length).toBeGreaterThan(0));
    // PM2.5 读数为「7 µg/m³」（值 7 + 单位拼成的跨节点文本）
    expect(screen.getByText((c) => c.includes("7") && c.includes("µg/m³"))).toBeTruthy();
    expect(screen.getAllByText(/—/).length).toBeGreaterThan(0);
    expect(screen.getByText(/不同污染物数值不可跨污染物比大小或换算 AQI/)).toBeTruthy();
  });

  it("站点检索失败显示错误，不显示「命中 0 条」", async () => {
    fetchOpenaqLocations.mockRejectedValue({ response: { status: 502 } });
    render(<OpenAQSection />);
    await waitFor(() => expect(screen.getByText(/PM2.5/)).toBeTruthy());
    fireEvent.click(screen.getByText("取地图中心"));
    fireEvent.click(screen.getByText("查询站点"));
    await waitFor(() => expect(screen.getByText(/站点检索暂不可用/)).toBeTruthy());
    expect(screen.queryByText(/命中 0/)).toBeNull();
  });

  it("什么条件都不给时提示，不发起请求", async () => {
    render(<OpenAQSection />);
    await waitFor(() => expect(screen.getByText(/PM2.5/)).toBeTruthy());
    fireEvent.click(screen.getByText("查询站点"));
    await waitFor(() => expect(screen.getByText(/请输入坐标（纬度\+经度）或 ISO 国家码之一/)).toBeTruthy());
    expect(fetchOpenaqLocations).not.toHaveBeenCalled();
  });
});