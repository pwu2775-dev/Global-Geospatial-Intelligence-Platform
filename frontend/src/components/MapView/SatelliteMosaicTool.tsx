/**
 * 高分辨率卫星影像拼接导出——框选一块区域，按该信源在最大缩放级别下能提供的
 * 最细瓦片，把落在选区内的全部瓦片抓下来拼成一整张图并裁切到精确选区，导出。
 *
 * 单个文件受浏览器画布尺寸限制（CHUNK_DIM，8192px）——选区所需画布超过这个
 * 尺寸时不再拒绝导出，而是自动按瓦片网格切成多块（每块仍 ≤ CHUNK_DIM），
 * 逐块拼接后打包成一个 ZIP 下载；未超限时行为不变，仍是单张 PNG/JPEG。
 *
 * 交互与 SpatialQuery 的矩形框选完全同款（按住拖出矩形、松开完成），但这里
 * 只关心"选出一个矩形范围"本身，不做要素统计——所以不复用 queryMode，
 * 用独立的 mosaicStore.active 表示"正在拖拽选区"，三者的互斥关系（测量/
 * 空间查询/本工具只能同时开一个）在 MeasureToolbar 里统一维护。
 *
 * 面板位置与 SpatialQuery 的结果面板镜像对称（各自在屏幕下方中部的两侧），
 * 避免两者恰好同时可见时互相遮挡。
 */

import { useEffect, useRef, useState, useCallback, useMemo } from "react";
import maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useMapStore } from "../../store/mapStore";
import { useMosaicStore } from "../../store/mosaicStore";
import {
  computeMosaicPlan, getMosaicSource, planExceedsLimit, probeMosaicSource,
  stitchMosaic, cropMosaicCanvas, canvasToBlob, splitPlanIntoChunks,
  MOSAIC_SOURCES, CHUNK_DIM, MAX_TILE_COUNT,
  type MosaicBBox,
} from "../../utils/tileMosaic";
import { buildZip } from "../../utils/zipWriter";

const SHAPE_SRC = "ggip-mosaic-shape";
const SHAPE_FILL = "ggip-mosaic-fill";
const SHAPE_LINE = "ggip-mosaic-line";

// 单片瓦片体积的粗略估算（JPEG，实测同类卫星瓦片约 15~30KB/片）——仅用于
// 导出前给用户一个数量级参考，不是精确计算。
const EST_BYTES_PER_TILE = 24_000;

