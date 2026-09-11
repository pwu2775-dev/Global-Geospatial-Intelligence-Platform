import { describe, expect, it } from "vitest";
import { bboxToPolygon } from "./vantorGeometry";

describe("bboxToPolygon", () => {
  it("将 west/south/east/north 边界框转换为闭合矩形 Polygon", () => {
    expect(bboxToPolygon([100, 10, 120, 30])).toEqual({
      type: "Polygon",
      coordinates: [[
        [100, 10], [120, 10], [120, 30], [100, 30], [100, 10],
      ]],
    });
  });
});
