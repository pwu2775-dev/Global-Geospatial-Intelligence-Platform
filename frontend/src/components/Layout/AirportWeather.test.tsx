/** @vitest-environment jsdom */

/**
 * 机场详情「实测航空气象」块。
 *
 * 重点钉住三种"没有数据"的情形必须给出不同的说法——把它们混为一谈（尤其是把取数失败
 * 显示成"无气象"）会让用户误判为目标机场天气良好。
 */

import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const weatherMock = vi.hoisted(() => vi.fn());
const tafMock = vi.hoisted(() => vi.fn());

vi.mock("../../api/aviation", () => ({
  fetchAirportWeather: weatherMock,
  fetchAirportTaf: tafMock,
}));

import AirportWeather, { fmtObserved } from "./AirportWeather";

const STATION = {
  station: "VHHH", flight_category: "VFR", observed_at: "2026-10-09T16:00:00.000Z",
  temp_c: 27, dewp_c: 19, wind_dir: 100, wind_kt: 9, gust_kt: null,
  visibility: "6+", qnh_hpa: 1015.9, lat: 22.309, lon: 113.922, elev_m: 9,
  raw: "METAR VHHH 091600Z 10009KT 9999 FEW040 27/19 Q1016",
  clouds: [{ cover: "FEW", base_ft: 4000 }], wx: "",
};

describe("AirportWeather", () => {
  afterEach(() => {
    cleanup();
    weatherMock.mockReset();
    tafMock.mockReset();
  });

  it("有实测时给出类别徽章、本地化的观测时刻与原始报文", async () => {
    weatherMock.mockResolvedValue(STATION);
    tafMock.mockResolvedValue("TAF VHHH 091400Z 0915/1015 10010KT");
    render(<AirportWeather icao="VHHH" />);
    expect(screen.getByText("查询实测航空气象…")).toBeTruthy();

    await waitFor(() => expect(screen.getByText("VFR")).toBeTruthy());
    expect(screen.getByText("目视飞行")).toBeTruthy();
    expect(screen.getByText("观测时刻")).toBeTruthy();
    expect(screen.getByText(/METAR VHHH 091600Z/)).toBeTruthy();
    expect(screen.getByText(/TAF VHHH 091400Z/)).toBeTruthy();
    // 观测时刻必须是本地化后的，不能原样吐 UTC 串
    expect(screen.queryByText("2026-10-09T16:00:00.000Z")).toBeNull();
    expect(screen.getByText(/公有领域/)).toBeTruthy();
  });

  it("上游没给类别时明写「未给出」，且不出现任何类别中文名", async () => {
    weatherMock.mockResolvedValue({ ...STATION, flight_category: "null" });
    tafMock.mockResolvedValue(null);
    render(<AirportWeather icao="XXXX" />);

    await waitFor(() => expect(screen.getByText("上游未给出飞行类别")).toBeTruthy());
    expect(screen.queryByText("目视飞行")).toBeNull();
    expect(screen.queryByText("仪表飞行")).toBeNull();
  });

  it("取数失败时说清是暂时不可用，而不是没有观测", async () => {
    weatherMock.mockRejectedValue(new Error("502"));
    tafMock.mockRejectedValue(new Error("502"));
    render(<AirportWeather icao="VHHH" />);

    await waitFor(() => expect(screen.getByText(/上游取数失败/)).toBeTruthy());
    expect(screen.getByText(/这不表示该机场没有气象观测/)).toBeTruthy();
    // 不能把失败说成"该机场没有 METAR"
    expect(screen.queryByText(/无 METAR 报/)).toBeNull();
  });

  it("机场不在报站清单时明说无 METAR 报，而不是取数失败", async () => {
    weatherMock.mockResolvedValue(null);
    tafMock.mockResolvedValue(null);
    render(<AirportWeather icao="ZZZZ" />);

    await waitFor(() => expect(screen.getByText(/无 METAR 报/)).toBeTruthy());
    expect(screen.queryByText(/上游取数失败/)).toBeNull();
  });

  it("TAF 拿不到不影响 METAR 的展示", async () => {
    weatherMock.mockResolvedValue(STATION);
    tafMock.mockRejectedValue(new Error("boom"));
    render(<AirportWeather icao="VHHH" />);

    await waitFor(() => expect(screen.getByText("VFR")).toBeTruthy());
    expect(screen.queryByText(/TAF 预报/)).toBeNull();
  });

  it("缺失的数值显示为 —（沿用详情面板 Row 的既有约定），不渲染 null/NaN", async () => {
    weatherMock.mockResolvedValue({
      ...STATION, temp_c: null, dewp_c: null, wind_dir: null, wind_kt: null,
      gust_kt: null, visibility: null, qnh_hpa: null, clouds: [], wx: "",
    });
    tafMock.mockResolvedValue(null);
    render(<AirportWeather icao="VHHH" />);

    await waitFor(() => expect(screen.getByText("VFR")).toBeTruthy());
    expect(screen.getByText("温度/露点")).toBeTruthy();
    expect(screen.getAllByText("—").length).toBeGreaterThanOrEqual(4);
    expect(document.body.textContent).not.toContain("null");
    expect(document.body.textContent).not.toContain("NaN");
    expect(document.body.textContent).not.toContain("undefined");
  });

  it("fmtObserved 解析失败时原样回显，不显示 Invalid Date", () => {
    expect(fmtObserved("not-a-date")).toBe("not-a-date");
    expect(fmtObserved(null)).toBeNull();
    expect(fmtObserved(undefined)).toBeNull();
  });
});
