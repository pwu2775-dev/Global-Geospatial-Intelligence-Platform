/**
 * Skew-T log-P 探空图的纯几何/纯计算工具——不含任何 DOM/SVG JSX，方便单测。
 *
 * 坐标约定：
 * - y 轴按气压对数刻度，`pBottom`（地面附近，如 1050hPa）映射到 `plotHeight`（图底），
 *   `pTop`（高空，如 100hPa）映射到 0（图顶）——气压越低（越高空）y 越小。
 * - x 轴是"斜温"（skew）——同一高度上，等温线不是竖直的，而是从左下向右上倾斜，
 *   这是 Skew-T 图的定义性特征（比垂直等温线能容纳更陡的温度直减率，图形不会太窄）。
 *   做法：先按普通线性刻度把温度值映射到"斜前 x"（`unskewedX`），再叠加一个正比于
 *   "distance from bottom in px" 的水平偏移（`skewPxPerPxY`），得到最终像素 x。
 */

export interface SkewGeom {
  plotWidth: number;
  plotHeight: number;
  /** x 轴（未 skew 前）温度定义域，单位 °C */
  tMin: number;
  tMax: number;
  /** y 轴气压定义域，单位 hPa；pTop < pBottom */
  pTop: number;
  pBottom: number;
  /** 每 1px 的"离图底距离"对应多少 px 的等温线水平偏移，典型取 1（45°）附近 */
  skewPxPerPxY: number;
}

/** 气压(hPa) → 像素 y（对数刻度，pBottom→plotHeight，pTop→0）。 */
export function pressureToY(p: number, g: SkewGeom): number {
  const lp = Math.log(p), lTop = Math.log(g.pTop), lBottom = Math.log(g.pBottom);
  const t = (lp - lTop) / (lBottom - lTop);
  return t * g.plotHeight;
}

/** 像素 y → 气压(hPa)，pressureToY 的反函数，用于悬停读数。 */
export function yToPressure(y: number, g: SkewGeom): number {
  const lTop = Math.log(g.pTop), lBottom = Math.log(g.pBottom);
  const t = y / g.plotHeight;
  return Math.exp(lTop + t * (lBottom - lTop));
}

/** 温度(°C) → 未 skew 的线性 x（仅供画竖直方向的辅助网格/刻度标签使用）。 */
export function unskewedX(t: number, g: SkewGeom): number {
  const span = g.tMax - g.tMin;
  if (span === 0) return g.plotWidth / 2;
  return ((t - g.tMin) / span) * g.plotWidth;
}

/** 温度(°C) + 像素 y → 最终 skew 后的像素 x（画温度/露点曲线、悬停都用这个）。 */
export function skewedX(t: number, y: number, g: SkewGeom): number {
  return unskewedX(t, g) + g.skewPxPerPxY * (g.plotHeight - y);
}

/** unskewedX 的反函数：给定 skew 后的 x 和 y，反推温度——用于画等温线端点标签定位等。 */
export function unskewTemp(xSkewed: number, y: number, g: SkewGeom): number {
  const xRaw = xSkewed - g.skewPxPerPxY * (g.plotHeight - y);
  const span = g.tMax - g.tMin;
  return g.tMin + (xRaw / g.plotWidth) * span;
}

export interface SoundingLevelLike {
  pressure_hpa: number;
  height_m: number | null;
  temp_c: number | null;
  dewpoint_c: number | null;
  wind_speed_kmh: number | null;
  wind_dir_deg: number | null;
}

export interface InterpolatedReading {
  pressure_hpa: number;
  height_m: number | null;
  temp_c: number | null;
  dewpoint_c: number | null;
  wind_speed_kmh: number | null;
  wind_dir_deg: number | null;
}

