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
