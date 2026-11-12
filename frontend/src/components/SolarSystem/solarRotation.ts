/**
 * 九大天体在 ICRF（场景坐标系，赤道系）里的自转姿态：IAU 2015 公布的北极赤经 / 赤纬与本初子午线 W。
 * 之前用「黄赤交角绕 X 轴 + 以 1970 年为零点的恒星日」近似：场景是赤道系，轴倾角被重复施加，
 * 零点相位也与真实日期无关，导致地球的昼夜分界线与真实时刻对不上（UTC 15 时的东亚被画成白天）。
 * 本体坐标：Z 指向北极，+X 指向 0° 经线（与 Cesium 椭球贴图的 u=0.5 对齐）。
 */
import { Matrix3 } from "cesium";

interface Pole { ra: number; dec: number; w0: number; rate: number }
/** 度；rate 为度 / 日。数值来自 IAU WGCCRE 2015（月球省略天平动项）。 */
const POLES: Record<number, Pole> = {
  199: { ra: 281.0103, dec: 61.4155, w0: 329.5988, rate: 6.1385108 },
  299: { ra: 272.76, dec: 67.16, w0: 160.20, rate: -1.4813688 },
  399: { ra: 270.0, dec: 90.0, w0: 0, rate: 0 }, // 地球极点即 +Z（岁差 0.36° 忽略）；ra=270 使 α+90°=0，W 直接用 ERA
  301: { ra: 269.9949, dec: 66.5392, w0: 38.3213, rate: 13.17635815 },
  499: { ra: 317.68143, dec: 52.8865, w0: 176.630, rate: 350.89198226 },
  599: { ra: 268.056595, dec: 64.495303, w0: 284.95, rate: 870.5366420 },
  699: { ra: 40.589, dec: 83.537, w0: 38.90, rate: 810.7939024 },
  799: { ra: 257.311, dec: -15.175, w0: 203.81, rate: -501.1600928 },
  899: { ra: 299.36, dec: 43.46, w0: 249.978, rate: 541.1397757 },
};
export const hasBodyRotation = (id: number) => id in POLES;

/** 天体北极在 ICRF 里的单位向量（IAU 极轴赤经赤纬）；未登记返回 null。 */
export function bodyPole(id: number): [number, number, number] | null {
  const p = POLES[id];
  if (!p) return null;
  const ra = (p.ra * Math.PI) / 180, dec = (p.dec * Math.PI) / 180;
  return [Math.cos(dec) * Math.cos(ra), Math.cos(dec) * Math.sin(ra), Math.sin(dec)];
}

const RAD = Math.PI / 180;
/** 自转角速度（弧度 / 秒，绕北极轴，正为自西向东）；未登记返回 null。地球用恒星日速率。 */
export function bodyRotationRate(id: number): number | null {
  const p = POLES[id];
  if (!p) return null;
  return ((id === 399 ? 360.9856235 : p.rate) * RAD) / 86400;
}
const J2000_MS = Date.UTC(2000, 0, 1, 12, 0, 0);

/** 地球自转角（度）：ERA = 360°·(0.7790572732640 + 1.00273781191135448·Tu)，Tu 为自 J2000 起的 UT1 日数。 */
export function earthRotationAngleDeg(ms: number): number {
  const tu = (ms - J2000_MS) / 86400000;
  const turns = 0.7790572732640 + 1.00273781191135448 * tu;
  return (((turns % 1) + 1) % 1) * 360;
}

/** 本体固连系 → ICRF 的旋转矩阵（列主序，可直接用于 Matrix4.fromRotationTranslation）。 */
export function bodyRotation(id: number, ms: number, result = new Matrix3()): Matrix3 {
  const pole = POLES[id];
  if (!pole) return Matrix3.clone(Matrix3.IDENTITY, result);
  const d = (ms - J2000_MS) / 86400000;
  // 地球的 W 用 ERA（自转角，自 CIO ≈ +X 起算）。
  const w = (id === 399 ? earthRotationAngleDeg(ms) : pole.w0 + pole.rate * d) * RAD;
  const a = (pole.ra + 90) * RAD, b = (90 - pole.dec) * RAD;
  const [ca, sa, cb, sb, cw, sw] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b), Math.cos(w), Math.sin(w)];
  // R = Rz(α+90°) · Rx(90°−δ) · Rz(W)
  const m00 = ca * cw - sa * cb * sw, m01 = -ca * sw - sa * cb * cw, m02 = sa * sb;
  const m10 = sa * cw + ca * cb * sw, m11 = -sa * sw + ca * cb * cw, m12 = -ca * sb;
  const m20 = sb * sw, m21 = sb * cw, m22 = cb;
  // Matrix3 是列主序
  Matrix3.fromArray([m00, m10, m20, m01, m11, m21, m02, m12, m22], 0, result);
  return result;
}
