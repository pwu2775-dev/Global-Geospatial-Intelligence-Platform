// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("../../api/client", () => ({ default: { get: vi.fn() } }));
vi.mock("../../api/astronomy", async () => {
  const actual = await vi.importActual<typeof import("../../api/astronomy")>("../../api/astronomy");
  return { ...actual, fetchAstronomy: vi.fn() };
});
vi.mock("../Macro/MacroCharts", () => ({ MacroTrendChart: ({ label }: { label: string }) => <div>{label}</div> }));
vi.mock("../../hooks/usePolling", () => ({ usePolling: () => {} }));
vi.mock("../../store/mapStore", () => ({
  useMapStore: (selector: (s: Record<string, unknown>) => unknown) => selector({
    latitude: 22.17, longitude: 113.61, flyTo: vi.fn(), setSearchMarker: vi.fn(),
  }),
}));

import apiClient from "../../api/client";
import { fetchAstronomy, type AstronomyResponse } from "../../api/astronomy";
import { useAstroStore } from "../../store/astroStore";
import AstroTopic from "./AstroTopic";

const evt = (time: string, azimuth = 110, elevation = 0) => ({ time, azimuth, elevation, visible: true });

const astroPayload: AstronomyResponse = {
  lat: 22.17, lon: 113.61, date: "2026-11-09", offset: "+08:00",
  generated_at: "2026-11-09T10:00:00+00:00", status: "ok", note: "",
  sun: {
    sunrise: evt("2026-11-09T06:35:00+08:00"),
    sunset: evt("2026-11-09T17:40:00+08:00", 250),
    solarnoon: evt("2026-11-09T12:07:00+08:00", 180, 51),
    solarmidnight: null,
  },
  moon: {
    moonrise: evt("2026-11-09T06:21:00+08:00", 112),
    moonset: evt("2026-11-09T17:29:00+08:00", 248),
    high_moon: evt("2026-11-09T11:55:00+08:00", 180, 46),
    low_moon: null,
    phase_deg: 353.03, phase_name: "新月",
  },
  attribution: "© MET Norway / Yr（Sunrise 3.0，CC BY 4.0 / NLOD）",
  license_url: "https://creativecommons.org/licenses/by/4.0/",
  notes: [],
};

const lpPayload = { available: true, luminance: 25, class: "乡村暗区", bortle: "≈B3–4", note: "ok" };

