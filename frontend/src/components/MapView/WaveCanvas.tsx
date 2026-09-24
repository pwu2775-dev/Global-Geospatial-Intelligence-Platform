/**
 * 波浪场动画 —— 复用风场/海流粒子机制（地理坐标轨迹 + 每帧重投影）。
 * 数据：/weather/marine-grid（含 wave_u/wave_v 传播方向单位向量、wave_height 有效浪高）。
 * 粒子沿波浪传播方向匀速漂移，按有效浪高着色（平静深蓝 → 大浪青白）。
 */

import { useEffect, useRef, useCallback } from "react";
import { useMap } from "./MapView";
import { useMapStore } from "../../store/mapStore";
import apiClient from "../../api/client";
import { usePolling } from "../../hooks/usePolling";
import { useTrailingRequest } from "../../hooks/useTrailingRequest";
import { frameProjector } from "../../utils/frameProjector";
import { createTrailRenderer } from "../../utils/trailRenderer";
interface GridPoint { lat: number; lon: number; wave_u: number; wave_v: number; wave_height: number; }
interface GridData { bbox: number[]; cols: number; rows: number; points: GridPoint[]; ranges: { wave_height: number[] }; }

const N = 1300;
const TRAIL_LEN = 8;
const LIFE = 130;
const SPEED_BASE = 0.0009;    // 波浪单位方向向量，匀速漂移
const SPAN_CAP = 70;
const MAX_SEG_FR = 0.18;

// 浪高配色：0.5m 深蓝 → 2m 青 → 4m+ 青白
const RAMP: [number, number, number][] = [
  [26, 66, 120], [30, 120, 180], [64, 180, 210],
  [130, 220, 225], [200, 240, 245], [235, 250, 255],
];
function waveColor(ratio: number): [number, number, number] {
  const t = Math.max(0, Math.min(0.9999, ratio)) * (RAMP.length - 1);
  const lo = Math.floor(t), f = t - lo;
  const [r1, g1, b1] = RAMP[lo], [r2, g2, b2] = RAMP[lo + 1];
  return [Math.round(r1 + (r2 - r1) * f), Math.round(g1 + (g2 - g1) * f), Math.round(b1 + (b2 - b1) * f)];
}

function sample(grid: GridData, lon: number, lat: number): [number, number, number] {
  const { points, cols, rows, bbox } = grid;
  if (points.length < 4) return [0, 0, 0];
  const dx = (bbox[2] - bbox[0]) / Math.max(cols - 1, 1);
  const dy = (bbox[3] - bbox[1]) / Math.max(rows - 1, 1);
  const col = (lon - bbox[0]) / dx, row = (lat - bbox[1]) / dy;
  const ci = Math.max(0, Math.min(cols - 2, Math.floor(col)));
  const ri = Math.max(0, Math.min(rows - 2, Math.floor(row)));
  const fx = col - ci, fy = row - ri;
  const i00 = ri * cols + ci, i10 = i00 + 1, i01 = i00 + cols, i11 = i01 + 1;
  if (i11 >= points.length) return [0, 0, 0];
  const L = (a: number, b: number, t: number) => a + (b - a) * t;
  const u = L(L(points[i00].wave_u, points[i10].wave_u, fx), L(points[i01].wave_u, points[i11].wave_u, fx), fy);
  const v = L(L(points[i00].wave_v, points[i10].wave_v, fx), L(points[i01].wave_v, points[i11].wave_v, fx), fy);
  const h = L(L(points[i00].wave_height, points[i10].wave_height, fx), L(points[i01].wave_height, points[i11].wave_height, fx), fy);
  return [u, v, h];
}

