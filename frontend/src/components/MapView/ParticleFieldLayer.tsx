/**
 * 粒子流场画布（风场 / 海流 / 海浪共用）。
 *
 * 核心设计（沿用原风场画布）：
 *   - 每个粒子保存一段「地理坐标」轨迹历史，每帧完全清空画布，再用 map.project() 把整条轨迹
 *     重新投影到屏幕——平移/缩放/俯仰/旋转/球面投影下都严丝合缝贴地，不烘焙旧像素。
 *
 * 在此之上新增（见 utils/particleSim、utils/frameScheduler）：
 *   - 固定时间步长：速度、彗尾长度、寿命只取决于真实时间，不再随显示器刷新率变化；
 *   - 三个图层共用一个 rAF；地图静止时降到约 30Hz，拖动/缩放/倾斜时才跟满帧；
 *   - 粒子数按实测每帧耗时自适应（慢机器/开了很多图层时自动降载）；
 *   - 颜色、线宽、透明度都按固定物理色阶随速度变化，而不是按"本视野最大值"归一化。
 */

import { useEffect, useRef, useCallback } from "react";
import { useMap } from "./MapView";
import { useMapStore } from "../../store/mapStore";
import apiClient from "../../api/client";
import { usePolling } from "../../hooks/usePolling";
import { useTrailingRequest } from "../../hooks/useTrailingRequest";
import { frameProjector } from "../../utils/frameProjector";
import { createTrailRenderer } from "../../utils/trailRenderer";
import { particleScheduler } from "../../utils/frameScheduler";
import { createBudget, createParticleSim, type FieldGrid, type Sampler } from "../../utils/particleSim";
import type { RGB } from "../../utils/flowScales";
import { loadLandMask, type IsLand } from "../../utils/landMask";
import { isCameraBusy } from "../../utils/cameraGesture";
import { reportAppCost } from "../../utils/layerCost";

export interface ParticleLayerSpec {
  layerId: string;
  endpoint: string;
  /** 抓网格失败时的日志前缀 */
  label: string;
  zIndex: number;
  max: number;
  trailLen: number;
  /** 每隔几个固定步记一个彗尾点：加大它能在不增加线段数的前提下拉长彗尾 */
  trailEvery: number;
  lifeFrames: number;
  speedBase: number;
  spanCap: number;
  maxSegFr: number;
  sample: Sampler;
  /** 场强 → 速度比例 [0,1]（固定物理色阶）。 */
  ratioOf: (mag: number) => number;
  /** 场强低于此值不画（陆地零向量、静风） */
  minMag: number;
  colorOf: (ratio: number) => RGB;
  alphaOf: (ratio: number, seg: number) => number;
  widthOf: (seg: number, ratio: number) => number;
  /** 拿到新网格后的回调（风场用来更新图例范围） */
  onGrid?: (data: FieldGrid & { ranges?: Record<string, number[]> }) => void;
  /** 每帧 CPU 预算（毫秒），超过则自动降粒子数 */
  budgetMs?: number;
  /** 粒子不得进入陆地（海流/海浪）：用后端陆地掩膜，粒子走到海岸线就重生 */
  avoidLand?: boolean;
}

type GridResponse = FieldGrid & { ranges?: Record<string, number[]> };

