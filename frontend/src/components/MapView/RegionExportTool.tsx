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
 *
 * 多语言：文案走 REGION_EXPORT_TEXT 三语目录（useCatalog 渲染期取词，模块顶层
 * 绝不调用）。框选提示与运行中状态只把「事实」存进 store/state（key、数字），
 * 渲染期再取词，语言切换后立即跟着换。面积、跨度、网格点数、文件大小随语言
 * 走 Intl；数据源名（Open-Meteo / OpenStreetMap / Overpass / SRTM / ESRI）与
 * 格式名（ASCII Grid / GeoJSON / KML）保留原名不译。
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
import { useLanguage } from "../../i18n/createI18n";
import { useCatalog } from "../../i18n/catalog";
import { formatDecimal, formatNumber } from "../../i18n/format";
import type { Language } from "../../i18n/types";
import { REGION_EXPORT_TEXT } from "../../i18n/catalogs/regionExportUi";

const API = ((import.meta as any).env?.VITE_API_BASE_URL || "/api/v1").replace(/\/$/, "");

const SHAPE_SRC = "ggip-regionexport-shape";
const SHAPE_FILL = "ggip-regionexport-fill";
const SHAPE_LINE = "ggip-regionexport-line";

const MAX_SPAN_DEG = 3.0; // 与后端 /osint/overpass、/osint/elevation-grid 的跨度上限一致

// 目标网格长边点数——上限须 ≤ 后端 /osint/elevation-grid 的 cols/rows 上限（90）。
// 2026-09-08 实测 Open-Meteo 免费额度按分钟滑动窗口限流，网格越大（100 点/块）
// 分块越多、耗时越长且更容易触发限流重试，"高"档已是实测能稳定拿到完整数据
// 的上限，不是随手选的整数。文案是 key，渲染期按语言取词。
const ELEV_PRESETS: { key: "presetLow" | "presetMid" | "presetHigh"; target: number }[] = [
  { key: "presetLow", target: 25 },
  { key: "presetMid", target: 45 },
  { key: "presetHigh", target: 80 },
];

/** 导出文件里的格式名是技术标识，三语一致，不进目录。 */
const ASCII_GRID_LABEL = "ASCII Grid (.asc)";
const GEOJSON_LABEL = "GeoJSON";
const KML_LABEL = "KML";

type HintKey = "" | "hintRect" | "hintPolygon" | "hintNeedThree";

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

