/**
 * 目录页动态画面的另外两幕（第一幕「旅行者」在 VoyagerHero.tsx）。线框全部取自现成的官方模型，
 * 由 scripts/buildHeroWires.mjs 离线提取折痕边：
 *
 * 卡西尼号的终章（2017-09-15）：贴着土星云顶的视角，地平线弯成一道弧，卡西尼斜着朝右下方扎进大气，
 *   迎风面被压缩加热的气体包成一团亮光，身后拖出一条越来越宽、渐渐冷却的等离子尾迹；云带向镜头涌来。
 *   线框：NASA Eyes 的卡西尼号模型（去掉 2004 年已经分离的惠更斯探测器）。
 *
 * 阿波罗 13 号返航（1970-04）：飞船刚从月球背面绕出来，进入返回地球的轨道。镜头在飞船后方——
 *   近处是服务舱尾部，蒙皮缺了一整块（4 号扇区面板被氧气罐爆炸炸飞，洞口描成琥珀色），前方是指令舱和
 *   对接在舱头的登月舱「水瓶座」，远处是小小的地球；左下角是刚刚绕过的月球。画面不按真实比例。
 *   线框：指令 / 服务舱取自 NASA 3D Resources「Apollo Soyuz」模型里的阿波罗部分（切掉联盟号与对接舱，
 *   挖掉服务舱一块侧板）；登月舱取自 NASA 3D Resources「Apollo Lunar Module」。
 */
import { SolidRenderer, smoothNormals, type GLScene, type SolidMesh } from "./heroGL";
export type V3 = [number, number, number];
export interface Wire { scale: number; points: number[]; lines: number[]; damage?: number[]; sil?: number[] }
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
function beginFrame(canvas: HTMLCanvasElement, cxRatio = 0.64, cyRatio = 0.38): Frame | null {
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
  return { ctx, w, h, we, cx: we * cxRatio, cy: h * cyRatio, focal: Math.min(we * 0.75, h * 1.7) };
}

interface Placement { basis: Basis; pivot: V3; size: number; depth: number }
const scratch = new WeakMap<Wire, Float32Array>();
/** 把整份线框投影到屏幕（结果缓存在每份线框自己的缓冲里），返回 [sx, sy, 深度]×N。 */
function projectWire(f: Frame, wire: Wire, p: Placement): Float32Array {
  const count = wire.points.length / 3;
  let screen = scratch.get(wire);
  if (!screen) { screen = new Float32Array(count * 3); scratch.set(wire, screen); }
  const { x: X, y: Y, z: Z } = p.basis, inv = 1 / wire.scale;
  for (let i = 0; i < count; i++) {
    const mx = (wire.points[i * 3] * inv - p.pivot[0]) * p.size, my = (wire.points[i * 3 + 1] * inv - p.pivot[1]) * p.size, mz = (wire.points[i * 3 + 2] * inv - p.pivot[2]) * p.size;
    const cz = mx * X[2] + my * Y[2] + mz * Z[2], k = f.focal / (cz + p.depth);
    screen[i * 3] = f.cx + (mx * X[0] + my * Y[0] + mz * Z[0]) * k;
    screen[i * 3 + 1] = f.cy - (mx * X[1] + my * Y[1] + mz * Z[1]) * k;
    screen[i * 3 + 2] = cz;
  }
  return screen;
}
type Layer = [lo: number, hi: number, stroke: string, width: number, glow: number];
/** 线框按深度分三层描边：远处细而暗，近处亮并带辉光。 */
function strokeLines(ctx: CanvasRenderingContext2D, screen: Float32Array, lines: number[], layers: Layer[], glowColor: string) {
  for (const [lo, hi, stroke, width, glow] of layers) {
    ctx.strokeStyle = stroke; ctx.lineWidth = width; ctx.shadowColor = glowColor; ctx.shadowBlur = glow;
    ctx.beginPath();
    for (let k = 0; k + 1 < lines.length; k += 2) {
      const i = lines[k] * 3, j = lines[k + 1] * 3, z = (screen[i + 2] + screen[j + 2]) / 2;
      if (z < lo || z >= hi) continue;
      ctx.moveTo(screen[i], screen[i + 1]); ctx.lineTo(screen[j], screen[j + 1]);
    }
    ctx.stroke();
  }
  ctx.shadowBlur = 0;
}

