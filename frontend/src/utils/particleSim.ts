/**
 * 粒子流场（风场/海流/海浪）的模拟核心：纯计算，不碰画布、不碰地图，便于单测。
 *
 * 原先三个画布各抄了一份"每个渲染帧推进一步"的循环，于是：
 *   - 速度和彗尾长度都跟显示器刷新率挂钩（144Hz 屏比 60Hz 快 2.4 倍，彗尾反而短一半）；
 *   - 寿命按"帧数"算，同理。
 * 这里改成固定时间步长：外部告诉我"过去了 dt 个 1/60 秒"，内部累积后按整步推进，
 * 每一步都推进位置并记一个彗尾点——速度、彗尾长度、寿命都只取决于真实时间。
 */

export interface FieldGrid {
  bbox: number[];        // [west, south, east, north]
  cols: number;
  rows: number;
  points: Array<Record<string, number>>;  // 行主序，行从南到北、列从西到东
}

/** 返回 [东向分量, 北向分量, 场强]。 */
export type Sampler = (grid: FieldGrid, lon: number, lat: number) => [number, number, number];

/** 双线性采样。mKey 缺省时场强取 hypot(u,v)，否则取该字段的插值（如浪高）。 */
export function bilinearSampler(uKey: string, vKey: string, mKey?: string): Sampler {
  return (grid, lon, lat) => {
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
    const p00 = points[i00], p10 = points[i10], p01 = points[i01], p11 = points[i11];
    const lerp2 = (k: string) => {
      const a = p00[k] + (p10[k] - p00[k]) * fx;
      const b = p01[k] + (p11[k] - p01[k]) * fx;
      return a + (b - a) * fy;
    };
    const u = lerp2(uKey), v = lerp2(vKey);
    return [u, v, mKey ? lerp2(mKey) : Math.hypot(u, v)];
  };
}

/** 场强 → [0,1] 的着色/线宽比例。上限是固定的物理量（不再按视野最大值归一化），gamma<1 把低速段拉开。 */
export function speedRatio(mag: number, max: number, gamma = 1): number {
  const r = Math.max(0, Math.min(1, mag / max));
  return gamma === 1 ? r : Math.pow(r, gamma);
}

export interface SimOptions {
  max: number;                 // 粒子数上限（数组按此预分配）
  trailLen: number;            // 彗尾点数
  trailEvery?: number;         // 每隔几个固定步记一个彗尾点（默认 1）：不增加线段数就能拉长彗尾
  lifeFrames: number;          // 寿命，单位 1/60 秒
  speedBase: number;           // 每个固定步、每度视野跨度、每单位场强的位移（度）
  spanCap: number;             // 视野跨度上限（防止世界视角下粒子飞天）
  sample: Sampler;
  /** 该位置是否不可通行（陆地）：出生点避开它，粒子走进去就重生，彗尾点因此永远在水上 */
  blocked?: (lon: number, lat: number) => boolean;
  random?: () => number;
  maxStepsPerCall?: number;    // 单次 step 最多推进几个固定步（标签页切回时防瞬移）
}

