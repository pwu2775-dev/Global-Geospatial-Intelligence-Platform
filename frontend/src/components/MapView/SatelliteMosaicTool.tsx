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
 *
 * 多语言：文案走 SATELLITE_MOSAIC_TEXT 三语目录（useCatalog 渲染期取词，模块
 * 顶层绝不调用）。提示与降级通知只把「事实数据」（缩放级别、倍数、形状）存进
 * state，渲染期再取词，语言切换后立即跟着换；信源名称/说明按 id 查
 * MOSAIC_SOURCE_TEXT / MOSAIC_SOURCE_NOTE（数据里的中文 label 只作兜底）。
 * 数字、文件大小、日期随语言走 Intl；卫星名（Sentinel-2 / Esri / Bing / GSI）
 * 保留英文原名。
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
import {
  MOSAIC_METADATA_FILE, buildMosaicExportMetadata, embedMetadataInBlob,
} from "../../utils/mosaicMetadata";
import { styleReady } from "../../utils/styleReady";
import { useLanguage } from "../../i18n/createI18n";
import { useCatalog } from "../../i18n/catalog";
import { formatDateTime, formatDecimal, formatNumber } from "../../i18n/format";
import type { Language } from "../../i18n/types";
import {
  SATELLITE_MOSAIC_TEXT, MOSAIC_SOURCE_TEXT, MOSAIC_SOURCE_NOTE,
} from "../../i18n/catalogs/satelliteMosaicUi";

const SHAPE_SRC = "ggip-mosaic-shape";
const SHAPE_FILL = "ggip-mosaic-fill";
const SHAPE_LINE = "ggip-mosaic-line";

// 单片瓦片体积的粗略估算（JPEG，实测同类卫星瓦片约 15~30KB/片）——仅用于
// 导出前给用户一个数量级参考，不是精确计算。
const EST_BYTES_PER_TILE = 24_000;
// 分块时随 ZIP 附带的缩略总览图，长边不超过这个像素数——只是给用户一眼看清
// 拼接效果，真正的高分辨率细节在各分块原图与 HTML 查看器里。
const PREVIEW_MAX_DIM = 1600;

// ZIP 内的附带文件名：保持 ASCII，跨平台解压不会乱码；界面上提到这些文件时
// 用同名占位符插值，保证三种语言的说法与实际文件名一致。
const ZIP_NOTE_FILE = "export-note.txt";
const ZIP_PREVIEW_FILE = "preview.jpg";
const ZIP_VIEWER_FILE = "mosaic-viewer.html";

/** 提示与降级通知只存事实数据，渲染期按当前语言取词。 */
type MosaicNotice =
  | { kind: "downgrade"; wanted: number; actual: number; factor: number }
  | { kind: "retry"; z: number }
  | { kind: "probe"; z: number; next: number };

type HintKey = "" | "hintRect" | "hintPolygon" | "hintNeedThree";

function fmtBytes(n: number, lang: Language): string {
  if (n < 1024 * 1024) return `${formatDecimal(n / 1024, lang, 0)}KB`;
  return `${formatDecimal(n / (1024 * 1024), lang, 1)}MB`;
}

/** 发布批次日期按语言格式化（按本地日历拆分，避免 ISO 字符串被当成 UTC 跨日）。 */
function fmtIsoDate(iso: string, lang: Language): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return iso;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return formatDateTime(d, lang, { year: "numeric", month: "2-digit", day: "2-digit" });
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
  const tx = useCatalog(SATELLITE_MOSAIC_TEXT, "satelliteMosaic");
  const language = useLanguage();
  const { releases, loading, error } = useWaybackReleases();
  useEffect(() => { if (value == null && releases.length) onChange(releases[0].releaseNum); }, [value, releases, onChange]);
  return <div style={{ marginBottom: 8, fontSize: 10 }}><label>{tx("wbBatchLabel")} <select aria-label={tx("wbSelectAria")} value={value ?? ''} disabled={loading} onChange={e => onChange(Number(e.target.value))}>
    {!releases.length && <option value={value ?? ''}>{loading ? tx("wbLoading") : value ?? tx("wbNoBatches")}</option>}
    {value != null && releases.length > 0 && !releases.some(r => r.releaseNum === value) && <option value={value}>{tx("wbOutOfCatalog", { n: formatNumber(value, language) })}</option>}
    {releases.map(r => <option key={r.releaseNum} value={r.releaseNum}>{fmtIsoDate(r.date, language)} · {r.releaseNum}</option>)}
  </select></label>{error && <div role="alert">{tx("wbLoadFailed", { reason: error })}</div>}<div>{tx("wbNote")}</div></div>;
}

