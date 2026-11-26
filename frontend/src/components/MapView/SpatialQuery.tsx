/**
 * 可见要素统计：矩形框选 / 圆形半径选 / 多边形 → 统计区内「当前已渲染」的实体 + 密度热力图。
 *
 * 重要边界：统计基于 map.queryRenderedFeatures()，只能覆盖当前缩放级别下已加载、
 * 可见并实际绘制到画布上的要素，不是该区域的完整数据集（未做后端空间查询）。
 * 缩放、平移、图层开关都会改变统计结果，因此 UI 上必须明确标注该口径与统计时的 zoom。
 *
 * 结果面板位于屏幕下方中部（左右侧栏之间）。
 *
 * 多语言：文案走 SPATIAL_QUERY_TEXT 三语目录（useCatalog 渲染期取词，模块顶层
 * 绝不调用）；图层标签按 layerId 用 SPATIAL_QUERY_SOURCE_TEXT 映射，查不到
 * 回退后端/图层原始字符串；数字与单位随语言（Intl）。
 */

import { useEffect, useRef, useState, useCallback } from "react";
import maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useMapStore } from "../../store/mapStore";
import { useLanguage } from "../../i18n";
import { formatNumber } from "../../i18n/format";
import { textOf, useCatalog } from "../../i18n/catalog";
import { SPATIAL_QUERY_TEXT, SPATIAL_QUERY_SOURCE_TEXT } from "../../i18n/catalogs/spatialQueryUi";
import { P6A_MAP_POPUPS } from "../../i18n/catalogs/p6aMapPopups";
import { styleReady } from "../../utils/styleReady";
import {
  analyzeRegionPoints,
  nearestCrossSourcePairs,
  spatialPointsFromFeature,
  type SpatialAnalysisPoint,
} from "../../utils/spatialAnalysis";

const SHAPE_SRC = "ggip-query-shape";
const SHAPE_FILL = "ggip-query-fill";
const SHAPE_LINE = "ggip-query-line";
const HEAT_SRC = "ggip-query-heat";
const HEAT_LYR = "ggip-query-heat-layer";

// 可统计的当前已渲染图层：[layerId, 标签, 去重键]。
// 同一业务实体由点/面双重渲染时按业务键跨图层去重，避免区域统计重复计数。
// 中文标签仅作回退：界面显示走 SPATIAL_QUERY_SOURCE_TEXT 的 id→译名映射。
const COUNT_LAYERS: [string, string, string, string?][] = [
  ["ggip-aircraft-layer", "spatialLayerCivilAircraft", "icao24", "callsign"],
  ["ggip-mil-ac-layer", "spatialLayerMilitaryAircraft", "hex", "callsign"],
  ["ggip-ships-layer", "spatialLayerShipsMoving", "mmsi", "name"],
  ["ggip-ships-layer-stopped", "spatialLayerShipsStopped", "mmsi", "name"],
  ["ggip-sats-layer", "spatialLayerSatellites", "norad", "name"],
  ["ggip-quakes-layer", "spatialLayerEarthquakes", "_c", "place"],
  ["osint-volcanoes-flyr", "spatialLayerVolcanoes", "Volcano_Name"],
  ["osint-cyber-flyr", "spatialLayerBotnetC2", "ip"],
  ["osint-outages-flyr", "spatialLayerInternetOutages", "_c", "country"],
  ["osint-gdelt-flyr", "spatialLayerNewsHotspots", "url", "name"],
  ["ggip-acled-layer", "spatialLayerConflictEvents", "id", "event_type"],
  ["ggip-reliefweb-layer", "spatialLayerHumanitarianEvents", "id", "title"],
  ["ggip-who-layer", "spatialLayerDiseaseEvents", "id", "title"],
  ["strategic-datacenters-flyr", "spatialLayerDataCenters", "name"],
  ["strategic-nuclear-flyr", "spatialLayerNuclearPlants", "name"],
  ["mil-bases-flyr", "spatialLayerMilitaryBases", "name"],
  ["mil-nuclear-flyr", "spatialLayerMilitaryNuclear", "name"],
  ["space-launch-flyr", "spatialLayerSpaceports", "name"],
  ["oim-sub-pt", "spatialLayerSubstations", "_feature", "name"],
  ["oim-plant-pt", "spatialLayerPowerPlants", "_feature", "name"],
  ["oim-tel-dc", "spatialLayerTelecomDataCenters", "_feature", "name"],
  ["oim-water-pt", "spatialLayerWaterFacilities", "_feature", "name"],
  ["oim-petro-well", "spatialLayerOilGasWells", "_feature", "name"],
  ["ggip-op-pt", "spatialLayerOsmPoints", "id", "name"],
  ["ggip-op-fill", "spatialLayerOsmPolygons", "id", "name"],
];
const HEAT_LAYERS = ["ggip-aircraft-layer", "ggip-mil-ac-layer", "ggip-ships-layer", "ggip-ships-layer-stopped"];
const NEARBY_THRESHOLD_KM = 25;
const NEARBY_PAIR_LIMIT = 12;