function fmtBytes(n: number, lang: Language): string {
  if (n < 1024) return `${formatDecimal(n, lang, 0)}B`;
  if (n < 1024 * 1024) return `${formatDecimal(n / 1024, lang, 0)}KB`;
  return `${formatDecimal(n / (1024 * 1024), lang, 1)}MB`;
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
  const language = useLanguage();
  const tx = useCatalog(REGION_EXPORT_TEXT, "regionExport");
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

  const [hint, setHint] = useState<HintKey>("");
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
    setHint("hintRect");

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
    setHint("hintPolygon");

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
      } else setHint("hintNeedThree");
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
  // progressLabel 不存文案（store 里存文字在切语言后会留旧语），运行中的说明
  // 由 ExportSection 按 job 的 runningLabel 在渲染期取词。
  const runElevation = useCallback(async () => {
    if (!bbox || overSpan) return;
    updateJob("elevation", { status: "running", error: null, progressLabel: null, files: [], featureCount: null });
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
        files: [{ label: ASCII_GRID_LABEL, url: URL.createObjectURL(blob), fileName, sizeBytes: blob.size }],
        featureCount: cols * rows,
      });
    } catch (err) {
      updateJob("elevation", { status: "error", progressLabel: null, error: err instanceof Error ? err.message : String(err) });
    }
  }, [bbox, polygon, overSpan, elevGridTarget, updateJob]);

  // ── 路网 / 行政区划导出（共用逻辑，query 构造不同）──────────────────────
  const runVectorExport = useCallback(async (key: "roads" | "adminBoundaries", label: string, buildQuery: (b: OverpassBBox) => string) => {
    if (!overpassBbox || overSpan) return;
    updateJob(key, { status: "running", error: null, progressLabel: null, files: [], featureCount: null });
    try {
      const fc = await fetchOverpassGeoJson(buildQuery(overpassBbox));
      const geojsonBlob = new Blob([JSON.stringify(fc)], { type: "application/geo+json" });
      const kml = geojsonToKml(fc, label);
      const kmlBlob = new Blob([kml], { type: "application/vnd.google-earth.kml+xml" });
      const stamp = Date.now();
      updateJob(key, {
        status: "done", progressLabel: null,
        files: [
          { label: GEOJSON_LABEL, url: URL.createObjectURL(geojsonBlob), fileName: `ggip-${key}-${stamp}.geojson`, sizeBytes: geojsonBlob.size },
          { label: KML_LABEL, url: URL.createObjectURL(kmlBlob), fileName: `ggip-${key}-${stamp}.kml`, sizeBytes: kmlBlob.size },
        ],
        featureCount: fc.features.length,
      });
    } catch (err) {
      updateJob(key, { status: "error", progressLabel: null, error: err instanceof Error ? err.message : String(err) });
    }
  }, [overpassBbox, overSpan, updateJob]);

  if (siteOpen || selectionOwner === 'site' || (drawMode === "off" && !bbox)) return null;

  const shapeLabel = polygon ? tx("shapePolygon") : tx("shapeRect");

  return (
    <div style={{
      position: "absolute", bottom: "calc(var(--status-h) + 10px)", left: "calc(50% + 470px)",
      transform: "translateX(-50%)", zIndex: 24, maxWidth: 340, minWidth: 280,
      background: "var(--bg-1)", border: "1px solid var(--border-strong)",
      backdropFilter: "blur(20px)", boxShadow: "var(--shadow)",
      maxHeight: "calc(70 * var(--zvh))", overflowY: "auto",
    }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "6px 10px", borderBottom: "1px solid var(--border)", position: "sticky", top: 0, background: "var(--bg-1)" }}>
        <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.08em", color: "var(--accent-hi)" }}>
          {tx("panelTitle")}{bbox ? ` · ${shapeLabel}` : ""}
        </span>
        <span role="button" aria-label={tx("closePanelAria")} title={tx("close")} tabIndex={0}
          onClick={() => reset()} style={{ fontSize: 12, color: "var(--text-dim)", cursor: "pointer", lineHeight: 1 }}>×</span>
      </div>

      <div style={{ padding: "8px 10px", fontSize: 11 }}>
        {drawMode !== "off" && !bbox && <div style={{ color: "var(--text-2)" }}>{hint ? tx(hint) : ""}</div>}

        {bbox && (
          <>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginBottom: 8, fontSize: 10 }}>
              <span style={{ color: "var(--text-dim)" }}>{tx("areaLabel")} <b style={{ color: "var(--text-1)", fontFamily: "var(--font-mono)" }}>{areaKm2 < 1 ? `${formatDecimal(areaKm2 * 1e6, language, 0)}m²` : `${formatDecimal(areaKm2, language, 1)}km²`}</b></span>
              <span style={{ color: "var(--text-dim)" }}>{tx("spanLabel")} <b style={{ color: overSpan ? "var(--warn, #e08030)" : "var(--text-1)", fontFamily: "var(--font-mono)" }}>{formatDecimal(spanDeg, language, 2)}°</b></span>
              <button onClick={() => setDrawMode(lastModeRef.current)} style={{ marginLeft: "auto", padding: "1px 6px", fontSize: 9.5, cursor: "pointer", background: "transparent", color: "var(--text-2)", border: "1px solid var(--border-2)" }}>
                {tx("reselect")}
              </button>
            </div>

            {overSpan && (
              <div style={{ marginBottom: 8, fontSize: 10, color: "var(--warn, #e08030)", lineHeight: 1.5 }}>
                {tx("spanTooWide", { max: formatNumber(MAX_SPAN_DEG, language) })}
              </div>
            )}

            {/* 高程数据 */}
            <ExportSection
              title={tx("elevTitle")}
              note={tx("elevNote")}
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
                        {tx(p.key)}
                      </button>
                    ))}
                  </div>
                ) : null
              }
              onRun={runElevation}
              runLabel={tx("runElevation")}
              runningLabel={tx("runningElevation")}
              featureLabel={(n) => tx("featureGridPoints", { n: formatNumber(n, language) })}
            />

            {/* 路网 */}
            <ExportSection
              title={tx("roadsTitle")}
              note={tx("roadsNote")}
              job={jobs.roads}
              disabled={overSpan}
              onReset={() => resetJob("roads")}
              onRun={() => runVectorExport("roads", tx("kmlDocRoads"), buildRoadsOverpassQuery)}
              runLabel={tx("runRoads")}
              runningLabel={tx("runningOverpass")}
              featureLabel={(n) => tx("featureRoads", { n: formatNumber(n, language) })}
            />

            {/* 行政区划 */}
            <ExportSection
              title={tx("adminTitle")}
              note={tx("adminNote")}
              job={jobs.adminBoundaries}
              disabled={overSpan}
              onReset={() => resetJob("adminBoundaries")}
              onRun={() => runVectorExport("adminBoundaries", tx("kmlDocAdmin"), buildAdminBoundaryOverpassQuery)}
              runLabel={tx("runAdmin")}
              runningLabel={tx("runningOverpass")}
              featureLabel={(n) => tx("featureBoundary", { n: formatNumber(n, language) })}
            />

            {polygon && (
              <div style={{ marginTop: 4, fontSize: 9, color: "var(--text-faint, var(--text-3))", lineHeight: 1.5 }}>
                {tx("polygonNote")}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function ExportSection({
  title, note, job, disabled, onRun, onReset, runLabel, runningLabel, featureLabel, extra,
}: {
  title: string;
  note: string;
  job: import("../../store/regionExportStore").ExportJobState;
  disabled: boolean;
  onRun: () => void;
  onReset: () => void;
  runLabel: string;
  runningLabel: string;
  featureLabel: (n: number) => string;
  extra?: React.ReactNode;
}) {
  const tx = useCatalog(REGION_EXPORT_TEXT, "regionExport");
  const language = useLanguage();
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
        <div role="alert" style={{ marginTop: 4, fontSize: 10, color: "var(--live, #ff5050)" }}>{job.error}</div>
      )}
      {job.status === "running" && (
        <div style={{ fontSize: 10, color: "var(--text-2)" }}>{job.progressLabel ?? runningLabel}</div>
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
                {tx("downloadFile", { label: f.label, size: fmtBytes(f.sizeBytes, language) })}
              </button>
            ))}
            <button onClick={onReset} style={{ padding: "4px 6px", fontSize: 10, cursor: "pointer", background: "transparent", color: "var(--text-2)", border: "1px solid var(--border-2)" }}>
              {tx("reset")}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
