/**
 * 三维地球星空点云生成（纯数据，不含 WebGL 调用——渲染在 GlobeFX.tsx 的自定义图层里）。
 * 基础模式：白色星点，数量与此前一致。
 * 高级视效模式：更多星点 + 恒星色温（冷蓝→纯白→暖橙，模拟黑体辐射观感差异）+
 * 闪烁相位（每颗星独立相位，渲染端按 sin(time+phase) 调制亮度）+ 银河带
 * （沿一个固定倾斜大圆聚集的密集暗淡点群，叠加混合后呈现雾状光带）。
 */

const BASE_COUNT = 2200;
const ADVANCED_BASE_COUNT = 4200;
const BAND_COUNT = 1800;
const BAND_WIDTH = 0.11; // 银河带法向偏移的高斯标准差（越小带越窄）

export interface StarFieldBuffers {
  dirs: Float32Array;    // N*3，天球方向单位向量
  sizes: Float32Array;   // N，点尺寸
  bright: Float32Array;  // N，基础亮度 0..1
  tint: Float32Array;    // N*3，RGB 色调倍率 0..1（基础模式恒为白 1,1,1）
  phase: Float32Array;   // N，闪烁相位 0..2π
  count: number;
}

type Vec3 = [number, number, number];

function length3(v: Vec3): number {
  return Math.hypot(v[0], v[1], v[2]);
}

function normalize3(v: Vec3): Vec3 {
  const len = length3(v) || 1;
  return [v[0] / len, v[1] / len, v[2] / len];
}

function cross3(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

/** 以固定倾角"锚定"的银河带法向——不代表真实银道坐标，仅取一个视觉上有明显倾斜的方向。 */
export const BAND_NORMAL = normalize3([0.42, -0.78, 0.47]);

function orthonormalBasis(n: Vec3): [Vec3, Vec3] {
  const tmp: Vec3 = Math.abs(n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
  const u = normalize3(cross3(n, tmp));
  const v = cross3(n, u);
  return [u, v];
}

/** 球面均匀采样，返回单位方向向量。 */
function sampleSphereUniform(): Vec3 {
  const u = Math.random(), w = Math.random();
  const theta = 2 * Math.PI * u, phi = Math.acos(2 * w - 1);
  const sp = Math.sin(phi);
  return [sp * Math.cos(theta), sp * Math.sin(theta), Math.cos(phi)];
}

/** Box-Muller 标准正态分布采样。 */
function gaussianRandom(): number {
  const u1 = Math.max(Math.random(), 1e-9), u2 = Math.random();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

/** 恒星"色温"采样：多数集中在白色附近（0.5），两端（冷蓝/暖橙）较少见。 */
function starColorTemp(): number {
  return 0.5 + (Math.random() - 0.5) * Math.random();
}

/** 色温 0..1 → RGB 倍率：0=冷蓝白，0.5=纯白，1=暖橙白。 */
function tempToTint(temp: number): Vec3 {
  const cool: Vec3 = [0.75, 0.85, 1.0];
  const white: Vec3 = [1, 1, 1];
  const warm: Vec3 = [1.0, 0.82, 0.6];
  const lerp = (a: Vec3, b: Vec3, t: number): Vec3 => [
    a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t,
  ];
  return temp < 0.5 ? lerp(cool, white, temp * 2) : lerp(white, warm, (temp - 0.5) * 2);
}

export function buildStarField(advanced: boolean): StarFieldBuffers {
  const baseN = advanced ? ADVANCED_BASE_COUNT : BASE_COUNT;
  const bandN = advanced ? BAND_COUNT : 0;
  const N = baseN + bandN;

  const dirs = new Float32Array(N * 3);
  const sizes = new Float32Array(N);
  const bright = new Float32Array(N);
  const tint = new Float32Array(N * 3);
  const phase = new Float32Array(N);

  for (let i = 0; i < baseN; i++) {
    const [x, y, z] = sampleSphereUniform();
    dirs[i * 3] = x; dirs[i * 3 + 1] = y; dirs[i * 3 + 2] = z;
    sizes[i] = Math.random() < 0.09 ? 2.6 + Math.random() * 1.4 : 0.9 + Math.random() * 1.2;
    bright[i] = 0.45 + Math.random() * 0.55;
    const t = advanced ? tempToTint(starColorTemp()) : ([1, 1, 1] as Vec3);
    tint[i * 3] = t[0]; tint[i * 3 + 1] = t[1]; tint[i * 3 + 2] = t[2];
    phase[i] = Math.random() * Math.PI * 2;
  }

  if (advanced && bandN > 0) {
    const [u, v] = orthonormalBasis(BAND_NORMAL);
    for (let k = 0; k < bandN; k++) {
      const i = baseN + k;
      const t = Math.random() * Math.PI * 2;
      const off = gaussianRandom() * BAND_WIDTH;
      const [dx, dy, dz] = normalize3([
        Math.cos(t) * u[0] + Math.sin(t) * v[0] + BAND_NORMAL[0] * off,
        Math.cos(t) * u[1] + Math.sin(t) * v[1] + BAND_NORMAL[1] * off,
        Math.cos(t) * u[2] + Math.sin(t) * v[2] + BAND_NORMAL[2] * off,
      ]);
      dirs[i * 3] = dx; dirs[i * 3 + 1] = dy; dirs[i * 3 + 2] = dz;
      sizes[i] = 0.6 + Math.random() * 0.7;
      bright[i] = 0.10 + Math.random() * 0.28;
      tint[i * 3] = 0.82; tint[i * 3 + 1] = 0.86; tint[i * 3 + 2] = 1.0;
      phase[i] = Math.random() * Math.PI * 2;
    }
  }

  return { dirs, sizes, bright, tint, phase, count: N };
}

export const STAR_FIELD_COUNTS = { BASE_COUNT, ADVANCED_BASE_COUNT, BAND_COUNT };
