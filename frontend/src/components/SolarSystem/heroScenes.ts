/**
 * 目录页动态画面的另外两幕（第一幕「旅行者」在 VoyagerHero.tsx）：
 *
 * 卡西尼号的终章（2017-09-15）：探测器斜向扎进土星高层大气，高增益天线仍指向地球，
 *   大气粒子拖着琥珀色尾迹从它身边向后掠过，迎风一侧有加热辉光；右下是土星的临边与云带，天上横着一线光环。
 *   线框取自 NASA Eyes 的卡西尼号模型，去掉了 2004 年已经分离的惠更斯探测器。
 *
 * 阿波罗 13 号返航（1970-04）：服务舱 4 号扇区的蒙皮被炸飞、氧气向外喷散，指令 / 服务舱与登月舱「水瓶座」
 *   对接成一串，绕长轴缓慢滚转（被动热控）飞向地球，月球留在身后。
 *   登月舱线框取自 NASA 3D Resources「Apollo Lunar Module」；指令 / 服务舱没有开放的官方模型，按公开尺寸
 *   程序化生成（指令舱高 3.2 m、底径 3.9 m；服务舱长 7.5 m；发动机喷管伸出约 2.8 m），不是逐件还原。
 *   画面不按真实比例：地球、月球与飞船的大小和间距都是示意。
 */
export type V3 = [number, number, number];
export interface Wire { scale: number; points: number[]; lines: number[] }
export interface Basis { x: V3; y: V3; z: V3 }
interface Frame { ctx: CanvasRenderingContext2D; w: number; h: number; we: number; cx: number; cy: number; focal: number }

const norm = (v: V3): V3 => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** 由「模型 +Y 指向」与「模型 +Z 的大致指向」构造正交基（相机坐标：x 右、y 上、z 朝屏幕里）。 */
export function basisFrom(yDir: V3, zHint: V3): Basis {
  const y = norm(yDir), k = dot(zHint, y);
  const z = norm([zHint[0] - k * y[0], zHint[1] - k * y[1], zHint[2] - k * y[2]]);
  return { x: cross(y, z), y, z };
}

/** 画布尺寸、清屏与构图中心。右侧「淡出区」只延伸背景，构图按未延伸的宽度居中（与旅行者一幕一致）。 */
function beginFrame(canvas: HTMLCanvasElement): Frame | null {
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  let bleed = 0;
  if (getComputedStyle(canvas).getPropertyValue("--voyager-bleed").trim()) {
    const copy = canvas.nextElementSibling as HTMLElement | null;
    bleed = copy ? Math.max(0, Math.min(w * 0.5, Number.parseFloat(getComputedStyle(copy).paddingRight) - 18 || 0)) : 0;
  }
  const we = w - bleed;
  return { ctx, w, h, we, cx: we * 0.64, cy: h * 0.38, focal: Math.min(we * 0.75, h * 1.7) };
}

interface Placement { basis: Basis; pivot: V3; size: number; depth: number }
const projector = (f: Frame, p: Placement) => (x: number, y: number, z: number, out: number[] | Float32Array, at: number) => {
  const mx = (x - p.pivot[0]) * p.size, my = (y - p.pivot[1]) * p.size, mz = (z - p.pivot[2]) * p.size;
  const { x: X, y: Y, z: Z } = p.basis;
  const cz = mx * X[2] + my * Y[2] + mz * Z[2], k = f.focal / (cz + p.depth);
  out[at] = f.cx + (mx * X[0] + my * Y[0] + mz * Z[0]) * k;
  out[at + 1] = f.cy - (mx * X[1] + my * Y[1] + mz * Z[1]) * k;
  out[at + 2] = cz;
};

