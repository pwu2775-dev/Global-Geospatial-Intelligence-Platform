/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import CityWatchBar from "./CityWatchBar";
import { useCityWatchStore } from "../../store/cityWatchStore";
import { useMapStore } from "../../store/mapStore";
import { fetchCurrentWeather } from "../../api/weather";

vi.mock("../../api/weather", () => ({ fetchCurrentWeather: vi.fn() }));
const weather = { temperature_2m: 0, apparent_temperature: 0, weather_code: 0, relative_humidity_2m: 50, wind_speed_10m: 8, wind_direction_10m: 0, precipitation: 0, pressure_msl: 1016, cloud_cover: 0, source: "open-meteo", observation_time: new Date().toISOString() };
beforeEach(() => {
  useCityWatchStore.setState({ selectedIds: [], enabled: true });
  vi.mocked(fetchCurrentWeather).mockReset().mockResolvedValue(weather as any);
});
afterEach(cleanup);

describe("city watch bar", () => {
  it("仅展开城市卡片时加载对应地标照片，提供来源与许可链接", async () => {
    useCityWatchStore.setState({ selectedIds: ["shenzhen", "london"] });
    render(<CityWatchBar />);
    expect(screen.queryByRole("img")).toBeNull();
    fireEvent.mouseEnter(screen.getByRole("button", { name: /定位深圳/ }));
    expect(screen.getByRole("img", { name: "深圳 · 平安金融中心" }).getAttribute("src")).toBe("/media/cities/shenzhen.jpg");
    expect(screen.getByRole("link", { name: "地标照片来源" }).getAttribute("href")).toContain("commons.wikimedia.org");
    expect(screen.getByRole("link", { name: "CC BY-SA 4.0" }).getAttribute("href")).toContain("creativecommons.org/licenses/by-sa/4.0");
  });
  it("默认不选城市、不请求天气，选择城市后显示时间与真实零度天气", async () => {
    render(<CityWatchBar />);
    expect(fetchCurrentWeather).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "管理关注城市" }));
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "深圳" } });
    fireEvent.click(screen.getByRole("button", { name: /关注深圳/ }));
    await waitFor(() => expect(screen.getByRole("button", { name: /定位深圳/ }).textContent).toContain("0°"));
    expect(useCityWatchStore.getState().selectedIds).toEqual(["shenzhen"]);
  });
  it("悬停显示详情，点击只定位城市，不改业务图层", async () => {
    useCityWatchStore.setState({ selectedIds: ["shenzhen"] });
    const layers = useMapStore.getState().activeLayerIds;
    render(<CityWatchBar />);
    const button = await screen.findByRole("button", { name: /定位深圳/ });
    fireEvent.mouseEnter(button);
    expect(screen.getByRole("region", { name: "深圳当地情况" })).not.toBeNull();
    await waitFor(() => expect(screen.getByText("体感温度")).not.toBeNull());
    fireEvent.click(button);
    expect(useMapStore.getState().flyTarget).toMatchObject({ lat: 22.5431, lon: 114.0579, zoom: 11 });
    expect(useMapStore.getState().activeLayerIds).toBe(layers);
  });
  it("天气失败明确显示不可用并允许重试，移除城市取消其标签", async () => {
    useCityWatchStore.setState({ selectedIds: ["london"] });
    vi.mocked(fetchCurrentWeather).mockRejectedValueOnce(new Error("offline"));
    render(<CityWatchBar />);
    const button = await screen.findByRole("button", { name: /定位伦敦/ });
    await waitFor(() => expect(button.textContent).toContain("天气暂不可用"));
    fireEvent.mouseEnter(button);
    fireEvent.click(screen.getByRole("button", { name: "重试天气" }));
    await waitFor(() => expect(button.textContent).toContain("0°"));
    fireEvent.click(screen.getByRole("button", { name: "取消关注伦敦" }));
    expect(screen.queryByRole("button", { name: /定位伦敦/ })).toBeNull();
  });
  it("关闭城市栏不取天气，可通过管理入口重新开启", () => {
    useCityWatchStore.setState({ selectedIds: ["london"], enabled: false });
    render(<CityWatchBar />);
    expect(screen.queryByRole("button", { name: /定位伦敦/ })).toBeNull();
    expect(fetchCurrentWeather).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "管理关注城市" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "显示城市栏" }));
    expect(screen.getByRole("button", { name: /定位伦敦/ })).not.toBeNull();
  });
  it("取消关注时中止请求，迟到响应不会覆盖重新关注后的数据", async () => {
    useCityWatchStore.setState({ selectedIds: ["shenzhen"] });
    let resolveOld: (value: any) => void = () => {};
    vi.mocked(fetchCurrentWeather).mockImplementationOnce(() => new Promise(resolve => { resolveOld = resolve; }));
    render(<CityWatchBar />);
    await waitFor(() => expect(fetchCurrentWeather).toHaveBeenCalledTimes(1));
    const signal = vi.mocked(fetchCurrentWeather).mock.calls[0][2];
    fireEvent.click(screen.getByRole("button", { name: "管理关注城市" }));
    fireEvent.click(screen.getByRole("button", { name: "取消关注深圳" }));
    expect(signal?.aborted).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "关注深圳" }));
    await waitFor(() => expect(screen.getByRole("button", { name: /定位深圳/ }).textContent).toContain("0°"));
    resolveOld({ ...weather, temperature_2m: -99 });
    await Promise.resolve();
    expect(screen.getByRole("button", { name: /定位深圳/ }).textContent).not.toContain("-99");
  });
});
