/**
 * 「区域数据导出」共用的纯格式转换函数——GeoJSON → KML、高程网格 → ESRI ASCII
 * Grid（.asc）、路网/行政区划的 Overpass QL 查询构造。全部不依赖 DOM，可测试；
 * 实际的网络请求（Overpass POST / 高程网格 GET）在组件里发起。
 */

export interface GeoJsonFeature {
  type: "Feature";
  geometry: { type: string; coordinates: any };
  properties: Record<string, unknown> | null;
}

export interface GeoJsonFeatureCollection {
  type: "FeatureCollection";
  features: GeoJsonFeature[];
}

// ── Overpass QL 查询构造（路网 / 行政区划）───────────────────────────────────

/** 后端 /osint/overpass 只接受 3 位小数以内、明确落在合法范围的 bbox，避免因浮点尾数被拒。 */
function fmtCoord(n: number): string {
  return n.toFixed(6);
}

export interface OverpassBBox {
  west: number;
  south: number;
  east: number;
  north: number;
}

/** 路网：全部带 highway 标签的 way。 */
export function buildRoadsOverpassQuery(bbox: OverpassBBox): string {
  const { south: s, west: w, north: n, east: e } = bbox;
  return `[out:json][timeout:25];(way["highway"](${fmtCoord(s)},${fmtCoord(w)},${fmtCoord(n)},${fmtCoord(e)}););out geom;`;
}

/** 行政区划：带 boundary=administrative 且有 admin_level 标签的 relation。 */
export function buildAdminBoundaryOverpassQuery(bbox: OverpassBBox): string {
  const { south: s, west: w, north: n, east: e } = bbox;
  return `[out:json][timeout:25];(relation["boundary"="administrative"]["admin_level"](${fmtCoord(s)},${fmtCoord(w)},${fmtCoord(n)},${fmtCoord(e)}););out geom;`;
}

// ── GeoJSON → KML ────────────────────────────────────────────────────────────

function xmlEscape(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}

function coordsToKml(coords: number[]): string {
  return coords.slice(0, 2).join(",");
}

function ringToKmlCoords(ring: number[][]): string {
  return ring.map((c) => coordsToKml(c)).join(" ");
}

function geometryToKml(geom: GeoJsonFeature["geometry"]): string | null {
  switch (geom.type) {
    case "Point":
      return `<Point><coordinates>${coordsToKml(geom.coordinates)}</coordinates></Point>`;
    case "LineString":
      return `<LineString><coordinates>${ringToKmlCoords(geom.coordinates)}</coordinates></LineString>`;
    case "MultiLineString":
      return `<MultiGeometry>${(geom.coordinates as number[][][])
        .map((line) => `<LineString><coordinates>${ringToKmlCoords(line)}</coordinates></LineString>`)
        .join("")}</MultiGeometry>`;
    case "Polygon": {
      const rings = geom.coordinates as number[][][];
      const outer = `<outerBoundaryIs><LinearRing><coordinates>${ringToKmlCoords(rings[0])}</coordinates></LinearRing></outerBoundaryIs>`;
      const inner = rings.slice(1).map((r) => `<innerBoundaryIs><LinearRing><coordinates>${ringToKmlCoords(r)}</coordinates></LinearRing></innerBoundaryIs>`).join("");
      return `<Polygon>${outer}${inner}</Polygon>`;
    }
    case "MultiPolygon": {
      const polys = geom.coordinates as number[][][][];
      return `<MultiGeometry>${polys.map((rings) => {
        const outer = `<outerBoundaryIs><LinearRing><coordinates>${ringToKmlCoords(rings[0])}</coordinates></LinearRing></outerBoundaryIs>`;
        const inner = rings.slice(1).map((r) => `<innerBoundaryIs><LinearRing><coordinates>${ringToKmlCoords(r)}</coordinates></LinearRing></innerBoundaryIs>`).join("");
        return `<Polygon>${outer}${inner}</Polygon>`;
      }).join("")}</MultiGeometry>`;
    }
    default:
      return null;
  }
}

/** 从要素属性里挑一个看起来像名称的字段作为 Placemark 的 <name>，找不到就留空。 */
function pickPlacemarkName(props: Record<string, unknown> | null): string {
  if (!props) return "";
  for (const key of ["name", "name_zh", "name_en", "NAME", "NAME_ZH", "highway", "ref"]) {
    const v = props[key];
    if (typeof v === "string" && v) return v;
  }
  return "";
}

