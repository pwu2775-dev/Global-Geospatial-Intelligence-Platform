// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import CesiumControls from "./CesiumControls";
import { useMapStore } from "../../store/mapStore";

beforeEach(() => useMapStore.setState({activeBasemapId:"carto-dark",cesiumBasemapId:null,basemapOverlays:[],activeLayerIds:new Set(["weather-wind"])}));
afterEach(cleanup);

describe("三维工作区直接控制", () => {
  it("现实昼夜和夜侧夜光独立保存，不修改二维底图或夜光图层", () => {
    useMapStore.setState({ cesiumRealisticLighting: true, cesiumNightLights: true, cesiumEdgeShadow: true });
    render(<CesiumControls />);
    const realistic = screen.getByRole("checkbox", { name: "现实昼夜（跟随当前时间）" }) as HTMLInputElement;
    const night = screen.getByRole("checkbox", { name: "夜间区域显示夜光地图" }) as HTMLInputElement;
    expect(realistic.checked).toBe(true);
    expect(night.checked).toBe(true);
    const edge = screen.getByRole("checkbox", { name: "边缘阴影（非现实模式）" }) as HTMLInputElement;
    expect(edge.disabled).toBe(true);
    fireEvent.click(night);
    expect(useMapStore.getState().cesiumNightLights).toBe(false);
    fireEvent.click(realistic);
    expect(night.disabled).toBe(true);
    expect(edge.disabled).toBe(false);
    fireEvent.click(edge);
    expect(useMapStore.getState().cesiumEdgeShadow).toBe(false);
    expect(useMapStore.getState().activeBasemapId).toBe("carto-dark");
    expect(useMapStore.getState().activeLayerIds).toEqual(new Set(["weather-wind"]));
    const saved = JSON.parse(localStorage.getItem("ggip-map-settings") || "{}").state;
    expect(saved.cesiumRealisticLighting).toBe(false);
    expect(saved.cesiumNightLights).toBe(false);
    expect(saved.cesiumEdgeShadow).toBe(false);
    fireEvent.click(edge);
    fireEvent.click(realistic);
    fireEvent.click(night);
  });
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
  it("经纬网开关与间距独立保存，间距在未开启时禁用", () => {
    useMapStore.setState({ cesiumGraticule: false, cesiumGraticuleStep: 15 });
    render(<CesiumControls />);
    const toggle = screen.getByRole("checkbox", { name: "经纬网" }) as HTMLInputElement;
    const step = screen.getByRole("combobox", { name: "经纬网间距" }) as HTMLSelectElement;
    expect(toggle.checked).toBe(false);
    expect(step.disabled).toBe(true);
    expect(step.value).toBe("15");
    fireEvent.click(toggle);
    expect(useMapStore.getState().cesiumGraticule).toBe(true);
    expect(step.disabled).toBe(false);
    fireEvent.change(step, { target: { value: "5" } });
    expect(useMapStore.getState().cesiumGraticuleStep).toBe(5);
    const saved = JSON.parse(localStorage.getItem("ggip-map-settings") || "{}").state;
    expect(saved.cesiumGraticule).toBe(true);
    expect(saved.cesiumGraticuleStep).toBe(5);
    fireEvent.click(toggle);
  });
  it("三维切换底图不覆盖二维底图，并保存独立选择", () => {
    useMapStore.setState({activeBasemapId:"carto-voyager",basemapOverlays:["esri-satellite"]});
    render(<CesiumControls />);
    const select = screen.getByRole("combobox", {name:"三维底图"}) as HTMLSelectElement;
    expect(select.value).toBe("esri-satellite");   // 三维默认：EOX Sentinel-2 cloudless + Esri World Imagery
    fireEvent.change(select, {target:{value:"carto-positron"}});
    expect(useMapStore.getState().activeBasemapId).toBe("carto-voyager");
    expect(useMapStore.getState().basemapOverlays).toEqual(["esri-satellite"]);
    expect(useMapStore.getState().cesiumBasemapId).toBe("carto-positron");
    expect(useMapStore.getState().activeLayerIds).toEqual(new Set(["weather-wind"]));
    cleanup();
    useMapStore.getState().setActiveBasemap("carto-positron");
    render(<CesiumControls />);
    expect((screen.getByRole("combobox", {name:"三维底图"}) as HTMLSelectElement).value).toBe("carto-positron");
    const stored = JSON.parse(localStorage.getItem("ggip-map-settings") || "{}");
    expect(stored.state.cesiumBasemapId).toBe("carto-positron");
    expect(stored.state.activeBasemapId).toBe("carto-positron");
  });
});
