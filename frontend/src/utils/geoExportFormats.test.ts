import { describe, expect, it } from "vitest";
import {
  buildRoadsOverpassQuery, buildAdminBoundaryOverpassQuery,
  geojsonToKml, buildAsciiGrid, computeGridDimensions,
  pointInPolygon, clipGridToPolygonByCenters,
  type GeoJsonFeatureCollection, type ElevationGridResult,
} from "./geoExportFormats";

// 与后端 backend/app/api/v1/osint.py 的 _OVERPASS_ENVELOPE / _OVERPASS_SELECTOR
// 原样镜像（仅用于测试校验，不是共享实现）——查询构造函数生成的字符串必须能
// 通过后端校验，否则请求一定会被拒。任何一边改了格式而没同步测试就会挂红。
const OVERPASS_ENVELOPE = /^\[out:json\]\[timeout:(\d+)\];\s*\(\s*(.*?)\s*\);\s*out\s+geom;$/is;
const OVERPASS_SELECTOR = /^(node|way|relation)((?:\[[^[\]\r\n]+\])+?)\(\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*\)$/is;
const FORBIDDEN_FILTER = /\b(?:around|area|bbox|id|newer|user|uid)\s*:/i;

function assertPassesBackendValidation(query: string) {
  expect(query.length).toBeLessThanOrEqual(4096);
  const envelope = OVERPASS_ENVELOPE.exec(query);
  expect(envelope, `envelope 格式不匹配: ${query}`).not.toBeNull();
  expect(Number(envelope![1])).toBeLessThanOrEqual(30);
  const selectors = envelope![2].split(";").map((s) => s.trim()).filter(Boolean);
  expect(selectors.length).toBeGreaterThan(0);
  expect(selectors.length).toBeLessThanOrEqual(12);
  for (const sel of selectors) {
    const m = OVERPASS_SELECTOR.exec(sel);
    expect(m, `selector 不匹配: ${sel}`).not.toBeNull();
    expect(FORBIDDEN_FILTER.test(m![2])).toBe(false);
    const [s, w, n, e] = [m![3], m![4], m![5], m![6]].map(Number);
    expect(s).toBeGreaterThanOrEqual(-90);
    expect(n).toBeLessThanOrEqual(90);
    expect(s).toBeLessThan(n);
    expect(w).toBeGreaterThanOrEqual(-180);
    expect(e).toBeLessThanOrEqual(180);
    expect(w).toBeLessThan(e);
  }
}

describe("buildRoadsOverpassQuery / buildAdminBoundaryOverpassQuery", () => {
  const bbox = { west: 116.3, south: 39.9, east: 116.4, north: 40.0 };

  it("路网查询能通过后端 Overpass 校验规则", () => {
    assertPassesBackendValidation(buildRoadsOverpassQuery(bbox));
  });

  it("行政区划查询能通过后端 Overpass 校验规则", () => {
    assertPassesBackendValidation(buildAdminBoundaryOverpassQuery(bbox));
  });

  it("bbox 顺序按 s,w,n,e 排列（Overpass 约定顺序，不是 w,s,e,n）", () => {
    const q = buildRoadsOverpassQuery(bbox);
    expect(q).toContain(`(${bbox.south.toFixed(6)},${bbox.west.toFixed(6)},${bbox.north.toFixed(6)},${bbox.east.toFixed(6)})`);
  });
});

describe("geojsonToKml", () => {
  it("Point/LineString/Polygon 都能转换出对应的 KML 几何标签", () => {
    const fc: GeoJsonFeatureCollection = {
      type: "FeatureCollection",
      features: [
        { type: "Feature", geometry: { type: "Point", coordinates: [116.1, 39.9] }, properties: { name: "A点" } },
        { type: "Feature", geometry: { type: "LineString", coordinates: [[116.1, 39.9], [116.2, 40.0]] }, properties: { highway: "primary" } },
        { type: "Feature", geometry: { type: "Polygon", coordinates: [[[116.1, 39.9], [116.2, 39.9], [116.2, 40.0], [116.1, 39.9]]] }, properties: null },
      ],
    };
    const kml = geojsonToKml(fc, "测试图层");
    expect(kml).toContain("<Point>");
    expect(kml).toContain("<LineString>");
    expect(kml).toContain("<Polygon>");
    expect(kml).toContain("<outerBoundaryIs>");
    expect((kml.match(/<Placemark>/g) || []).length).toBe(3);
  });

  it("要素名称优先取 name 字段，写入 <name> 标签", () => {
    const fc: GeoJsonFeatureCollection = {
      type: "FeatureCollection",
      features: [{ type: "Feature", geometry: { type: "Point", coordinates: [0, 0] }, properties: { name: "天安门" } }],
    };
    expect(geojsonToKml(fc, "x")).toContain("<name>天安门</name>");
  });

  it("XML 特殊字符被正确转义，不会破坏文档结构", () => {
    const fc: GeoJsonFeatureCollection = {
      type: "FeatureCollection",
      features: [{ type: "Feature", geometry: { type: "Point", coordinates: [0, 0] }, properties: { name: "A & B <C>" } }],
    };
    const kml = geojsonToKml(fc, "x");
    expect(kml).toContain("A &amp; B &lt;C&gt;");
    expect(kml).not.toContain("A & B <C>");
  });

  it("不支持的几何类型跳过而不抛错，仍产出合法文档", () => {
    const fc: GeoJsonFeatureCollection = {
      type: "FeatureCollection",
      features: [{ type: "Feature", geometry: { type: "GeometryCollection", coordinates: [] }, properties: null }],
    };
    expect(() => geojsonToKml(fc, "x")).not.toThrow();
    expect(geojsonToKml(fc, "x")).not.toContain("<Placemark>");
  });
});