export default function WaveCanvas() {
  const map = useMap();
  const show = useMapStore((s) => s.activeLayerIds.has("weather-waves"));
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const animRef = useRef<number>(0);
  const gridRef = useRef<GridData | null>(null);
  const resetRef = useRef(0);

  const runFetchGrid = useCallback(async () => {
    if (!map || !show) return;
    try {
      const b = map.getBounds();
      const pad = 0.5;
      const bbox = [
        Math.max(-180, b.getWest() - pad), Math.max(-90, b.getSouth() - pad),
        Math.min(180, b.getEast() + pad), Math.min(90, b.getNorth() + pad),
      ];
      const resp = await apiClient.get<GridData>("/weather/marine-grid", { params: { bbox: bbox.join(","), resolution: 1 } });
      gridRef.current = resp.data;
      resetRef.current++;
    } catch (e) { console.warn("波浪网格:", e); }
  }, [map, show]);
  const fetchGrid = useTrailingRequest(runFetchGrid);

  usePolling(fetchGrid, 600_000, { enabled: !!map && show, immediate: false });

  useEffect(() => {
    if (!map || !show) return;
    fetchGrid();
    const onMoveEnd = () => fetchGrid();
    map.on("moveend", onMoveEnd);
    return () => { map.off("moveend", onMoveEnd); };
  }, [map, show, fetchGrid]);

  useEffect(() => {
    if (!show || !map) { cancelAnimationFrame(animRef.current); return; }
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d", { alpha: true })!;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    let cssW = 0, cssH = 0;
    const sizeCanvas = () => {
      const r = map.getContainer().getBoundingClientRect();
      cssW = r.width; cssH = r.height;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(cssW * dpr); canvas.height = Math.round(cssH * dpr);
      canvas.style.width = cssW + "px"; canvas.style.height = cssH + "px";
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    sizeCanvas();

    const pLon = new Float64Array(N), pLat = new Float64Array(N), age = new Float32Array(N);
    const tLon = new Float64Array(N * TRAIL_LEN), tLat = new Float64Array(N * TRAIL_LEN);
    const tCnt = new Int16Array(N), tHead = new Int16Array(N);
    const spawn = (i: number) => {
      const bbox = gridRef.current?.bbox ?? [-180, -90, 180, 90];
      pLon[i] = bbox[0] + Math.random() * (bbox[2] - bbox[0]);
      pLat[i] = bbox[1] + Math.random() * (bbox[3] - bbox[1]);
      age[i] = Math.floor(Math.random() * LIFE); tCnt[i] = 0; tHead[i] = 0;
    };
    for (let i = 0; i < N; i++) spawn(i);
    const pushTrail = (i: number) => {
      const base = i * TRAIL_LEN;
      tLon[base + tHead[i]] = pLon[i]; tLat[base + tHead[i]] = pLat[i];
      tHead[i] = (tHead[i] + 1) % TRAIL_LEN; if (tCnt[i] < TRAIL_LEN) tCnt[i]++;
    };
    // 逐段描边按样式分组（见 utils/trailRenderer）；透明度随浪高变化
    const trails = createTrailRenderer({
      colorOf: waveColor, alphaOf: (r, seg) => (0.14 + 0.7 * seg) * (0.45 + 0.55 * r), widthOf: (seg) => 0.6 + 1.3 * seg,
      trailLen: TRAIL_LEN, maxSegments: N * TRAIL_LEN,
    });
    let lastReset = resetRef.current, running = true;

    const loop = () => {
      if (!running) return;
      const r = map.getContainer().getBoundingClientRect();
      if (Math.abs(r.width - cssW) > 1 || Math.abs(r.height - cssH) > 1) sizeCanvas();
      if (resetRef.current !== lastReset) { lastReset = resetRef.current; for (let i = 0; i < N; i++) spawn(i); }

      const grid = gridRef.current;
      const maxH = grid?.ranges?.wave_height?.[1] || 4;
      const bbox = grid?.bbox;
      const viewSpan = bbox ? bbox[2] - bbox[0] : 40;
      const speed = SPEED_BASE * Math.max(2, Math.min(viewSpan, SPAN_CAP));
      const maxSeg = cssW * MAX_SEG_FR;
      ctx.clearRect(0, 0, cssW, cssH);
      // 开三维地形时 map.project 每次要查 DEM(~58µs)，逐点调用会让单帧耗时上秒；按帧建缓存投影器
      const project = frameProjector(map);
      trails.reset();
      // butt 而非 round：逐段 stroke 时圆头端点是主要光栅化开销（原因见 WindCanvas 同处注释）
      ctx.lineCap = "butt";

      for (let i = 0; i < N; i++) {
        let u = 0, v = 0, h = 0;
        if (grid && grid.points.length > 3) [u, v, h] = sample(grid, pLon[i], pLat[i]);
        pushTrail(i);
        const cosLat = Math.max(0.05, Math.cos(pLat[i] * Math.PI / 180));
        pLon[i] += (u / cosLat) * speed; pLat[i] += v * speed; age[i]++;
        const out = bbox && (pLon[i] < bbox[0] || pLon[i] > bbox[2] || pLat[i] < bbox[1] || pLat[i] > bbox[3]);
        // 无浪(浪高≈0，多为陆地/内陆)不绘制
        if (age[i] > LIFE || out || h < 0.05) { if (age[i] > LIFE || out) spawn(i); continue; }
        const cnt = tCnt[i]; if (cnt < 2) continue;
        const ratio = Math.min(1, h / maxH);
        const base = i * TRAIL_LEN;
        let prevX = NaN, prevY = NaN;
        for (let k = 0; k < cnt; k++) {
          const idx = (tHead[i] - cnt + k + TRAIL_LEN * 2) % TRAIL_LEN;
          let sx: number, sy: number;
          try { const p = project(tLon[base + idx], tLat[base + idx]); sx = p.x; sy = p.y; }
          catch { prevX = NaN; continue; }
          if (!Number.isNaN(prevX)) {
            const offBoth = (sx < -50 && prevX < -50) || (sx > cssW + 50 && prevX > cssW + 50) || (sy < -50 && prevY < -50) || (sy > cssH + 50 && prevY > cssH + 50);
            const tooLong = Math.abs(sx - prevX) > maxSeg || Math.abs(sy - prevY) > maxSeg;
            if (!offBoth && !tooLong) trails.add(ratio, k, cnt, prevX, prevY, sx, sy);
          }
          prevX = sx; prevY = sy;
        }
      }
      trails.draw(ctx);
      animRef.current = requestAnimationFrame(loop);
    };
    loop();
    return () => { running = false; cancelAnimationFrame(animRef.current); ctx.clearRect(0, 0, cssW, cssH); };
  }, [show, map]);

  if (!show) return null;
  return <canvas ref={canvasRef} style={{ position: "absolute", top: 0, left: 0, width: "100%", height: "100%", pointerEvents: "none", zIndex: 4 }} />;
}
