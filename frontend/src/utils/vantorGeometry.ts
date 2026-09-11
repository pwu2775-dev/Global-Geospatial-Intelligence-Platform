export type Bbox = [number, number, number, number];

/** 将 [west, south, east, north] 转为 MapLibre 可渲染的闭合矩形。 */
export function bboxToPolygon([west, south, east, north]: Bbox): GeoJSON.Polygon {
  return {
    type: "Polygon",
    coordinates: [[[west, south], [east, south], [east, north], [west, north], [west, south]]],
  };
}