const scratch = new WeakMap<Wire, Float32Array>();
type Layer = [lo: number, hi: number, stroke: string, width: number, glow: number];
/** 线框按深度分三层描边：远处细而暗，近处亮并带辉光。 */
function drawWire(f: Frame, wire: Wire, p: Placement, layers: Layer[], glowColor: string) {
  const { ctx } = f, project = projector(f, p), count = wire.points.length / 3;
  let screen = scratch.get(wire);
  if (!screen) { screen = new Float32Array(count * 3); scratch.set(wire, screen); }
  for (let i = 0; i < count; i++) project(wire.points[i * 3] / wire.scale, wire.points[i * 3 + 1] / wire.scale, wire.points[i * 3 + 2] / wire.scale, screen, i * 3);
  for (const [lo, hi, stroke, width, glow] of layers) {
    ctx.strokeStyle = stroke; ctx.lineWidth = width; ctx.shadowColor = glowColor; ctx.shadowBlur = glow;
    ctx.beginPath();
    for (let k = 0; k + 1 < wire.lines.length; k += 2) {
      const i = wire.lines[k] * 3, j = wire.lines[k + 1] * 3, z = (screen[i + 2] + screen[j + 2]) / 2;
      if (z < lo || z >= hi) continue;
      ctx.moveTo(screen[i], screen[i + 1]); ctx.lineTo(screen[j], screen[j + 1]);
    }
    ctx.stroke();
  }
  ctx.shadowBlur = 0;
}
/** 画一组线段（[x1,y1,z1,x2,y2,z2,…]，模型坐标）。 */
function drawSegments(f: Frame, segs: Float32Array, p: Placement, stroke: string, width: number) {
  const { ctx } = f, project = projector(f, p), a = [0, 0, 0], b = [0, 0, 0];
  ctx.strokeStyle = stroke; ctx.lineWidth = width;
  ctx.beginPath();
  for (let k = 0; k + 5 < segs.length; k += 6) {
    project(segs[k], segs[k + 1], segs[k + 2], a, 0); project(segs[k + 3], segs[k + 4], segs[k + 5], b, 0);
    ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]);
  }
  ctx.stroke();
}

// ═══════════════════════ 卡西尼号的终章 ═══════════════════════
// 卡西尼飞行方向（相机坐标）：朝右下方、略向屏幕里——扎向右下角的土星。
const CASSINI_V: V3 = norm([0.75, -0.55, 0.35]);
// 归一化模型里本体中心的位置（包围盒被 11 m 磁强计桁架拉偏）：以它为枢轴，本体落在构图中心。
const CASSINI_PIVOT: V3 = [0, 0.136, 0.251];
const STREAKS = 190;

/** 高增益天线（模型 +Y）指向左上方的地球；磁强计桁架（模型 −Z）拖在右后方。带一点越来越吃力的抖动。 */
export function cassiniBasis(time: number): Basis {
  const shake = Math.sin(time * 7.3) * 0.012 + Math.sin(time * 2.1) * 0.03, nod = Math.sin(time * 5.1) * 0.01 + Math.sin(time * 1.3) * 0.025;
  return basisFrom([-0.45 + shake, 0.8 + nod, -0.4], [-0.7 - nod, -0.2 + shake, -0.6]);
}

export function makeStreaks(): Float32Array {
  const s = new Float32Array(STREAKS * 4);
  for (let i = 0; i < STREAKS; i++) { s[i * 4] = (Math.random() - 0.5) * 7; s[i * 4 + 1] = (Math.random() - 0.5) * 3.4; s[i * 4 + 2] = 0.5 + Math.random() * 3.8; s[i * 4 + 3] = 0.6 + Math.random() * 1.7; }
  return s;
}

