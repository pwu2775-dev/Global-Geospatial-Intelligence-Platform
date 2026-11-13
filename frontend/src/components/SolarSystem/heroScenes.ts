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

/** 卡西尼本体顺着前进方向扎下去，磁强计桁架拖在后方，高增益天线朝上；带一点越来越吃力的抖动。 */
export function cassiniBasis(time: number): Basis {
  const shake = Math.sin(time * 9.3) * 0.016 + Math.sin(time * 2.1) * 0.02, nod = Math.sin(time * 6.1) * 0.014 + Math.sin(time * 1.3) * 0.02;
  // 模型 −Z 是 11 m 磁强计桁架：拖在身后（左上方）；模型 +Y 高增益天线：朝上方的天空（地球方向）
  const z = norm([CASSINI_V[0] + nod, CASSINI_V[1] + shake, CASSINI_V[2]]), u: V3 = [-0.35, 1, 0.25], k = dot(u, z);
  const y = norm([u[0] - k * z[0], u[1] - k * z[1], u[2] - k * z[2]]);
  return { x: cross(y, z), y, z };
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
// 组合体坐标（米，沿用阿波罗-联盟号模型的阿波罗部分）：+X 从服务舱发动机指向指令舱舱头；舱头对接登月舱。
const CM_APEX_X = -0.14;          // 指令舱对接探头的最前端
const LM_TOP_Y = 5.12;            // 登月舱模型的对接口（模型 +Y 最高处）
const LM_SCALE = 1.54;            // 登月舱模型 → 与指令/服务舱同一比例（按登月舱高约 7 m、指令/服务舱长约 11 m）
const AXIS_C: V3 = [0, 0.25, -0.03]; // 指令/服务舱的对称轴（y, z）
const STACK_PIVOT: V3 = [-2.6, AXIS_C[1], AXIS_C[2]];

/** 把官方指令/服务舱与登月舱两份线框拼成「对接组合体」。纯函数，便于测试。 */
export function composeApolloStack(csm: Wire, lm: Wire): Wire {
  const points: number[] = [], lines: number[] = [], damage: number[] = [];
  const csmCount = csm.points.length / 3;
  for (let i = 0; i < csm.points.length; i++) points.push(csm.points[i] / csm.scale);
  for (let i = 0; i < lm.points.length; i += 3) {
    const lx = lm.points[i] / lm.scale, ly = lm.points[i + 1] / lm.scale, lz = lm.points[i + 2] / lm.scale;
    points.push(CM_APEX_X + LM_SCALE * (LM_TOP_Y - ly), AXIS_C[1] + LM_SCALE * lz, AXIS_C[2] + LM_SCALE * lx);
  }
  lines.push(...csm.lines);
  for (const v of lm.lines) lines.push(v + csmCount);
  damage.push(...(csm.damage ?? []));
  return { scale: 1, points, lines, damage, sil: csm.sil ?? [] };
}

/** 组合体姿态：长轴朝右上方、伸向屏幕深处的地球（镜头在后方），绕长轴只轻轻摆动，破口始终朝向镜头一侧。 */
export const APOLLO_AXIS: V3 = norm([0.8, 0.17, 0.57]);
export function apolloBasis(time: number): Basis {
  const x = APOLLO_AXIS, up: V3 = [0, 1, 0], k = dot(up, x);
  const y0 = norm([up[0] - k * x[0], up[1] - k * x[1], up[2] - k * x[2]]), z0 = cross(x, y0);
  const roll = Math.sin(time * 0.11) * 0.22, c = Math.cos(roll), s = Math.sin(roll);
  const y: V3 = [y0[0] * c + z0[0] * s, y0[1] * c + z0[1] * s, y0[2] * c + z0[2] * s];
  return { x, y, z: cross(x, y) };
}

export interface ApolloState { stars: Float32Array }
const STARS = 170;
export function makeApolloState(): ApolloState {
  const stars = new Float32Array(STARS * 4);
  for (let i = 0; i < STARS; i++) { stars[i * 4] = Math.random(); stars[i * 4 + 1] = Math.random(); stars[i * 4 + 2] = 0.25 + Math.random() * 0.75; stars[i * 4 + 3] = Math.random() * 6.28; }
  return { stars };
}

const CRATERS: [number, number, number][] = [[0.42, -0.62, 0.09], [0.62, -0.38, 0.06], [0.25, -0.8, 0.07], [0.72, -0.18, 0.05], [0.5, -0.45, 0.04], [0.82, -0.5, 0.035], [0.33, -0.5, 0.05], [0.66, -0.66, 0.045], [0.15, -0.92, 0.05], [0.88, -0.3, 0.03]];

export function drawApollo(canvas: HTMLCanvasElement, stack: Wire | null, state: ApolloState, time: number, dt: number) {
  const f = beginFrame(canvas, 0.5, 0.4);
  if (!f) return;
  const { ctx, w, h, we, cx, cy, focal } = f;

  // ── 星空 ──
  const { stars } = state;
  for (let i = 0; i < STARS; i++) {
    const o = i * 4;
    stars[o] -= 0.0025 * stars[o + 2] * dt; if (stars[o] < 0) stars[o] += 1;
    const a = 0.12 + stars[o + 2] * 0.5 * (0.75 + 0.25 * Math.sin(time * 1.1 + stars[o + 3]));
    ctx.fillStyle = i % 19 === 0 ? `rgba(255,228,190,${a.toFixed(3)})` : `rgba(205,222,255,${a.toFixed(3)})`;
    const size = 0.6 + stars[o + 2] * 1.1;
    ctx.fillRect(stars[o] * w, stars[o + 1] * h, size, size);
  }

  // ── 刚刚绕过的月球：左下角的巨大临边，太阳从右边照来 ──
  const mx = we * 0.02, my = h * 1.28, mr = h * 0.86;
  const lit = ctx.createRadialGradient(mx + mr * 0.55, my - mr * 0.55, mr * 0.1, mx, my, mr);
  lit.addColorStop(0, "rgba(140,150,166,0.10)"); lit.addColorStop(0.7, "rgba(80,88,102,0.05)"); lit.addColorStop(1, "rgba(30,34,40,0.03)");
  ctx.fillStyle = lit; ctx.beginPath(); ctx.arc(mx, my, mr, 0, Math.PI * 2); ctx.fill();
  ctx.save(); ctx.beginPath(); ctx.arc(mx, my, mr, 0, Math.PI * 2); ctx.clip();
  ctx.strokeStyle = "rgba(206,212,224,0.32)"; ctx.lineWidth = 0.7;
  for (const [ox, oy, cr] of CRATERS) {
    const x = mx + ox * mr, y = my + oy * mr, sq = 0.35 + 0.65 * (1 - Math.hypot(ox, oy) ** 2);
    ctx.beginPath(); ctx.ellipse(x, y, cr * mr, cr * mr * Math.max(0.25, sq), Math.atan2(oy, ox) + Math.PI / 2, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.strokeStyle = "rgba(190,198,210,0.12)";
  for (let i = 1; i <= 5; i++) { ctx.beginPath(); ctx.arc(mx, my, mr * (1 - i * 0.07), Math.PI * 1.45, Math.PI * 1.98); ctx.stroke(); }
  ctx.restore();
  // 注意：径向渐变在内圆以内会沿用第一个色标，所以从圆心起算，只在临边附近给亮度
  const limbGlow = ctx.createRadialGradient(mx, my, 0, mx, my, mr * 1.06);
  limbGlow.addColorStop(0, "rgba(220,226,236,0)"); limbGlow.addColorStop(0.9, "rgba(220,226,236,0)");
  limbGlow.addColorStop(0.943, "rgba(220,226,236,0.30)"); limbGlow.addColorStop(1, "rgba(220,226,236,0)");
  ctx.fillStyle = limbGlow; ctx.beginPath(); ctx.arc(mx, my, mr * 1.06, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = "rgba(226,232,242,0.75)"; ctx.lineWidth = 1.1;
  ctx.beginPath(); ctx.arc(mx, my, mr, Math.PI * 1.42, Math.PI * 1.99); ctx.stroke();

  // ── 前方的地球：远处一个小小的蓝色圆盘 ──
  const ex = we * 0.86, ey = h * 0.17, er = Math.max(7, h * 0.03);
  const halo = ctx.createRadialGradient(ex, ey, er * 0.6, ex, ey, er * 3.4);
  halo.addColorStop(0, "rgba(110,180,255,0.28)"); halo.addColorStop(1, "rgba(110,180,255,0)");
  ctx.fillStyle = halo; ctx.beginPath(); ctx.arc(ex, ey, er * 3.4, 0, Math.PI * 2); ctx.fill();
  const disc = ctx.createRadialGradient(ex - er * 0.35, ey - er * 0.2, er * 0.1, ex, ey, er);
  disc.addColorStop(0, "rgba(190,226,255,0.95)"); disc.addColorStop(0.6, "rgba(90,160,240,0.85)"); disc.addColorStop(1, "rgba(40,90,180,0.7)");
  ctx.fillStyle = disc; ctx.beginPath(); ctx.arc(ex, ey, er, 0, Math.PI * 2); ctx.fill();
  ctx.font = "500 8.5px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"; ctx.textAlign = "center";
  ctx.fillStyle = "rgba(150,196,244,0.8)"; ctx.fillText("EARTH", ex, ey + er + 13);
  ctx.textAlign = "left"; ctx.fillStyle = "rgba(200,206,216,0.55)"; ctx.fillText("MOON", mx + mr * 0.08, my - mr * 1.04);

  // ── 自由返回轨道：从月球背后绕出，经过飞船，伸向地球 ──
  ctx.setLineDash([2, 6]); ctx.strokeStyle = "rgba(150,196,244,0.35)"; ctx.lineWidth = 0.9;
  ctx.beginPath(); ctx.moveTo(mx + mr * 0.3, my - mr * 1.04); ctx.bezierCurveTo(cx - focal * 0.35, cy + focal * 0.2, cx - focal * 0.05, cy + focal * 0.05, cx + focal * 0.02, cy); ctx.stroke();
  ctx.strokeStyle = "rgba(150,196,244,0.5)";
  ctx.beginPath(); ctx.moveTo(cx + focal * 0.06, cy - focal * 0.03); ctx.quadraticCurveTo(we * 0.74, h * 0.24, ex - er * 1.4, ey + er * 0.6); ctx.stroke();
  ctx.setLineDash([]);
  if (!stack) return;

  // ── 对接组合体：服务舱尾部离镜头最近，蒙皮缺口描成琥珀色 ──
  const place: Placement = { basis: apolloBasis(time), pivot: STACK_PIVOT, size: 0.125, depth: 3.1 };
  const screen = projectWire(f, stack, place);
  strokeLines(ctx, screen, stack.lines, [
    [0.3, 99, "rgba(96,150,200,0.36)", 0.6, 0],
    [-0.25, 0.3, "rgba(156,210,245,0.70)", 0.85, 0],
    [-99, -0.25, "rgba(232,246,255,0.95)", 1.05, 5],
  ], "rgba(120,200,255,0.55)");
  strokeSilhouette(ctx, stack, screen, place, "rgba(226,242,255,0.92)", 1.15, 5, "rgba(120,200,255,0.55)");
  if (stack.damage?.length) {
    const flick = 0.8 + Math.sin(time * 2.3) * 0.12;
    strokeLines(ctx, screen, stack.damage, [[-99, 99, `rgba(255,170,96,${flick.toFixed(3)})`, 1.4, 9]], "rgba(255,140,60,0.9)");
  }
}
