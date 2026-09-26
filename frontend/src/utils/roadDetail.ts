/**
 * 三维路网的车道线 / 人行横道几何（纯函数，输出 deck.gl PathLayer 可直接消费的三维折线）。
 * 数据来自 OSM：车道数 lanes（无标签时后端按道路等级给默认并标 lanes_tagged=false）、
 * oneway、crossing 节点。车道位置是"总宽均分"的示意，不是测绘出的真实车道线。
 */

export type P2 = [number, number];
export type P3 = [number, number, number];

export const LANE_WIDTH_M = 3.25;
const M_PER_DEG = 111320;

const mPerLon = (lat: number) => M_PER_DEG * Math.cos((lat * Math.PI) / 180);

/** 沿折线向左（行进方向左手侧，offsetM>0）平移，顶点处取两侧法线的角平分（斜接，限幅 2×）。 */
export function offsetPath(path: P2[], offsetM: number): P2[] {
  if (path.length < 2 || offsetM === 0) return path.slice();
  const lat0 = path[0][1];
  const kx = mPerLon(lat0), ky = M_PER_DEG;
  const pts = path.map(([lo, la]) => [lo * kx, la * ky] as P2);
  const normals: P2[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const dx = pts[i + 1][0] - pts[i][0], dy = pts[i + 1][1] - pts[i][1];
    const len = Math.hypot(dx, dy) || 1;
    normals.push([-dy / len, dx / len]);
  }
  const out: P2[] = pts.map((p, i) => {
    const a = normals[Math.max(i - 1, 0)], b = normals[Math.min(i, normals.length - 1)];
    let nx = a[0] + b[0], ny = a[1] + b[1];
    const nl = Math.hypot(nx, ny);
    if (nl < 1e-9) { nx = a[0]; ny = a[1]; } else { nx /= nl; ny /= nl; }
    const cos = Math.max(0.5, nx * b[0] + ny * b[1]);   // 斜接放大系数上限 2
    const k = offsetM / cos;
    return [p[0] + nx * k, p[1] + ny * k] as P2;
  });
  return out.map(([x, y]) => [x / kx, y / ky] as P2);
}

const segLen = (a: P2, b: P2) => {
  const dx = (b[0] - a[0]) * mPerLon((a[1] + b[1]) / 2), dy = (b[1] - a[1]) * M_PER_DEG;
  return Math.hypot(dx, dy);
};

/** 把折线切成"实段/空段"交替的虚线：返回所有实段（各自是 ≥2 点的折线）。 */
export function dashPath(path: P2[], dashM: number, gapM: number): P2[][] {
  const out: P2[][] = [];
  let cur: P2[] = [];
  let drawing = true, left = dashM;
  if (path.length) cur.push(path[0]);
  for (let i = 1; i < path.length; i++) {
    let a = path[i - 1];
    const b = path[i];
    let rest = segLen(a, b);
    while (rest > left) {
      const t = left / rest;
      const p: P2 = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      if (drawing) { cur.push(p); out.push(cur); cur = []; } else { cur = [p]; }
      rest -= left; a = p;
      drawing = !drawing; left = drawing ? dashM : gapM;
    }
    left -= rest;
    if (drawing) cur.push(b);
  }
  if (drawing && cur.length >= 2) out.push(cur);
  return out.filter((s) => s.length >= 2);
}

export interface LaneLine { path: P2[]; kind: "divider" | "center" }

/**
 * 车道分隔线（总宽 = lanes×车道宽，均分）：单行道全部为虚线分隔；双向道中线（偶数车道时
 * 恰在道路中心）为实线，其余为虚线。奇数车道的双向路不画中线（无法判断中心线位置）。
 */
export function laneLines(path: P2[], lanes: number, oneway: boolean): LaneLine[] {
  if (lanes < 2 && oneway) return [];
  const out: LaneLine[] = [];
  if (lanes < 2) return out;       // 双向单车道：不画
  for (let i = 1; i < lanes; i++) {
    const off = (i - lanes / 2) * LANE_WIDTH_M;
    const center = !oneway && Math.abs(off) < 1e-9;
    out.push({ path: offsetPath(path, off), kind: center ? "center" : "divider" });
  }
  return out;
}

export interface Crossing { lon: number; lat: number; walk_bearing: number; length_m: number; elevation: number }

/** 斑马线：条纹平行于车流方向（垂直于过街方向），沿过街方向每 1m 一条（宽 0.5m），条长 3m。 */
export function crosswalkStripes(c: Crossing): P2[][] {
  const kx = mPerLon(c.lat), ky = M_PER_DEG;
  const r = Math.PI / 180;
  const wx = Math.sin(c.walk_bearing * r), wy = Math.cos(c.walk_bearing * r);   // 过街方向单位向量（东,北）
  const tx = -wy, ty = wx;                                                       // 车流方向（垂直）
  const half = c.length_m / 2;
  const out: P2[][] = [];
  for (let s = -half + 0.5; s <= half - 0.4; s += 1.0) {
    const cx = wx * s, cy = wy * s;
    out.push([
      [c.lon + (cx - tx * 1.5) / kx, c.lat + (cy - ty * 1.5) / ky],
      [c.lon + (cx + tx * 1.5) / kx, c.lat + (cy + ty * 1.5) / ky],
    ]);
  }
  return out;
}
