/**
 * 高分辨率卫星影像拼接导出——框选一块区域（矩形拖拽或多边形点选），按该信源在
 * 最大缩放级别下能提供的最细瓦片，把落在选区内的全部瓦片抓下来拼成一整张图
 * 并裁切到精确选区，导出。
 *
 * 单个文件受浏览器画布尺寸限制（CHUNK_DIM，8192px）——选区所需画布超过这个
 * 尺寸时不再拒绝导出，而是自动按瓦片网格切成多块（每块仍 ≤ CHUNK_DIM），
 * 逐块拼接后打包成一个 ZIP 下载；未超限时行为不变，仍是单张 PNG/JPEG。
 * 分块时额外在 ZIP 里附带一份缩略总览图（快速预览）和一个静态 HTML 查看器
 * （用 CSS Grid 把各分块无缝拼在一起，双击用浏览器打开就能看到完整高分辨率
 * 大图并原生缩放/平移查看细节）——不然用户拿到一堆散图不知道怎么当一张图看。
 *
 * 两种框选手势分别照抄 SpatialQuery 的矩形/多边形模式（矩形按住拖出，多边形
 * 单击加顶点、双击完成 ≥3 点）。多边形选区不改变瓦片抓取范围（仍按其外接
 * 矩形抓取），只在裁切阶段用 canvas 的 destination-in 合成把形状之外的像素
 * 清空（PNG 透明；JPEG 无 alpha 通道，浏览器编码时会填充为纯色背景，已在
 * UI 提示）。
 *
 * 用独立的 mosaicStore.drawMode 表示"正在框选"，与测量/空间查询三者互斥的
 * 关系在 MeasureToolbar 里统一维护。
 *
 * 面板位置与 SpatialQuery 的结果面板镜像对称（各自在屏幕下方中部的两侧），
 * 避免两者恰好同时可见时互相遮挡。
 */

import { useEffect, useRef, useState, useCallback, useMemo } from "react";
import maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useMapStore } from "../../store/mapStore";
import { useMosaicStore, type MosaicDrawMode } from "../../store/mosaicStore";
import {
  computeMosaicPlan, computeChunkOffset, projectLonLatToSelectionPixel,
  getMosaicSource, planExceedsLimit, probeMosaicSource,
  stitchMosaic, cropMosaicCanvas, maskCanvasToPolygon, canvasToBlob,
  splitPlanIntoChunks, buildMosaicViewerHtml,
  MOSAIC_SOURCES, CHUNK_DIM, MAX_TILE_COUNT, MissingMosaicTileError,
  type MosaicBBox, type ChunkedMosaicPlan,
} from "../../utils/tileMosaic";
import { useWaybackReleases } from "../../hooks/useWaybackReleases";
import { resolveMosaicCoverage } from "../../utils/mosaicCoverage";
import { buildZip } from "../../utils/zipWriter";
import { styleReady } from "../../utils/styleReady";

const SHAPE_SRC = "ggip-mosaic-shape";
const SHAPE_FILL = "ggip-mosaic-fill";
const SHAPE_LINE = "ggip-mosaic-line";

// 单片瓦片体积的粗略估算（JPEG，实测同类卫星瓦片约 15~30KB/片）——仅用于
// 导出前给用户一个数量级参考，不是精确计算。
const EST_BYTES_PER_TILE = 24_000;
// 分块时随 ZIP 附带的缩略总览图，长边不超过这个像素数——只是给用户一眼看清
// 拼接效果，真正的高分辨率细节在各分块原图与 HTML 查看器里。
const PREVIEW_MAX_DIM = 1600;

