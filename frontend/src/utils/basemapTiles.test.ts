/** 多底图叠加：瓦片配置解析 + store 守卫。 */

import { describe, expect, it, beforeEach } from "vitest";
import { GLOBAL_SATELLITE_ID } from "./globalSatellite";
import { basemapOverlayParts, isOverlayableBasemap, WAYBACK_ID } from "./basemapTiles";
import { useMapStore } from "../store/mapStore";

describe("basemapOverlayParts", () => {
  it("普通栅格底图返回单段瓦片描述", () => {
    const p = basemapOverlayParts("esri-satellite")!;
    expect(p).toHaveLength(1);
    expect(p[0].tiles[0]).toContain("World_Imagery");
    expect(p[0].maxzoom).toBeUndefined();
  });

  it("Wayback 段 URL 含批次号；换批次后 URL 随之变化（模板不可变→必须拆重建）", () => {
    const a = basemapOverlayParts(WAYBACK_ID, 26334)!;
    const b = basemapOverlayParts(WAYBACK_ID, 20000)!;
    expect(a[0].tiles[0]).toContain("/26334/");
    expect(b[0].tiles[0]).toContain("/20000/");
    expect(a[0].tiles[0]).not.toBe(b[0].tiles[0]);
    expect(basemapOverlayParts(WAYBACK_ID, undefined)![0].tiles[0]).toContain("/26334/"); // 兜底批次
  });

  it("全球高清卫星是 远景/近景 两段，近景带 minzoom 与渐显 paint", () => {
    const p = basemapOverlayParts(GLOBAL_SATELLITE_ID)!;
    expect(p.length).toBeGreaterThanOrEqual(2);
    expect(p[0].maxzoom).toBe(14);
    const detail = p.find((x) => x.minzoom === 6);
    expect(detail).toBeTruthy();
    expect(detail!.paint).toBeTruthy();
  });

  it("矢量样式类返回 null（不可叠加）", () => {
    expect(basemapOverlayParts("carto-dark")).toBeNull();
    expect(basemapOverlayParts("maptiler-satellite")).toBeNull();
    expect(basemapOverlayParts("不存在")).toBeNull();
  });
});

describe("isOverlayableBasemap", () => {
  it("栅格类 true（含 GIBS/GSI/OSM/Bing/天地图卫星/路网栅格叠加/Wayback/全球卫星），矢量类 false", () => {
    for (const id of ["esri-satellite", "gibs-truecolor", "gsi-pale", "osm-standard", "bing-satellite", "tianditu-satellite", "carto-dark-raster", "carto-positron-raster", "carto-voyager-raster", WAYBACK_ID, GLOBAL_SATELLITE_ID]) {
      expect(isOverlayableBasemap(id)).toBe(true);
    }
    for (const id of ["carto-dark", "carto-positron", "carto-voyager", "maptiler-terrain"]) {
      expect(isOverlayableBasemap(id)).toBe(false);
    }
  });
});

describe("mapStore 多底图叠加守卫", () => {
  beforeEach(() => {
    useMapStore.getState().resetGridStyles?.(); // 复用既有重置无副作用
    useMapStore.setState({ basemapOverlays: [], basemapOpacity: {} });
  });

  it("叠加开关：加入有序列表、再点移除并清其不透明度", () => {
    const st = useMapStore.getState();
    st.toggleBasemapOverlay("esri-satellite");
    st.toggleBasemapOverlay("osm-standard");
    let s = useMapStore.getState();
    expect(s.basemapOverlays).toEqual(["esri-satellite", "osm-standard"]);
    st.setBasemapOpacity("esri-satellite", 0.4);
    useMapStore.getState().toggleBasemapOverlay("esri-satellite");
    s = useMapStore.getState();
    expect(s.basemapOverlays).toEqual(["osm-standard"]);
    expect(s.basemapOpacity["esri-satellite"]).toBeUndefined();
  });

  it("底层不可叠加自身；矢量类不可叠加；设为底层时从叠加清单剔除", () => {
    const st = useMapStore.getState();
    st.toggleBasemapOverlay("osm-standard");
    st.toggleBasemapOverlay("osm-standard"); // 移除
    st.toggleBasemapOverlay("carto-dark");   // 矢量 → no-op
    expect(useMapStore.getState().basemapOverlays).toEqual([]);
    st.toggleBasemapOverlay("esri-satellite");
    useMapStore.getState().setActiveBasemap("esri-satellite"); // 升为底层
    expect(useMapStore.getState().basemapOverlays).toEqual([]);
    expect(useMapStore.getState().activeBasemapId).toBe("esri-satellite");
    // 当前底层再点叠加 → no-op（UI 也不显示该按钮，这里是双保险）
    useMapStore.getState().toggleBasemapOverlay("esri-satellite");
    expect(useMapStore.getState().basemapOverlays).toEqual([]);
  });

  it("不透明度钳制 0–1", () => {
    useMapStore.getState().setBasemapOpacity("osm-standard", 1.7);
    expect(useMapStore.getState().basemapOpacity["osm-standard"]).toBe(1);
    useMapStore.getState().setBasemapOpacity("osm-standard", -0.2);
    expect(useMapStore.getState().basemapOpacity["osm-standard"]).toBe(0);
  });
});