export function createParticleSim(o: SimOptions) {
  const rnd = o.random ?? Math.random;
  const { max, trailLen } = o;
  const maxSteps = o.maxStepsPerCall ?? 4;
  const every = Math.max(1, Math.floor(o.trailEvery ?? 1));
  const state = {
    pLon: new Float64Array(max), pLat: new Float64Array(max),
    age: new Float32Array(max), mag: new Float32Array(max),
    tLon: new Float64Array(max * trailLen), tLat: new Float64Array(max * trailLen),
    tCnt: new Int16Array(max), tHead: new Int16Array(max),
    /** 每个彗尾槽位的写入序号：槽位被新点覆盖就换一个新号，供外部判断「缓存的屏幕坐标是否还对应这个点」。 */
    tVer: new Uint32Array(max * trailLen),
  };
  let writeSeq = 0;
  let grid: FieldGrid | null = null;
  let acc = 0;

  const SPAWN_TRIES = 12;   // 视野大半是陆地时重试有限次就放弃（放弃的粒子下一步会被重生，不留彗尾）
  const spawn = (i: number) => {
    const b = grid?.bbox ?? [-180, -90, 180, 90];
    let lon = 0, lat = 0;
    for (let t = 0; t < SPAWN_TRIES; t++) {
      lon = b[0] + rnd() * (b[2] - b[0]);
      lat = b[1] + rnd() * (b[3] - b[1]);
      if (!o.blocked || !o.blocked(lon, lat)) break;
    }
    state.pLon[i] = lon; state.pLat[i] = lat;
    state.age[i] = Math.floor(rnd() * o.lifeFrames);
    state.tCnt[i] = 0; state.tHead[i] = 0; state.mag[i] = 0;
  };
  for (let i = 0; i < max; i++) spawn(i);

  const stepOnce = (active: number, speed: number) => {
    const b = grid?.bbox;
    for (let i = 0; i < active; i++) {
      const lon = state.pLon[i], lat = state.pLat[i];
      let u = 0, v = 0, m = 0;
      if (grid && grid.points.length > 3) [u, v, m] = o.sample(grid, lon, lat);
      state.mag[i] = m;
      // 先记录当前点（每 trailEvery 步记一次），再推进
      if (state.age[i] % every === 0) {
        const base = i * trailLen;
        state.tLon[base + state.tHead[i]] = lon;
        state.tLat[base + state.tHead[i]] = lat;
        state.tVer[base + state.tHead[i]] = ++writeSeq >>> 0;
        state.tHead[i] = (state.tHead[i] + 1) % trailLen;
        if (state.tCnt[i] < trailLen) state.tCnt[i]++;
      }

      const cosLat = Math.max(0.05, Math.cos(lat * Math.PI / 180));
      const nLon = lon + (u / cosLat) * speed, nLat = lat + v * speed;
      state.pLon[i] = nLon; state.pLat[i] = nLat;
      state.age[i]++;
      const out = b && (nLon < b[0] || nLon > b[2] || nLat < b[1] || nLat > b[3]);
      if (state.age[i] > o.lifeFrames || out || (o.blocked && o.blocked(nLon, nLat))) spawn(i);
    }
  };

  return {
    state, max, trailLen,
    hasGrid: () => grid !== null,
    /** 换数据：重新撒点，避免彗尾跨视野拉线。 */
    setGrid(g: FieldGrid | null) { grid = g; acc = 0; for (let i = 0; i < max; i++) spawn(i); },
    /** 推进 dtFrames 个 1/60 秒；返回实际推进的固定步数。 */
    step(dtFrames: number, active: number): number {
      acc = Math.min(acc + Math.max(0, dtFrames), maxSteps);
      const span = grid ? grid.bbox[2] - grid.bbox[0] : 40;
      const speed = o.speedBase * Math.max(2, Math.min(span, o.spanCap));
      const n = Math.min(active, max);
      let steps = 0;
      while (acc >= 1) { stepOnce(n, speed); acc -= 1; steps++; }
      return steps;
    },
  };
}

export interface BudgetOptions {
  min: number; max: number;
  budgetMs: number;     // 每帧 CPU 预算
  window?: number;      // 每多少次记录评估一次
}

/** 按实测耗时自适应粒子数：连续超预算就降，明显富余就慢慢恢复，落在中间不动（避免抖动）。 */
export function createBudget(o: BudgetOptions) {
  const win = o.window ?? 12;
  let count = o.max, sum = 0, n = 0;
  return {
    get count() { return count; },
    record(ms: number) {
      sum += ms; n++;
      if (n < win) return;
      const avg = sum / n; sum = 0; n = 0;
      if (avg > o.budgetMs) count = Math.max(o.min, Math.floor(count * 0.8));
      else if (avg < o.budgetMs * 0.55) count = Math.min(o.max, Math.ceil(count * 1.1));
    },
  };
}
