/**
 * 粒子画布（风场/洋流/海浪）的轨迹段绘制器：逐段 stroke，但按样式分组、样式只在变化时设置。
 *
 * 实测（2026-09-24，1.9 万段/帧）：
 *   - 每段设一次 strokeStyle/lineWidth 再 stroke：JS 6.3ms/帧（样式赋值每次都要被浏览器处理）
 *   - 按样式分组、仍逐段 stroke：JS 2.5ms/帧 ← 本实现
 *   - 同样式合成一条大路径一次 stroke：反而慢一倍（跨全屏大路径走 Skia 慢路径），不要这么做
 *
 * 样式键 = (轨迹位置 k, 轨迹长度 cnt, 速度比例量化档 q)，k 放高位 → 升序绘制时彗头最后画，
 * 保持原先"新段压旧段"的观感。缓冲一次性预分配，不产生每帧垃圾。
 */

export interface TrailRendererOptions {
  colorOf: (ratio: number) => [number, number, number];
  alphaOf: (ratio: number, seg: number) => number;
  /** seg 为轨迹位置（0=尾），ratio 为速度比例；只关心 seg 的调用方可以忽略第二个参数。 */
  widthOf: (seg: number, ratio: number) => number;
  trailLen: number;
  maxSegments: number;
  levels?: number;
}

export function createTrailRenderer(o: TrailRendererOptions) {
  const levels = o.levels ?? 64;
  const span = o.trailLen + 1;
  const keys = span * span * levels;
  const styles: (string | undefined)[] = new Array(keys);
  const widths = new Float32Array(keys);
  const xy = new Float32Array(o.maxSegments * 4);
  const keyOf = new Uint32Array(o.maxSegments);
  const counts = new Uint32Array(keys);
  const order = new Uint32Array(o.maxSegments);
  let n = 0;

  const ensureStyle = (key: number, q: number, k: number, cnt: number) => {
    if (styles[key] !== undefined) return;
    const r = q / (levels - 1), seg = k / cnt;
    const [cr, cg, cb] = o.colorOf(r);
    styles[key] = `rgba(${cr},${cg},${cb},${o.alphaOf(r, seg).toFixed(3)})`;
    widths[key] = o.widthOf(seg, r);
  };

  return {
    reset() { n = 0; },
    /** ratio∈[0,1] 着色比例；k/cnt 为该段在轨迹中的位置（0=尾）。 */
    add(ratio: number, k: number, cnt: number, x0: number, y0: number, x1: number, y1: number) {
      if (n >= o.maxSegments) return;
      const q = Math.round(Math.max(0, Math.min(1, ratio)) * (levels - 1));
      const key = (k * span + cnt) * levels + q;
      ensureStyle(key, q, k, cnt);
      const p = n * 4;
      xy[p] = x0; xy[p + 1] = y0; xy[p + 2] = x1; xy[p + 3] = y1;
      keyOf[n] = key;
      n++;
    },
    draw(ctx: CanvasRenderingContext2D) {
      if (n === 0) return;
      // 计数排序（键空间固定且不大），O(n + keys)
      counts.fill(0);
      for (let i = 0; i < n; i++) counts[keyOf[i]]++;
      let acc = 0;
      for (let key = 0; key < keys; key++) { const c = counts[key]; counts[key] = acc; acc += c; }
      for (let i = 0; i < n; i++) order[counts[keyOf[i]]++] = i;

      let cur = -1;
      for (let j = 0; j < n; j++) {
        const i = order[j];
        const key = keyOf[i];
        if (key !== cur) { ctx.strokeStyle = styles[key]!; ctx.lineWidth = widths[key]; cur = key; }
        const p = i * 4;
        ctx.beginPath();
        ctx.moveTo(xy[p], xy[p + 1]);
        ctx.lineTo(xy[p + 2], xy[p + 3]);
        ctx.stroke();
      }
    },
  };
}