describe("buildAsciiGrid", () => {
  const grid: ElevationGridResult = {
    // rows[0] 是最南一行；这里用可辨识的数字方便断言反转是否正确
    rows: [[1, 2], [3, 4], [5, 6]],
    bbox: [100, 20, 101, 22],
    cols: 2,
    rowsN: 3,
  };

  it("文件头字段与网格形状一致", () => {
    const asc = buildAsciiGrid(grid);
    expect(asc).toContain("ncols         2");
    expect(asc).toContain("nrows         3");
    expect(asc).toContain("xllcorner     100");
    expect(asc).toContain("yllcorner     20");
  });

  it("按 ESRI ASCII Grid 规范从北到南书写——第一行数据是原始 rows 的最后一行", () => {
    const asc = buildAsciiGrid(grid);
    const lines = asc.trim().split("\n");
    const dataLines = lines.slice(6); // 6 行文件头之后是数据
    expect(dataLines[0]).toBe("5 6");   // 原始 rows[2]（最北）
    expect(dataLines[2]).toBe("1 2");   // 原始 rows[0]（最南）
  });

  it("缺测点写为 NODATA_value 声明的值", () => {
    const g: ElevationGridResult = { rows: [[null, 1]], bbox: [0, 0, 1, 1], cols: 2, rowsN: 1 };
    const asc = buildAsciiGrid(g);
    expect(asc).toContain("NODATA_value  -9999");
    expect(asc).toContain("-9999 1");
  });
});

describe("pointInPolygon", () => {
  const square = [[0, 0], [2, 0], [2, 2], [0, 2]];

  it("正方形内部的点判定为真", () => {
    expect(pointInPolygon(1, 1, square)).toBe(true);
  });

  it("正方形外部的点判定为假", () => {
    expect(pointInPolygon(3, 3, square)).toBe(false);
    expect(pointInPolygon(-1, 1, square)).toBe(false);
  });
});

describe("clipGridToPolygonByCenters", () => {
  it("三角形只保留形状内的网格点，形状外置为 null", () => {
    // 4x4 网格覆盖 [0,4]x[0,4]，三角形只覆盖左下角
    const rows = Array.from({ length: 4 }, () => [1, 1, 1, 1]);
    const grid: ElevationGridResult = { rows, bbox: [0, 0, 4, 4], cols: 4, rowsN: 4 };
    const triangle = [[0, 0], [0, 4], [4, 0]]; // 覆盖左下三角
    const clipped = clipGridToPolygonByCenters(grid, triangle);

    // 网格点 (0,0)（左下角）在三角形内应保留；(4,4)（右上角，网格最后一行最后一列）在三角形外应清空
    expect(clipped.rows[0][0]).toBe(1);
    expect(clipped.rows[3][3]).toBe(null);
  });

  it("不修改传入的原始网格对象（返回新对象）", () => {
    const grid: ElevationGridResult = { rows: [[1, 1]], bbox: [0, 0, 1, 1], cols: 2, rowsN: 1 };
    const clipped = clipGridToPolygonByCenters(grid, [[0, 0], [1, 0], [1, 1], [0, 1]]);
    expect(clipped).not.toBe(grid);
    expect(grid.rows[0][0]).toBe(1); // 原始对象未被修改
  });
});

describe("computeGridDimensions", () => {
  it("宽大于高的选区，列数取目标边长，行数按比例缩小", () => {
    const { cols, rows } = computeGridDimensions({ west: 0, south: 0, east: 2, north: 1 }, 100);
    expect(cols).toBe(100);
    expect(rows).toBe(50);
  });

  it("高大于宽的选区，行数取目标边长，列数按比例缩小", () => {
    const { cols, rows } = computeGridDimensions({ west: 0, south: 0, east: 1, north: 2 }, 100);
    expect(rows).toBe(100);
    expect(cols).toBe(50);
  });

  it("正方形选区行列相等", () => {
    const { cols, rows } = computeGridDimensions({ west: 0, south: 0, east: 1, north: 1 }, 60);
    expect(cols).toBe(60);
    expect(rows).toBe(60);
  });

  it("行列数不会低于 4（后端最小限制）", () => {
    const { rows } = computeGridDimensions({ west: 0, south: 0, east: 100, north: 1 }, 10);
    expect(rows).toBeGreaterThanOrEqual(4);
  });
});
