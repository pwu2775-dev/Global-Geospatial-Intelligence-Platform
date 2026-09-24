/**
 * 粒子画布逐段描边的颜色串缓存。
 *
 * 风场/洋流/海浪每帧逐段 stroke 近 2 万次，原先每段都用模板字符串现拼 `rgba(...)` 再交给
 * 画布解析——实测这部分占画布 JS 耗时约一半（合成基准 11.8ms → 6ms/帧）。颜色只取决于
 * 速度比例与轨迹位置 k/cnt：比例量化到 64 档（肉眼不可分），k/cnt 本身就是有限离散值，
 * 于是每个组合只拼一次串。仍保持逐段 stroke——合并成大路径实测反而慢一倍（Skia 慢路径）。
 */

export function createStrokeStyleCache(
  colorOf: (ratio: number) => [number, number, number],
  alphaOf: (ratio: number, seg: number) => number,
  trailLen: number,
  levels = 64,
): (ratio: number, k: number, cnt: number) => string {
  const span = trailLen + 1;
  const cache: (string | undefined)[] = new Array(levels * span * span);
  return (ratio, k, cnt) => {
    const q = Math.round(Math.max(0, Math.min(1, ratio)) * (levels - 1));
    const key = (q * span + k) * span + cnt;
    let s = cache[key];
    if (s === undefined) {
      const r = q / (levels - 1);
      const [cr, cg, cb] = colorOf(r);
      s = cache[key] = `rgba(${cr},${cg},${cb},${alphaOf(r, k / cnt).toFixed(3)})`;
    }
    return s;
  };
}
