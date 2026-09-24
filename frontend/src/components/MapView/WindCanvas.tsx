/**
 * 风场粒子动画 — earth.nullschool / windy 风格，3D 完全贴地。
 *
 * 核心设计（彻底修复 3D 旋转错位）:
 *   - 每个粒子保存一段「地理坐标」轨迹历史（环形缓冲，存 lon/lat）。
 *   - 每一帧「完全清空」画布，再把每条轨迹的所有历史点用 map.project()
 *     重新投影到屏幕并重绘。绝不使用 destination-out 把旧轨迹烤进像素。
 *   - 因为 map.project() 应用完整相机矩阵（平移/缩放/俯仰/旋转），
 *     所以无论 2D 平移还是 3D 倾斜旋转，整条轨迹都被实时重投影 → 严丝合缝贴地。
 *   - 画布按 devicePixelRatio 放大 → 高清不糊。
 */

import { useEffect, useRef, useCallback } from "react";
import { useMap } from "./MapView";
import { useMapStore } from "../../store/mapStore";
import apiClient from "../../api/client";
import { usePolling } from "../../hooks/usePolling";
import { useTrailingRequest } from "../../hooks/useTrailingRequest";
import { frameProjector } from "../../utils/frameProjector";
import { createStrokeStyleCache } from "../../utils/strokeStyleCache";
interface GridPoint {
  lat: number; lon: number;
  wind_u: number; wind_v: number;
  wind_speed: number;
}
interface GridData {
  bbox: number[];
  cols: number; rows: number;
  points: GridPoint[];
  // 后端始终返回全部气象量的 range（不止 wind_speed），供图例复用。
  ranges: Record<string, number[]>;
}

// ── 可调参数 ───────────────────────────────────────────────────────────────────

const N          = 2400;   // 粒子数（兼顾密度与流畅度）
const TRAIL_LEN  = 8;      // 每条轨迹保留的历史点数（彗尾长度）
const LIFE       = 110;    // 粒子最大存活帧数
const SPEED_BASE = 0.00013;// 基准速度（按视口跨度自适应缩放）
const SPAN_CAP   = 70;     // 自适应速度的视口跨度上限（防止世界视角下粒子飞天）
const MAX_SEG_FR = 0.18;   // 单段最大屏幕长度（占画布宽比例），超过则跳过（防跨日界线长线）

// ── 颜色（静风→强风）─────────────────────────────────────────────────────────
// 借鉴 windy / World Monitor：低速冷蓝，高速暖橙红

const RAMP: [number, number, number][] = [
  [ 60, 110, 165], [ 70, 150, 205], [ 90, 200, 220],
  [120, 220, 180], [165, 225, 130], [210, 220,  95],
  [240, 200,  70], [245, 150,  55], [240, 100,  50],
  [225,  70,  70], [210,  90, 120],
];

function windColor(ratio: number): [number, number, number] {
  const t  = Math.max(0, Math.min(0.9999, ratio)) * (RAMP.length - 1);
  const lo = Math.floor(t), f = t - lo;
  const [r1, g1, b1] = RAMP[lo], [r2, g2, b2] = RAMP[lo + 1];
  return [
    Math.round(r1 + (r2 - r1) * f),
    Math.round(g1 + (g2 - g1) * f),
    Math.round(b1 + (b2 - b1) * f),
  ];
}

// ── 双线性风场采样（地理坐标）──────────────────────────────────────────────────

function sampleWind(grid: GridData, lon: number, lat: number): [number, number, number] {
  const { points, cols, rows, bbox } = grid;
  if (points.length < 4) return [0, 0, 0];

  const dx  = (bbox[2] - bbox[0]) / Math.max(cols - 1, 1);
  const dy  = (bbox[3] - bbox[1]) / Math.max(rows - 1, 1);
  const col = (lon - bbox[0]) / dx;
  const row = (lat - bbox[1]) / dy;
  const ci  = Math.max(0, Math.min(cols - 2, Math.floor(col)));
  const ri  = Math.max(0, Math.min(rows - 2, Math.floor(row)));
  const fx  = col - ci, fy = row - ri;

  const i00 = ri * cols + ci;
  const i10 = i00 + 1, i01 = i00 + cols, i11 = i01 + 1;
  if (i11 >= points.length) return [0, 0, 0];

  const L = (a: number, b: number, t: number) => a + (b - a) * t;
  const u = L(L(points[i00].wind_u, points[i10].wind_u, fx),
              L(points[i01].wind_u, points[i11].wind_u, fx), fy);
  const v = L(L(points[i00].wind_v, points[i10].wind_v, fx),
              L(points[i01].wind_v, points[i11].wind_v, fx), fy);
  return [u, v, Math.sqrt(u * u + v * v)];
}

