/**
 * 逐图层绘制耗时采集（状态栏「图层负载」弹窗的数据来源，实时、非静态）。
 *
 * 做法：MapLibre 没有逐图层计时接口，但每一帧都由 painter.render() 逐图层调用 painter.renderLayer()。
 * 弹窗打开时给这两个方法套一层计时（实例属性覆盖原型方法），关闭时还原——平时零开销。
 *   - 每个样式图层的耗时按"归属表"（layerOwnership）折算到界面上的图层；
 *   - painter.render 的总耗时 = 整帧绘制；减去已归因部分 = 底图、地形、深度/模板等"未归因"；
 *   - 粒子图层（风场/海流/海浪）是独立的 2D 画布，不走 MapLibre 绘制，由它们自己上报每次回调耗时（reportAppCost）。
 *
 * 口径：这是**主线程提交绘制命令的 CPU 耗时**，不含 GPU 实际执行时间（WebGL 异步，无法逐图层可靠地测 GPU）。
 * 每个图层保留最近 WINDOW 帧，给出均值与 P95。
 */
import type maplibregl from "maplibre-gl";

export const COST_WINDOW = 60;
export const UNATTRIBUTED = "__other__";

export interface CostRow { id: string; meanMs: number; p95Ms: number; samples: number }
export interface CostSnapshot {
  frames: number;
  /** 整帧绘制耗时（painter.render）均值 / P95 */
  frameMeanMs: number; frameP95Ms: number;
  /** 界面图层 id → 耗时（含粒子画布）；底图与未归因部分用 UNATTRIBUTED */
  rows: Map<string, CostRow>;
}

const mean = (a: number[]) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : 0);
const p95 = (a: number[]) => {
  if (!a.length) return 0;
  const s = [...a].sort((x, y) => x - y);
  return s[Math.min(s.length - 1, Math.floor(s.length * 0.95))];
};
const push = (m: Map<string, number[]>, k: string, v: number) => {
  let h = m.get(k);
  if (!h) { h = []; m.set(k, h); }
  h.push(v);
  if (h.length > COST_WINDOW) h.shift();
};

export function createCostCollector(ownerOf: (styleLayerId: string) => string | null) {
  const frameAcc = new Map<string, number>();
  const byOwner = new Map<string, number[]>();
  const apps = new Map<string, number[]>();
  const totals: number[] = [];
  let frames = 0;
  return {
    /** 一个样式图层本次绘制耗时（同一帧内可能多次：不透明/半透明通道） */
    record(styleLayerId: string, ms: number) {
      const owner = ownerOf(styleLayerId) ?? UNATTRIBUTED;
      frameAcc.set(owner, (frameAcc.get(owner) ?? 0) + ms);
    },
    /** 一帧结束：把本帧各图层累计值记入滚动窗口 */
    endFrame(totalMs: number) {
      let attributed = 0;
      for (const [k, v] of frameAcc) { push(byOwner, k, v); if (k !== UNATTRIBUTED) attributed += v; }
      // 整帧里扣掉已归因的部分，剩下的（地形、深度、模板、合成、底图）也要有读数，哪怕本帧没有未归因图层
      if (!frameAcc.has(UNATTRIBUTED)) push(byOwner, UNATTRIBUTED, 0);
      frameAcc.clear();
      totals.push(totalMs); if (totals.length > COST_WINDOW) totals.shift();
      frames++;
      return attributed;
    },
    /** 画布类图层（粒子）每次回调耗时 */
    recordApp(appLayerId: string, ms: number) { push(apps, appLayerId, ms); },
    snapshot(): CostSnapshot {
      const rows = new Map<string, CostRow>();
      for (const [k, h] of byOwner) rows.set(k, { id: k, meanMs: mean(h), p95Ms: p95(h), samples: h.length });
      for (const [k, h] of apps) {
        const prev = rows.get(k);
        rows.set(k, { id: k, meanMs: (prev?.meanMs ?? 0) + mean(h), p95Ms: Math.max(prev?.p95Ms ?? 0, p95(h)), samples: Math.max(prev?.samples ?? 0, h.length) });
      }
      // 未归因 = 整帧 − 已归因（比"没归属的图层之和"更接近真实：包含地形/深度/合成等非图层开销）
      const attributedMean = [...rows].filter(([k]) => k !== UNATTRIBUTED && !apps.has(k)).reduce((s, [, r]) => s + r.meanMs, 0);
      const frameMean = mean(totals);
      rows.set(UNATTRIBUTED, { id: UNATTRIBUTED, meanMs: Math.max(0, frameMean - attributedMean), p95Ms: rows.get(UNATTRIBUTED)?.p95Ms ?? 0, samples: totals.length });
      return { frames, frameMeanMs: frameMean, frameP95Ms: p95(totals), rows };
    },
  };
}
export type CostCollector = ReturnType<typeof createCostCollector>;

// ── 当前活动的采集器：画布类图层通过它上报；没有采集器时上报是空操作（平时零开销）──
let active: CostCollector | null = null;
export function reportAppCost(appLayerId: string, ms: number) { active?.recordApp(appLayerId, ms); }
export const isCostProbeActive = () => active !== null;

type PainterLike = {
  renderLayer?: (...a: unknown[]) => unknown;
  render?: (...a: unknown[]) => unknown;
};

/** 给 map.painter 套计时；返回还原函数。拿不到 painter（MapLibre 内部变更）时返回 null。 */
export function installPainterProbe(map: maplibregl.Map, collector: CostCollector): (() => void) | null {
  const painter = (map as unknown as { painter?: PainterLike }).painter;
  if (!painter || typeof painter.renderLayer !== "function" || typeof painter.render !== "function") return null;
  const hadLayer = Object.prototype.hasOwnProperty.call(painter, "renderLayer");
  const hadRender = Object.prototype.hasOwnProperty.call(painter, "render");
  const origLayer = painter.renderLayer, origRender = painter.render;
  painter.renderLayer = function (this: unknown, p: unknown, tm: unknown, layer: unknown, ...rest: unknown[]) {
    const t = performance.now();
    try { return origLayer!.call(this, p, tm, layer, ...rest); }
    finally { collector.record((layer as { id: string }).id, performance.now() - t); }
  };
  painter.render = function (this: unknown, ...a: unknown[]) {
    const t = performance.now();
    try { return origRender!.apply(this, a); }
    finally { collector.endFrame(performance.now() - t); }
  };
  active = collector;
  return () => {
    if (hadLayer) painter.renderLayer = origLayer; else delete painter.renderLayer;
    if (hadRender) painter.render = origRender; else delete painter.render;
    if (active === collector) active = null;
  };
}

/**
 * 地图静止时 MapLibre 不重绘、就没有样本：采样期间按固定间隔触发重绘。
 * 相机在动时本来就在重绘，不额外触发。返回停止函数。
 */
export function startRepaintDriver(map: maplibregl.Map, intervalMs = 60): () => void {
  const id = setInterval(() => { try { if (!map.isMoving()) map.triggerRepaint(); } catch { /* 地图已销毁 */ } }, intervalMs);
  return () => clearInterval(id);
}
