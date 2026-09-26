/** @vitest-environment jsdom */

import { beforeEach, describe, expect, it } from "vitest";
import { PLOT_LAYER_ID, usePlotStore, toFeatureCollection, parsePlotGeoJSON } from "./plotStore";
import { useMapStore } from "./mapStore";

const reset = () => {
  usePlotStore.setState({ items: [], selectedId: null });
  useMapStore.getState().setActiveLayers(["aircraft"]);
};

describe("plotStore", () => {
  beforeEach(reset);

  it("添加军标：保留坐标与SIDC，默认友军，并自动打开标绘图层", () => {
    const it1 = usePlotStore.getState().addSymbol([116.4, 39.9], { sidc: "10031000001211000000", label: "一营" });
    expect(it1.kind).toBe("symbol");
    expect(it1.coords).toEqual([[116.4, 39.9]]);
    expect(it1.label).toBe("一营");
    expect(useMapStore.getState().activeLayerIds.has(PLOT_LAYER_ID)).toBe(true);
  });

  it("线要素至少2点、面要素至少3点，不足则拒绝", () => {
    const s = usePlotStore.getState();
    expect(s.addLine([[0, 0]])).toBeNull();
    expect(s.addPolygon([[0, 0], [1, 1]])).toBeNull();
    expect(usePlotStore.getState().items).toHaveLength(0);
    expect(s.addLine([[0, 0], [1, 1]])).not.toBeNull();
    expect(s.addPolygon([[0, 0], [1, 0], [1, 1]])).not.toBeNull();
  });

  it("更新属性、切换可见、删除、清空", () => {
    const s = usePlotStore.getState();
    const a = s.addText([1, 1], "标题")!;
    s.update(a.id, { label: "新标题", color: "#ff0000" });
    expect(usePlotStore.getState().items[0]).toMatchObject({ label: "新标题", color: "#ff0000" });
    s.toggleHidden(a.id);
    expect(usePlotStore.getState().items[0].hidden).toBe(true);
    s.remove(a.id);
    expect(usePlotStore.getState().items).toHaveLength(0);
    s.addText([1, 1], "x"); s.clear();
    expect(usePlotStore.getState().items).toHaveLength(0);
  });

  it("toFeatureCollection 跳过隐藏项，面要素自动闭合", () => {
    const s = usePlotStore.getState();
    s.addPolygon([[0, 0], [1, 0], [1, 1]]);
    const h = s.addLine([[0, 0], [2, 2]])!;
    s.toggleHidden(h.id);
    const fc = toFeatureCollection(usePlotStore.getState().items);
    expect(fc.features).toHaveLength(1);
    const ring = (fc.features[0].geometry as GeoJSON.Polygon).coordinates[0];
    expect(ring[0]).toEqual(ring[ring.length - 1]);
    expect(ring).toHaveLength(4);
  });

  it("导出再导入无损（含军标、线箭头、面样式）", () => {
    const s = usePlotStore.getState();
    s.addSymbol([10, 20], { sidc: "10061000001211000000", label: "敌" });
    s.addLine([[0, 0], [1, 1], [2, 0]], { arrow: true, color: "#00ff00", label: "进攻路线" });
    s.addPolygon([[0, 0], [1, 0], [1, 1]], { fillOpacity: 0.4, label: "集结区" });
    const fc = toFeatureCollection(usePlotStore.getState().items, { includeHidden: true });
    const back = parsePlotGeoJSON(JSON.parse(JSON.stringify(fc)));
    expect(back).toHaveLength(3);
    expect(back.find((x) => x.kind === "line")).toMatchObject({ arrow: true, color: "#00ff00", label: "进攻路线" });
    expect(back.find((x) => x.kind === "polygon")).toMatchObject({ fillOpacity: 0.4, label: "集结区" });
    expect(back.find((x) => x.kind === "symbol")).toMatchObject({ sidc: "10061000001211000000" });
  });

  it("导入外部普通GeoJSON（无ggip属性）时按几何类型降级为线/面/文字点", () => {
    const items = parsePlotGeoJSON({
      type: "FeatureCollection",
      features: [
        { type: "Feature", geometry: { type: "Point", coordinates: [1, 2] }, properties: { name: "P" } },
        { type: "Feature", geometry: { type: "LineString", coordinates: [[0, 0], [1, 1]] }, properties: {} },
        { type: "Feature", geometry: { type: "Polygon", coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] }, properties: {} },
        { type: "Feature", geometry: { type: "MultiPoint", coordinates: [[0, 0]] }, properties: {} },
      ],
    });
    expect(items.map((x) => x.kind)).toEqual(["text", "line", "polygon"]);
    expect(items[0].label).toBe("P");
  });

  it("非法导入内容抛出可读错误", () => {
    expect(() => parsePlotGeoJSON({ foo: 1 })).toThrow(/GeoJSON/);
  });
});