/** 光滑曲面的轮廓：两侧面一面朝向镜头、一面背向，这条边就在轮廓上（随姿态实时变化）。 */
function strokeSilhouette(ctx: CanvasRenderingContext2D, wire: Wire, screen: Float32Array, p: Placement, stroke: string, width: number, glow: number, glowColor: string) {
  const sil = wire.sil;
  if (!sil?.length) return;
  const { x: X, y: Y, z: Z } = p.basis, inv = 1 / wire.scale;
  const facing = (o: number, px: number, py: number, pz: number) => {
    const nx = sil[o] / 127, ny = sil[o + 1] / 127, nz = sil[o + 2] / 127;
    const cx = nx * X[0] + ny * Y[0] + nz * Z[0], cy = nx * X[1] + ny * Y[1] + nz * Z[1], cz = nx * X[2] + ny * Y[2] + nz * Z[2];
    return cx * px + cy * py + cz * pz;
  };
  ctx.strokeStyle = stroke; ctx.lineWidth = width; ctx.shadowColor = glowColor; ctx.shadowBlur = glow;
  ctx.beginPath();
  for (let k = 0; k + 7 < sil.length; k += 8) {
    const a = sil[k], b = sil[k + 1];
    // 视线：从镜头（相机坐标原点之后 depth 处）指向这条边的中点
    const mx = ((wire.points[a * 3] + wire.points[b * 3]) * 0.5 * inv - p.pivot[0]) * p.size;
    const my = ((wire.points[a * 3 + 1] + wire.points[b * 3 + 1]) * 0.5 * inv - p.pivot[1]) * p.size;
    const mz = ((wire.points[a * 3 + 2] + wire.points[b * 3 + 2]) * 0.5 * inv - p.pivot[2]) * p.size;
    const vx = mx * X[0] + my * Y[0] + mz * Z[0], vy = mx * X[1] + my * Y[1] + mz * Z[1], vz = mx * X[2] + my * Y[2] + mz * Z[2] + p.depth;
    if (facing(k + 2, vx, vy, vz) * facing(k + 5, vx, vy, vz) >= 0) continue;
    ctx.moveTo(screen[a * 3], screen[a * 3 + 1]); ctx.lineTo(screen[b * 3], screen[b * 3 + 1]);
  }
  ctx.stroke();
  ctx.shadowBlur = 0;
}

// ═══════════════════════ 卡西尼号的终章 ═══════════════════════
// 运动方向（相机坐标）：朝右下方、略向屏幕里，斜着插向地平线。
export const CASSINI_V: V3 = norm([0.8, -0.5, 0.33]);
// 归一化模型里本体中心的位置（包围盒被 11 m 磁强计桁架拉偏）：以它为枢轴，本体落在构图中心。
const CASSINI_PIVOT: V3 = [0, 0.136, 0.251];
const STREAKS = 150, EMBERS = 260, BANDS = 26;

/**
 * 最后一次俯冲的真实姿态（NASA/JPL 公布）：离子与中性质谱仪 INMS 正对来流采样大气，高增益天线指向地球实时回传，
 * 推力器不断点火维持这一姿态，直到大气力矩压垮推力器、天线失锁。
 * 卡西尼本体坐标（NAIF 帧文件 cas_v43.tf）：HGA 视线 −Z、磁强计桁架 +Y、INMS 与原惠更斯探测器一侧 −X。
 * 换到 Eyes 的 glTF 模型：HGA = 模型 +Y，桁架 = 模型 −Z，INMS（惠更斯曾在的一侧，模型里惠更斯位于 +X）= 模型 +X。
 * 所以：模型 +X → 前进方向，模型 +Y → 上方天空（地球方向），桁架横在侧面。带一点推力器顶不住的抖动。
 */
export function cassiniBasis(time: number): Basis {
  const shake = Math.sin(time * 9.3) * 0.016 + Math.sin(time * 2.1) * 0.02, nod = Math.sin(time * 6.1) * 0.014 + Math.sin(time * 1.3) * 0.02;
  const x = norm([CASSINI_V[0] + nod, CASSINI_V[1] + shake, CASSINI_V[2]]), u: V3 = [-0.25, 1, 0.3], k = dot(u, x);
  const y = norm([u[0] - k * x[0], u[1] - k * x[1], u[2] - k * x[2]]);
  return { x, y, z: cross(x, y) };
}

export interface CassiniState { streaks: Float32Array; embers: Float32Array; bands: Float32Array }
export function makeCassiniState(): CassiniState {
  const streaks = new Float32Array(STREAKS * 4);
  for (let i = 0; i < STREAKS; i++) { streaks[i * 4] = Math.random(); streaks[i * 4 + 1] = Math.random(); streaks[i * 4 + 2] = 0.4 + Math.random() * 0.6; streaks[i * 4 + 3] = Math.random(); }
  const embers = new Float32Array(EMBERS * 6);
  for (let i = 0; i < EMBERS; i++) embers[i * 6 + 5] = -Math.random() * 1.6; // 年龄 < 0：尚未发射，错开出生时间
  const bands = new Float32Array(BANDS * 2);
  for (let i = 0; i < BANDS; i++) { bands[i * 2] = i / BANDS; bands[i * 2 + 1] = Math.random(); }
  return { streaks, embers, bands };
}