/** 图层 id → 当前语言标签；查不到目录时回退 COUNT_LAYERS 里的中文字符串。 */
function sourceLabel(lang: ReturnType<typeof useLanguage>, layerId: string, key: string): string {
  const row = SPATIAL_QUERY_SOURCE_TEXT[layerId];
  if (row) return row[lang] || row["zh-CN"];
  return textOf(lang, P6A_MAP_POPUPS[key], "p6aMapPopups", key, key);
}

const toRad = (x: number) => (x * Math.PI) / 180;
function haversine(a: number[], b: number[]): number {
  const R = 6371000;
  const dLat = toRad(b[1] - a[1]), dLng = toRad(b[0] - a[0]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a[1])) * Math.cos(toRad(b[1])) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
// 球面多边形面积（环路）
function ringArea(pts: number[][]): number {
  if (pts.length < 3) return 0;
  const R = 6378137; let total = 0;
  for (let i = 0; i < pts.length; i++) {
    const [lng1, lat1] = pts[i], [lng2, lat2] = pts[(i + 1) % pts.length];
    total += toRad(lng2 - lng1) * (2 + Math.sin(toRad(lat1)) + Math.sin(toRad(lat2)));
  }
  return Math.abs((total * R * R) / 2);
}
// 点在多边形内（射线法）
function pip(pt: number[], poly: number[][]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1];
    if (((yi > pt[1]) !== (yj > pt[1])) && (pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi)) inside = !inside;
  }
  return inside;
}

type Shape =
  | { type: "rect"; a: number[]; b: number[] }
  | { type: "circle"; c: number[]; edge: number[] }
  | { type: "polygon"; pts: number[][] };

interface Result {
  counts: [string, string, number][]; total: number; area: number; heat: number;
  ac: { n: number; avgAlt: number; maxAlt: number; avgSpd: number } | null;
  shipBy: [string, number][];
  density: number;
  zoom: number;
  perimeter: number;
  region: ReturnType<typeof analyzeRegionPoints>;
  links: ReturnType<typeof nearestCrossSourcePairs>;
}

// 右键菜单"查询附近要素"的固定查询半径。
const POINT_QUERY_RADIUS_M = 5000;

