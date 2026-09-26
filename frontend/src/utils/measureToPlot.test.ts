import { describe, expect, it } from "vitest";
import { measureToPlot } from "./measureToPlot";

const L = { distance: "Σ 5 km", area: "3 km²" };
describe("measureToPlot", () => {
  it("测距/剖面→线，测面/人群→面，点数不足返回 null", () => {
    expect(measureToPlot("distance", [[0, 0], [1, 1]], null, L)).toMatchObject({ kind: "line", label: "Σ 5 km" });
    expect(measureToPlot("profile", [[0, 0], [1, 1]], null, L)?.kind).toBe("line");
    expect(measureToPlot("area", [[0, 0], [1, 0], [1, 1]], null, L)).toMatchObject({ kind: "polygon", label: "3 km²" });
    expect(measureToPlot("crowd", [[0, 0], [1, 0]], null, L)).toBeNull();
    expect(measureToPlot("distance", [[0, 0]], null, L)).toBeNull();
  });
  it("路线取 OSRM 几何并带公里数标签；无路线返回 null", () => {
    const r = { geometry: { coordinates: [[0, 0], [0.5, 0.2], [1, 1]] }, distance: 12345 };
    expect(measureToPlot("route", [], r, L)).toMatchObject({ kind: "line", label: "路线 12.3 km" });
    expect(measureToPlot("route", [[0, 0], [1, 1]], null, L)).toBeNull();
  });
});