export function drawCassini(canvas: HTMLCanvasElement, wire: Wire | null, state: CassiniState, time: number, dt: number) {
  const f = beginFrame(canvas, 0.58, 0.47);
  if (!f) return;
  const { ctx, w, h, we, cx, cy, focal } = f;
  const { streaks, embers, bands } = state;

  // ── 地平线：一道大圆弧，略向右倾（镜头随卡西尼一起侧倾）──
  const hy = h * 0.6, bank = -0.07, R = we * 3.2;
  const hcX = we * 0.55 + Math.sin(bank) * R, hcY = hy + Math.cos(bank) * R;
  const horizonY = (x: number) => hcY - Math.sqrt(Math.max(0, R * R - (x - hcX) ** 2));

  // 天空：上方近黑，越靠近地平线越暖——土星高层大气的散射光
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, "rgba(8,5,4,0)"); sky.addColorStop(0.33, "rgba(60,32,14,0.18)"); sky.addColorStop(0.6, "rgba(214,140,70,0.42)"); sky.addColorStop(1, "rgba(160,96,44,0.3)");
  ctx.fillStyle = sky; ctx.fillRect(0, 0, w, h);
  // 远处的光环：天上一线极细的弧
  ctx.lineCap = "round";
  for (const [off, a] of [[0, 0.16], [3, 0.1], [5, 0.2], [11, 0.07], [14, 0.12]] as const) {
    ctx.strokeStyle = `rgba(236,214,176,${a})`; ctx.lineWidth = 0.7;
    ctx.beginPath(); ctx.moveTo(-10, h * 0.12 + off); ctx.quadraticCurveTo(w * 0.5, h * 0.05 + off, w + 10, h * 0.16 + off); ctx.stroke();
  }

  // 云顶：地平线以下整片暖色云层
  ctx.save();
  ctx.beginPath(); ctx.arc(hcX, hcY, R, 0, Math.PI * 2); ctx.clip();
  const deck = ctx.createLinearGradient(0, hy - 10, 0, h);
  deck.addColorStop(0, "rgba(232,170,96,0.55)"); deck.addColorStop(0.12, "rgba(150,92,44,0.42)"); deck.addColorStop(1, "rgba(40,22,10,0.85)");
  ctx.fillStyle = deck; ctx.fillRect(0, hy - 40, w, h);
  // 云带：透视排列的弧线，向镜头涌来（离地平线越近越密、越暗）
  for (let i = 0; i < BANDS; i++) {
    let d = bands[i * 2] - dt * 0.09;
    if (d <= 0) d += 1;
    bands[i * 2] = d;
    const depth = 0.04 + d * 0.96, y = hy + (h - hy) * 0.06 / depth;
    if (y > h + 4) continue;
    const near = 1 - d, wobble = bands[i * 2 + 1];
    ctx.strokeStyle = `rgba(255,${(196 - wobble * 40).toFixed(0)},${(130 - wobble * 50).toFixed(0)},${(0.05 + near * 0.32).toFixed(3)})`;
    ctx.lineWidth = 0.5 + near * 2.2;
    ctx.beginPath(); ctx.arc(hcX, hcY + (y - hy), R, Math.PI * 1.35, Math.PI * 1.65); ctx.stroke();
  }
  ctx.restore();
  // 临边：地平线上一层薄薄的亮边 + 向上散开的辉光
  const limb = ctx.createLinearGradient(0, hy - h * 0.12, 0, hy + 6);
  limb.addColorStop(0, "rgba(255,190,110,0)"); limb.addColorStop(0.8, "rgba(255,206,140,0.20)"); limb.addColorStop(1, "rgba(255,226,180,0.45)");
  ctx.fillStyle = limb; ctx.fillRect(0, hy - h * 0.12, w, h * 0.12 + 6);
  ctx.strokeStyle = "rgba(255,232,196,0.85)"; ctx.lineWidth = 1.2; ctx.shadowColor = "rgba(255,190,110,0.9)"; ctx.shadowBlur = 8;
  ctx.beginPath(); ctx.arc(hcX, hcY, R, Math.PI * 1.35, Math.PI * 1.65); ctx.stroke();
  ctx.shadowBlur = 0;
  void horizonY;

  // ── 高层大气的气流：顺着卡西尼的运动方向反向掠过画面 ──
  const sx = CASSINI_V[0], sy = -CASSINI_V[1], sl = Math.hypot(sx, sy), ux = sx / sl, uy = sy / sl; // 屏幕上的前进方向（y 向下）
  for (let i = 0; i < STREAKS; i++) {
    const o = i * 4, speed = 0.35 + streaks[o + 2] * 0.9;
    streaks[o] -= ux * speed * dt * 0.6; streaks[o + 1] -= uy * speed * dt * 0.6 * (we / h);
    if (streaks[o] < -0.1 || streaks[o + 1] < -0.1) { streaks[o] = 0.2 + Math.random() * 1.0; streaks[o + 1] = 0.25 + Math.random() * 0.9; }
    const x = streaks[o] * we, y = streaks[o + 1] * h, len = 18 + streaks[o + 2] * 70;
    const a = (0.05 + streaks[o + 2] * 0.22) * Math.min(1, Math.max(0, (y - h * 0.05) / (h * 0.3)));
    ctx.strokeStyle = streaks[o + 3] > 0.85 ? `rgba(255,236,206,${(a * 1.3).toFixed(3)})` : `rgba(255,170,100,${a.toFixed(3)})`;
    ctx.lineWidth = 0.5 + streaks[o + 2] * 0.9;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + ux * len, y + uy * len); ctx.stroke();
  }

  // ── 等离子尾迹：沿来路叠一串越来越大、越来越淡的光团（叠加混合），拖成一条柔和的火流 ──
  const tailLen = Math.hypot(we, h) * 0.7, px = -uy, py = ux;
  const flick = 0.85 + Math.sin(time * 13) * 0.06 + Math.sin(time * 5.3) * 0.09;
  ctx.globalCompositeOperation = "lighter";
  for (let k = 0; k < 18; k++) {
    const t = k / 17, d = tailLen * t ** 1.3, wob = Math.sin(time * 3 + k * 0.9) * focal * 0.008 * t;
    const bx = cx - ux * d + px * wob, by = cy - uy * d + py * wob, r = focal * (0.035 + 0.16 * t);
    const a = 0.34 * (1 - t) ** 1.5 * flick;
    const g = ctx.createRadialGradient(bx, by, 0, bx, by, r);
    g.addColorStop(0, `rgba(255,${(200 - t * 90).toFixed(0)},${(130 - t * 90).toFixed(0)},${a.toFixed(3)})`); g.addColorStop(1, "rgba(200,60,20,0)");
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(bx, by, r, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalCompositeOperation = "source-over";

  // 尾迹里的火花：从本体出生，向后飘散、冷却变红
  for (let i = 0; i < EMBERS; i++) {
    const o = i * 6;
    embers[o + 5] += dt;
    if (embers[o + 5] >= 1.6 || (embers[o + 5] >= 0 && embers[o + 5] - dt < 0)) {
      embers[o + 5] = embers[o + 5] >= 1.6 ? 0 : embers[o + 5];
      const sp = focal * (0.25 + Math.random() * 0.55), side = (Math.random() - 0.5) * 0.5;
      embers[o] = cx + (Math.random() - 0.5) * focal * 0.06; embers[o + 1] = cy + (Math.random() - 0.5) * focal * 0.06;
      embers[o + 2] = (-ux + px * side) * sp; embers[o + 3] = (-uy + py * side) * sp; embers[o + 4] = 0.4 + Math.random() * 0.6;
    }
    if (embers[o + 5] < 0) continue;
    embers[o] += embers[o + 2] * dt; embers[o + 1] += embers[o + 3] * dt;
    const life = embers[o + 5] / 1.6, hot = 1 - life;
    ctx.strokeStyle = `rgba(255,${(150 + hot * 100).toFixed(0)},${(70 + hot * 120).toFixed(0)},${(hot * 0.75 * embers[o + 4]).toFixed(3)})`;
    ctx.lineWidth = 0.6 + hot * 1.4;
    ctx.beginPath(); ctx.moveTo(embers[o], embers[o + 1]); ctx.lineTo(embers[o] - embers[o + 2] * 0.03, embers[o + 1] - embers[o + 3] * 0.03); ctx.stroke();
  }

  // ── 迎风面的激波辉光：卡西尼前下方被压缩加热的一团亮光 ──
  const pulse = 0.8 + Math.sin(time * 11) * 0.08 + Math.sin(time * 3.7) * 0.12;
  ctx.globalCompositeOperation = "lighter";
  const gx = cx + ux * focal * 0.04, gy = cy + uy * focal * 0.04, gr = focal * 0.26;
  const shock = ctx.createRadialGradient(gx, gy, 0, gx, gy, gr);
  shock.addColorStop(0, `rgba(255,248,230,${(0.55 * pulse).toFixed(3)})`); shock.addColorStop(0.25, `rgba(255,190,110,${(0.30 * pulse).toFixed(3)})`); shock.addColorStop(1, "rgba(255,110,50,0)");
  ctx.fillStyle = shock; ctx.beginPath(); ctx.arc(gx, gy, gr, 0, Math.PI * 2); ctx.fill();
  ctx.globalCompositeOperation = "source-over";
  // 激波面：一道顺着前进方向弯过去的亮弧
  ctx.strokeStyle = `rgba(255,236,210,${(0.5 * pulse).toFixed(3)})`; ctx.lineWidth = 1.4; ctx.shadowColor = "rgba(255,170,90,0.9)"; ctx.shadowBlur = 10;
  const ang = Math.atan2(uy, ux);
  ctx.beginPath(); ctx.arc(cx - ux * focal * 0.03, cy - uy * focal * 0.03, focal * 0.1, ang - 1.1, ang + 1.1); ctx.stroke();
  ctx.shadowBlur = 0;
  if (!wire) return;

  const screen = projectWire(f, wire, { basis: cassiniBasis(time), pivot: CASSINI_PIVOT, size: 1.85, depth: 2.9 });
  strokeLines(ctx, screen, wire.lines, [
    [0.3, 99, "rgba(190,130,80,0.42)", 0.7, 0],
    [-0.25, 0.3, "rgba(246,200,140,0.74)", 0.9, 0],
    [-99, -0.25, "rgba(255,244,226,0.96)", 1.1, 6],
  ], "rgba(255,170,90,0.65)");
}

// ═══════════════════════ 阿波罗 13 号返航 ═══════════════════════
// 组合体坐标沿用「阿波罗-联盟号」模型的单位（1 单位 ≈ 0.75 m）：+X 从服务舱发动机指向舱头，再接登月舱。
const AXIS_C: V3 = [0, 0.25, -0.03];   // 服务舱的对称轴（y, z）
const CM_BASE_X = -3.95;               // 指令舱防热底的位置（原模型里指令舱从这里开始）
const CM_PER_CM = 0.01313;             // 扫描（厘米）→ 组合体单位：按指令舱底径 3.9 m 对齐服务舱
const CM_SCAN_BASE_Z = -43.6;          // 扫描模型里防热底的 z（厘米）
const CM_SCAN_TOP_Z = -317.7;          // 扫描模型里舱顶对接通道的 z（厘米）
const LM_TOP_Y = 5.12;                 // 登月舱模型的对接口（模型 +Y 最高处）
const LM_SCALE = 1.87;                 // 登月舱模型 → 组合体单位（登月舱高约 7 m）
// 「阿波罗-联盟号」模型的服务舱偏矮胖（长径比约 1.2，真实服务舱长 7.5 m、直径 3.9 m，约 1.9），显得发动机喷管特别大。
// 拼装时把服务舱筒身沿轴向拉长到真实比例，喷管不拉伸、只随筒身底部平移。
const SM_TOP_X = -3.7, SM_BASE_X = -9.6;
export const SM_STRETCH = 1.3;
export function stretchServiceModuleX(x: number): number {
  if (x >= SM_BASE_X) return SM_TOP_X + (x - SM_TOP_X) * SM_STRETCH;
  return SM_TOP_X + (SM_BASE_X - SM_TOP_X) * SM_STRETCH + (x - SM_BASE_X);
}
const STACK_PIVOT: V3 = [-3.0, AXIS_C[1], AXIS_C[2]];

/**
 * 把三份官方模型拼成「对接组合体」：服务舱（阿波罗-联盟号模型的服务舱部分，已挖掉破损侧板）、指令舱（史密森尼对
 * 阿波罗 11 号「哥伦比亚」号的扫描，取等高截面线）、登月舱（NASA 3D Resources）。纯函数，便于测试。
 */
export function composeApolloStack(sm: Wire, cm: Wire, lm: Wire): Wire {
  const points: number[] = [], lines: number[] = [], sil: number[] = [];
  // map 同时给出点与法线的变换（法线只做旋转）；轮廓边的端点索引随顶点偏移，法线换到组合体坐标
  const add = (wire: Wire, map: (x: number, y: number, z: number) => V3, rot: (x: number, y: number, z: number) => V3) => {
    const base = points.length / 3;
    for (let i = 0; i < wire.points.length; i += 3) points.push(...map(wire.points[i] / wire.scale, wire.points[i + 1] / wire.scale, wire.points[i + 2] / wire.scale));
    for (const v of wire.lines) lines.push(v + base);
    const s = wire.sil ?? [];
    for (let k = 0; k + 7 < s.length; k += 8) sil.push(s[k] + base, s[k + 1] + base, ...rot(s[k + 2], s[k + 3], s[k + 4]), ...rot(s[k + 5], s[k + 6], s[k + 7]));
  };
  add(sm, mapSm, (x, y, z) => [x, y, z]);
  add(cm, mapCm, (x, y, z) => [-z, x, y]);
  add(lm, mapLm, (x, y, z) => [-y, z, x]);
  return { scale: 1, points, lines, damage: sm.damage ?? [], sil };
}

export interface MeshData { scale: number; points: number[]; tris: number[]; lines?: number[]; damage?: number[] }
export interface ApolloModel { wire: Wire; gl: GLScene }
type Mapper = (x: number, y: number, z: number) => V3;
const mapSm: Mapper = (x, y, z) => [stretchServiceModuleX(x), y, z]; // 旧的线框服务舱（仅用于无 WebGL2 的后备）
const mapCm: Mapper = (x, y, z) => [CM_BASE_X + CM_PER_CM * (CM_SCAN_BASE_Z - z), AXIS_C[1] + CM_PER_CM * x, AXIS_C[2] + CM_PER_CM * y];
/**
 * 登月舱的着陆腿：模型里是展开状态（落月前才展开）。阿波罗 13 号返航时登月舱的腿还收着，
 * 紧贴下降级侧面、脚垫朝上。这里把每条腿绕它与下降级相连的铰链点整体翻折上去，铰链附近按距离渐变，所以不会撕裂。
 * 模型坐标：+Y 是对接口方向（上），四条腿沿 ±X、±Z 伸出。
 */
const LEG_HINGE_R = 2.15, LEG_HINGE_Y = 2.03, LEG_FOLD = (147 * Math.PI) / 180;
const smooth01 = (t: number) => { const c = Math.max(0, Math.min(1, t)); return c * c * (3 - 2 * c); };
export function foldLanderLeg(x: number, y: number, z: number, fold = 1): V3 {
  const alongX = Math.abs(x) >= Math.abs(z);
  const rho = alongX ? Math.abs(x) : Math.abs(z), sign = alongX ? Math.sign(x) || 1 : Math.sign(z) || 1;
  const w = smooth01((rho - LEG_HINGE_R) / 0.04) * fold;
  if (w <= 0) return [x, y, z];
  const th = LEG_FOLD * w, c = Math.cos(th), s = Math.sin(th);
  const dr = rho - LEG_HINGE_R, dy = y - LEG_HINGE_Y;
  const r2 = LEG_HINGE_R + dr * c - dy * s, y2 = LEG_HINGE_Y + dr * s + dy * c;
  return alongX ? [sign * r2, y2, z] : [x, y2, sign * r2];
}
const mapLm: Mapper = (x0, y0, z0) => {
  const [x, y, z] = foldLanderLeg(x0, y0, z0);
  const dockX = CM_BASE_X + CM_PER_CM * (CM_SCAN_BASE_Z - CM_SCAN_TOP_Z);
  return [dockX + LM_SCALE * (LM_TOP_Y - y), AXIS_C[1] + LM_SCALE * z, AXIS_C[2] + LM_SCALE * x];
};
/**
 * 服务舱：Blender 里重做的阿波罗 13 号受损态（米制；轴心 (0,0)，后封板 z≈0、舱头 z≈4.69、喷口 z≈−2.8；+Z 对着指令舱）。
 * 按米 → 组合体单位换算（直径 3.89 m = 5.8 单位），舱头对齐旧服务舱的顶端。绕长轴的角度 CSM_ROLL 决定哪一面（破口在局部 +X）朝向镜头。
 */
export const CSM_K = 5.8 / 3.89, CSM_TOP_Z = 4.687, CSM_ROLL = (290 * Math.PI) / 180;
export const csmMapper = (roll = CSM_ROLL): Mapper => (x, y, z) => {
  const c = Math.cos(roll), s = Math.sin(roll);
  return [SM_TOP_X + CSM_K * (z - CSM_TOP_Z), AXIS_C[1] + CSM_K * (x * c - y * s), AXIS_C[2] + CSM_K * (x * s + y * c)];
};

/**
 * 实心渲染用的模型：服务舱、指令舱扫描、登月舱的三角网按各自的映射拼进组合体坐标，棱线取自各自的线（服务舱、
 * 登月舱的折痕边，指令舱的截面线）。sm 是旧的线框服务舱，只在没有 WebGL2 时的线框后备里用。
 */
export function composeApolloModel(p: { sm: Wire; cm: Wire; lm: Wire; cmMesh: MeshData; lmMesh: MeshData; csm: MeshData }): ApolloModel {
  const mesh = (m: MeshData, map: Mapper, smooth: boolean): SolidMesh => {
    const positions = new Float32Array(m.points.length);
    for (let i = 0; i < m.points.length; i += 3) positions.set(map(m.points[i] / m.scale, m.points[i + 1] / m.scale, m.points[i + 2] / m.scale), i);
    const indices = Uint32Array.from(m.tris);
    return { positions, indices, normals: smooth ? smoothNormals(positions, indices) : null };
  };
  const segs = (pts: number[], scale: number, ids: number[], map: Mapper): Float32Array => {
    const out = new Float32Array(ids.length * 3);
    for (let k = 0; k < ids.length; k++) out.set(map(pts[ids[k] * 3] / scale, pts[ids[k] * 3 + 1] / scale, pts[ids[k] * 3 + 2] / scale), k * 3);
    return out;
  };
  const mCsm = csmMapper();
  return {
    wire: composeApolloStack(p.sm, p.cm, p.lm),
    gl: {
      meshes: [mesh(p.csm, mCsm, false), mesh(p.cmMesh, mapCm, true), mesh(p.lmMesh, mapLm, false)],
      lines: [
        { positions: segs(p.csm.points, p.csm.scale, p.csm.lines ?? [], mCsm), color: [0.74, 0.89, 1, 0.6] },
        { positions: segs(p.cm.points, p.cm.scale, p.cm.lines, mapCm), color: [0.62, 0.82, 1, 0.3] },
        { positions: segs(p.lm.points, p.lm.scale, p.lm.lines, mapLm), color: [0.74, 0.89, 1, 0.5] },
      ],
      damage: segs(p.csm.points, p.csm.scale, p.csm.damage ?? [], mCsm),
    },
  };
}

/**
 * 组合体姿态：几乎正侧面（视线与长轴接近垂直，只偏约 9°），镜头在较远处（长焦、透视轻），舱头（登月舱一端）朝左边的地球。
 * 绕长轴预先转 150°，让被炸掉的那块侧板（服务舱模型的 250°–310° 扇区）正对镜头；再叠一点缓慢摆动。
 */
export const APOLLO_AXIS: V3 = norm([-0.6, 0.1, 0.8]);
const APOLLO_ROLL = (150 * Math.PI) / 180;
export function apolloBasis(time: number): Basis {
  const x = APOLLO_AXIS, up: V3 = [0, 1, 0], k = dot(up, x);
  const y0 = norm([up[0] - k * x[0], up[1] - k * x[1], up[2] - k * x[2]]), z0 = cross(x, y0);
  const roll = APOLLO_ROLL + Math.sin(time * 0.11) * 0.12, c = Math.cos(roll), s = Math.sin(roll);
  const y: V3 = [y0[0] * c + z0[0] * s, y0[1] * c + z0[1] * s, y0[2] * c + z0[2] * s];
  return { x, y, z: cross(x, y) };
}

export interface ApolloState { stars: Float32Array }
const STARS = 190;
export function makeApolloState(): ApolloState {
  const stars = new Float32Array(STARS * 4);
  for (let i = 0; i < STARS; i++) { stars[i * 4] = Math.random(); stars[i * 4 + 1] = Math.random(); stars[i * 4 + 2] = 0.25 + Math.random() * 0.75; stars[i * 4 + 3] = Math.random() * 6.28; }
  return { stars };
}

/** 真实海陆分界线（Natural Earth，scripts/buildEarthCoast.mjs 烘出）：载入时展开成弧度与经纬的正余弦，逐帧只做正交投影。 */
export interface EarthCoast { scale: number; lines: number[][] }
interface CoastGpu { lon: Float32Array; sinLat: Float32Array; cosLat: Float32Array; starts: number[] }
let coastGpu: CoastGpu | null = null;
export function setEarthCoast(c: EarthCoast | null) {
  if (!c) { coastGpu = null; return; }
  const n = c.lines.reduce((t, l) => t + l.length / 2, 0);
  const lon = new Float32Array(n), sinLat = new Float32Array(n), cosLat = new Float32Array(n), starts: number[] = [];
  let k = 0;
  for (const l of c.lines) {
    starts.push(k);
    for (let i = 0; i < l.length; i += 2, k++) { const la = (l[i + 1] / c.scale) * Math.PI / 180; lon[k] = (l[i] / c.scale) * Math.PI / 180; sinLat[k] = Math.sin(la); cosLat[k] = Math.cos(la); }
  }
  starts.push(k);
  coastGpu = { lon, sinLat, cosLat, starts };
}

/** 把海岸线正交投影到画面上的地球圆盘，按各段朝向太阳的程度分三档描边：亮面清晰，暗面只留淡淡的轮廓。 */
function strokeCoast(ctx: CanvasRenderingContext2D, g: CoastGpu, ex: number, ey: number, er: number, lon0: number, lat0: number, lx: number, ly: number) {
  const sl0 = Math.sin(lat0), cl0 = Math.cos(lat0), ll = Math.hypot(lx, ly, 0.35), L0 = lx / ll, L1 = -ly / ll, L2 = 0.35 / ll;
  const paths = [new Path2D(), new Path2D(), new Path2D()];
  for (let li = 0; li + 1 < g.starts.length; li++) {
    let have = false, px = 0, py = 0;
    for (let k = g.starts[li]; k < g.starts[li + 1]; k++) {
      const dl = g.lon[k] - lon0, cd = Math.cos(dl), cosc = sl0 * g.sinLat[k] + cl0 * g.cosLat[k] * cd;
      if (cosc <= 0.015) { have = false; continue; }
      const x = g.cosLat[k] * Math.sin(dl), y = cl0 * g.sinLat[k] - sl0 * g.cosLat[k] * cd;
      const sx = ex + x * er, sy = ey - y * er;
      if (have) {
        const lit = x * L0 + y * L1 + cosc * L2, b = paths[lit > 0.3 ? 2 : lit > -0.05 ? 1 : 0];
        b.moveTo(px, py); b.lineTo(sx, sy);
      }
      px = sx; py = sy; have = true;
    }
  }
  const styles: [string, number][] = [["rgba(82,132,196,0.34)", 0.8], ["rgba(140,192,244,0.55)", 0.9], ["rgba(206,234,255,0.92)", 1.1]];
  paths.forEach((path, i) => { ctx.strokeStyle = styles[i][0]; ctx.lineWidth = styles[i][1]; ctx.stroke(path); });
}

/** 构图参考电影《阿波罗 13 号》第 6 天的镜头：左边是被阳光照亮一弯的地球、光线斜斜地扫过，右边是飞船从后方驶向地球。 */
let solid: SolidRenderer | null = null;
/** 离开太阳系工作区时释放 SolidRenderer 的 WebGL2 上下文（见 SolarSystemWorkspace 的卸载清理）。 */
export function disposeSolidRenderer(): void {
  solid?.dispose();
  solid = null;
}
/** 在不加强透视的前提下把飞船放大：只放大焦距，镜头距离与模型尺寸不变。 */
const APOLLO_ZOOM = 1.0;
export function drawApollo(canvas: HTMLCanvasElement, model: ApolloModel | null, state: ApolloState, time: number, dt: number) {
  const stack = model?.wire ?? null;
  const f = beginFrame(canvas, 0.68, 0.5);
  if (!f) return;
  const { ctx, w, h, we } = f;

  // ── 星空 ──
  const { stars } = state;
  for (let i = 0; i < STARS; i++) {
    const o = i * 4;
    stars[o] += 0.002 * stars[o + 2] * dt; if (stars[o] > 1) stars[o] -= 1;
    const a = 0.1 + stars[o + 2] * 0.42 * (0.75 + 0.25 * Math.sin(time * 1.1 + stars[o + 3]));
    ctx.fillStyle = i % 13 === 0 ? `rgba(255,236,190,${a.toFixed(3)})` : `rgba(205,222,255,${a.toFixed(3)})`;
    const size = 0.6 + stars[o + 2] * 1.0;
    ctx.fillRect(stars[o] * w, stars[o + 1] * h, size, size);
  }

  // ── 地球：左侧大半个球，只有右上一弯被照亮，带大气辉光 ──
  const ex = we * 0.1, ey = h * 0.66, er = h * 0.4;
  const sunAng = -0.75, lx = Math.cos(sunAng), ly = Math.sin(sunAng); // 光从右上方来
  // 径向渐变在内圆以内沿用第一个色标，所以都从圆心起算，只在需要的半径段给亮度
  const atmo = ctx.createRadialGradient(ex, ey, 0, ex, ey, er * 1.16);
  atmo.addColorStop(0, "rgba(90,160,255,0)"); atmo.addColorStop(0.86, "rgba(90,160,255,0)"); atmo.addColorStop(0.9, "rgba(120,190,255,0.22)"); atmo.addColorStop(1, "rgba(90,160,255,0)");
  ctx.fillStyle = atmo; ctx.beginPath(); ctx.arc(ex, ey, er * 1.16, 0, Math.PI * 2); ctx.fill();
  ctx.save(); ctx.beginPath(); ctx.arc(ex, ey, er, 0, Math.PI * 2); ctx.clip();
  ctx.fillStyle = "rgba(6,12,24,0.92)"; ctx.fillRect(ex - er, ey - er, er * 2, er * 2);
  const day = ctx.createRadialGradient(ex + lx * er * 0.9, ey + ly * er * 0.9, 0, ex + lx * er * 0.55, ey + ly * er * 0.55, er * 1.15);
  day.addColorStop(0, "rgba(214,232,255,0.95)"); day.addColorStop(0.35, "rgba(120,170,230,0.7)"); day.addColorStop(0.62, "rgba(40,80,150,0.25)"); day.addColorStop(1, "rgba(10,20,40,0)");
  ctx.fillStyle = day; ctx.fillRect(ex - er, ey - er, er * 2, er * 2);
  // 夜面：一个偏离太阳方向的柔边暗圆盖住大半个球，只留右上一弯亮面
  const nx = ex - lx * er * 0.42, ny = ey - ly * er * 0.42, nr = er * 1.08;
  const night = ctx.createRadialGradient(nx, ny, 0, nx, ny, nr);
  night.addColorStop(0, "rgba(3,6,14,0.97)"); night.addColorStop(0.82, "rgba(3,6,14,0.94)"); night.addColorStop(0.93, "rgba(3,6,14,0.55)"); night.addColorStop(1, "rgba(3,6,14,0)");
  ctx.fillStyle = night; ctx.beginPath(); ctx.arc(nx, ny, nr, 0, Math.PI * 2); ctx.fill();
  // 真实海陆分界线：画在夜面暗盖之后，所以暗面也能隐约看出大陆轮廓；缓慢自转，视点在非洲上空偏北
  if (coastGpu) strokeCoast(ctx, coastGpu, ex, ey, er, (18 + time * 0.9) * Math.PI / 180, (24 * Math.PI) / 180, lx, ly);
  ctx.restore();
  ctx.strokeStyle = "rgba(200,228,255,0.85)"; ctx.lineWidth = 1.4; ctx.shadowColor = "rgba(120,190,255,0.9)"; ctx.shadowBlur = 10;
  ctx.beginPath(); ctx.arc(ex, ey, er, sunAng - 1.05, sunAng + 1.05); ctx.stroke();
  ctx.shadowBlur = 0;

  // ── 斜扫过画面的光束（电影里的太阳光线），叠加混合 ──
  ctx.globalCompositeOperation = "lighter";
  ctx.filter = "blur(10px)";
  for (let i = 0; i < 6; i++) {
    const t = i / 5, off = (t - 0.5) * h * 0.9 + Math.sin(time * 0.15 + i) * 6;
    const x0 = ex + er * 0.6 + off * 0.3, y0 = ey - er * 0.9 + off;
    const g = ctx.createLinearGradient(x0, y0, x0 - we * 0.5, y0 + h * 0.7);
    const a = 0.035 + (i % 2) * 0.025;
    g.addColorStop(0, `rgba(170,210,190,${a.toFixed(3)})`); g.addColorStop(1, "rgba(170,210,190,0)");
    ctx.strokeStyle = g; ctx.lineWidth = 10 + (i % 3) * 14;
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x0 - we * 0.5, y0 + h * 0.7); ctx.stroke();
  }
  ctx.filter = "none";
  ctx.globalCompositeOperation = "source-over";
  ctx.font = "500 8.5px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"; ctx.textAlign = "left";
  ctx.fillStyle = "rgba(150,196,244,0.75)"; ctx.fillText("EARTH", ex + er * 0.55, ey - er * 0.92);
  if (!stack || !model) return;

  // ── 对接组合体：实心网格 + 亮色棱线（隐藏线消除）；破损侧板的洞口描成琥珀色 ──
  const place: Placement = { basis: apolloBasis(time), pivot: STACK_PIVOT, size: 0.23, depth: 7.5 };
  const flick = 0.8 + Math.sin(time * 2.3) * 0.12;
  solid ??= new SolidRenderer();
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  if (solid.ok && solid.render(model.gl, { ...place, cx: f.cx, cy: f.cy, focal: f.focal * APOLLO_ZOOM, w: f.w, h: f.h }, dpr, flick)) {
    ctx.drawImage(solid.canvas, 0, 0, f.w, f.h);
    ctx.save();
    ctx.globalCompositeOperation = "lighter"; ctx.filter = "blur(3px)"; ctx.globalAlpha = 0.4;
    ctx.drawImage(solid.canvas, 0, 0, f.w, f.h);
    ctx.restore();
    return;
  }
  // 没有 WebGL2 时退回线框
  const screen = projectWire({ ...f, focal: f.focal * APOLLO_ZOOM }, stack, place);
  strokeLines(ctx, screen, stack.lines, [
    [0.3, 99, "rgba(110,160,210,0.34)", 0.55, 0],
    [-0.25, 0.3, "rgba(170,214,245,0.66)", 0.8, 0],
    [-99, -0.25, "rgba(236,246,255,0.92)", 1.0, 4],
  ], "rgba(140,200,255,0.5)");
  strokeSilhouette(ctx, stack, screen, place, "rgba(226,242,255,0.92)", 1.15, 5, "rgba(120,200,255,0.55)");
  if (stack.damage?.length) {
    strokeLines(ctx, screen, stack.damage, [[-99, 99, `rgba(255,170,96,${flick.toFixed(3)})`, 1.5, 9]], "rgba(255,140,60,0.9)");
  }
}
