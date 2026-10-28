import { beforeEach, describe, expect, it } from "vitest";
import { useImportStore, type ImportLayer } from "./importStore";

function layer(partial: Partial<ImportLayer>): ImportLayer {
  return {
    id: "import-a",
    name: "路网",
    visible: true,
    color: "#5ec8ff",
    lineWidth: 2,
    fillOpacity: 0.25,
    pointRadius: 5,
    styledBy: null,
    labelField: null,
    data: { type: "FeatureCollection", features: [] },
    count: 0,
    bounds: null,
    geomTypes: ["LineString"],
    propertyKeys: [],
    createdAt: 0,
    ...partial,
  };
}

describe("importStore", () => {
  beforeEach(() => {
    useImportStore.setState({ layers: [], selectedId: null, panelOpen: false, persistWarned: false });
  });

  it("add 后选中新图层", () => {
    const l = layer({ id: "x1" });
    useImportStore.getState().add(l);
    expect(useImportStore.getState().layers.map((x) => x.id)).toEqual(["x1"]);
    expect(useImportStore.getState().selectedId).toBe("x1");
  });

  it("update 只改目标图层，name/样式生效", () => {
    useImportStore.getState().add(layer({ id: "a" }));
    useImportStore.getState().add(layer({ id: "b", name: "边界" }));
    useImportStore.getState().update("a", { color: "#ff5a5a", lineWidth: 4 });
    const a = useImportStore.getState().layers.find((x) => x.id === "a")!;
    expect(a.color).toBe("#ff5a5a");
    expect(a.lineWidth).toBe(4);
    expect(useImportStore.getState().layers.find((x) => x.id === "b")!.name).toBe("边界");
  });

  it("toggleVisible 翻转、remove 删除并清空选中", () => {
    useImportStore.getState().add(layer({ id: "a" }));
    useImportStore.getState().toggleVisible("a");
    expect(useImportStore.getState().layers[0].visible).toBe(false);
    useImportStore.getState().remove("a");
    expect(useImportStore.getState().layers).toEqual([]);
    expect(useImportStore.getState().selectedId).toBeNull();
  });

  it("panelOpen 可开关", () => {
    useImportStore.getState().setPanelOpen(true);
    expect(useImportStore.getState().panelOpen).toBe(true);
  });
});