export function drawCassini(canvas: HTMLCanvasElement, wire: Wire | null, streaks: Float32Array, time: number, dt: number) {
  const f = beginFrame(canvas);
  if (!f) return;
  const { ctx, w, h, we, cx, cy, focal } = f;

  // ── 光环：贴近土星、几乎侧视，看上去是横过天空的一束细线（中间留出卡西尼缝）──
  ctx.lineCap = "round";
  const ringY = h * 0.2, tilt = -0.045;
  [0, 3, 6, 9, 16, 19, 22, 25, 31].forEach((off, i) => {
    ctx.strokeStyle = `rgba(232,206,160,${(0.07 + (i % 3) * 0.04).toFixed(3)})`; ctx.lineWidth = i === 4 ? 1.2 : 0.7;
    ctx.beginPath(); ctx.moveTo(0, ringY + off - tilt * 0); ctx.quadraticCurveTo(w * 0.5, ringY + off + w * tilt * 0.5 - 6, w, ringY + off + w * tilt); ctx.stroke();
  });

  // ── 土星临边：圆心在右下方画面外，云带是一圈圈同心弧，临边外有一层薄薄的大气辉光 ──
  const sx = we * 1.0, sy = h * 1.52, R = h * 1.02;
  const haze = ctx.createRadialGradient(sx, sy, R * 0.97, sx, sy, R * 1.13);
  haze.addColorStop(0, "rgba(255,196,120,0.30)"); haze.addColorStop(0.35, "rgba(255,170,90,0.10)"); haze.addColorStop(1, "rgba(255,170,90,0)");
  ctx.fillStyle = haze; ctx.beginPath(); ctx.arc(sx, sy, R * 1.13, 0, Math.PI * 2); ctx.fill();
  const body = ctx.createRadialGradient(sx, sy, R * 0.6, sx, sy, R);
  body.addColorStop(0, "rgba(120,84,44,0.0)"); body.addColorStop(1, "rgba(150,104,52,0.22)");
  ctx.fillStyle = body; ctx.beginPath(); ctx.arc(sx, sy, R, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = "rgba(255,214,160,0.75)"; ctx.lineWidth = 1.1;
  ctx.beginPath(); ctx.arc(sx, sy, R, Math.PI, Math.PI * 1.75); ctx.stroke();
  [0.985, 0.965, 0.95, 0.925, 0.905, 0.87, 0.85, 0.81].forEach((k, i) => {
    ctx.strokeStyle = `rgba(236,188,128,${(0.34 - i * 0.032).toFixed(3)})`; ctx.lineWidth = i % 3 === 1 ? 1.3 : 0.7;
    ctx.beginPath(); ctx.arc(sx, sy, R * k, Math.PI, Math.PI * 1.75); ctx.stroke();
  });

  // ── 大气粒子：相对卡西尼向后（左上、朝镜头）掠过，带琥珀色拖尾 ──
  const [vx, vy, vz] = CASSINI_V;
  for (let i = 0; i < STREAKS; i++) {
    const o = i * 4, speed = streaks[o + 3] * 2.1;
    streaks[o] -= vx * speed * dt; streaks[o + 1] -= vy * speed * dt; streaks[o + 2] -= vz * speed * dt;
    if (streaks[o] < -3.8 || streaks[o + 1] > 2.2 || streaks[o + 2] < 0.2) { streaks[o] = (Math.random() - 0.25) * 6.4; streaks[o + 1] = (Math.random() - 0.7) * 3.2; streaks[o + 2] = 2.2 + Math.random() * 2.4; }
    const z = streaks[o + 2], k = focal / (z + 1.2), tail = 0.13 * speed, kt = focal / (z + vz * tail + 1.2);
    const x1 = cx + streaks[o] * k, y1 = cy - streaks[o + 1] * k;
    const x2 = cx + (streaks[o] + vx * tail) * kt, y2 = cy - (streaks[o + 1] + vy * tail) * kt;
    const near = Math.max(0, 1 - z / 4.4), hot = i % 5 === 0;
    ctx.strokeStyle = hot ? `rgba(255,236,200,${(0.2 + near * 0.6).toFixed(3)})` : `rgba(255,170,96,${(0.1 + near * 0.5).toFixed(3)})`;
    ctx.lineWidth = 0.5 + near * 1.5;
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  }
  if (!wire) return;

  // ── 迎风面的加热辉光（脉动）──
  const pulse = 0.75 + Math.sin(time * 9) * 0.12 + Math.sin(time * 3.7) * 0.13;
  const gx = cx + vx * focal * 0.07, gy = cy - vy * focal * 0.07, gr = focal * 0.3;
  const glow = ctx.createRadialGradient(gx, gy, 0, gx, gy, gr);
  glow.addColorStop(0, `rgba(255,186,110,${(0.30 * pulse).toFixed(3)})`); glow.addColorStop(0.45, `rgba(255,120,60,${(0.10 * pulse).toFixed(3)})`); glow.addColorStop(1, "rgba(255,120,60,0)");
  ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(gx, gy, gr, 0, Math.PI * 2); ctx.fill();

  drawWire(f, wire, { basis: cassiniBasis(time), pivot: CASSINI_PIVOT, size: 3.7, depth: 2.9 }, [
    [0.3, 99, "rgba(200,150,96,0.40)", 0.7, 0],
    [-0.25, 0.3, "rgba(246,206,150,0.72)", 0.9, 0],
    [-99, -0.25, "rgba(255,244,226,0.96)", 1.1, 6],
  ], "rgba(255,170,90,0.6)");
}

// ═══════════════════════ 阿波罗 13 号返航 ═══════════════════════
// 「组合体坐标」：+Y 沿长轴，从登月舱指向服务舱发动机；单位 = 登月舱模型的归一化单位（≈ 9.4 m）。
const LM_TOP = 0.39;                    // 登月舱对接口（线框顶端）
const CM_APEX = LM_TOP + 0.01, CM_H = 0.34, SM_R = 0.207, SM_LEN = 0.8, BELL_LEN = 0.3, BELL_R = 0.13;
const CM_BASE = CM_APEX + CM_H, SM_END = CM_BASE + SM_LEN;
const STACK_PIVOT: V3 = [0, 0.72, 0];
// 被炸掉蒙皮的 4 号扇区：60° 宽
const HOLE0 = (200 * Math.PI) / 180, HOLE1 = (260 * Math.PI) / 180;
export const VENT_ORIGIN: V3 = [SM_R * Math.cos((HOLE0 + HOLE1) / 2), CM_BASE + SM_LEN * 0.45, SM_R * Math.sin((HOLE0 + HOLE1) / 2)];

/** 程序化的指令 / 服务舱线框：skin = 完好的蒙皮与结构，damage = 4 号扇区露出的内部与撕裂的边缘。 */
export function buildCsm(): { skin: Float32Array; damage: Float32Array } {
  const skin: number[] = [], damage: number[] = [];
  const N = 36, step = (Math.PI * 2) / N;
  const inHole = (a: number) => { const t = ((a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2); return t > HOLE0 - 1e-6 && t < HOLE1 + 1e-6; };
  const ring = (out: number[], y: number, r: number, skipHole = false) => {
    for (let i = 0; i < N; i++) {
      const a = i * step, b = a + step;
      if (skipHole && inHole(a) && inHole(b)) continue;
      out.push(r * Math.cos(a), y, r * Math.sin(a), r * Math.cos(b), y, r * Math.sin(b));
    }
  };
  const rib = (out: number[], a: number, y0: number, r0: number, y1: number, r1: number) => out.push(r0 * Math.cos(a), y0, r0 * Math.sin(a), r1 * Math.cos(a), y1, r1 * Math.sin(a));
  // 指令舱：钝头圆锥，顶端是对接通道
  const apexR = 0.045;
  ring(skin, CM_APEX, apexR); ring(skin, CM_APEX + CM_H * 0.45, SM_R * 0.52); ring(skin, CM_BASE - 0.02, SM_R * 0.97); ring(skin, CM_BASE, SM_R);
  for (let i = 0; i < 12; i++) { const a = (i * Math.PI) / 6; rib(skin, a, CM_APEX, apexR, CM_BASE - 0.02, SM_R * 0.97); }
  // 服务舱：圆柱，6 个扇区的分界梁；4 号扇区整块蒙皮缺失
  for (const y of [CM_BASE + 0.03, CM_BASE + SM_LEN * 0.33, CM_BASE + SM_LEN * 0.66, SM_END - 0.02, SM_END]) ring(skin, y, SM_R, y < SM_END - 0.01);
  for (let i = 0; i < N; i += 3) { const a = i * step; if (!(inHole(a) && a > HOLE0 + 0.01 && a < HOLE1 - 0.01)) rib(skin, a, CM_BASE + 0.03, SM_R, SM_END, SM_R); }
  // 4 组姿控发动机（每隔 90°，避开破口）
  for (const deg of [20, 110, 290]) {
    const a = (deg * Math.PI) / 180, y = CM_BASE + SM_LEN * 0.2, r1 = SM_R + 0.03;
    for (const [dy, da] of [[0.035, 0], [-0.035, 0], [0, 0.16], [0, -0.16]] as const) skin.push(SM_R * Math.cos(a), y, SM_R * Math.sin(a), r1 * Math.cos(a + da), y + dy, r1 * Math.sin(a + da));
  }
  // 主发动机喷管
  ring(skin, SM_END, 0.05); ring(skin, SM_END + BELL_LEN * 0.5, BELL_R * 0.72); ring(skin, SM_END + BELL_LEN, BELL_R);
  for (let i = 0; i < 12; i++) { const a = (i * Math.PI) / 6; rib(skin, a, SM_END, 0.05, SM_END + BELL_LEN * 0.5, BELL_R * 0.72); rib(skin, a, SM_END + BELL_LEN * 0.5, BELL_R * 0.72, SM_END + BELL_LEN, BELL_R); }
  // 高增益天线：服务舱尾部伸出的一根杆和四个小碟
  const ha = (80 * Math.PI) / 180, hx = (SM_R + 0.16) * Math.cos(ha), hz = (SM_R + 0.16) * Math.sin(ha), hy = SM_END + 0.06;
  skin.push(SM_R * 0.7 * Math.cos(ha), SM_END, SM_R * 0.7 * Math.sin(ha), hx, hy, hz);
  for (const [ox, oz] of [[0.04, 0.04], [-0.04, 0.04], [0.04, -0.04], [-0.04, -0.04]] as const) for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4, b = a + Math.PI / 4, r = 0.03;
    skin.push(hx + ox + r * Math.cos(a), hy, hz + oz + r * Math.sin(a), hx + ox + r * Math.cos(b), hy, hz + oz + r * Math.sin(b));
  }
  // 破口：撕裂的锯齿边缘 + 露出的内部（两只氧气罐、燃料电池架、中心梁）
  const y0 = CM_BASE + 0.03, y1 = SM_END - 0.02, jag = [0, 0.016, -0.012, 0.02, -0.006, 0.014, -0.018, 0.008, 0];
  for (const edge of [HOLE0, HOLE1]) for (let i = 0; i + 1 < jag.length; i++) {
    const ya = y0 + ((y1 - y0) * i) / (jag.length - 1), yb = y0 + ((y1 - y0) * (i + 1)) / (jag.length - 1);
    damage.push(SM_R * Math.cos(edge + jag[i] * 4), ya, SM_R * Math.sin(edge + jag[i] * 4), SM_R * Math.cos(edge + jag[i + 1] * 4), yb, SM_R * Math.sin(edge + jag[i + 1] * 4));
  }
  const mid = (HOLE0 + HOLE1) / 2;
  for (const [yc, rc, tr] of [[CM_BASE + SM_LEN * 0.36, 0.115, 0.05], [CM_BASE + SM_LEN * 0.52, 0.115, 0.05], [CM_BASE + SM_LEN * 0.76, 0.1, 0.06]] as const) {
    const ox = rc * Math.cos(mid), oz = rc * Math.sin(mid), tx = -Math.sin(mid), tz = Math.cos(mid);
    for (let i = 0; i < 14; i++) {
      const a = (i * Math.PI) / 7, b = a + Math.PI / 7;
      damage.push(ox + tx * tr * Math.cos(a), yc + tr * Math.sin(a), oz + tz * tr * Math.cos(a), ox + tx * tr * Math.cos(b), yc + tr * Math.sin(b), oz + tz * tr * Math.cos(b));
      damage.push(ox + Math.cos(mid) * tr * Math.cos(a), yc + tr * Math.sin(a), oz + Math.sin(mid) * tr * Math.cos(a), ox + Math.cos(mid) * tr * Math.cos(b), yc + tr * Math.sin(b), oz + Math.sin(mid) * tr * Math.cos(b));
    }
  }
  for (const a of [HOLE0 + 0.12, mid, HOLE1 - 0.12]) rib(damage, a, y0, 0.05, y1, 0.05);
  for (const y of [y0, CM_BASE + SM_LEN * 0.2, CM_BASE + SM_LEN * 0.64, y1]) for (const a of [HOLE0, HOLE1]) rib(damage, a, y, 0.05, y, SM_R);
  return { skin: Float32Array.from(skin), damage: Float32Array.from(damage) };
}

/** 组合体姿态：长轴近乎水平、服务舱一端朝右后方；绕长轴缓慢滚转（被动热控的「烤肉滚转」）。 */
export function apolloBasis(time: number): Basis {
  const axis = norm([0.85, 0.22 + Math.sin(time * 0.17) * 0.02, 0.44]);
  const base = basisFrom(axis, [0, 1, 0]), roll = time * 0.24, c = Math.cos(roll), s = Math.sin(roll);
  const z: V3 = [base.z[0] * c + base.x[0] * s, base.z[1] * c + base.x[1] * s, base.z[2] * c + base.x[2] * s];
  return { x: cross(axis, z), y: axis, z };
}

export interface ApolloState { stars: Float32Array; gas: Float32Array; csm: { skin: Float32Array; damage: Float32Array } }
const STARS = 150, GAS = 150;
export function makeApolloState(): ApolloState {
  const stars = new Float32Array(STARS * 4);
  for (let i = 0; i < STARS; i++) { stars[i * 4] = Math.random(); stars[i * 4 + 1] = Math.random(); stars[i * 4 + 2] = 0.3 + Math.random() * 0.7; stars[i * 4 + 3] = Math.random() * 6.28; }
  const gas = new Float32Array(GAS * 7);
  for (let i = 0; i < GAS; i++) gas[i * 7 + 6] = -Math.random() * 2.4; // life ≤ 0：等待发射，错开时间
  return { stars, gas, csm: buildCsm() };
}

/** 示意用的星球：圆盘 + 经纬线 + 一侧的阴影。 */
function drawGlobe(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, rgb: string, lit: number, spin: number) {
  const fill = ctx.createRadialGradient(x + Math.cos(lit) * r * 0.5, y + Math.sin(lit) * r * 0.5, r * 0.1, x, y, r);
  fill.addColorStop(0, `rgba(${rgb},0.30)`); fill.addColorStop(0.7, `rgba(${rgb},0.08)`); fill.addColorStop(1, `rgba(${rgb},0.02)`);
  ctx.fillStyle = fill; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = `rgba(${rgb},0.8)`; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = `rgba(${rgb},0.3)`; ctx.lineWidth = 0.6;
  for (const k of [-0.6, -0.3, 0, 0.3, 0.6]) { ctx.beginPath(); ctx.ellipse(x, y + r * k, r * Math.sqrt(1 - k * k), r * 0.07 * Math.sqrt(1 - k * k), 0, 0, Math.PI * 2); ctx.stroke(); }
  for (let i = 0; i < 4; i++) { const a = spin + (i * Math.PI) / 4; ctx.beginPath(); ctx.ellipse(x, y, Math.max(0.5, r * Math.abs(Math.cos(a))), r, 0, 0, Math.PI * 2); ctx.stroke(); }
}

const CRATERS: [number, number, number][] = [[-0.35, -0.2, 0.16], [0.2, -0.45, 0.1], [0.3, 0.15, 0.2], [-0.15, 0.4, 0.12], [-0.55, 0.25, 0.08], [0.05, -0.05, 0.07], [0.55, -0.15, 0.06], [-0.3, -0.6, 0.07], [0.1, 0.62, 0.08]];

export function drawApollo(canvas: HTMLCanvasElement, lm: Wire | null, state: ApolloState, time: number, dt: number) {
  const f = beginFrame(canvas);
  if (!f) return;
  const { ctx, w, h, we, focal } = f;

  // ── 星空：缓慢向右漂移（飞船朝左边的地球飞），轻微闪烁 ──
  const { stars, gas, csm } = state;
  for (let i = 0; i < STARS; i++) {
    const o = i * 4;
    stars[o] += 0.0035 * stars[o + 2] * dt; if (stars[o] > 1) stars[o] -= 1;
    const a = 0.15 + stars[o + 2] * 0.45 * (0.7 + 0.3 * Math.sin(time * 1.3 + stars[o + 3]));
    ctx.fillStyle = i % 17 === 0 ? `rgba(255,226,180,${a.toFixed(3)})` : `rgba(200,220,255,${a.toFixed(3)})`;
    const size = 0.6 + stars[o + 2] * 1.1;
    ctx.fillRect(stars[o] * w, stars[o + 1] * h, size, size);
  }

  // ── 身后的月球（右上，灰色、带环形山）与前方的地球（左侧，蓝色的小圆盘）──
  const mx = we * 1.0, my = h * 0.2, mr = h * 0.21;
  drawGlobe(ctx, mx, my, mr, "190,196,206", Math.PI * 0.85, 0.3);
  ctx.save(); ctx.beginPath(); ctx.arc(mx, my, mr, 0, Math.PI * 2); ctx.clip();
  ctx.strokeStyle = "rgba(200,206,216,0.4)"; ctx.lineWidth = 0.7;
  for (const [ox, oy, cr] of CRATERS) { ctx.beginPath(); ctx.ellipse(mx + ox * mr, my + oy * mr, cr * mr, cr * mr * 0.8, 0.3, 0, Math.PI * 2); ctx.stroke(); }
  ctx.restore();
  const ex = we * 0.2, ey = h * 0.47, er = Math.max(9, h * 0.045);
  const halo = ctx.createRadialGradient(ex, ey, er, ex, ey, er * 2.6);
  halo.addColorStop(0, "rgba(110,180,255,0.22)"); halo.addColorStop(1, "rgba(110,180,255,0)");
  ctx.fillStyle = halo; ctx.beginPath(); ctx.arc(ex, ey, er * 2.6, 0, Math.PI * 2); ctx.fill();
  drawGlobe(ctx, ex, ey, er, "130,196,255", Math.PI * 0.1, time * 0.05);
  ctx.font = "500 8.5px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"; ctx.textAlign = "center";
  ctx.fillStyle = "rgba(140,190,240,0.75)"; ctx.fillText("EARTH", ex, ey + er + 14);
  ctx.fillStyle = "rgba(190,196,206,0.6)"; ctx.fillText("MOON", mx - mr * 0.55, my + mr + 12);
  // 返航轨迹：一条指向地球的虚线
  ctx.setLineDash([3, 6]); ctx.strokeStyle = "rgba(140,190,240,0.28)"; ctx.lineWidth = 0.8;
  ctx.beginPath(); ctx.moveTo(f.cx - focal * 0.42, f.cy + focal * 0.06); ctx.quadraticCurveTo(we * 0.38, h * 0.56, ex + er * 1.6, ey + er * 0.4); ctx.stroke();
  ctx.setLineDash([]);

  const place: Placement = { basis: apolloBasis(time), pivot: STACK_PIVOT, size: 1.12, depth: 3.1 };

  // ── 破口喷出的氧气：从 4 号扇区沿径向向外散开，逐渐变淡 ──
  const { x: X, y: Y, z: Z } = place.basis;
  const toCam = (p: V3): V3 => { const m: V3 = [(p[0] - STACK_PIVOT[0]) * place.size, (p[1] - STACK_PIVOT[1]) * place.size, (p[2] - STACK_PIVOT[2]) * place.size]; return [m[0] * X[0] + m[1] * Y[0] + m[2] * Z[0], m[0] * X[1] + m[1] * Y[1] + m[2] * Z[1], m[0] * X[2] + m[1] * Y[2] + m[2] * Z[2]]; };
  const origin = toCam(VENT_ORIGIN), outward = norm([VENT_ORIGIN[0], 0, VENT_ORIGIN[2]]);
  const dir: V3 = [outward[0] * X[0] + outward[2] * Z[0], outward[0] * X[1] + outward[2] * Z[1], outward[0] * X[2] + outward[2] * Z[2]];
  for (let i = 0; i < GAS; i++) {
    const o = i * 7;
    gas[o + 6] += dt;
    if (gas[o + 6] > 2.4 || (gas[o + 6] >= 0 && gas[o + 6] - dt < 0)) {
      if (gas[o + 6] > 2.4) gas[o + 6] = 0;
      const spread = 0.55, speed = 0.35 + Math.random() * 0.6;
      gas[o] = origin[0] + (Math.random() - 0.5) * 0.12; gas[o + 1] = origin[1] + (Math.random() - 0.5) * 0.12; gas[o + 2] = origin[2] + (Math.random() - 0.5) * 0.12;
      gas[o + 3] = (dir[0] + (Math.random() - 0.5) * spread) * speed; gas[o + 4] = (dir[1] + (Math.random() - 0.5) * spread) * speed; gas[o + 5] = (dir[2] + (Math.random() - 0.5) * spread) * speed;
    }
    if (gas[o + 6] < 0) continue;
    gas[o] += gas[o + 3] * dt; gas[o + 1] += gas[o + 4] * dt; gas[o + 2] += gas[o + 5] * dt;
    const life = gas[o + 6] / 2.4, k = focal / (gas[o + 2] + place.depth);
    const px = f.cx + gas[o] * k, py = f.cy - gas[o + 1] * k, tail = 0.1;
    ctx.strokeStyle = `rgba(214,238,255,${((1 - life) * 0.85).toFixed(3)})`; ctx.lineWidth = 0.7 + (1 - life) * 1.5;
    ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px - gas[o + 3] * tail * k, py + gas[o + 4] * tail * k); ctx.stroke();
  }
  const ok = focal / (origin[2] + place.depth), ox = f.cx + origin[0] * ok, oy = f.cy - origin[1] * ok;
  const puff = ctx.createRadialGradient(ox, oy, 0, ox, oy, focal * 0.13);
  puff.addColorStop(0, `rgba(200,232,255,${(0.2 + Math.sin(time * 5) * 0.05).toFixed(3)})`); puff.addColorStop(1, "rgba(200,232,255,0)");
  ctx.fillStyle = puff; ctx.beginPath(); ctx.arc(ox, oy, focal * 0.13, 0, Math.PI * 2); ctx.fill();

  // ── 指令 / 服务舱（程序化）、破口（琥珀色）、登月舱（官方模型线框）──
  ctx.shadowColor = "rgba(120,200,255,0.5)"; ctx.shadowBlur = 4;
  drawSegments(f, csm.skin, place, "rgba(214,236,255,0.82)", 0.9);
  ctx.shadowColor = "rgba(255,150,80,0.7)"; ctx.shadowBlur = 5;
  drawSegments(f, csm.damage, place, "rgba(255,176,110,0.9)", 0.9);
  ctx.shadowBlur = 0;
  if (lm) drawWire(f, lm, place, [
    [0.3, 99, "rgba(96,150,200,0.38)", 0.6, 0],
    [-0.25, 0.3, "rgba(150,208,245,0.66)", 0.8, 0],
    [-99, -0.25, "rgba(232,246,255,0.92)", 1.0, 5],
  ], "rgba(120,200,255,0.55)");
}