function fmtBytes(n: number): string {
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)}KB`;
  return `${(n / (1024 * 1024)).toFixed(1)}MB`;
}

function drawRectPreview(map: maplibregl.Map, bbox: MosaicBBox): void {
  if (!map.isStyleLoaded()) return;
  const poly = [
    [bbox.west, bbox.south], [bbox.east, bbox.south],
    [bbox.east, bbox.north], [bbox.west, bbox.north], [bbox.west, bbox.south],
  ];
  const data: GeoJSON.Feature = { type: "Feature", geometry: { type: "Polygon", coordinates: [poly] }, properties: {} };
  const src = map.getSource(SHAPE_SRC) as maplibregl.GeoJSONSource | undefined;
  if (src) { src.setData(data); return; }
  map.addSource(SHAPE_SRC, { type: "geojson", data });
  map.addLayer({ id: SHAPE_FILL, type: "fill", source: SHAPE_SRC, paint: { "fill-color": "#d8a828", "fill-opacity": 0.1 } });
  map.addLayer({ id: SHAPE_LINE, type: "line", source: SHAPE_SRC, paint: { "line-color": "#f0c040", "line-width": 1.8, "line-dasharray": [2, 1] } });
}

function clearRectPreview(map: maplibregl.Map): void {
  for (const id of [SHAPE_LINE, SHAPE_FILL]) if (map.getLayer(id)) map.removeLayer(id);
  if (map.getSource(SHAPE_SRC)) map.removeSource(SHAPE_SRC);
}

export default function SatelliteMosaicTool() {
  const map = useMap();
  const active = useMosaicStore((s) => s.active);
  const bbox = useMosaicStore((s) => s.bbox);
  const sourceId = useMosaicStore((s) => s.sourceId);
  const status = useMosaicStore((s) => s.status);
  const progress = useMosaicStore((s) => s.progress);
  const chunkProgress = useMosaicStore((s) => s.chunkProgress);
  const resultUrl = useMosaicStore((s) => s.resultUrl);
  const resultMeta = useMosaicStore((s) => s.resultMeta);
  const error = useMosaicStore((s) => s.error);
  const setBbox = useMosaicStore((s) => s.setBbox);
  const setActive = useMosaicStore((s) => s.setActive);
  const setSourceId = useMosaicStore((s) => s.setSourceId);
  const setStatus = useMosaicStore((s) => s.setStatus);
  const setProgress = useMosaicStore((s) => s.setProgress);
  const setChunkProgress = useMosaicStore((s) => s.setChunkProgress);
  const setResult = useMosaicStore((s) => s.setResult);
  const setError = useMosaicStore((s) => s.setError);
  const reset = useMosaicStore((s) => s.reset);

  const waybackReleaseNum = useMapStore((s) => s.waybackReleaseNum);

  const [format, setFormat] = useState<"jpeg" | "png">("jpeg");
  const abortRef = useRef<AbortController | null>(null);
  const activeRef = useRef(active);
  activeRef.current = active;

  const source = useMemo(() => getMosaicSource(sourceId), [sourceId]);
  const plan = useMemo(() => (bbox ? computeMosaicPlan(bbox, source.maxzoom) : null), [bbox, source]);
  const tooManyTiles = plan ? planExceedsLimit(plan) : false;
  const chunks = useMemo(() => (plan && !tooManyTiles ? splitPlanIntoChunks(plan, CHUNK_DIM) : []), [plan, tooManyTiles]);
  const chunkRowsN = chunks.length ? Math.max(...chunks.map((c) => c.chunkRow)) + 1 : 0;
  const chunkColsN = chunks.length ? Math.max(...chunks.map((c) => c.chunkCol)) + 1 : 0;

  // ── 拖拽框选（与 SpatialQuery 的矩形模式同款手势）──────────────────────────
  useEffect(() => {
    if (!map || !active) return;
    map.dragPan.disable();
    map.getCanvas().style.cursor = "crosshair";

    let start: number[] | null = null;
    const onDown = (e: maplibregl.MapMouseEvent) => { start = [e.lngLat.lng, e.lngLat.lat]; e.preventDefault(); };
    const onMove = (e: maplibregl.MapMouseEvent) => {
      if (!start) return;
      drawRectPreview(map, {
        west: Math.min(start[0], e.lngLat.lng), east: Math.max(start[0], e.lngLat.lng),
        south: Math.min(start[1], e.lngLat.lat), north: Math.max(start[1], e.lngLat.lat),
      });
    };
    const onUp = (e: maplibregl.MapMouseEvent) => {
      if (!start) return;
      const s0 = start; start = null;
      const d = Math.hypot(map.project(s0 as [number, number]).x - e.point.x, map.project(s0 as [number, number]).y - e.point.y);
      if (d < 6) return; // 拖动幅度太小，忽略
      setBbox({
        west: Math.min(s0[0], e.lngLat.lng), east: Math.max(s0[0], e.lngLat.lng),
        south: Math.min(s0[1], e.lngLat.lat), north: Math.max(s0[1], e.lngLat.lat),
      });
    };
    map.on("mousedown", onDown); map.on("mousemove", onMove); map.on("mouseup", onUp);
    return () => {
      map.off("mousedown", onDown); map.off("mousemove", onMove); map.off("mouseup", onUp);
      map.dragPan.enable(); map.getCanvas().style.cursor = "";
    };
  }, [map, active, setBbox]);

  // 选区变化时重绘预览矩形；工具彻底关闭且无选区时清空
  useEffect(() => {
    if (!map) return;
    if (bbox) drawRectPreview(map, bbox);
    else if (!active) clearRectPreview(map);
  }, [map, bbox, active]);

  // 组件卸载时清理选区预览图层（本组件在 MapWorkspace 里常驻挂载，这里主要是防御性收尾）
  useEffect(() => () => { if (map) clearRectPreview(map); }, [map]);

  const cancel = useCallback(() => {
    abortRef.current?.abort();
    setStatus("selected");
  }, [setStatus]);

  const runExport = useCallback(async () => {
    if (!plan || !bbox || chunks.length === 0) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setError(null);
    setStatus("probing");
    try {
      const probe = await probeMosaicSource(source, plan, waybackReleaseNum, controller.signal);
      if (controller.signal.aborted) return;
      if (!probe.ok) { setError(probe.reason); return; }

      setStatus("fetching");
      setProgress({ done: 0, total: plan.tileCount });
      setChunkProgress({ index: 0, total: chunks.length });

      const chunked = chunks.length > 1;
      const ext = format === "jpeg" ? "jpg" : "png";
      let tilesDoneSoFar = 0;
      let totalFailed = 0;
      let singleBlob: Blob | null = null;
      const zipFiles: { name: string; data: Uint8Array }[] = [];

      for (let i = 0; i < chunks.length; i++) {
        const chunk = chunks[i];
        setChunkProgress({ index: i + 1, total: chunks.length });
        const { canvas, failed } = await stitchMosaic(
          chunk, source, waybackReleaseNum,
          (p) => setProgress({ done: tilesDoneSoFar + p.done, total: plan.tileCount }),
          controller.signal,
        );
        if (controller.signal.aborted) return;
        tilesDoneSoFar += chunk.tileCount;
        totalFailed += failed;

        const cropped = cropMosaicCanvas(canvas, chunk);
        const blob = await canvasToBlob(cropped, format);
        if (controller.signal.aborted) return;

        if (chunked) {
          zipFiles.push({
            name: `ggip-mosaic-${source.id}-z${plan.zoom}-r${chunk.chunkRow}-c${chunk.chunkCol}.${ext}`,
            data: new Uint8Array(await blob.arrayBuffer()),
          });
        } else {
          singleBlob = blob;
        }
      }
      if (controller.signal.aborted) return;

      const finalBlob = chunked ? buildZip(zipFiles) : (singleBlob as Blob);
      setResult(URL.createObjectURL(finalBlob), {
        sourceId: source.id, sourceLabel: source.label, zoom: plan.zoom,
        widthPx: plan.cropWidth, heightPx: plan.cropHeight, tileCount: plan.tileCount,
        failedTiles: totalFailed, bbox, generatedAt: new Date().toISOString(),
        format, chunked, chunkRows: chunkRowsN, chunkCols: chunkColsN,
      });
    } catch (err) {
      if ((err as Error)?.name === "AbortError") return;
      setError(err instanceof Error ? err.message : String(err));
    }
  }, [
    plan, bbox, chunks, chunkRowsN, chunkColsN, source, waybackReleaseNum, format,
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

  if (!active && !bbox) return null;

  const estTiles = plan?.tileCount ?? 0;
  const estBytes = estTiles * EST_BYTES_PER_TILE;

  return (
    <div style={{
      position: "absolute", bottom: "calc(var(--status-h) + 10px)", left: "calc(50% - 110px)",
      transform: "translateX(-50%)", zIndex: 24, maxWidth: 340, minWidth: 260,
      background: "var(--bg-1)", border: "1px solid var(--border-strong)",
      backdropFilter: "blur(20px)", boxShadow: "var(--shadow)",
    }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "6px 10px", borderBottom: "1px solid var(--border)" }}>
        <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.08em", color: "var(--accent-hi)" }}>
          高分辨率影像拼接导出
        </span>
        <span onClick={() => reset()} style={{ fontSize: 12, color: "var(--text-dim)", cursor: "pointer", lineHeight: 1 }}>×</span>
      </div>

      <div style={{ padding: "8px 10px", fontSize: 11 }}>
        {active && !bbox && (
          <div style={{ color: "var(--text-2)" }}>在地图上按住并拖动框出要导出的矩形区域</div>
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

            {plan && (
              <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginBottom: 8, fontSize: 10 }}>
                <span style={{ color: "var(--text-dim)" }}>缩放 <b style={{ color: "var(--text-1)", fontFamily: "var(--font-mono)" }}>Z{plan.zoom}</b></span>
                <span style={{ color: "var(--text-dim)" }}>瓦片 <b style={{ color: tooManyTiles ? "var(--warn, #e08030)" : "var(--text-1)", fontFamily: "var(--font-mono)" }}>{plan.tileCount}</b></span>
                <span style={{ color: "var(--text-dim)" }}>输出像素 <b style={{ color: "var(--text-1)", fontFamily: "var(--font-mono)" }}>{plan.cropWidth}×{plan.cropHeight}</b></span>
                <span style={{ color: "var(--text-dim)" }}>约 <b style={{ color: "var(--text-1)", fontFamily: "var(--font-mono)" }}>{fmtBytes(estBytes)}</b></span>
              </div>
            )}

            {!tooManyTiles && chunks.length > 1 && (
              <div style={{ marginBottom: 8, fontSize: 10, color: "var(--text-2)", lineHeight: 1.5 }}>
                单文件安全尺寸上限 {CHUNK_DIM}×{CHUNK_DIM}px，该选区将自动拆分为
                <b style={{ fontFamily: "var(--font-mono)" }}> {chunkRowsN}×{chunkColsN} </b>
                个分块（共 {chunks.length} 张），打包为 ZIP 下载。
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
                onClick={() => setActive(true)}
                style={{ padding: "5px 8px", fontSize: 10.5, cursor: "pointer", background: "transparent", color: "var(--text-2)", border: "1px solid var(--border-2)" }}
              >
                重新框选
              </button>
            </div>
          </>
        )}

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
            {!resultMeta.chunked && (
              <img src={resultUrl} alt="拼接结果预览" style={{ width: "100%", maxHeight: 160, objectFit: "contain", marginBottom: 8, border: "1px solid var(--border-2)" }} />
            )}
            <div style={{ fontSize: 10, color: "var(--text-2)", marginBottom: 8, lineHeight: 1.6 }}>
              {resultMeta.sourceLabel} · Z{resultMeta.zoom} · 总计 {resultMeta.widthPx}×{resultMeta.heightPx}px
              {resultMeta.chunked && (
                <> · 已拆分为 {resultMeta.chunkRows}×{resultMeta.chunkCols} 个分块（共 {resultMeta.chunkRows * resultMeta.chunkCols} 张，打包 ZIP）</>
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
