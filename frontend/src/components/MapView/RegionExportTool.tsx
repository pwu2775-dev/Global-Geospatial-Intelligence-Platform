/**
 * 区域数据导出——框选一块区域（矩形拖拽或多边形点选，与高分影像拼接导出同款
 * 手势，独立实现互不耦合），同一个选区可以分别导出：
 *  - 高程数据：ESRI ASCII Grid（.asc），Open-Meteo 批量高程网格
 *  - 路网 / 行政区划：GeoJSON + KML，Overpass API（复用既有 /osint/overpass
 *    端点，与 OverpassPanel.tsx 走同一条已校验的受限查询通道，不新增后端面）
 *
 * 三类导出各自独立触发、独立状态，互不阻塞；多边形圈选下高程网格按形状裁切
 * （网格点做点在多边形内判定），矢量数据（路网/行政区划）受限于 Overpass
 * 校验规则只接受矩形 bbox，统一按选区外接矩形获取——面板里明确注明这一点，
 * 不假装做了实际未做的裁切。
 */

import { useEffect, useRef, useState, useCallback, useMemo } from "react";
import maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useRegionExportStore, type RegionExportDrawMode } from "../../store/regionExportStore";
import {
  buildRoadsOverpassQuery, buildAdminBoundaryOverpassQuery, geojsonToKml,
  buildAsciiGrid, computeGridDimensions, clipGridToPolygonByCenters,
  type GeoJsonFeatureCollection, type ElevationGridResult, type OverpassBBox,
} from "../../utils/geoExportFormats";
import type { MosaicBBox } from "../../utils/tileMosaic";
import { styleReady } from "../../utils/styleReady";
import { useSiteAnalysisStore } from '../../store/siteAnalysisStore';

const API = ((import.meta as any).env?.VITE_API_BASE_URL || "/api/v1").replace(/\/$/, "");

const SHAPE_SRC = "ggip-regionexport-shape";
const SHAPE_FILL = "ggip-regionexport-fill";
const SHAPE_LINE = "ggip-regionexport-line";

const MAX_SPAN_DEG = 3.0; // 与后端 /osint/overpass、/osint/elevation-grid 的跨度上限一致

// 目标网格长边点数——上限须 ≤ 后端 /osint/elevation-grid 的 cols/rows 上限（90）。
// 2026-09-08 实测 Open-Meteo 免费额度按分钟滑动窗口限流，网格越大（100 点/块）
// 分块越多、耗时越长且更容易触发限流重试，"高"档已是实测能稳定拿到完整数据
// 的上限，不是随手选的整数。
const ELEV_PRESETS: { label: string; target: number }[] = [
  { label: "低（快，约10秒）", target: 25 },
  { label: "中（约30秒）", target: 45 },
  { label: "高（慢，约80秒）", target: 80 },
];

function toRad(x: number): number { return (x * Math.PI) / 180; }
function haversineKm(a: number[], b: number[]): number {
  const R = 6371;
  const dLat = toRad(b[1] - a[1]), dLng = toRad(b[0] - a[0]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a[1])) * Math.cos(toRad(b[1])) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

function rectRing(bbox: MosaicBBox): number[][] {
  return [[bbox.west, bbox.south], [bbox.east, bbox.south], [bbox.east, bbox.north], [bbox.west, bbox.north]];
}

function drawShapePreview(map: maplibregl.Map, points: number[][]): void {
  if (!styleReady(map) || points.length < 2) return;
  const ring = [...points, points[0]];
  const data: GeoJSON.Feature = { type: "Feature", geometry: { type: "Polygon", coordinates: [ring] }, properties: {} };
  const src = map.getSource(SHAPE_SRC) as maplibregl.GeoJSONSource | undefined;
  if (src) { src.setData(data); return; }
  map.addSource(SHAPE_SRC, { type: "geojson", data });
  map.addLayer({ id: SHAPE_FILL, type: "fill", source: SHAPE_SRC, paint: { "fill-color": "#48c8a0", "fill-opacity": 0.1 } });
  map.addLayer({ id: SHAPE_LINE, type: "line", source: SHAPE_SRC, paint: { "line-color": "#60e0b8", "line-width": 1.8, "line-dasharray": [2, 1] } });
}