export function geojsonToKml(fc: GeoJsonFeatureCollection, documentName: string): string {
  const placemarks = fc.features.map((f) => {
    const kmlGeom = geometryToKml(f.geometry);
    if (!kmlGeom) return "";
    const name = pickPlacemarkName(f.properties);
    const nameTag = name ? `<name>${xmlEscape(name)}</name>` : "";
    const extended = f.properties && Object.keys(f.properties).length
      ? `<ExtendedData>${Object.entries(f.properties)
          .filter(([, v]) => v !== null && v !== undefined)
          .map(([k, v]) => `<Data name="${xmlEscape(k)}"><value>${xmlEscape(String(v))}</value></Data>`)
          .join("")}</ExtendedData>`
      : "";
    return `<Placemark>${nameTag}${extended}${kmlGeom}</Placemark>`;
  }).filter(Boolean).join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
<Document>
<name>${xmlEscape(documentName)}</name>
${placemarks}
</Document>
</kml>
`;
}

// ── 高程网格 → ESRI ASCII Grid（.asc）───────────────────────────────────────

export interface ElevationGridResult {
  /** rows[0] 是选区最南一行，逐行往北——与后端 /osint/elevation-grid 的原始语义一致。 */
  rows: (number | null)[][];
  bbox: [number, number, number, number]; // w,s,e,n
  cols: number;
  rowsN: number;
}

const ASCII_GRID_NODATA = -9999;

/**
 * 生成 ESRI ASCII Grid 文本。规范要求从北到南书写（第一行是最北一行），
 * 而后端网格是从南到北排列的，这里负责反转；cellsize 取经度方向间距
 * （调用方应保证行列数已按选区宽高比换算，使经纬两个方向间距基本一致，
 * 否则网格在非等距投影下会轻微变形——纯地理网格本身没有严格意义上的
 * "正方形像元"，这是所有基于经纬度直接出网格文件的通用局限，不是本函数的 bug）。
 */
export function buildAsciiGrid(grid: ElevationGridResult): string {
  const { rows, bbox, cols, rowsN } = grid;
  const [w, s, e] = bbox;
  const cellsize = (e - w) / Math.max(1, cols - 1);
  const header = [
    `ncols         ${cols}`,
    `nrows         ${rowsN}`,
    `xllcorner     ${w}`,
    `yllcorner     ${s}`,
    `cellsize      ${cellsize}`,
    `NODATA_value  ${ASCII_GRID_NODATA}`,
  ].join("\n");

  const northToSouth = [...rows].reverse();
  const body = northToSouth
    .map((row) => row.map((v) => (v === null || v === undefined ? ASCII_GRID_NODATA : Math.round(v * 10) / 10)).join(" "))
    .join("\n");

  return `${header}\n${body}\n`;
}

/**
 * 点在多边形内判定（射线法，经纬度平面近似，选区通常不大，不做球面修正）。
 * 与 SpatialQuery.tsx 里同名逻辑独立实现（项目约定：工具之间不共享这类
 * 小工具函数，保持各自独立好懂，见 disaster-sim-frontend-pattern 的既有取舍）。
 */
export function pointInPolygon(lon: number, lat: number, ring: number[][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** 多边形圈选时，把落在形状之外的网格点清空为 NODATA——矩形选区不需要这一步（形状即裁切框）。 */
export function clipGridToPolygonByCenters(grid: ElevationGridResult, polygon: number[][]): ElevationGridResult {
  const [w, s, e, n] = grid.bbox;
  const lons = Array.from({ length: grid.cols }, (_, i) => w + (e - w) * (grid.cols > 1 ? i / (grid.cols - 1) : 0));
  const lats = Array.from({ length: grid.rowsN }, (_, j) => s + (n - s) * (grid.rowsN > 1 ? j / (grid.rowsN - 1) : 0));
  const rows = grid.rows.map((row, j) => row.map((v, i) => (pointInPolygon(lons[i], lats[j], polygon) ? v : null)));
  return { ...grid, rows };
}

/**
 * 按目标网格边长（较长的一边取该值）与选区宽高比，反推行列数，让经纬两个
 * 方向的像元间距尽量接近（避免用户随意指定行列数导致网格明显被拉伸）。
 */
export function computeGridDimensions(bbox: OverpassBBox, targetLongSide: number): { cols: number; rows: number } {
  const dLon = Math.max(1e-9, bbox.east - bbox.west);
  const dLat = Math.max(1e-9, bbox.north - bbox.south);
  const aspect = dLon / dLat; // >1 => 更宽
  if (aspect >= 1) {
    const cols = targetLongSide;
    const rows = Math.max(4, Math.round(targetLongSide / aspect));
    return { cols, rows };
  }
  const rows = targetLongSide;
  const cols = Math.max(4, Math.round(targetLongSide * aspect));
  return { cols, rows };
}