function fmtBytes(n: number): string {
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)}KB`;
  return `${(n / (1024 * 1024)).toFixed(1)}MB`;
}

function bboxFromPolygon(pts: number[][]): MosaicBBox {
  const lons = pts.map((p) => p[0]);
  const lats = pts.map((p) => p[1]);
  return { west: Math.min(...lons), east: Math.max(...lons), south: Math.min(...lats), north: Math.max(...lats) };
}

/** points 至少 2 个点时画出预览（多边形/矩形共用：传入的点会自动首尾相接闭合）。 */
function drawShapePreview(map: maplibregl.Map, points: number[][]): void {
  if (!styleReady(map) || points.length < 2) return;
  const ring = [...points, points[0]];
  const data: GeoJSON.Feature = { type: "Feature", geometry: { type: "Polygon", coordinates: [ring] }, properties: {} };
  const src = map.getSource(SHAPE_SRC) as maplibregl.GeoJSONSource | undefined;
  if (src) { src.setData(data); return; }
  map.addSource(SHAPE_SRC, { type: "geojson", data });
  map.addLayer({ id: SHAPE_FILL, type: "fill", source: SHAPE_SRC, paint: { "fill-color": "#d8a828", "fill-opacity": 0.1 } });
  map.addLayer({ id: SHAPE_LINE, type: "line", source: SHAPE_SRC, paint: { "line-color": "#f0c040", "line-width": 1.8, "line-dasharray": [2, 1] } });
}

function clearShapePreview(map: maplibregl.Map): void {
  for (const id of [SHAPE_LINE, SHAPE_FILL]) if (map.getLayer(id)) map.removeLayer(id);
  if (map.getSource(SHAPE_SRC)) map.removeSource(SHAPE_SRC);
}

function rectRing(bbox: MosaicBBox): number[][] {
  return [[bbox.west, bbox.south], [bbox.east, bbox.south], [bbox.east, bbox.north], [bbox.west, bbox.north]];
}

function MosaicWaybackBatch({ value, onChange }: { value: number | null; onChange: (value: number) => void }) {
  const { releases, loading, error } = useWaybackReleases();
  useEffect(() => { if (value == null && releases.length) onChange(releases[0].releaseNum); }, [value, releases, onChange]);
  return <div style={{ marginBottom: 8, fontSize: 10 }}><label>历史发布批次 <select aria-label="导出历史影像批次" value={value ?? ''} disabled={loading} onChange={e => onChange(Number(e.target.value))}>
    {!releases.length && <option value={value ?? ''}>{loading ? '正在加载发布批次…' : value ?? '无可用批次'}</option>}
    {value != null && releases.length > 0 && !releases.some(r => r.releaseNum === value) && <option value={value}>批次 {value}（不在当前目录）</option>}
    {releases.map(r => <option key={r.releaseNum} value={r.releaseNum}>{r.date} · {r.releaseNum}</option>)}
  </select></label>{error && <div role="alert">批次目录加载失败：{error}</div>}<div>发布批次不等于拍摄日期；选择仅用于本次导出。</div></div>;
}

export default function SatelliteMosaicTool() {
  const map = useMap();
  const drawMode = useMosaicStore((s) => s.drawMode);
  const bbox = useMosaicStore((s) => s.bbox);
  const polygon = useMosaicStore((s) => s.polygon);
  const sourceId = useMosaicStore((s) => s.sourceId);
  const status = useMosaicStore((s) => s.status);
  const progress = useMosaicStore((s) => s.progress);
  const chunkProgress = useMosaicStore((s) => s.chunkProgress);
  const resultUrl = useMosaicStore((s) => s.resultUrl);
  const resultMeta = useMosaicStore((s) => s.resultMeta);
  const error = useMosaicStore((s) => s.error);
  const setDrawMode = useMosaicStore((s) => s.setDrawMode);
  const setSelection = useMosaicStore((s) => s.setSelection);
  const setSourceId = useMosaicStore((s) => s.setSourceId);
  const setStatus = useMosaicStore((s) => s.setStatus);
  const setProgress = useMosaicStore((s) => s.setProgress);
  const setChunkProgress = useMosaicStore((s) => s.setChunkProgress);
  const setResult = useMosaicStore((s) => s.setResult);
  const setError = useMosaicStore((s) => s.setError);
  const reset = useMosaicStore((s) => s.reset);

  const mapWaybackRelease = useMapStore((s) => s.waybackReleaseNum);
  const [exportRelease, setExportRelease] = useState<number | null>(null);
  const waybackReleaseNum = exportRelease ?? mapWaybackRelease;

  const [format, setFormat] = useState<"jpeg" | "png">("jpeg");
  const abortRef = useRef<AbortController | null>(null);
  const [hint, setHint] = useState("");
  const [resolutionNotice, setResolutionNotice] = useState("");

  // "重新框选"要回到用户上一次实际用的模式（矩形还是多边形），而不是固定选一个——
  // drawMode 完成选区后会自动归位到 "off"，这里单独记一份供"重新框选"按钮用。
  const lastModeRef = useRef<Exclude<MosaicDrawMode, "off">>("rect");
  useEffect(() => { if (drawMode !== "off") lastModeRef.current = drawMode; }, [drawMode]);

  const source = useMemo(() => getMosaicSource(sourceId), [sourceId]);
  const plan = useMemo(() => (bbox ? computeMosaicPlan(bbox, source.maxzoom) : null), [bbox, source]);
  const tooManyTiles = plan ? planExceedsLimit(plan) : false;
  const chunks = useMemo(() => (plan && !tooManyTiles ? splitPlanIntoChunks(plan, CHUNK_DIM) : []), [plan, tooManyTiles]);
  const chunkRowsN = chunks.length ? Math.max(...chunks.map((c) => c.chunkRow)) + 1 : 0;
  const chunkColsN = chunks.length ? Math.max(...chunks.map((c) => c.chunkCol)) + 1 : 0;

  // ── 矩形拖拽框选（与 SpatialQuery 的矩形模式同款手势）───────────────────────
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
      if (d < 6) return; // 拖动幅度太小，忽略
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

  // ── 多边形点选框选（与 SpatialQuery 的多边形模式同款手势）───────────────────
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
      if (pts.length >= 3) setSelection(bboxFromPolygon(pts), [...pts]);
      else setHint("至少需要 3 个顶点，请继续单击添加");
      pts.length = 0;
    };
    map.on("click", onClick); map.on("mousemove", onMove); map.on("dblclick", onDbl);
    return () => {
      map.off("click", onClick); map.off("mousemove", onMove); map.off("dblclick", onDbl);
      map.dragPan.enable(); map.doubleClickZoom.enable(); map.getCanvas().style.cursor = "";
    };
  }, [map, drawMode, setSelection]);

  // 选区变化时重绘预览图形；工具彻底关闭且无选区时清空
  useEffect(() => {
    if (!map) return;
    if (polygon) drawShapePreview(map, polygon);
    else if (bbox) drawShapePreview(map, rectRing(bbox));
    else if (drawMode === "off") clearShapePreview(map);
  }, [map, bbox, polygon, drawMode]);

  // 组件卸载时清理选区预览图层（本组件在 MapWorkspace 里常驻挂载，这里主要是防御性收尾）
  useEffect(() => () => { if (map) clearShapePreview(map); }, [map]);

  const cancel = useCallback(() => {
    abortRef.current?.abort();
    setStatus("selected");
  }, [setStatus]);

  const runExport = useCallback(async () => {
    if (!plan || !bbox || chunks.length === 0) return;
    if (source.id === "esri-wayback" && waybackReleaseNum == null) { setError("请先加载并选择有效的历史影像发布批次"); return; }
    const controller = new AbortController();
    abortRef.current = controller;
    setError(null); setResolutionNotice("");
    setStatus("probing");
    try {
      let targetZoom = plan.zoom;
      while (targetZoom >= 0) {
      try {
      const exportPlan = await resolveMosaicCoverage(source, bbox, targetZoom, waybackReleaseNum, controller.signal, setResolutionNotice);
      targetZoom = exportPlan.zoom;
      const exportChunks = splitPlanIntoChunks(exportPlan, CHUNK_DIM, source.tileSize);
      const exportRows = Math.max(...exportChunks.map(c => c.chunkRow)) + 1, exportCols = Math.max(...exportChunks.map(c => c.chunkCol)) + 1;
      const downgrade = exportPlan.zoom < plan.zoom ? `该位置无完整 Z${plan.zoom} 影像，已自动降至 Z${exportPlan.zoom}；每像素地面距离约增至 ${2 ** (plan.zoom - exportPlan.zoom)} 倍，输出为实际级别像素，不作放大。` : '';
      setResolutionNotice(downgrade);
      const probe = await probeMosaicSource(source, exportPlan, waybackReleaseNum, controller.signal);
      if (controller.signal.aborted) return;
      if (!probe.ok) { setError(probe.reason); return; }

      setStatus("fetching");
      setProgress({ done: 0, total: exportPlan.tileCount });
      setChunkProgress({ index: 0, total: exportChunks.length });

      const chunked = exportChunks.length > 1;
      const ext = format === "jpeg" ? "jpg" : "png";
      const fileNameFor = (c: ChunkedMosaicPlan) => `ggip-mosaic-${source.id}-z${exportPlan.zoom}-r${c.chunkRow}-c${c.chunkCol}.${ext}`;

      let tilesDoneSoFar = 0;
      let totalFailed = 0;
      let singleBlob: Blob | null = null;
      const zipFiles: { name: string; data: Uint8Array }[] = [];
      if (chunked && downgrade) zipFiles.push({ name: "导出级别说明.txt", data: new TextEncoder().encode(downgrade) });

      // 分块时顺带把每块的裁切结果按比例画进一张缩略总览图，供结果面板即时
      // 预览与 ZIP 内附带参考图——不需要用户先解压才知道拼出来长什么样。
      const overviewScale = Math.min(1, PREVIEW_MAX_DIM / Math.max(exportPlan.cropWidth, exportPlan.cropHeight));
      const overviewCanvas = chunked ? document.createElement("canvas") : null;
      if (overviewCanvas) {
        overviewCanvas.width = Math.max(1, Math.round(exportPlan.cropWidth * overviewScale));
        overviewCanvas.height = Math.max(1, Math.round(exportPlan.cropHeight * overviewScale));
      }
      const overviewCtx = overviewCanvas?.getContext("2d") ?? null;

      for (let i = 0; i < exportChunks.length; i++) {
        const chunk = exportChunks[i];
        setChunkProgress({ index: i + 1, total: exportChunks.length });
        const { canvas, failed } = await stitchMosaic(
          chunk, source, waybackReleaseNum,
          (p) => setProgress({ done: tilesDoneSoFar + p.done, total: exportPlan.tileCount }),
          controller.signal,
        );
        if (controller.signal.aborted) return;
        tilesDoneSoFar += chunk.tileCount;
        totalFailed += failed;

        const cropped = cropMosaicCanvas(canvas, chunk);
        if (polygon) {
          const offset = computeChunkOffset(exportPlan, chunk, source.tileSize);
          const localPts = polygon.map(([lon, lat]) => {
            const p = projectLonLatToSelectionPixel(exportPlan, lon, lat, source.tileSize);
            return { x: p.x - offset.x, y: p.y - offset.y };
          });
          maskCanvasToPolygon(cropped, localPts);
        }

        if (overviewCtx && overviewCanvas) {
          const off = computeChunkOffset(exportPlan, chunk, source.tileSize);
          overviewCtx.drawImage(
            cropped, 0, 0, cropped.width, cropped.height,
            off.x * overviewScale, off.y * overviewScale,
            chunk.cropWidth * overviewScale, chunk.cropHeight * overviewScale,
          );
        }

        const blob = await canvasToBlob(cropped, format);
        if (controller.signal.aborted) return;

        if (chunked) {
          zipFiles.push({ name: fileNameFor(chunk), data: new Uint8Array(await blob.arrayBuffer()) });
        } else {
          singleBlob = blob;
        }
      }
      if (controller.signal.aborted) return;

      let previewDataUrl: string | null = null;
      if (chunked && overviewCanvas) {
        previewDataUrl = overviewCanvas.toDataURL("image/jpeg", 0.85);
        const previewBlob = await canvasToBlob(overviewCanvas, "jpeg", 0.85);
        zipFiles.push({ name: "预览图.jpg", data: new Uint8Array(await previewBlob.arrayBuffer()) });
        const html = buildMosaicViewerHtml({ chunks: exportChunks, sourceLabel: source.label, zoom: exportPlan.zoom, fileNameFor });
        zipFiles.push({ name: "查看拼接结果.html", data: new TextEncoder().encode(html) });
      }

      const finalBlob = chunked ? buildZip(zipFiles) : (singleBlob as Blob);
      setResult(URL.createObjectURL(finalBlob), {
        sourceId: source.id, sourceLabel: source.label, zoom: exportPlan.zoom, requestedZoom: plan.zoom,
        widthPx: exportPlan.cropWidth, heightPx: exportPlan.cropHeight, tileCount: exportPlan.tileCount,
        failedTiles: totalFailed, bbox, polygon, generatedAt: new Date().toISOString(),
        format, chunked, chunkRows: exportRows, chunkCols: exportCols, previewDataUrl,
      });
      return;
      } catch (error) {
        if (error instanceof MissingMosaicTileError && targetZoom > 0 && !controller.signal.aborted) {
          setResolutionNotice(`选区内部 Z${targetZoom} 存在无影像瓦片，正在自动降至 Z${targetZoom - 1} 重新导出…`);
          targetZoom--; setStatus('probing'); continue;
        }
        throw error;
      }
      }
    } catch (err) {
      if ((err as Error)?.name === "AbortError") return;
      setError(err instanceof Error ? err.message : String(err));
    }
  }, [
    plan, bbox, polygon, chunks, chunkRowsN, chunkColsN, source, waybackReleaseNum, format,
    setError, setStatus, setProgress, setChunkProgress, setResult,
  ]);

  const download = useCallback(() => {
    if (!resultUrl || !resultMeta) return;
    const ext = resultMeta.chunked ? "zip" : resultMeta.format;
    const a = document.createElement("a");
    a.href = resultUrl;
    a.download = `ggip-mosaic-${resultMeta.sourceId}-z${resultMeta.zoom}-${Date.now()}.${ext}`;
    a.click();
  }, [resultUrl, resultMeta]);

  if (drawMode === "off" && !bbox) return null;

  const estTiles = plan?.tileCount ?? 0;
  const estBytes = estTiles * EST_BYTES_PER_TILE;
  const shapeLabel = polygon ? "多边形" : "矩形";

  return (
    <div style={{
      position: "absolute", bottom: "calc(var(--status-h) + 10px)", left: "calc(50% - 110px)",
      transform: "translateX(-50%)", zIndex: 24, maxWidth: 340, minWidth: 260,
      background: "var(--bg-1)", border: "1px solid var(--border-strong)",
      backdropFilter: "blur(20px)", boxShadow: "var(--shadow)",
    }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "6px 10px", borderBottom: "1px solid var(--border)" }}>
        <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.08em", color: "var(--accent-hi)" }}>
          高分辨率影像拼接导出{bbox ? ` · ${shapeLabel}` : ""}
        </span>
        <span onClick={() => reset()} style={{ fontSize: 12, color: "var(--text-dim)", cursor: "pointer", lineHeight: 1 }}>×</span>
      </div>

      <div style={{ padding: "8px 10px", fontSize: 11 }}>
        {drawMode !== "off" && !bbox && (
          <div style={{ color: "var(--text-2)" }}>{hint}</div>
        )}

        {bbox && (status === "selected" || status === "error") && (
          <>
            <div style={{ marginBottom: 6, color: "var(--text-2)" }}>
              信源
              <select
                value={sourceId}
                onChange={(e) => setSourceId(e.target.value)}
                style={{
                  marginLeft: 8, width: "calc(100% - 40px)", background: "var(--bg-2)",
                  color: "var(--text-1)", border: "1px solid var(--border-2)", fontSize: 10.5, padding: "2px 4px",
                }}
              >
                {MOSAIC_SOURCES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
              </select>
            </div>
            <div style={{ fontSize: 9.5, color: "var(--text-3)", marginBottom: 8, lineHeight: 1.5 }}>{source.resNote}</div>

            {sourceId === "esri-wayback" && <MosaicWaybackBatch value={waybackReleaseNum ?? null} onChange={setExportRelease} />}
            {plan && (
              <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginBottom: 8, fontSize: 10 }}>
                <span style={{ color: "var(--text-dim)" }}>缩放 <b style={{ color: "var(--text-1)", fontFamily: "var(--font-mono)" }}>Z{plan.zoom}</b></span>
                <span style={{ color: "var(--text-dim)" }}>瓦片 <b style={{ color: tooManyTiles ? "var(--warn, #e08030)" : "var(--text-1)", fontFamily: "var(--font-mono)" }}>{plan.tileCount}</b></span>
                <span style={{ color: "var(--text-dim)" }}>输出像素 <b style={{ color: "var(--text-1)", fontFamily: "var(--font-mono)" }}>{plan.cropWidth}×{plan.cropHeight}</b></span>
                <span style={{ color: "var(--text-dim)" }}>约 <b style={{ color: "var(--text-1)", fontFamily: "var(--font-mono)" }}>{fmtBytes(estBytes)}</b></span>
              </div>
            )}

            {polygon && (
              <div style={{ marginBottom: 8, fontSize: 9.5, color: "var(--text-3)", lineHeight: 1.5 }}>
                多边形圈选：仍按外接矩形抓取瓦片，导出时按形状裁切——PNG 格式下形状之外为透明，
                {format === "jpeg" && "JPEG 无透明通道，形状之外会被浏览器填充为纯色背景。"}
              </div>
            )}

            {!tooManyTiles && chunks.length > 1 && (
              <div style={{ marginBottom: 8, fontSize: 10, color: "var(--text-2)", lineHeight: 1.5 }}>
                单文件安全尺寸上限 {CHUNK_DIM}×{CHUNK_DIM}px，该选区将自动拆分为
                <b style={{ fontFamily: "var(--font-mono)" }}> {chunkRowsN}×{chunkColsN} </b>
                个分块（共 {chunks.length} 张），打包为 ZIP 下载（内含缩略预览图与可直接
                用浏览器打开查看完整拼图的 HTML 文件）。
              </div>
            )}

            {tooManyTiles && (
              <div style={{ marginBottom: 8, fontSize: 10, color: "var(--warn, #e08030)", lineHeight: 1.5 }}>
                所选区域在该信源最大缩放级别下需要抓取 {plan?.tileCount.toLocaleString()} 片瓦片，
                超过单次导出上限（{MAX_TILE_COUNT.toLocaleString()} 片），请缩小选区。
              </div>
            )}

            <div style={{ display: "flex", gap: 8, marginBottom: 8, alignItems: "center" }}>
              <span style={{ color: "var(--text-dim)", fontSize: 10 }}>格式</span>
              {(["jpeg", "png"] as const).map((f) => (
                <label key={f} style={{ display: "flex", alignItems: "center", gap: 3, fontSize: 10, color: "var(--text-2)", cursor: "pointer" }}>
                  <input type="radio" checked={format === f} onChange={() => setFormat(f)} />
                  {f === "jpeg" ? "JPEG（体积小）" : "PNG（无损）"}
                </label>
              ))}
            </div>

            {error && <div style={{ marginBottom: 8, fontSize: 10, color: "var(--live, #ff5050)" }}>{error}</div>}

            <div style={{ display: "flex", gap: 6 }}>
              <button
                onClick={runExport}
                disabled={tooManyTiles}
                style={{
                  flex: 1, padding: "5px 8px", fontSize: 10.5, cursor: tooManyTiles ? "not-allowed" : "pointer",
                  background: tooManyTiles ? "var(--bg-2)" : "var(--accent-dim)",
                  color: tooManyTiles ? "var(--text-3)" : "var(--accent-hi)",
                  border: `1px solid ${tooManyTiles ? "var(--border-2)" : "var(--accent)"}`,
                }}
              >
                开始拼接导出
              </button>
              <button
                onClick={() => setDrawMode(lastModeRef.current)}
                style={{ padding: "5px 8px", fontSize: 10.5, cursor: "pointer", background: "transparent", color: "var(--text-2)", border: "1px solid var(--border-2)" }}
              >
                重新框选
              </button>
            </div>
          </>
        )}

        {resolutionNotice && ["probing", "fetching", "done"].includes(status) && <div role="status" style={{ color: "var(--warn, #e08030)", marginBottom: 8, fontSize: 10, lineHeight: 1.5 }}>{resolutionNotice}</div>}
        {(status === "probing" || status === "fetching") && (
          <>
            <div style={{ color: "var(--text-2)", marginBottom: 6 }}>
              {status === "probing"
                ? "正在试探信源可用性…"
                : chunkProgress.total > 1
                  ? `正在拼接第 ${chunkProgress.index}/${chunkProgress.total} 块 · 累计 ${progress.done}/${progress.total} 瓦片`
                  : `正在拼接：${progress.done}/${progress.total} 瓦片`}
            </div>
            {status === "fetching" && (
              <div style={{ height: 4, background: "var(--bg-2)", marginBottom: 8 }}>
                <div style={{
                  height: "100%", background: "var(--accent, #44ff88)",
                  width: `${progress.total ? Math.round((progress.done / progress.total) * 100) : 0}%`,
                  transition: "width 0.15s ease",
                }} />
              </div>
            )}
            <button onClick={cancel} style={{ width: "100%", padding: "5px 8px", fontSize: 10.5, cursor: "pointer", background: "transparent", color: "var(--text-2)", border: "1px solid var(--border-2)" }}>
              取消
            </button>
          </>
        )}

        {status === "done" && resultMeta && resultUrl && (
          <>
            {(resultMeta.chunked ? resultMeta.previewDataUrl : resultUrl) && (
              <img
                src={(resultMeta.chunked ? resultMeta.previewDataUrl : resultUrl) as string}
                alt="拼接结果预览"
                style={{ width: "100%", maxHeight: 160, objectFit: "contain", marginBottom: 8, border: "1px solid var(--border-2)" }}
              />
            )}
            <div style={{ fontSize: 10, color: "var(--text-2)", marginBottom: 8, lineHeight: 1.6 }}>
              {resultMeta.requestedZoom != null && resultMeta.requestedZoom > resultMeta.zoom && <strong>原请求 Z{resultMeta.requestedZoom}，实际降级导出 Z{resultMeta.zoom} · </strong>}{resultMeta.sourceLabel} · Z{resultMeta.zoom} · 总计 {resultMeta.widthPx}×{resultMeta.heightPx}px
              {resultMeta.chunked && (
                <> · 已拆分为 {resultMeta.chunkRows}×{resultMeta.chunkCols} 个分块（共 {resultMeta.chunkRows * resultMeta.chunkCols} 张，打包 ZIP，
                  内含"查看拼接结果.html"可直接用浏览器打开看完整大图）</>
              )}
              {resultMeta.failedTiles > 0 && (
                <span style={{ color: "var(--warn, #e08030)" }}>（{resultMeta.failedTiles} 片瓦片抓取失败，对应位置留白）</span>
              )}
            </div>
            <div style={{ display: "flex", gap: 6 }}>
              <button onClick={download} style={{ flex: 1, padding: "5px 8px", fontSize: 10.5, cursor: "pointer", background: "var(--accent-dim)", color: "var(--accent-hi)", border: "1px solid var(--accent)" }}>
                下载{resultMeta.chunked ? " ZIP" : (resultMeta.format === "jpeg" ? " JPEG" : " PNG")}
              </button>
              <button onClick={() => reset()} style={{ padding: "5px 8px", fontSize: 10.5, cursor: "pointer", background: "transparent", color: "var(--text-2)", border: "1px solid var(--border-2)" }}>
                关闭
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