function clearShapePreview(map: maplibregl.Map): void {
  for (const id of [SHAPE_LINE, SHAPE_FILL]) if (map.getLayer(id)) map.removeLayer(id);
  if (map.getSource(SHAPE_SRC)) map.removeSource(SHAPE_SRC);
}

function fmtBytes(n: number): string {
  if (n < 1024) return `${n}B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)}KB`;
  return `${(n / (1024 * 1024)).toFixed(1)}MB`;
}

function downloadFile(url: string, fileName: string): void {
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.click();
}

async function fetchOverpassGeoJson(query: string): Promise<GeoJsonFeatureCollection> {
  const r = await fetch(`${API}/osint/overpass`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query }),
  });
  const j = await r.json();
  if (j.error) throw new Error(j.error);
  return j as GeoJsonFeatureCollection;
}

export default function RegionExportTool() {
  const map = useMap();
  const drawMode = useRegionExportStore((s) => s.drawMode);
  const bbox = useRegionExportStore((s) => s.bbox);
  const polygon = useRegionExportStore((s) => s.polygon);
  const siteOpen = useSiteAnalysisStore(s => s.open);
  const selectionOwner = useRegionExportStore(s => s.selectionOwner);
  const elevGridTarget = useRegionExportStore((s) => s.elevGridTarget);
  const jobs = useRegionExportStore((s) => s.jobs);
  const setDrawMode = useRegionExportStore((s) => s.setDrawMode);
  const setSelection = useRegionExportStore((s) => s.setSelection);
  const setElevGridTarget = useRegionExportStore((s) => s.setElevGridTarget);
  const updateJob = useRegionExportStore((s) => s.updateJob);
  const resetJob = useRegionExportStore((s) => s.resetJob);
  const reset = useRegionExportStore((s) => s.reset);

  const [hint, setHint] = useState("");
  const lastModeRef = useRef<Exclude<RegionExportDrawMode, "off">>("rect");
  useEffect(() => { if (drawMode !== "off") lastModeRef.current = drawMode; }, [drawMode]);

  const overpassBbox: OverpassBBox | null = bbox;
  const spanDeg = useMemo(() => (bbox ? Math.max(bbox.east - bbox.west, bbox.north - bbox.south) : 0), [bbox]);
  const overSpan = spanDeg > MAX_SPAN_DEG;
  const areaKm2 = useMemo(() => {
    if (!bbox) return 0;
    const w = haversineKm([bbox.west, bbox.south], [bbox.east, bbox.south]);
    const h = haversineKm([bbox.west, bbox.south], [bbox.west, bbox.north]);
    return w * h;
  }, [bbox]);

  // ── 矩形拖拽框选 ─────────────────────────────────────────────────────────
  useEffect(() => {
    if (!map || drawMode !== "rect") return;
    map.dragPan.disable();
    map.getCanvas().style.cursor = "crosshair";
    setHint("在地图上按住并拖动框出矩形区域");

    let start: number[] | null = null;
    const onDown = (e: maplibregl.MapMouseEvent) => { start = [e.lngLat.lng, e.lngLat.lat]; e.preventDefault(); };
    const onMove = (e: maplibregl.MapMouseEvent) => {
      if (!start) return;
      drawShapePreview(map, rectRing({
        west: Math.min(start[0], e.lngLat.lng), east: Math.max(start[0], e.lngLat.lng),
        south: Math.min(start[1], e.lngLat.lat), north: Math.max(start[1], e.lngLat.lat),
      }));
    };
    const onUp = (e: maplibregl.MapMouseEvent) => {
      if (!start) return;
      const s0 = start; start = null;
      const d = Math.hypot(map.project(s0 as [number, number]).x - e.point.x, map.project(s0 as [number, number]).y - e.point.y);
      if (d < 6) return;
      setSelection({
        west: Math.min(s0[0], e.lngLat.lng), east: Math.max(s0[0], e.lngLat.lng),
        south: Math.min(s0[1], e.lngLat.lat), north: Math.max(s0[1], e.lngLat.lat),
      }, null);
    };
    map.on("mousedown", onDown); map.on("mousemove", onMove); map.on("mouseup", onUp);
    return () => {
      map.off("mousedown", onDown); map.off("mousemove", onMove); map.off("mouseup", onUp);
      map.dragPan.enable(); map.getCanvas().style.cursor = "";
    };
  }, [map, drawMode, setSelection]);

  // ── 多边形点选框选 ───────────────────────────────────────────────────────
  useEffect(() => {
    if (!map || drawMode !== "polygon") return;
    map.dragPan.disable();
    map.doubleClickZoom.disable();
    map.getCanvas().style.cursor = "crosshair";
    setHint("单击添加顶点，双击完成（至少 3 个点）");

    const pts: number[][] = [];
    const onClick = (e: maplibregl.MapMouseEvent) => {
      const c = [e.lngLat.lng, e.lngLat.lat];
      const last = pts[pts.length - 1];
      if (!last || Math.abs(last[0] - c[0]) + Math.abs(last[1] - c[1]) > 1e-9) pts.push(c);
      drawShapePreview(map, [...pts]);
    };
    const onMove = (e: maplibregl.MapMouseEvent) => {
      if (!pts.length) return;
      drawShapePreview(map, [...pts, [e.lngLat.lng, e.lngLat.lat]]);
    };
    const onDbl = (e: maplibregl.MapMouseEvent) => {
      e.preventDefault();
      if (pts.length >= 3) {
        const lons = pts.map((p) => p[0]), lats = pts.map((p) => p[1]);
        setSelection({ west: Math.min(...lons), east: Math.max(...lons), south: Math.min(...lats), north: Math.max(...lats) }, [...pts]);
      } else setHint("至少需要 3 个顶点，请继续单击添加");
      pts.length = 0;
    };
    map.on("click", onClick); map.on("mousemove", onMove); map.on("dblclick", onDbl);
    return () => {
      map.off("click", onClick); map.off("mousemove", onMove); map.off("dblclick", onDbl);
      map.dragPan.enable(); map.doubleClickZoom.enable(); map.getCanvas().style.cursor = "";
    };
  }, [map, drawMode, setSelection]);

  useEffect(() => {
    if (!map) return;
    if (selectionOwner === 'site' && !siteOpen && drawMode === 'off') { clearShapePreview(map); return; }
    if (polygon) drawShapePreview(map, polygon);
    else if (bbox) drawShapePreview(map, rectRing(bbox));
    else if (drawMode === "off") clearShapePreview(map);
  }, [map, bbox, polygon, drawMode, selectionOwner, siteOpen]);

  useEffect(() => () => { if (map) clearShapePreview(map); }, [map]);

  // ── 高程数据导出 ─────────────────────────────────────────────────────────
  const runElevation = useCallback(async () => {
    if (!bbox || overSpan) return;
    updateJob("elevation", { status: "running", error: null, progressLabel: "正在获取高程数据…", files: [], featureCount: null });
    try {
      const { cols, rows } = computeGridDimensions(bbox, elevGridTarget);
      const url = `${API}/osint/elevation-grid?bbox=${bbox.west},${bbox.south},${bbox.east},${bbox.north}&cols=${cols}&rows=${rows}`;
      const r = await fetch(url);
      const j = await r.json();
      if (j.error) throw new Error(j.error);
      let grid: ElevationGridResult = { rows: j.rows, bbox: j.bbox, cols: j.cols, rowsN: j.rows_n };
      if (polygon) grid = clipGridToPolygonByCenters(grid, polygon);
      const asc = buildAsciiGrid(grid);
      const blob = new Blob([asc], { type: "text/plain" });
      const fileName = `ggip-elevation-${Date.now()}.asc`;
      updateJob("elevation", {
        status: "done", progressLabel: null,
        files: [{ label: "ASCII Grid (.asc)", url: URL.createObjectURL(blob), fileName, sizeBytes: blob.size }],
        featureCount: cols * rows,
      });
    } catch (err) {
      updateJob("elevation", { status: "error", progressLabel: null, error: err instanceof Error ? err.message : String(err) });
    }
  }, [bbox, polygon, overSpan, elevGridTarget, updateJob]);

  // ── 路网 / 行政区划导出（共用逻辑，query 构造不同）──────────────────────
  const runVectorExport = useCallback(async (key: "roads" | "adminBoundaries", label: string, buildQuery: (b: OverpassBBox) => string) => {
    if (!overpassBbox || overSpan) return;
    updateJob(key, { status: "running", error: null, progressLabel: "正在查询 Overpass…", files: [], featureCount: null });
    try {
      const fc = await fetchOverpassGeoJson(buildQuery(overpassBbox));
      const geojsonBlob = new Blob([JSON.stringify(fc)], { type: "application/geo+json" });
      const kml = geojsonToKml(fc, label);
      const kmlBlob = new Blob([kml], { type: "application/vnd.google-earth.kml+xml" });
      const stamp = Date.now();
      updateJob(key, {
        status: "done", progressLabel: null,
        files: [
          { label: "GeoJSON", url: URL.createObjectURL(geojsonBlob), fileName: `ggip-${key}-${stamp}.geojson`, sizeBytes: geojsonBlob.size },
          { label: "KML", url: URL.createObjectURL(kmlBlob), fileName: `ggip-${key}-${stamp}.kml`, sizeBytes: kmlBlob.size },
        ],
        featureCount: fc.features.length,
      });
    } catch (err) {
      updateJob(key, { status: "error", progressLabel: null, error: err instanceof Error ? err.message : String(err) });
    }
  }, [overpassBbox, overSpan, updateJob]);

  if (siteOpen || selectionOwner === 'site' || (drawMode === "off" && !bbox)) return null;

  const shapeLabel = polygon ? "多边形" : "矩形";

  return (
    <div style={{
      position: "absolute", bottom: "calc(var(--status-h) + 10px)", left: "calc(50% + 470px)",
      transform: "translateX(-50%)", zIndex: 24, maxWidth: 340, minWidth: 280,
      background: "var(--bg-1)", border: "1px solid var(--border-strong)",
      backdropFilter: "blur(20px)", boxShadow: "var(--shadow)",
      maxHeight: "70vh", overflowY: "auto",
    }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "6px 10px", borderBottom: "1px solid var(--border)", position: "sticky", top: 0, background: "var(--bg-1)" }}>
        <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.08em", color: "var(--accent-hi)" }}>
          区域数据导出{bbox ? ` · ${shapeLabel}` : ""}
        </span>
        <span onClick={() => reset()} style={{ fontSize: 12, color: "var(--text-dim)", cursor: "pointer", lineHeight: 1 }}>×</span>
      </div>

      <div style={{ padding: "8px 10px", fontSize: 11 }}>
        {drawMode !== "off" && !bbox && <div style={{ color: "var(--text-2)" }}>{hint}</div>}

        {bbox && (
          <>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginBottom: 8, fontSize: 10 }}>
              <span style={{ color: "var(--text-dim)" }}>面积 <b style={{ color: "var(--text-1)", fontFamily: "var(--font-mono)" }}>{areaKm2 < 1 ? `${(areaKm2 * 1e6).toFixed(0)}m²` : `${areaKm2.toFixed(1)}km²`}</b></span>
              <span style={{ color: "var(--text-dim)" }}>跨度 <b style={{ color: overSpan ? "var(--warn, #e08030)" : "var(--text-1)", fontFamily: "var(--font-mono)" }}>{spanDeg.toFixed(2)}°</b></span>
              <button onClick={() => setDrawMode(lastModeRef.current)} style={{ marginLeft: "auto", padding: "1px 6px", fontSize: 9.5, cursor: "pointer", background: "transparent", color: "var(--text-2)", border: "1px solid var(--border-2)" }}>
                重新框选
              </button>
            </div>

            {overSpan && (
              <div style={{ marginBottom: 8, fontSize: 10, color: "var(--warn, #e08030)", lineHeight: 1.5 }}>
                选区跨度超过 {MAX_SPAN_DEG}°，超出后端接口上限，请缩小选区后再导出。
              </div>
            )}

            {/* 高程数据 */}
            <ExportSection
              title="高程数据"
              note="Open-Meteo（SRTM 基础，约 90m 分辨率）· ESRI ASCII Grid (.asc)"
              job={jobs.elevation}
              disabled={overSpan}
              onReset={() => resetJob("elevation")}
              extra={
                jobs.elevation.status === "idle" || jobs.elevation.status === "error" ? (
                  <div style={{ display: "flex", gap: 4, marginBottom: 6 }}>
                    {ELEV_PRESETS.map((p) => (
                      <button
                        key={p.target}
                        onClick={() => setElevGridTarget(p.target)}
                        style={{
                          flex: 1, padding: "3px 4px", fontSize: 9.5, cursor: "pointer",
                          border: `1px solid ${elevGridTarget === p.target ? "var(--accent)" : "var(--border-2)"}`,
                          background: elevGridTarget === p.target ? "var(--accent-dim)" : "transparent",
                          color: elevGridTarget === p.target ? "var(--accent-hi)" : "var(--text-2)",
                        }}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                ) : null
              }
              onRun={runElevation}
              runLabel="导出高程数据"
              featureLabel={(n) => `${n} 个网格点`}
            />

            {/* 路网 */}
            <ExportSection
              title="路网"
              note="OpenStreetMap（Overpass）· 全部带 highway 标签的道路"
              job={jobs.roads}
              disabled={overSpan}
              onReset={() => resetJob("roads")}
              onRun={() => runVectorExport("roads", "GGIP 路网导出", buildRoadsOverpassQuery)}
              runLabel="导出路网数据"
              featureLabel={(n) => `${n} 条道路要素`}
            />

            {/* 行政区划 */}
            <ExportSection
              title="行政区划"
              note="OpenStreetMap（Overpass）· 各级行政边界关系；导出为线段集合而非闭合面，如需拓扑完整的面状边界请在 GIS 软件中按 relation 重新装配"
              job={jobs.adminBoundaries}
              disabled={overSpan}
              onReset={() => resetJob("adminBoundaries")}
              onRun={() => runVectorExport("adminBoundaries", "GGIP 行政区划导出", buildAdminBoundaryOverpassQuery)}
              runLabel="导出行政区划"
              featureLabel={(n) => `${n} 段边界`}
            />

            {polygon && (
              <div style={{ marginTop: 4, fontSize: 9, color: "var(--text-faint, var(--text-3))", lineHeight: 1.5 }}>
                多边形圈选：高程数据按形状裁切（形状外为 NODATA）；路网/行政区划受 Overpass
                查询限制，仍按选区外接矩形获取，暂不按形状裁切矢量要素。
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function ExportSection({
  title, note, job, disabled, onRun, onReset, runLabel, featureLabel, extra,
}: {
  title: string;
  note: string;
  job: import("../../store/regionExportStore").ExportJobState;
  disabled: boolean;
  onRun: () => void;
  onReset: () => void;
  runLabel: string;
  featureLabel: (n: number) => string;
  extra?: React.ReactNode;
}) {
  return (
    <div style={{ marginBottom: 10, paddingBottom: 10, borderBottom: "1px solid var(--border-2)" }}>
      <div style={{ fontSize: 11, fontWeight: 700, color: "var(--text-1)", marginBottom: 2 }}>{title}</div>
      <div style={{ fontSize: 9, color: "var(--text-3)", marginBottom: 6, lineHeight: 1.5 }}>{note}</div>
      {extra}

      {(job.status === "idle" || job.status === "error") && (
        <button
          onClick={onRun}
          disabled={disabled}
          style={{
            width: "100%", padding: "5px 8px", fontSize: 10.5, cursor: disabled ? "not-allowed" : "pointer",
            background: disabled ? "var(--bg-2)" : "var(--accent-dim)",
            color: disabled ? "var(--text-3)" : "var(--accent-hi)",
            border: `1px solid ${disabled ? "var(--border-2)" : "var(--accent)"}`,
          }}
        >
          {runLabel}
        </button>
      )}
      {job.status === "error" && job.error && (
        <div style={{ marginTop: 4, fontSize: 10, color: "var(--live, #ff5050)" }}>{job.error}</div>
      )}
      {job.status === "running" && (
        <div style={{ fontSize: 10, color: "var(--text-2)" }}>{job.progressLabel ?? "处理中…"}</div>
      )}
      {job.status === "done" && (
        <>
          <div style={{ fontSize: 10, color: "var(--text-2)", marginBottom: 4 }}>
            {job.featureCount != null && featureLabel(job.featureCount)}
          </div>
          <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
            {job.files.map((f) => (
              <button
                key={f.fileName}
                onClick={() => downloadFile(f.url, f.fileName)}
                style={{ flex: 1, minWidth: 90, padding: "4px 6px", fontSize: 10, cursor: "pointer", background: "var(--accent-dim)", color: "var(--accent-hi)", border: "1px solid var(--accent)" }}
              >
                下载 {f.label}（{fmtBytes(f.sizeBytes)}）
              </button>
            ))}
            <button onClick={onReset} style={{ padding: "4px 6px", fontSize: 10, cursor: "pointer", background: "transparent", color: "var(--text-2)", border: "1px solid var(--border-2)" }}>
              重置
            </button>
          </div>
        </>
      )}
    </div>
  );
}
