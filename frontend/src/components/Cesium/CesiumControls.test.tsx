// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import CesiumControls from "./CesiumControls";
import { useMapStore } from "../../store/mapStore";

beforeEach(() => useMapStore.setState({activeBasemapId:"carto-dark",cesiumBasemapId:null,activeLayerIds:new Set(["weather-wind"])}));
afterEach(cleanup);

describe("三维工作区直接控制", () => {
  it("三维可直接开启飞机和地形，保留其他图层状态", () => {
    render(<CesiumControls />);
    fireEvent.click(screen.getByRole("checkbox", { name: "航空器" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "三维地形" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "在轨航天器" }));
    expect(useMapStore.getState().activeLayerIds.has("aircraft")).toBe(true);
    expect(useMapStore.getState().activeLayerIds.has("terrain-3d")).toBe(true);
    expect(useMapStore.getState().activeLayerIds.has("space-satellites")).toBe(true);
    expect(useMapStore.getState().activeLayerIds.has("weather-wind")).toBe(true);
  });
  it("远景云层与太阳天体各有开关，默认都开，设置写进 store（会被持久化）", () => {
    useMapStore.setState({ cesiumClouds: true, cesiumSun: true });
    render(<CesiumControls />);
    const clouds = screen.getByRole("checkbox", { name: /云层/ }) as HTMLInputElement;
    const sun = screen.getByRole("checkbox", { name: /太阳/ }) as HTMLInputElement;
    expect(clouds.checked).toBe(true);
    expect(sun.checked).toBe(true);
    fireEvent.click(clouds);
    fireEvent.click(sun);
    expect(useMapStore.getState().cesiumClouds).toBe(false);
    expect(useMapStore.getState().cesiumSun).toBe(false);
    fireEvent.click(sun);
    expect(useMapStore.getState().cesiumSun).toBe(true);
  });
  it("三维切换底图不覆盖二维底图，并保存独立选择", () => {
    useMapStore.setState({activeBasemapId:"gsi-photo"});
    render(<CesiumControls />);
    const select = screen.getByRole("combobox", {name:"三维底图"}) as HTMLSelectElement;
    expect(select.value).toBe("carto-dark");
    fireEvent.change(select, {target:{value:"esri-satellite"}});
    expect(useMapStore.getState().activeBasemapId).toBe("gsi-photo");
    expect(useMapStore.getState().cesiumBasemapId).toBe("esri-satellite");
    expect(useMapStore.getState().activeLayerIds).toEqual(new Set(["weather-wind"]));
    cleanup();
    useMapStore.getState().setActiveBasemap("carto-positron");
    render(<CesiumControls />);
    expect((screen.getByRole("combobox", {name:"三维底图"}) as HTMLSelectElement).value).toBe("esri-satellite");
    const stored = JSON.parse(localStorage.getItem("ggip-map-settings") || "{}");
    expect(stored.state.cesiumBasemapId).toBe("esri-satellite");
    expect(stored.state.activeBasemapId).toBe("carto-positron");
  });
});