export default function ParticleFieldLayer({ spec }: { spec: ParticleLayerSpec }) {
  const map = useMap();
  const show = useMapStore((s) => s.activeLayerIds.has(spec.layerId));
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pendingRef = useRef<GridResponse | null>(null);

  // 拉取网格：新数据先放进 pending，由动画循环在下一帧换入
  const runFetchGrid = useCallback(async () => {
    if (!map || !show) return;
    try {
      const b = map.getBounds();
      const pad = 0.5;
      const bbox = [
        Math.max(-180, b.getWest() - pad), Math.max(-90, b.getSouth() - pad),
        Math.min(180, b.getEast() + pad), Math.min(90, b.getNorth() + pad),
      ];
      const resp = await apiClient.get<GridResponse>(spec.endpoint, { params: { bbox: bbox.join(","), resolution: 1 } });
      pendingRef.current = resp.data;
      spec.onGrid?.(resp.data);
    } catch (e) { console.warn(`${spec.label} grid:`, e); }
    // spec 是模块级常量，不进依赖
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
    if (!show || !map) return;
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
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); // 之后用 CSS 像素坐标绘制
    };
    sizeCanvas();

    // 陆地掩膜异步到达；到达前不拦截，到达后粒子一进陆地就重生
    let isLand: IsLand | null = null;
    let disposed = false;
    if (spec.avoidLand) loadLandMask().then((f) => { if (!disposed) isLand = f; });

    const sim = createParticleSim({
      max: spec.max, trailLen: spec.trailLen, trailEvery: spec.trailEvery, lifeFrames: spec.lifeFrames,
      speedBase: spec.speedBase, spanCap: spec.spanCap, sample: spec.sample,
      blocked: spec.avoidLand ? (lon, lat) => (isLand ? isLand(lon, lat) : false) : undefined,
    });
    const budget = createBudget({ min: Math.ceil(spec.max * 0.25), max: spec.max, budgetMs: spec.budgetMs ?? 8 });
    const trails = createTrailRenderer({
      colorOf: spec.colorOf, alphaOf: spec.alphaOf, widthOf: spec.widthOf,
      trailLen: spec.trailLen, maxSegments: spec.max * spec.trailLen,
    });
    const st = sim.state;

    // ── 轨迹屏幕坐标缓存（OPT-001，见 docs/performance-optimizations.md）──────────
    // 贴地轨迹点是地理坐标不可变的（环形槽覆盖前不变化），其屏幕位置只在相机
    // 变化时才需要重投影。此前每帧重投影 active×cnt ≈ 1.9 万个历史点——CPU
    // Profiler 实测 locationToScreenPoint/_projectSurfacePointToScreen 占主线程
    // idle ~37%、pan ~20%（地形感知投影是 MapLibre 里最贵的一条路径）。
    // 做法：每槽缓存 (sx,sy) + 投影时的相机纪元；相机未动（纪元相同）直接复用，
    // 只有新增轨迹点才投影；相机移动时按预算轮转重投影（未轮到的槽沿用上一帧
    // 屏幕位置，滞后 ≤1 帧），moveend 后强制整帧全量重投影消除累积误差。
    const L = spec.trailLen;
    const tSX = new Float32Array(spec.max * L).fill(NaN);
    const tSY = new Float32Array(spec.max * L).fill(NaN);
    const tEpoch = new Uint32Array(spec.max * L);
    // 缓存对应的是哪一次写入：环形槽位被新轨迹点覆盖后，旧点的屏幕坐标必须作废。
    // 只比较相机纪元会让「相机没动 + 槽位被新点复用」时，新点沿用旧点的屏幕位置——
    // 轨迹就会和真实位置接成一条条横穿画面、反复闪烁的长直线。
    const tVerCached = new Uint32Array(spec.max * L);
    let camEpoch = 1;
    let fullReproject = true;
    const onMove = () => { camEpoch++; };
    const onMoveEnd = () => { camEpoch++; fullReproject = true; };
    map.on("move", onMove);
    map.on("moveend", onMoveEnd);
    // 每帧投影预算（相机移动时）：约 6000 点 ≈ 该负载下 ~15ms 主线程，超出部分轮转
    const REPROJECT_BUDGET = 6000;
    let lastCamEpoch = 0;

    const frame = (dtFrames: number) => {
      const t0 = performance.now();
      if (pendingRef.current) { sim.setGrid(pendingRef.current); pendingRef.current = null; }

      // 容器尺寸变化（窗口缩放）时重设画布
      const r = map.getContainer().getBoundingClientRect();
      if (Math.abs(r.width - cssW) > 1 || Math.abs(r.height - cssH) > 1) sizeCanvas();

      const active = budget.count;
      sim.step(dtFrames, active);

      const maxSeg = cssW * spec.maxSegFr;
      // 每帧完全清空，绝不烘焙旧轨迹 → 3D 重投影不拖影
      ctx.clearRect(0, 0, cssW, cssH);
      // 开三维地形时 map.project 每次要查 DEM(~58µs)，逐点调用会让单帧耗时上秒；按帧建缓存投影器
      const project = frameProjector(map);
      trails.reset();
      // butt 而非 round：逐段 stroke 时圆头端点的曲面细分是主要光栅化开销（实测 52ms → 11ms/帧）
      ctx.lineCap = "butt";

      const epochChanged = lastCamEpoch !== camEpoch;
      lastCamEpoch = camEpoch;
      // 相机静止：历史点全部命中缓存，只有本帧新增点会投影（视觉零变化）
      // 相机移动：预算内从最新点往旧点投影，预算用尽跳过最旧淡尾段（临时缩短，moveend 恢复）
      let reprojBudget = fullReproject ? Number.POSITIVE_INFINITY : (epochChanged ? REPROJECT_BUDGET : Number.POSITIVE_INFINITY);
      fullReproject = false;
      for (let i = 0; i < active; i++) {
        const cnt = st.tCnt[i];
        if (cnt < 2) continue;
        const mag = st.mag[i];
        if (mag < spec.minMag) continue;
        const ratio = spec.ratioOf(mag);
        const base = i * L;
        let prevX = NaN, prevY = NaN;
        // 逆序遍历（最新点优先）：预算紧张时优先投影头部，牺牲最旧淡尾段
        for (let k = cnt - 1; k >= 0; k--) {
          // 环形缓冲：k=cnt-1 是最新点，k=0 是最旧点
          const idx = (st.tHead[i] - cnt + k + L * 2) % L;
          let sx: number, sy: number;
          const slot = base + idx;
          if (tEpoch[slot] === camEpoch && tVerCached[slot] === st.tVer[slot] && Number.isFinite(tSX[slot])) {
            sx = tSX[slot]; sy = tSY[slot];      // 相机未变：缓存命中，零成本
          } else if (reprojBudget > 0) {
            reprojBudget--;
            try {
              const p = project(st.tLon[slot], st.tLat[slot]);
              sx = p.x; sy = p.y;
              tSX[slot] = sx; tSY[slot] = sy; tEpoch[slot] = camEpoch; tVerCached[slot] = st.tVer[slot];
            } catch { prevX = NaN; continue; }
          } else {
            // 预算用尽：跳过最旧的淡尾段（alphaOf 下透明度最低，运动中临时缩短最不显眼；
            // moveend 后全量重投影恢复完整轨迹）。不复用过期屏幕坐标——那会让轨迹
            // 脱离地面（用户明确要求保持视觉保真，宁短勿歪）。
            prevX = NaN; continue;
          }

          if (!Number.isNaN(prevX)) {
            // 视口外快速裁剪
            const offBoth =
              (sx < -50 && prevX < -50) || (sx > cssW + 50 && prevX > cssW + 50) ||
              (sy < -50 && prevY < -50) || (sy > cssH + 50 && prevY > cssH + 50);
            // 跳过异常长段（跨日界线、地图边缘大跳跃）
            const tooLong = Math.abs(sx - prevX) > maxSeg || Math.abs(sy - prevY) > maxSeg;
            if (!offBoth && !tooLong) trails.add(ratio, k, cnt, prevX, prevY, sx, sy);
          }
          prevX = sx; prevY = sy;
        }
      }
      trails.draw(ctx);
      const dt = performance.now() - t0;
      budget.record(dt);
      reportAppCost(spec.layerId, dt);   // 图层负载弹窗的粒子耗时（无采集器时为空操作）
    };

    // isCameraBusy：右键/中键自定义拖拽时 map.isMoving() 为假，不能让粒子降到静止帧率（OPT-002）
    const off = particleScheduler.subscribe(frame, () => isCameraBusy(map));
    return () => {
      disposed = true; off();
      map.off("move", onMove); map.off("moveend", onMoveEnd);
      ctx.clearRect(0, 0, cssW, cssH);
    };
    // spec 是模块级常量，不进依赖
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [show, map]);

  if (!show) return null;
  return (
    <canvas
      ref={canvasRef}
      style={{ position: "absolute", top: 0, left: 0, width: "100%", height: "100%", pointerEvents: "none", zIndex: spec.zIndex }}
    />
  );
}