export default function SatelliteMosaicTool() {
  const map = useMap();
  const language = useLanguage();
  const tx = useCatalog(SATELLITE_MOSAIC_TEXT, "satelliteMosaic");
  const txSource = useCatalog(MOSAIC_SOURCE_TEXT, "satelliteMosaic");
  const txSourceNote = useCatalog(MOSAIC_SOURCE_NOTE, "satelliteMosaic");
  /** 信源名称/说明按 id 查三语表；表里没有该 id 时回退数据里的原字符串。 */
  const sourceLabel = useCallback(
    (id: string, fallback: string) => (MOSAIC_SOURCE_TEXT[id] ? txSource(id) : fallback),
    [txSource],
  );
  const sourceNote = useCallback(
    (id: string, fallback: string) => (MOSAIC_SOURCE_NOTE[id] ? txSourceNote(id) : fallback),
    [txSourceNote],
  );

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
  const [embedMetadata, setEmbedMetadata] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const [hint, setHint] = useState<HintKey>("");
  const [notice, setNotice] = useState<MosaicNotice | null>(null);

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

  /** 提示与降级通知在渲染期取词，语言切换立即生效。 */
  const noticeText = useMemo(() => {
    if (!notice) return "";
    if (notice.kind === "downgrade") {
      return tx("noticeDowngrade", {
        wanted: notice.wanted,
        actual: notice.actual,
        factor: formatNumber(notice.factor, language),
      });
    }
    return notice.kind === "probe"
      ? tx("noticeProbe", { z: notice.z, next: notice.next })
      : tx("noticeRetry", { z: notice.z, next: notice.z - 1 });
  }, [notice, tx, language]);

  // ── 矩形拖拽框选（与 SpatialQuery 的矩形模式同款手势）───────────────────────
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
      if (pts.length >= 3) setSelection(bboxFromPolygon(pts), [...pts]);
      else setHint("hintNeedThree");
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
    if (source.id === "esri-wayback" && waybackReleaseNum == null) { setError(tx("errNoBatch")); return; }
    const controller = new AbortController();
    abortRef.current = controller;
    setError(null); setNotice(null);
    setStatus("probing");
    try {
      let targetZoom = plan.zoom;
      while (targetZoom >= 0) {
      try {
      const exportPlan = await resolveMosaicCoverage(
        source, bbox, targetZoom, waybackReleaseNum, controller.signal,
        (info) => setNotice({ kind: "probe", z: info.z, next: info.nextZ }),
      );
      targetZoom = exportPlan.zoom;
      const exportChunks = splitPlanIntoChunks(exportPlan, CHUNK_DIM, source.tileSize);
      const exportRows = Math.max(...exportChunks.map(c => c.chunkRow)) + 1, exportCols = Math.max(...exportChunks.map(c => c.chunkCol)) + 1;
      const downgrade = exportPlan.zoom < plan.zoom
        ? tx("noticeDowngrade", {
          wanted: plan.zoom,
          actual: exportPlan.zoom,
          factor: formatNumber(2 ** (plan.zoom - exportPlan.zoom), language),
        })
        : '';
      setNotice(downgrade
        ? { kind: "downgrade", wanted: plan.zoom, actual: exportPlan.zoom, factor: 2 ** (plan.zoom - exportPlan.zoom) }
        : null);
      const probe = await probeMosaicSource(source, exportPlan, waybackReleaseNum, controller.signal);
      if (controller.signal.aborted) return;
      if (!probe.ok) { setError(probe.reason); return; }

      setStatus("fetching");
      setProgress({ done: 0, total: exportPlan.tileCount });
      setChunkProgress({ index: 0, total: exportChunks.length });

      const chunked = exportChunks.length > 1;
      const ext = format === "jpeg" ? "jpg" : "png";
      const fileNameFor = (c: ChunkedMosaicPlan) => `ggip-mosaic-${source.id}-z${exportPlan.zoom}-r${c.chunkRow}-c${c.chunkCol}.${ext}`;
      const generatedAt = new Date().toISOString();
      const metadata = embedMetadata
        ? buildMosaicExportMetadata({
          source: {
            id: source.id,
            label: sourceLabel(source.id, source.label),
            englishLabel: source.englishLabel,
            attribution: source.attribution,
            waybackRelease: source.id === "esri-wayback" ? waybackReleaseNum : null,
          },
          plan: exportPlan, chunks: exportChunks, fileNameFor,
          format, shape: polygon ? "polygon" : "rect", polygon,
          requestedZoom: plan.zoom, generatedAt, tileSize: source.tileSize,
          chunkRows: exportRows, chunkCols: exportCols,
        })
        : null;

      let tilesDoneSoFar = 0;
      let totalFailed = 0;
      let singleBlob: Blob | null = null;
      const zipFiles: { name: string; data: Uint8Array }[] = [];
      if (chunked && downgrade) zipFiles.push({ name: ZIP_NOTE_FILE, data: new TextEncoder().encode(downgrade) });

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
        const outBlob = metadata
          ? await embedMetadataInBlob(blob, format, metadata.chunks[i], metadata)
          : blob;
        if (controller.signal.aborted) return;

        if (chunked) {
          zipFiles.push({ name: fileNameFor(chunk), data: new Uint8Array(await outBlob.arrayBuffer()) });
        } else {
          singleBlob = outBlob;
        }
      }
      if (controller.signal.aborted) return;

      let previewDataUrl: string | null = null;
      if (chunked && overviewCanvas) {
        previewDataUrl = overviewCanvas.toDataURL("image/jpeg", 0.85);
        const previewBlob = await canvasToBlob(overviewCanvas, "jpeg", 0.85);
        zipFiles.push({ name: ZIP_PREVIEW_FILE, data: new Uint8Array(await previewBlob.arrayBuffer()) });
        const html = buildMosaicViewerHtml({
          chunks: exportChunks,
          sourceLabel: sourceLabel(source.id, source.label),
          zoom: exportPlan.zoom,
          fileNameFor,
          text: {
            lang: language,
            title: tx("viewerTitle"),
            heading: ({ sourceLabel: label, zoom, chunkCount }) =>
              tx("viewerHeading", { source: label, zoom, count: formatNumber(chunkCount, language) }),
            chunkAlt: (row, col) => tx("viewerChunkAlt", { row, col }),
          },
        });
        zipFiles.push({ name: ZIP_VIEWER_FILE, data: new TextEncoder().encode(html) });
      }
      if (chunked && metadata) {
        zipFiles.push({
          name: MOSAIC_METADATA_FILE,
          data: new TextEncoder().encode(JSON.stringify(metadata, null, 2)),
        });
      }

      const finalBlob = chunked ? buildZip(zipFiles) : (singleBlob as Blob);
      setResult(URL.createObjectURL(finalBlob), {
        sourceId: source.id, sourceLabel: source.label, zoom: exportPlan.zoom, requestedZoom: plan.zoom,
        widthPx: exportPlan.cropWidth, heightPx: exportPlan.cropHeight, tileCount: exportPlan.tileCount,
        failedTiles: totalFailed, bbox, polygon, generatedAt: generatedAt,
        format, chunked, chunkRows: exportRows, chunkCols: exportCols, previewDataUrl,
        metadataEmbedded: !!metadata,
      });
      return;
      } catch (error) {
        if (error instanceof MissingMosaicTileError && targetZoom > 0 && !controller.signal.aborted) {
          setNotice({ kind: "retry", z: targetZoom });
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
    plan, bbox, polygon, chunks, chunkRowsN, chunkColsN, source, waybackReleaseNum, format, embedMetadata,
    setError, setStatus, setProgress, setChunkProgress, setResult,
    tx, language, sourceLabel,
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
  const shapeLabel = polygon ? tx("shapePolygon") : tx("shapeRect");

  return (
    <div style={{
      position: "absolute", bottom: "calc(var(--status-h) + 10px)", left: "calc(50% - 110px)",
      transform: "translateX(-50%)", zIndex: 24, maxWidth: 340, minWidth: 260,
      background: "var(--bg-1)", border: "1px solid var(--border-strong)",
      backdropFilter: "blur(20px)", boxShadow: "var(--shadow)",
    }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "6px 10px", borderBottom: "1px solid var(--border)" }}>
        <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.08em", color: "var(--accent-hi)" }}>
          {tx("panelTitle")}{bbox ? ` · ${shapeLabel}` : ""}
        </span>
        <span role="button" aria-label={tx("closePanelAria")} title={tx("close")} tabIndex={0}
          onClick={() => reset()} style={{ fontSize: 12, color: "var(--text-dim)", cursor: "pointer", lineHeight: 1 }}>×</span>
      </div>

      <div style={{ padding: "8px 10px", fontSize: 11 }}>
        {drawMode !== "off" && !bbox && (
          <div style={{ color: "var(--text-2)" }}>{hint ? tx(hint) : ""}</div>
        )}

        {bbox && (status === "selected" || status === "error") && (
          <>
            <div style={{ marginBottom: 6, color: "var(--text-2)" }}>
              {tx("sourceLabel")}
              <select
                aria-label={tx("sourceLabel")}
                value={sourceId}
                onChange={(e) => setSourceId(e.target.value)}
                style={{
                  marginLeft: 8, width: "calc(100% - 40px)", background: "var(--bg-2)",
                  color: "var(--text-1)", border: "1px solid var(--border-2)", fontSize: 10.5, padding: "2px 4px",
                }}
              >
                {MOSAIC_SOURCES.map((s) => <option key={s.id} value={s.id}>{sourceLabel(s.id, s.label)}</option>)}
              </select>
            </div>
            <div style={{ fontSize: 9.5, color: "var(--text-3)", marginBottom: 8, lineHeight: 1.5 }}>{sourceNote(source.id, source.resNote)}</div>

            {sourceId === "esri-wayback" && <MosaicWaybackBatch value={waybackReleaseNum ?? null} onChange={setExportRelease} />}
            {plan && (
              <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginBottom: 8, fontSize: 10 }}>
                <span style={{ color: "var(--text-dim)" }}>{tx("metricZoom")} <b style={{ color: "var(--text-1)", fontFamily: "var(--font-mono)" }}>Z{plan.zoom}</b></span>
                <span style={{ color: "var(--text-dim)" }}>{tx("metricTiles")} <b style={{ color: tooManyTiles ? "var(--warn, #e08030)" : "var(--text-1)", fontFamily: "var(--font-mono)" }}>{formatNumber(plan.tileCount, language)}</b></span>
                <span style={{ color: "var(--text-dim)" }}>{tx("metricOutputPixels")} <b style={{ color: "var(--text-1)", fontFamily: "var(--font-mono)" }}>{formatNumber(plan.cropWidth, language)}×{formatNumber(plan.cropHeight, language)}</b></span>
                <span style={{ color: "var(--text-dim)" }}>{tx("approxSize", { size: fmtBytes(estBytes, language) })}</span>
              </div>
            )}

            {polygon && (
              <div style={{ marginBottom: 8, fontSize: 9.5, color: "var(--text-3)", lineHeight: 1.5 }}>
                {tx("polyFetchNote")}
                {format === "jpeg" && tx("polyJpegNote")}
              </div>
            )}

            {!tooManyTiles && chunks.length > 1 && (
              <div style={{ marginBottom: 8, fontSize: 10, color: "var(--text-2)", lineHeight: 1.5 }}>
                {tx("chunkPlanNote", {
                  dim: CHUNK_DIM,
                  rows: formatNumber(chunkRowsN, language),
                  cols: formatNumber(chunkColsN, language),
                  count: formatNumber(chunks.length, language),
                })}
              </div>
            )}

            {tooManyTiles && (
              <div style={{ marginBottom: 8, fontSize: 10, color: "var(--warn, #e08030)", lineHeight: 1.5 }}>
                {tx("tileLimitNote", {
                  need: formatNumber(plan?.tileCount ?? 0, language),
                  max: formatNumber(MAX_TILE_COUNT, language),
                })}
              </div>
            )}

            <div style={{ display: "flex", gap: 8, marginBottom: 6, alignItems: "center" }}>
              <span style={{ color: "var(--text-dim)", fontSize: 10 }}>{tx("formatLabel")}</span>
              {(["jpeg", "png"] as const).map((f) => (
                <label key={f} style={{ display: "flex", alignItems: "center", gap: 3, fontSize: 10, color: "var(--text-2)", cursor: "pointer" }}>
                  <input type="radio" checked={format === f} onChange={() => setFormat(f)} />
                  {f === "jpeg" ? tx("formatJpeg") : tx("formatPng")}
                </label>
              ))}
            </div>
            <div style={{ marginBottom: 8 }}>
              <label style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 10, color: "var(--text-2)", cursor: "pointer" }}>
                <input type="checkbox" checked={embedMetadata} onChange={(e) => setEmbedMetadata(e.target.checked)} />
                {tx("metaLabel")}
              </label>
              {embedMetadata && (
                <div style={{ marginTop: 4, fontSize: 9.5, color: "var(--text-3)", lineHeight: 1.5 }}>
                  {tx("metaNote", { file: MOSAIC_METADATA_FILE })}
                </div>
              )}
            </div>

            {error && <div role="alert" style={{ marginBottom: 8, fontSize: 10, color: "var(--live, #ff5050)" }}>{error}</div>}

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
                {tx("runExport")}
              </button>
              <button
                onClick={() => setDrawMode(lastModeRef.current)}
                style={{ padding: "5px 8px", fontSize: 10.5, cursor: "pointer", background: "transparent", color: "var(--text-2)", border: "1px solid var(--border-2)" }}
              >
                {tx("reselect")}
              </button>
            </div>
          </>
        )}

        {noticeText && ["probing", "fetching", "done"].includes(status) && <div role="status" style={{ color: "var(--warn, #e08030)", marginBottom: 8, fontSize: 10, lineHeight: 1.5 }}>{noticeText}</div>}
        {(status === "probing" || status === "fetching") && (
          <>
            <div style={{ color: "var(--text-2)", marginBottom: 6 }}>
              {status === "probing"
                ? tx("probing")
                : chunkProgress.total > 1
                  ? tx("fetchingChunk", {
                    index: formatNumber(chunkProgress.index, language),
                    total: formatNumber(chunkProgress.total, language),
                    done: formatNumber(progress.done, language),
                    all: formatNumber(progress.total, language),
                  })
                  : tx("fetchingTiles", {
                    done: formatNumber(progress.done, language),
                    all: formatNumber(progress.total, language),
                  })}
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
              {tx("cancel")}
            </button>
          </>
        )}

        {status === "done" && resultMeta && resultUrl && (
          <>
            {(resultMeta.chunked ? resultMeta.previewDataUrl : resultUrl) && (
              <img
                src={(resultMeta.chunked ? resultMeta.previewDataUrl : resultUrl) as string}
                alt={tx("previewAlt")}
                style={{ width: "100%", maxHeight: 160, objectFit: "contain", marginBottom: 8, border: "1px solid var(--border-2)" }}
              />
            )}
            <div style={{ fontSize: 10, color: "var(--text-2)", marginBottom: 8, lineHeight: 1.6 }}>
              {resultMeta.requestedZoom != null && resultMeta.requestedZoom > resultMeta.zoom && (
                <strong>{tx("resultDowngraded", { wanted: resultMeta.requestedZoom, actual: resultMeta.zoom })}</strong>
              )}
              {tx("resultSummary", {
                source: sourceLabel(resultMeta.sourceId, resultMeta.sourceLabel),
                zoom: resultMeta.zoom,
                w: formatNumber(resultMeta.widthPx, language),
                h: formatNumber(resultMeta.heightPx, language),
              })}
              {resultMeta.chunked && (
                <>
                  {tx("resultChunked", {
                    rows: formatNumber(resultMeta.chunkRows, language),
                    cols: formatNumber(resultMeta.chunkCols, language),
                    count: formatNumber(resultMeta.chunkRows * resultMeta.chunkCols, language),
                    viewer: ZIP_VIEWER_FILE,
                  })}
                </>
              )}
              {resultMeta.failedTiles > 0 && (
                <span style={{ color: "var(--warn, #e08030)" }}>{tx("resultFailed", { n: formatNumber(resultMeta.failedTiles, language) })}</span>
              )}
              {resultMeta.metadataEmbedded && (
                <span>{tx("resultMetadata")}{resultMeta.chunked && tx("resultMetadataFile", { file: MOSAIC_METADATA_FILE })}</span>
              )}
            </div>
            <div style={{ display: "flex", gap: 6 }}>
              <button onClick={download} style={{ flex: 1, padding: "5px 8px", fontSize: 10.5, cursor: "pointer", background: "var(--accent-dim)", color: "var(--accent-hi)", border: "1px solid var(--accent)" }}>
                {tx("downloadKind", { kind: resultMeta.chunked ? "ZIP" : (resultMeta.format === "jpeg" ? "JPEG" : "PNG") })}
              </button>
              <button onClick={() => reset()} style={{ padding: "5px 8px", fontSize: 10.5, cursor: "pointer", background: "transparent", color: "var(--text-2)", border: "1px solid var(--border-2)" }}>
                {tx("close")}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