// ── 组件 ────────────────────────────────────────────────────────────────────────

export default function WindCanvas() {
  const map      = useMap();
  const showWind = useMapStore((s) => s.activeLayerIds.has("weather-wind"));
  const setWeatherRanges = useMapStore((s) => s.setWeatherRanges);

  const canvasRef  = useRef<HTMLCanvasElement>(null);
  const animRef    = useRef<number>(0);
  const gridRef    = useRef<GridData | null>(null);
  const resetRef   = useRef(0);

  // 拉取风场网格
  const runFetchGrid = useCallback(async () => {
    if (!map || !showWind) return;
    try {
      const b = map.getBounds();
      const pad = 0.5;
      const bbox = [
        Math.max(-180, b.getWest()  - pad), Math.max(-90, b.getSouth() - pad),
        Math.min( 180, b.getEast()  + pad), Math.min( 90, b.getNorth() + pad),
      ];
      const resp = await apiClient.get<GridData>("/weather/grid", {
        params: { bbox: bbox.join(","), resolution: 1 },
      });
      gridRef.current = resp.data;
      resetRef.current++; // 新数据 → 重新撒点
      // 图例读实时范围而不是写死的数字（同一份 /weather/grid 响应，
      // 与 WeatherHeatmap 共用同一个 store 字段）。
      setWeatherRanges(resp.data.ranges as Record<string, [number, number]>);
    } catch (e) {
      console.warn("风场网格:", e);
    }
  }, [map, showWind, setWeatherRanges]);
  const fetchGrid = useTrailingRequest(runFetchGrid);

  usePolling(fetchGrid, 600_000, { enabled: !!map && showWind, immediate: false });

  useEffect(() => {
    if (!map || !showWind) return;
    fetchGrid();
    const onMoveEnd = () => fetchGrid();
    map.on("moveend", onMoveEnd);
    return () => {
      map.off("moveend", onMoveEnd);
    };
  }, [map, showWind, fetchGrid]);

  // 动画循环
  useEffect(() => {
    if (!showWind || !map) {
      cancelAnimationFrame(animRef.current);
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d", { alpha: true })!;

    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    let cssW = 0, cssH = 0;

    const sizeCanvas = () => {
      const r = map.getContainer().getBoundingClientRect();
      cssW = r.width; cssH = r.height;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width  = Math.round(cssW * dpr);
      canvas.height = Math.round(cssH * dpr);
      canvas.style.width  = cssW + "px";
      canvas.style.height = cssH + "px";
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); // 之后用 CSS 像素坐标绘制
    };
    sizeCanvas();

    // ── 粒子状态：当前地理坐标 + 地理轨迹环形缓冲 ──────────────────────────
    const pLon = new Float64Array(N);
    const pLat = new Float64Array(N);
    const age  = new Float32Array(N);
    // 轨迹历史（lon,lat 交错），每粒子 TRAIL_LEN 个点
    const tLon = new Float64Array(N * TRAIL_LEN);
    const tLat = new Float64Array(N * TRAIL_LEN);
    const tCnt = new Int16Array(N);  // 已填充点数
    const tHead = new Int16Array(N); // 环形写指针

    const spawn = (i: number) => {
      const bbox = gridRef.current?.bbox ?? [-180, -90, 180, 90];
      pLon[i] = bbox[0] + Math.random() * (bbox[2] - bbox[0]);
      pLat[i] = bbox[1] + Math.random() * (bbox[3] - bbox[1]);
      age[i]  = Math.floor(Math.random() * LIFE);
      tCnt[i] = 0; tHead[i] = 0;
    };
    for (let i = 0; i < N; i++) spawn(i);

    const pushTrail = (i: number) => {
      const base = i * TRAIL_LEN;
      tLon[base + tHead[i]] = pLon[i];
      tLat[base + tHead[i]] = pLat[i];
      tHead[i] = (tHead[i] + 1) % TRAIL_LEN;
      if (tCnt[i] < TRAIL_LEN) tCnt[i]++;
    };

    const styleOf = createStrokeStyleCache(windColor, (_r, seg) => 0.12 + 0.78 * seg, TRAIL_LEN);

    let lastReset = resetRef.current;
    let running   = true;

    const loop = () => {
      if (!running) return;

      // 容器尺寸变化（窗口缩放）时重设画布
      const r = map.getContainer().getBoundingClientRect();
      if (Math.abs(r.width - cssW) > 1 || Math.abs(r.height - cssH) > 1) sizeCanvas();

      // 视口变化 / 新数据 → 重新撒点（清空轨迹历史，避免跨视口拉线）
      if (resetRef.current !== lastReset) {
        lastReset = resetRef.current;
        for (let i = 0; i < N; i++) spawn(i);
      }

      const grid     = gridRef.current;
      const maxSpeed = grid?.ranges?.wind_speed?.[1] || 20;
      const bbox     = grid?.bbox;
      const viewSpan = bbox ? bbox[2] - bbox[0] : 40;
      // 钳制跨度：世界视角(跨度~360)下若不钳制，粒子每帧位移巨大 → 横扫全图长线
      const speed    = SPEED_BASE * Math.max(2, Math.min(viewSpan, SPAN_CAP));
      const maxSeg   = cssW * MAX_SEG_FR;

      // 关键：每帧完全清空，绝不烘焙旧轨迹 → 3D 重投影不拖影
      ctx.clearRect(0, 0, cssW, cssH);
      // 开三维地形时 map.project 每次要查 DEM(~58µs)，逐点调用会让单帧耗时上秒；按帧建缓存投影器
      const project = frameProjector(map);
      // butt 而非 round：每段独立 stroke 时圆头端点的曲面细分是主要光栅化开销，实测 1.9 万段
      // 全屏 round 52ms/帧 → butt 11ms/帧；0.6–1.8px 细线上两者肉眼无差别。
      // （也试过按颜色分档合成大路径一次 stroke——反而慢一倍：跨全屏的大路径走 Skia 慢路径。）
      ctx.lineCap  = "butt";

      for (let i = 0; i < N; i++) {
        // 采样并推进
        let u = 0, v = 0, spd = 0;
        if (grid && grid.points.length > 3) [u, v, spd] = sampleWind(grid, pLon[i], pLat[i]);

        pushTrail(i); // 先记录当前点

        const cosLat = Math.max(0.05, Math.cos(pLat[i] * Math.PI / 180));
        pLon[i] += (u / cosLat) * speed;
        pLat[i] +=  v           * speed;
        age[i]++;

        const out = bbox && (
          pLon[i] < bbox[0] || pLon[i] > bbox[2] ||
          pLat[i] < bbox[1] || pLat[i] > bbox[3]
        );
        if (age[i] > LIFE || out) { spawn(i); continue; }

        // ── 绘制整条轨迹：把每个地理历史点重新投影到屏幕 ──────────────────
        const cnt = tCnt[i];
        if (cnt < 2) continue;

        const ratio = Math.min(1, spd / maxSpeed);
        const base = i * TRAIL_LEN;

        // 从最旧到最新依次连线，越新越亮越粗
        let prevX = NaN, prevY = NaN;
        for (let k = 0; k < cnt; k++) {
          // 环形缓冲：最旧点的位置
          const idx = (tHead[i] - cnt + k + TRAIL_LEN * 2) % TRAIL_LEN;
          let sx: number, sy: number;
          try {
            const p = project(tLon[base + idx], tLat[base + idx]);
            sx = p.x; sy = p.y;
          } catch { prevX = NaN; continue; }

          if (!Number.isNaN(prevX)) {
            // 视口外快速裁剪
            const offBoth =
              (sx < -50 && prevX < -50) || (sx > cssW + 50 && prevX > cssW + 50) ||
              (sy < -50 && prevY < -50) || (sy > cssH + 50 && prevY > cssH + 50);
            // 跳过异常长段（跨日界线、地图边缘大跳跃）
            const tooLong = Math.abs(sx - prevX) > maxSeg || Math.abs(sy - prevY) > maxSeg;
            if (!offBoth && !tooLong) {
              const seg = k / cnt;                        // 0(尾)→1(头)
              ctx.beginPath();
              ctx.moveTo(prevX, prevY);
              ctx.lineTo(sx, sy);
              ctx.strokeStyle = styleOf(ratio, k, cnt);   // 头亮尾淡（颜色串按档缓存）
              ctx.lineWidth = 0.6 + 1.2 * seg;
              ctx.stroke();
            }
          }
          prevX = sx; prevY = sy;
        }
      }

      animRef.current = requestAnimationFrame(loop);
    };

    loop();

    return () => {
      running = false;
      cancelAnimationFrame(animRef.current);
      ctx.clearRect(0, 0, cssW, cssH);
    };
  }, [showWind, map]);

  if (!showWind) return null;

  return (
    <canvas
      ref={canvasRef}
      style={{
        position: "absolute",
        top: 0, left: 0,
        width: "100%", height: "100%",
        pointerEvents: "none",
        zIndex: 5,
      }}
    />
  );
}