/** 生成从「今天 19:00」起 10 小时的地点本地 hourly（云量 15%），日期动态取运行当日。 */
function forecastPayload() {
  const now = new Date();
  const d = (day: number) => {
    const t = new Date(now.getFullYear(), now.getMonth(), now.getDate() + day);
    return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`;
  };
  const hourly = [];
  for (let h = 19; h < 29; h++) {
    hourly.push({ time: `${d(h >= 24 ? 1 : 0)}T${String(h % 24).padStart(2, "0")}:00`, cloud_cover: 15 });
  }
  return {
    latitude: 22.17, longitude: 113.61, city_name: null,
    hourly, daily: [], utc_offset_seconds: 28800, generated_at: new Date().toISOString(),
  };
}

const aqPayload = { current: { dust: 12 }, units: { dust: "µg/m³" } };

const planetsPayload = {
  latitude: 22.17, longitude: 113.61,
  generated_at: "2026-11-09T13:00:00+00:00",
  bodies: [
    { id: 6, name: "土星", kind: "行星", center: "barycenter", ra_deg: 9.15, dec_deg: 1.0,
      alt_deg: 66.1, az_deg: 149.5, dist_au: 8.63, phase_angle_deg: 4, illum_pct: 100, mag: 0.8,
      visible: true, subpoint: { lat: 1.04, lon: 125.6 } },
    { id: 5, name: "木星", kind: "行星", center: "barycenter", ra_deg: 147.75, dec_deg: 13.8,
      alt_deg: -43.6, az_deg: 41.4, dist_au: 5.37, phase_angle_deg: 11, illum_pct: 99, mag: -2.1,
      visible: false, subpoint: { lat: 13.77, lon: -95.73 } },
  ],
  ephemeris: { file: "de440.bsp", body_centers: 4, note: "DE440 星历本地计算。" },
  source: "NASA/JPL DE440 星历（本地 skyfield 计算，公有领域）",
  note: "视星等为 Müller 近似公式。",
};

const sitesPayload = {
  kind: "all",
  sites: [
    { id: "optical-1", name: "Mauna Kea 天文台群", kind: "光学天文台", country: "USA", alt: "4207m", detail: null,
      lat: 19.82, lon: -155.47, available: true, luminance: 6, class: "原始暗夜", bortle: "≈B1–2", note: "ok" },
    { id: "radio-1", name: "兴隆 LAMOST", kind: "射电/深空网", country: "China", alt: null, detail: null,
      lat: 40.39, lon: 117.58, available: false, luminance: null, class: null, bortle: null, note: "夜光数据暂不可用" },
  ],
  summary: {
    total: 2, available: 1, unavailable: 1, by_class: { "原始暗夜": 1 }, pristine_count: 1,
    mean_luminance: 6, darkest: { name: "Mauna Kea 天文台群", luminance: 6 },
    brightest: { name: "Mauna Kea 天文台群", luminance: 6 },
  },
  generated_at: "2026-11-09T10:00:00+00:00",
  source: "NASA GIBS / VIIRS Black Marble 2016",
  note: "调色估算、非现场测量",
  cached: false,
};

beforeEach(() => {
  // 分区状态已迁到浮窗 store，逐个用例重置避免串扰
  useAstroStore.setState({ open: true, tab: "today" });
  vi.mocked(fetchAstronomy).mockResolvedValue(astroPayload);
  (vi.mocked(apiClient.get) as ReturnType<typeof vi.fn>).mockImplementation((url: string) => {
    const u = String(url);
    if (u.includes("light-pollution/sites")) return Promise.resolve({ data: sitesPayload });
    if (u.includes("/space/astro/planets")) return Promise.resolve({ data: planetsPayload });
    if (u.includes("/weather/forecast")) return Promise.resolve({ data: forecastPayload() });
    if (u.includes("/weather/airquality")) return Promise.resolve({ data: aqPayload });
    return Promise.resolve({ data: lpPayload });
  });
});

afterEach(() => {
  cleanup(); vi.clearAllMocks();
  useAstroStore.setState({ open: false, tab: "today" });
});

it("默认展示今日天象：官方日月事件表、本地晨昏蒙影表、光污染 KPI 与归属", async () => {
  render(<AstroTopic />);
  await waitFor(() => expect(screen.getByText("日出")).toBeTruthy());
  expect(screen.getByText("月亮中天")).toBeTruthy();
  expect(screen.getByText("民用（−6°）")).toBeTruthy();
  expect(screen.getByText("乡村暗区")).toBeTruthy();
  expect(screen.getAllByText(/MET Norway \/ Yr/).length).toBeGreaterThan(0);
  expect(screen.getByText(/06:35/)).toBeTruthy();       // 官方日出时间进了表格
  expect(screen.getByText(/官方月相/)).toBeTruthy();
});

it("观星天气修正：暗窗云量计入观星指数 KPI，沙尘作为透明度参考", async () => {
  render(<AstroTopic />);
  // 视野中心 600ms 防抖 → forecast 合并后 KPI sub 显示暗窗云量
  await waitFor(() => expect(screen.getByText(/暗窗云量 15%/)).toBeTruthy());
  expect(screen.getByText(/沙尘气溶胶 12 µg\/m³/)).toBeTruthy();
  expect(screen.getByText(/观星指数已计入该天气因子/)).toBeTruthy();
});

it("官方日月源失败时只隐藏该表，本地历算与光污染照常可用", async () => {
  vi.mocked(fetchAstronomy).mockRejectedValue(new Error("offline"));
  render(<AstroTopic />);
  expect(screen.getByText(/官方日月事件暂不可用/)).toBeTruthy();
  expect(screen.getByText("本地晨昏蒙影（±2 分钟级）")).toBeTruthy();
  // 官方源失败不能拖累同一 effect 里的光污染请求（等 600ms 视野中心防抖）
  await waitFor(() => expect(screen.getByText("乡村暗区")).toBeTruthy());
});

it("时序统计分区生成逐日表与月照曲线，可切换 7/30 天并提供 CSV 导出", async () => {
  render(<AstroTopic />);
  fireEvent.click(screen.getByRole("tab", { name: "时序统计" }));
  expect(screen.getByText("逐日天文时间表（表格与 CSV 同源，绿色行为宜观星夜晚）")).toBeTruthy();
  expect(screen.getByRole("button", { name: "导出 CSV" })).toBeTruthy();
  expect(screen.getByText("夜间云量 %")).toBeTruthy();
  expect(screen.getByText("宜观星夜晚")).toBeTruthy();
  // 逐日表由本地历算在视野中心确定后生成（600ms 防抖）
  await waitFor(() => expect(screen.getByText("未来 7 天月照比例")).toBeTruthy());
  fireEvent.click(screen.getByRole("button", { name: "未来 30 天" }));
  await waitFor(() => expect(screen.getByText("未来 30 天月照比例")).toBeTruthy());
  expect(screen.getAllByRole("row").length).toBe(31);   // 表头 + 30 天
});

it("行星天象分区：KPI、视位置表按高度排序、质心口径标注与星下点定位", async () => {
  render(<AstroTopic />);
  fireEvent.click(screen.getByRole("tab", { name: "行星天象" }));
  await waitFor(() => expect(screen.getByText("行星视位置（点击行定位星下点）")).toBeTruthy());
  // KPI：可见 1/10，最高天体土星
  expect(screen.getByText("1 / 2")).toBeTruthy();
  expect(screen.getByText(/高度 66.1°/)).toBeTruthy();
  // 高度排序：可见的土星排在地平线下的木星前
  const rows = screen.getAllByRole("row").slice(1);
  expect(rows[0]?.textContent).toContain("土星");
  // 质心口径 chip 与不可用行弱化
  expect(screen.getAllByText("质心").length).toBe(2);
  expect(rows[1]?.className).toContain("at-row-off");
  // 星下点定位：点击表格内土星行（KPI 里也有「土星」，取 tr 内那个）
  const saturnCell = screen.getAllByText("土星").find((el) => el.closest("tr"));
  expect(saturnCell).toBeTruthy();
  fireEvent.click(saturnCell!.closest("tr")!);
  expect(screen.getByTitle(/星下点 1.04, 125.6/)).toBeTruthy();
});

it("行星端点失败（星历缺失）时分区显示降级提示，不影响其余分区", async () => {
  (vi.mocked(apiClient.get) as ReturnType<typeof vi.fn>).mockImplementation((url: string) => {
    const u = String(url);
    if (u.includes("/space/astro/planets")) return Promise.reject({ response: { data: { detail: "本地星历文件缺失：请到「本地数据」页的「航天」分组下载" } } });
    if (u.includes("light-pollution/sites")) return Promise.resolve({ data: sitesPayload });
    if (u.includes("/weather/forecast")) return Promise.resolve({ data: forecastPayload() });
    if (u.includes("/weather/airquality")) return Promise.resolve({ data: aqPayload });
    return Promise.resolve({ data: lpPayload });
  });
  render(<AstroTopic />);
  fireEvent.click(screen.getByRole("tab", { name: "行星天象" }));
  // 服务器 503 detail 透传展示，引导到本地数据页下载
  await waitFor(() => expect(screen.getByText(/「本地数据」页的「航天」分组下载/)).toBeTruthy());
  // CSV 按钮禁用
  expect(screen.getByRole("button", { name: "导出 CSV" }).hasAttribute("disabled")).toBe(true);
});

it("台址光污染分区展示统计 KPI、分级分布与对比表，不可用台址不补零", async () => {
  render(<AstroTopic />);
  fireEvent.click(screen.getByRole("tab", { name: "台址光污染" }));
  await waitFor(() => expect(screen.getAllByText("Mauna Kea 天文台群").length).toBeGreaterThan(0));
  expect(screen.getAllByText("原始暗夜").length).toBeGreaterThan(0);
  expect(screen.getByText(/可用 1 · 不可用 1/)).toBeTruthy();
  expect(screen.getByText(/台址对比表/)).toBeTruthy();
  // 不可用行亮度列是「—」，不是 0
  const lamostRow = screen.getByText("兴隆 LAMOST").closest("tr");
  expect(lamostRow?.textContent).toContain("—");
  expect(lamostRow?.textContent).not.toContain("0");
  expect((vi.mocked(apiClient.get) as ReturnType<typeof vi.fn>).mock.calls
    .some(([url]) => String(url).includes("light-pollution/sites"))).toBe(true);
});