/** 最短路径圆形插值（处理 0°/360° 跨界，例如 350°→10° 不能直接线性插成 180°）。 */
function lerpAngleDeg(a: number, b: number, t: number): number {
  let diff = ((b - a + 540) % 360) - 180; // 归一化到 (-180, 180]
  const v = a + diff * t;
  return ((v % 360) + 360) % 360;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * 给定鼠标悬停的像素 y，在 levels（按气压从大到小/高度从低到高排列，可选带地面点）
 * 里找到 y 落在的那两层之间做线性插值——插值口径与实际画出来的折线段完全一致
 * （折线段本身就是相邻层数据点之间的直线，按像素 y 插值和沿折线读数结果一样）。
 * y 超出所有层范围时返回最靠近的一层（不外推）。
 */
export function interpolateAtY(
  levelsAsc: SoundingLevelLike[], // 必须已按 pressureToY 后的 y 升序（即高度从高到低外部排好）传入
  ys: number[], // 与 levelsAsc 一一对应的像素 y（由调用方用同一个 geom 算好，避免这里重复依赖 geom）
  y: number,
): InterpolatedReading | null {
  if (levelsAsc.length === 0 || ys.length !== levelsAsc.length) return null;
  if (y <= ys[0]) {
    const lv = levelsAsc[0];
    return { ...lv };
  }
  const last = levelsAsc.length - 1;
  if (y >= ys[last]) {
    const lv = levelsAsc[last];
    return { ...lv };
  }
  let i = 0;
  while (i < last && ys[i + 1] < y) i++;
  const a = levelsAsc[i], b = levelsAsc[i + 1];
  const ya = ys[i], yb = ys[i + 1];
  const t = yb === ya ? 0 : (y - ya) / (yb - ya);
  // 气压按 y 本身就是对数刻度反解，不需要再线性插——直接用像素 y 反推最准确
  return {
    pressure_hpa: NaN, // 调用方用 yToPressure(y, geom) 单独算，这里不重复依赖 geom
    height_m: a.height_m != null && b.height_m != null ? lerp(a.height_m, b.height_m, t) : null,
    temp_c: a.temp_c != null && b.temp_c != null ? lerp(a.temp_c, b.temp_c, t) : null,
    dewpoint_c: a.dewpoint_c != null && b.dewpoint_c != null ? lerp(a.dewpoint_c, b.dewpoint_c, t) : null,
    wind_speed_kmh: a.wind_speed_kmh != null && b.wind_speed_kmh != null ? lerp(a.wind_speed_kmh, b.wind_speed_kmh, t) : null,
    wind_dir_deg: a.wind_dir_deg != null && b.wind_dir_deg != null ? lerpAngleDeg(a.wind_dir_deg, b.wind_dir_deg, t) : null,
  };
}

// ── 风羽（简化版 WMO 风羽：圆圈=静风，短划=5kt，长划=10kt，三角旗=50kt）────────

export interface WindBarbGeom {
  /** 风羽杆：局部坐标系下从 (0,0) 指向正北 (0,-staffLen)，实际渲染时整体绕锚点旋转 dirDeg。 */
  staff: { x1: number; y1: number; x2: number; y2: number } | null;
  ticks: { x1: number; y1: number; x2: number; y2: number }[];
  pennants: { points: string }[];
  /** 静风（<3kt）：只画一个空心圆，没有杆和刻度。 */
  calm: boolean;
}

const KMH_PER_KT = 1.852;

/** 风速(km/h)+ 杆长/刻度长参数 → 风羽的局部几何（未旋转，正北为杆方向）。speed 为 null 时返回 null。 */
export function windBarbGeometry(
  speedKmh: number | null,
  staffLen = 24,
  tickLen = 8,
  gap = 4,
): WindBarbGeom | null {
  if (speedKmh == null || !Number.isFinite(speedKmh)) return null;
  const ktRaw = speedKmh / KMH_PER_KT;
  const kt = Math.round(ktRaw / 5) * 5;
  if (kt < 5) return { staff: null, ticks: [], pennants: [], calm: true };

  let remaining = kt;
  const n50 = Math.floor(remaining / 50); remaining -= n50 * 50;
  const n10 = Math.floor(remaining / 10); remaining -= n10 * 10;
  const n5 = remaining >= 5 ? 1 : 0;

  const ticks: WindBarbGeom["ticks"] = [];
  const pennants: WindBarbGeom["pennants"] = [];
  // 从杆的远端（-staffLen，远离站点）往站点方向依次放置符号，每个符号占 gap 的杆长
  let pos = -staffLen;
  for (let i = 0; i < n50; i++) {
    // 三角旗：底边在杆上，尖端朝右侧（+x）伸出
    pennants.push({ points: `0,${pos} 0,${pos + gap} ${tickLen},${pos + gap / 2}` });
    pos += gap;
  }
  for (let i = 0; i < n10; i++) {
    ticks.push({ x1: 0, y1: pos, x2: tickLen, y2: pos - gap * 0.55 });
    pos += gap;
  }
  if (n5) {
    ticks.push({ x1: 0, y1: pos, x2: tickLen * 0.55, y2: pos - gap * 0.3 });
    pos += gap;
  }

  return {
    staff: { x1: 0, y1: 0, x2: 0, y2: -staffLen },
    ticks,
    pennants,
    calm: false,
  };
}

/** km/h → 节，仅供展示格式化用。 */
export function kmhToKt(kmh: number | null): number | null {
  return kmh == null ? null : Math.round(kmh / KMH_PER_KT);
}

// ── 干绝热线（泊松方程，标准气象公式，非拟合/编造）──────────────────────────
//
// 湿绝热线/LCL/CCL/CAPE 需要沿绝热线做完整气块抬升轨迹与环境曲线求交点，明显更
// 复杂、算错了比不算更糟，本文件不做；干绝热线只是泊松方程的直接代数解，定义
// 明确、可独立验证（见 skewT.test.ts 的互逆性测试），风险和"温度/气压换算"同级。

const KELVIN = 273.15;
/** 干空气 R/cp（泊松方程指数），标准气象学取值。 */
const R_OVER_CP = 0.286;

/** 位温 θ(°C，即该绝热线在 1000hPa 处的温度) + 气压(hPa) → 该绝热线在此气压处的温度(°C)。
 * 泊松方程 T = θ·(p/1000)^(R/cp)（开尔文制），干绝热过程（无相变）沿一条 θ 恒定的曲线。 */
export function dryAdiabatTempAt(thetaC: number, pressureHpa: number): number {
  const thetaK = thetaC + KELVIN;
  const tK = thetaK * Math.pow(pressureHpa / 1000, R_OVER_CP);
  return tK - KELVIN;
}

/** 给定某处的温度(°C)+气压(hPa)，反推经过该点的那条干绝热线的位温 θ(°C)——
 * dryAdiabatTempAt 的反函数，用于画"从地面/任意起点抬升的气块干绝热线"。 */
export function potentialTempC(tempC: number, pressureHpa: number): number {
  const tK = tempC + KELVIN;
  const thetaK = tK * Math.pow(1000 / pressureHpa, R_OVER_CP);
  return thetaK - KELVIN;
}

/**
 * 某条干绝热线（位温 thetaC）在 [pTop, pBottom] 范围内、按像素 y 等间隔采样后的
 * skew 像素折线点串（"x,y x,y ..."，可直接拼 `<polyline points=.../>` 或 `M...L...`）。
 * 干绝热线在 skew-T 上是曲线而非直线，采样点数不宜太少。
 */
export function dryAdiabatPoints(thetaC: number, g: SkewGeom, topPad = 0, samples = 24): string {
  const pts: string[] = [];
  for (let i = 0; i <= samples; i++) {
    const y = (i / samples) * g.plotHeight;
    const p = yToPressure(y, g);
    const t = dryAdiabatTempAt(thetaC, p);
    pts.push(`${skewedX(t, y, g).toFixed(1)},${(y + topPad).toFixed(1)}`);
  }
  return pts.join(" ");
}

/**
 * 覆盖当前图幅需要画的干绝热线位温值列表——取图左下角、图右上角两个极值点各自
 * 所在的绝热线位温，向外取整到 step 的倍数，保证网格覆盖整个可见区域。
 *
 * 位温随气压走低会指数级增长（泊松方程 (1000/p)^0.286），探空图顶部一旦够到
 * 平流层（比如 30hPa），图右上角对应的位温可以высоко到几百摄氏度，固定
 * step=10°C 会算出几十条线挤在一起，糊成一片看不清——所以 step 不是死的，
 * 覆盖范围÷step 超过 maxLines 就自动放大 step（10 的整数倍地放大，不影响
 * 网格线本身仍然等距、仍然是"整位温"这个可读性约定，只是间隔变疏）。
 */
export function dryAdiabatThetaTicks(g: SkewGeom, step = 10, maxLines = 18): number[] {
  const thetaBL = potentialTempC(g.tMin, g.pBottom); // 图左下角
  const thetaTR = potentialTempC(g.tMax, g.pTop);    // 图右上角（干绝热线整体右倾，右上角位温最高）
  const loRaw = Math.min(thetaBL, thetaTR);
  const hiRaw = Math.max(thetaBL, thetaTR);
  let s = step;
  if (hiRaw - loRaw > 0 && (hiRaw - loRaw) / s > maxLines) {
    s = Math.ceil((hiRaw - loRaw) / maxLines / step) * step;
  }
  const lo = Math.floor(loRaw / s) * s;
  const hi = Math.ceil(hiRaw / s) * s;
  const out: number[] = [];
  for (let v = lo; v <= hi; v += s) out.push(v);
  return out;
}