export default function SpatialQuery() {
  const map = useMap();
  const queryMode = useMapStore((s) => s.queryMode);
  const setQueryMode = useMapStore((s) => s.setQueryMode);
  const modeRef = useRef(queryMode); modeRef.current = queryMode;
  const pointQueryRequest = useMapStore((s) => s.pointQueryRequest);
  const language = useLanguage();
  const tx = useCatalog(SPATIAL_QUERY_TEXT, "spatialQuery");

  const [, setShape] = useState<Shape | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [hint, setHint] = useState("");

  const clearAll = useCallback(() => {
    if (!map) return;
    for (const id of [HEAT_LYR, SHAPE_LINE, SHAPE_FILL]) if (map.getLayer(id)) map.removeLayer(id);
    for (const id of [HEAT_SRC, SHAPE_SRC]) if (map.getSource(id)) map.removeSource(id);
    setShape(null); setResult(null);
  }, [map]);

  // 选区 → 多边形 + 面积
  const shapeToPoly = (s: Shape): { poly: number[][]; area: number; center: [number, number]; perimeter: number } => {
    if (s.type === "rect") {
      const [aw, ae] = [Math.min(s.a[0], s.b[0]), Math.max(s.a[0], s.b[0])];
      const [as_, an] = [Math.min(s.a[1], s.b[1]), Math.max(s.a[1], s.b[1])];
      const horizontal = haversine([aw, as_], [ae, as_]);
      const vertical = haversine([aw, as_], [aw, an]);
      return {
        poly: [[aw, as_], [ae, as_], [ae, an], [aw, an], [aw, as_]],
        area: horizontal * vertical,
        center: [(aw + ae) / 2, (as_ + an) / 2],
        perimeter: 2 * (horizontal + vertical),
      };
    }
    if (s.type === "polygon") {
      const poly = [...s.pts];
      if (poly.length > 1) poly.push(poly[0]);
      const perimeter = poly.slice(1).reduce((sum, point, index) => sum + haversine(poly[index], point), 0);
      return {
        poly,
        area: ringArea(s.pts),
        center: [
          s.pts.reduce((sum, point) => sum + point[0], 0) / s.pts.length,
          s.pts.reduce((sum, point) => sum + point[1], 0) / s.pts.length,
        ],
        perimeter,
      };
    }
    const r = haversine(s.c, s.edge);
    const poly: number[][] = [];
    for (let i = 0; i <= 64; i++) {
      const ang = (i / 64) * 2 * Math.PI;
      const dLat = (r * Math.cos(ang)) / 111320;
      const dLng = (r * Math.sin(ang)) / (111320 * Math.cos(toRad(s.c[1])));
      poly.push([s.c[0] + dLng, s.c[1] + dLat]);
    }
    return { poly, area: Math.PI * r * r, center: [s.c[0], s.c[1]], perimeter: 2 * Math.PI * r };
  };

  // 实时绘制选区（拖动预览，不统计）
  const drawShape = useCallback((s: Shape) => {
    if (!map || !styleReady(map)) return;
    const { poly } = shapeToPoly(s);
    const data: GeoJSON.Feature = { type: "Feature", geometry: { type: "Polygon", coordinates: [poly] }, properties: {} };
    const src = map.getSource(SHAPE_SRC) as maplibregl.GeoJSONSource | undefined;
    if (src) { src.setData(data); return; }
    map.addSource(SHAPE_SRC, { type: "geojson", data });
    map.addLayer({ id: SHAPE_FILL, type: "fill", source: SHAPE_SRC, paint: { "fill-color": "#28a0c8", "fill-opacity": 0.12 } });
    map.addLayer({ id: SHAPE_LINE, type: "line", source: SHAPE_SRC, paint: { "line-color": "#48c8f0", "line-width": 1.8, "line-dasharray": [2, 1] } });
  }, [map]);

  // 绘制选区 + 运行统计
  const runQuery = useCallback((s: Shape) => {
    if (!map || !styleReady(map)) return;
    const { area, center, perimeter, poly } = shapeToPoly(s);
    drawShape(s);

    // 屏幕查询框
    let box: [maplibregl.PointLike, maplibregl.PointLike];
    if (s.type === "rect") {
      const pa = map.project(s.a as [number, number]); const pb = map.project(s.b as [number, number]);
      box = [[Math.min(pa.x, pb.x), Math.min(pa.y, pb.y)], [Math.max(pa.x, pb.x), Math.max(pa.y, pb.y)]];
    } else if (s.type === "polygon") {
      const sp = s.pts.map((p) => map.project(p as [number, number]));
      box = [[Math.min(...sp.map((p) => p.x)), Math.min(...sp.map((p) => p.y))],
      [Math.max(...sp.map((p) => p.x)), Math.max(...sp.map((p) => p.y))]];
    } else {
      const pc = map.project(s.c as [number, number]); const pe = map.project(s.edge as [number, number]);
      const rpx = Math.hypot(pe.x - pc.x, pe.y - pc.y);
      box = [[pc.x - rpx, pc.y - rpx], [pc.x + rpx, pc.y + rpx]];
    }

    const layersPresent = COUNT_LAYERS.filter(([id]) => map.getLayer(id));
    const feats = layersPresent.length ? map.queryRenderedFeatures(box, { layers: layersPresent.map(([id]) => id) }) : [];

    const containsCoord = (coord: number[]) =>
      s.type === "circle" ? haversine(s.c, coord) <= haversine(s.c, s.edge)
        : pip(coord, poly);
    const seen: Record<string, Set<string>> = {};
    const analysisPoints: SpatialAnalysisPoint[] = [];
    const heatPts: number[][] = [];
    let altSum = 0, altN = 0, altMax = 0, spdSum = 0, spdN = 0;
    const shipByMap: Record<string, number> = {};
    for (const f of feats) {
      const lid = f.layer.id;
      const def = COUNT_LAYERS.find(([id]) => id === lid); if (!def) continue;
      const [,, keyField, labelField] = def;
      const normalized = spatialPointsFromFeature(f as GeoJSON.Feature, lid, keyField, labelField);
      for (const point of normalized) {
        const coord = [point.lon, point.lat];
        if (!containsCoord(coord)) continue;
        const key = keyField === "_c" ? `${coord[0].toFixed(3)},${coord[1].toFixed(3)}` : point.id ?? `${coord[0]},${coord[1]}`;
        const isNew = !seen[lid]?.has(key);
        (seen[lid] ||= new Set()).add(key);
        if (HEAT_LAYERS.includes(lid) && f.geometry.type === "Point") heatPts.push(coord);
        if (!isNew) continue;
        analysisPoints.push(point);
        const p = f.properties as Record<string, unknown> | null;
        if (lid === "ggip-aircraft-layer") {
          const alt = Number(p?.altitude), vel = Number(p?.velocity);
          if (Number.isFinite(alt)) { altSum += alt; altN++; altMax = Math.max(altMax, alt); }
          if (Number.isFinite(vel)) { spdSum += vel * 3.6; spdN++; }
        } else if (lid === "ggip-ships-layer" || lid === "ggip-ships-layer-stopped") {
          const type = String(p?.type_name || ""); shipByMap[type] = (shipByMap[type] || 0) + 1;
        }
      }
    }

    const counts: [string, string, number][] = layersPresent
      .map(([id, label]) => [id, label, seen[id]?.size ?? 0] as [string, string, number])
      .filter(([, , n]) => n > 0);
    const total = counts.reduce((s2, [, , n]) => s2 + n, 0);
    const ac = altN > 0 ? { n: altN, avgAlt: altSum / altN, maxAlt: altMax, avgSpd: spdN > 0 ? spdSum / spdN : 0 } : null;
    const shipBy = Object.entries(shipByMap).sort(([, a], [, b]) => b - a) as [string, number][];
    const density = area > 0 ? (total * 1e10) / area : 0;
    const region = analyzeRegionPoints(analysisPoints, center);
    const links = nearestCrossSourcePairs(analysisPoints, NEARBY_THRESHOLD_KM, NEARBY_PAIR_LIMIT);

    // 密度热力
    if (map.getLayer(HEAT_LYR)) map.removeLayer(HEAT_LYR);
    if (map.getSource(HEAT_SRC)) map.removeSource(HEAT_SRC);
    if (heatPts.length) {
      map.addSource(HEAT_SRC, { type: "geojson", data: { type: "FeatureCollection", features: heatPts.map((c) => ({ type: "Feature", geometry: { type: "Point", coordinates: c }, properties: {} })) } });
      map.addLayer({
        id: HEAT_LYR, type: "heatmap", source: HEAT_SRC,
        paint: {
          "heatmap-radius": ["interpolate", ["linear"], ["zoom"], 2, 8, 10, 28],
          "heatmap-intensity": 1.1,
          "heatmap-opacity": 0.7,
          "heatmap-color": ["interpolate", ["linear"], ["heatmap-density"],
            0, "rgba(0,0,0,0)", 0.2, "#2050ff", 0.4, "#20c0d0", 0.6, "#60ff60", 0.8, "#ffd000", 1, "#ff3000"],
        },
      }, SHAPE_FILL);
    }

    setShape(s);
    setResult({
      counts, total, area, heat: heatPts.length, ac, shipBy, density, zoom: map.getZoom(),
      perimeter, region, links,
    });
  }, [map, drawShape]);

  // 右键菜单"查询附近要素"：不需要用户再拖一次，直接以固定半径跑一次圆形查询。
  useEffect(() => {
    if (!map || !pointQueryRequest) return;
    const { lon, lat } = pointQueryRequest;
    const dLon = POINT_QUERY_RADIUS_M / (111320 * Math.cos(toRad(lat)));
    runQuery({ type: "circle", c: [lon, lat], edge: [lon + dLon, lat] });
    useMapStore.getState().setPointQueryRequest(null);
  }, [map, pointQueryRequest, runQuery]);

  // 按住拖动框选（实时预览）：查询模式下禁用地图平移，鼠标按下→拖动→松开完成
  useEffect(() => {
    if (!map || queryMode === "off") return;
    map.dragPan.disable();
    map.getCanvas().style.cursor = "crosshair";

    // 多边形：单击加顶点，双击完成
    if (queryMode === "polygon") {
      map.doubleClickZoom.disable();
      const pts: number[][] = [];
      const onClick = (e: maplibregl.MapMouseEvent) => {
        const c = [e.lngLat.lng, e.lngLat.lat];
        const last = pts[pts.length - 1];
        if (!last || Math.abs(last[0] - c[0]) + Math.abs(last[1] - c[1]) > 1e-9) pts.push(c);
        drawShape({ type: "polygon", pts: [...pts] });
      };
      const onMoveP = (e: maplibregl.MapMouseEvent) => {
        if (!pts.length) return;
        drawShape({ type: "polygon", pts: [...pts, [e.lngLat.lng, e.lngLat.lat]] });
      };
      const onDbl = (e: maplibregl.MapMouseEvent) => {
        e.preventDefault();
        // dblclick 前的第二次 click 会再落一个几乎重复的顶点，去掉它再查询
        if (pts.length >= 2) {
          const a = pts[pts.length - 2], b = pts[pts.length - 1];
          if (Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) < 1e-6) pts.pop();
        }
        if (pts.length >= 3) runQuery({ type: "polygon", pts: [...pts] });
        else setHint("hintTooFewVertices");
        pts.length = 0;
      };
      map.on("click", onClick); map.on("mousemove", onMoveP); map.on("dblclick", onDbl);
      return () => {
        map.off("click", onClick); map.off("mousemove", onMoveP); map.off("dblclick", onDbl);
        map.dragPan.enable(); map.doubleClickZoom.enable(); map.getCanvas().style.cursor = "";
      };
    }

    let start: number[] | null = null;
    const mk = (a: number[], b: number[]): Shape =>
      modeRef.current === "rect" ? { type: "rect", a, b } : { type: "circle", c: a, edge: b };

    const onDown = (e: maplibregl.MapMouseEvent) => {
      start = [e.lngLat.lng, e.lngLat.lat];
      e.preventDefault();
    };
    const onMove = (e: maplibregl.MapMouseEvent) => {
      if (!start) return;
      drawShape(mk(start, [e.lngLat.lng, e.lngLat.lat]));   // 实时预览选区
    };
    const onUp = (e: maplibregl.MapMouseEvent) => {
      if (!start) return;
      const s0 = start; start = null;
      const cur = [e.lngLat.lng, e.lngLat.lat];
      const d = Math.hypot(map.project(s0 as [number, number]).x - e.point.x, map.project(s0 as [number, number]).y - e.point.y);
      if (d < 6) { setHint("hintTooSmallDrag"); return; }
      runQuery(mk(s0, cur));
    };

    map.on("mousedown", onDown);
    map.on("mousemove", onMove);
    map.on("mouseup", onUp);
    return () => {
      map.off("mousedown", onDown); map.off("mousemove", onMove); map.off("mouseup", onUp);
      map.dragPan.enable(); map.getCanvas().style.cursor = "";
    };
  }, [map, queryMode, drawShape, runQuery]);

  // 切换/退出模式时更新提示（存 catalog id，渲染期翻译）
  useEffect(() => {
    setHint(queryMode === "rect" ? "hintRect" : queryMode === "radius" ? "hintRadius" : queryMode === "polygon" ? "hintPolygon" : "");
  }, [queryMode]);

  if (queryMode === "off" && !result) return null;

  const fmtArea = (m2: number): string =>
    m2 < 1e6 ? `${formatNumber(m2, language)} m²` : `${formatNumber(m2 / 1e6, language)} km²`;
  const fmtLength = (m: number): string =>
    m >= 1000 ? `${formatNumber(m / 1000, language)} km` : `${formatNumber(m, language)} m`;

  return (
    <div style={{
      position: "absolute", bottom: "calc(var(--status-h) + 10px)", left: "calc(50% + 110px)",
      transform: "translateX(-50%)", zIndex: 24, maxWidth: 360, minWidth: 230,
      background: "var(--bg-1)", border: "1px solid var(--border-strong)",
      backdropFilter: "blur(20px)", boxShadow: "var(--shadow)",
    }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "6px 10px", borderBottom: "1px solid var(--border)" }}>
        <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.08em", color: "var(--accent-hi)" }}>
          {tx("title")} {queryMode === "rect" ? tx("modeRect") : queryMode === "radius" ? tx("modeRadius") : queryMode === "polygon" ? tx("modePolygon") : ""}
        </span>
        <div style={{ display: "flex", gap: 8 }}>
          {result && <span onClick={clearAll} style={{ fontSize: 10, color: "var(--text-dim)", cursor: "pointer" }}>{tx("clear")}</span>}
          <span onClick={() => { setQueryMode("off"); }} style={{ fontSize: 12, color: "var(--text-dim)", cursor: "pointer", lineHeight: 1 }}>×</span>
        </div>
      </div>

      <div style={{ padding: "8px 10px" }}>
        {!result && <div style={{ fontSize: 11, color: "var(--text-2)" }}>{hint ? tx(hint) : ""}</div>}
        {result && (
          <>
            <div style={{ display: "flex", gap: 12, marginBottom: 6, fontSize: 11, flexWrap: "wrap" }}>
              <span style={{ color: "var(--text-dim)" }}>{tx("total")} <b style={{ color: "var(--live)", fontFamily: "var(--font-mono)" }}>{formatNumber(result.total, language)}</b></span>
              <span style={{ color: "var(--text-dim)" }}>{tx("area")} <b style={{ color: "var(--text-1)", fontFamily: "var(--font-mono)" }}>{fmtArea(result.area)}</b></span>
              <span style={{ color: "var(--text-dim)" }}>{tx("density")} <b style={{ color: "var(--text-1)", fontFamily: "var(--font-mono)" }}>{result.density.toFixed(1)}</b>{tx("perTenThousandKm2")}</span>
              <span style={{ color: "var(--text-dim)" }}>{tx("perimeter")} <b style={{ color: "var(--text-1)", fontFamily: "var(--font-mono)" }}>{fmtLength(result.perimeter)}</b></span>
              {/* 统计口径依赖缩放级别，必须与数字一同展示 */}
              <span style={{ color: "var(--text-dim)" }}>{tx("statZoom")} <b style={{ color: "var(--text-1)", fontFamily: "var(--font-mono)" }}>Z{result.zoom.toFixed(1)}</b></span>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1px 14px" }}>
              {result.counts.map(([layerId, zhLabel, n]) => (
                <div key={layerId} style={{ display: "flex", justifyContent: "space-between", fontSize: 10, padding: "1px 0" }}>
                  <span style={{ color: "var(--text-2)" }}>{sourceLabel(language, layerId, zhLabel)}</span>
                  <span style={{ color: "var(--text-1)", fontFamily: "var(--font-mono)", fontWeight: 600 }}>{formatNumber(n, language)}</span>
                </div>
              ))}
              {result.counts.length === 0 && <span style={{ fontSize: 10, color: "var(--text-3)" }}>{tx("noCountableEntities")}</span>}
            </div>

            {result.ac && (
              <div style={{ marginTop: 6, paddingTop: 6, borderTop: "1px solid var(--border-2)", fontSize: 10, color: "var(--text-2)" }}>
                <span style={{ color: "var(--accent-hi)", fontWeight: 700 }}>{tx("flights")}</span>
                &nbsp; {tx("avgAltitude")} <b style={{ fontFamily: "var(--font-mono)" }}>{formatNumber(Math.round(result.ac.avgAlt), language)}m</b>
                &nbsp; {tx("maxLabel")} <b style={{ fontFamily: "var(--font-mono)" }}>{formatNumber(Math.round(result.ac.maxAlt), language)}m</b>
                &nbsp; {tx("avgGroundSpeed")} <b style={{ fontFamily: "var(--font-mono)" }}>{formatNumber(Math.round(result.ac.avgSpd), language)}km/h</b>
              </div>
            )}
            {result.shipBy.length > 0 && (
              <div style={{ marginTop: 4, fontSize: 10, color: "var(--text-2)" }}>
                <span style={{ color: "var(--accent-hi)", fontWeight: 700 }}>{tx("shipComposition")}</span>
                &nbsp; {result.shipBy.map(([t, n]) => `${t || tx("emptyTypeName")} ${formatNumber(n, language)}`).join(" · ")}
              </div>
            )}
            {result.region.total > 0 && (
              <div style={{ marginTop: 6, paddingTop: 6, borderTop: "1px solid var(--border-2)", fontSize: 10, color: "var(--text-2)", lineHeight: 1.55 }}>
                <span style={{ color: "var(--accent-hi)", fontWeight: 700 }}>{tx("regionProfile")}</span>
                <span> · {tx("typeCount")} {formatNumber(result.region.sourceCount, language)} · {tx("effectiveDiversity")} {result.region.diversity.toFixed(1)}</span>
                {result.region.dominant && <span> · {tx("dominant")} {sourceLabel(language, result.region.dominant.source, result.region.dominant.source)} {Math.round(result.region.dominant.share * 100)}%</span>}
                <div style={{ marginTop: 2, color: "var(--text-dim)" }}>
                  {tx("centroidSpread")}：{tx("meanDistance")} {result.region.meanDistanceKm.toFixed(1)}km · {tx("farthest")} {result.region.maxDistanceKm.toFixed(1)}km
                </div>
                <div style={{ marginTop: 2, color: "var(--text-dim)" }}>
                  {tx("quadrantsTitle")}：{tx("quadrantNW")} {formatNumber(result.region.quadrants.nw, language)} · {tx("quadrantNE")} {formatNumber(result.region.quadrants.ne, language)} · {tx("quadrantSW")} {formatNumber(result.region.quadrants.sw, language)} · {tx("quadrantSE")} {formatNumber(result.region.quadrants.se, language)}
                </div>
              </div>
            )}

            {result.links.totalWithinThreshold > 0 && (
              <div style={{ marginTop: 6, paddingTop: 6, borderTop: "1px solid var(--border-2)", fontSize: 10, color: "var(--text-2)", lineHeight: 1.55 }}>
                <span style={{ color: "var(--accent-hi)", fontWeight: 700 }}>{tx("crossSourceProximity")}</span>
                <span> · {tx("pairsWithinKm", { km: String(NEARBY_THRESHOLD_KM), n: formatNumber(result.links.totalWithinThreshold, language) })}</span>
                <div style={{ marginTop: 2, color: "var(--text-dim)" }}>
                  {result.links.sourcePairCounts.slice(0, 3).map(([pair, count]) => `${pair} ${formatNumber(count, language)}`).join(" · ")}
                </div>
                <div style={{ marginTop: 2, color: "var(--text-dim)" }}>
                  {tx("closest")}：{result.links.pairs.slice(0, 3).map((pair) => `${sourceLabel(language, pair.sourceA, pair.sourceA)}↔${sourceLabel(language, pair.sourceB, pair.sourceB)} ${pair.distanceKm.toFixed(1)}km`).join(" · ")}
                  {result.links.totalWithinThreshold > result.links.pairs.length && tx("onlyClosestPairs", { n: formatNumber(result.links.pairs.length, language) })}
                </div>
                <div style={{ marginTop: 2, fontSize: 9, color: "var(--text-faint)" }}>{tx("proximityDisclaimer")}</div>
              </div>
            )}

            {result.heat > 0 && <div style={{ fontSize: 9, color: "var(--text-faint)", marginTop: 6 }}>{tx("heatBasis", { n: formatNumber(result.heat, language) })}</div>}
            {/* 固定口径说明：避免把「渲染要素统计」误读为「完整数据集空间分析」 */}
            <div style={{ marginTop: 6, paddingTop: 6, borderTop: "1px solid var(--border-2)", fontSize: 9, lineHeight: 1.5, color: "var(--text-faint)" }}>
              {tx("scopeLine1", { zoom: result.zoom.toFixed(1) })}<br />
              {tx("scopeLine2")}<br />
              {tx("scopeLine3")}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
