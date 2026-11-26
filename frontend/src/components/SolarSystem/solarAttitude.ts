/**
 * 航天器姿态：按任务的真实指向规则给模型定向。
 * - 深空探测器的高增益天线（HGA）对准地球；
 * - 以太阳能板供电的任务，板面法线对准太阳；
 * - 帕克太阳探测器、太阳轨道器等的隔热罩永远朝向太阳。
 * 每个模型用两条约束确定姿态：主轴（模型坐标轴 → 目标方向）+ 副轴（尽量对准另一个目标，决定绕主轴的滚转）。
 * 轴向用 glTF 坐标（Y 向上）给出，由模型几何（NASA / ESA 官方模型的天线、板面、隔热罩部件位置）判定；
 * 没有登记的模型保持默认朝向。这是「任务姿态规则」的可视化，不是遥测姿态。
 */
import { Cartesian3, Matrix3, Quaternion } from "cesium";
import { textOf } from "../../i18n/catalog";
import { currentLanguage } from "../../i18n/store";
import { P6C_SOLAR_DATA } from "../../i18n/catalogs/p6cSolarData";

/** earth/sun：日心系里朝向地球 / 太阳；nadir：朝向母星质心（星下点方向）；velocity：沿轨道速度方向。 */
export type PointTarget = "earth" | "sun" | "nadir" | "velocity";
/** 行星周围卫星的额外上下文：母星当前场景位置与轨道速度方向（均为 ICRF 场景轴）。 */
export interface AttitudeContext { parent?: Cartesian3; velocity?: Cartesian3 }
export interface AxisRule { axis: [number, number, number]; to: PointTarget }
export interface AttitudeSpec { primary: AxisRule; secondary: AxisRule; note: string }

const spec = (primary: AxisRule, secondary: AxisRule, note: string): AttitudeSpec => ({ primary, secondary, note });
const attitudeNote = (key: string) => textOf(currentLanguage(), P6C_SOLAR_DATA[key], "p6cSolarData", key);
const ATTITUDE_IDS = [-31, -32, -23, -24, -98, -96, -170, -211, -61, -255, -49, -28, -159];

export const ATTITUDE: Record<number, AttitudeSpec> = new Proxy({} as Record<number, AttitudeSpec>, {
  get(_, prop: string) {
    const id = Number(prop);
    const map: Record<number, [AxisRule, AxisRule, string]> = {
      [-31]: [{ axis: [0, -1, 0], to: "earth" }, { axis: [0, 0, 1], to: "sun" }, "solarAttitudeHga"],
      [-32]: [{ axis: [0, -1, 0], to: "earth" }, { axis: [0, 0, 1], to: "sun" }, "solarAttitudeHga"],
      [-23]: [{ axis: [0, 0, -1], to: "earth" }, { axis: [0, 1, 0], to: "sun" }, "solarAttitudeSpin"],
      [-24]: [{ axis: [0, 0, -1], to: "earth" }, { axis: [0, 1, 0], to: "sun" }, "solarAttitudeSpin"],
      [-98]: [{ axis: [0, 1, 0], to: "earth" }, { axis: [0, 0, 1], to: "sun" }, "solarAttitudeCruise"],
      [-96]: [{ axis: [0, 0, -1], to: "sun" }, { axis: [1, 0, 0], to: "earth" }, "solarAttitudeHeatShield"],
      [-170]: [{ axis: [0, -1, 0], to: "sun" }, { axis: [0, 0, 1], to: "earth" }, "solarAttitudeSunshield"],
      [-211]: [{ axis: [0, 1, 0], to: "sun" }, { axis: [0, 0, 1], to: "earth" }, "solarAttitudeSolarArray"],
      [-61]: [{ axis: [0, 1, 0], to: "sun" }, { axis: [-1, 0, 0], to: "earth" }, "solarAttitudeSolarArray"],
      [-255]: [{ axis: [0, 1, 0], to: "sun" }, { axis: [0, 0, 1], to: "earth" }, "solarAttitudeSolarArray"],
      [-49]: [{ axis: [0, 0, 1], to: "sun" }, { axis: [0, 1, 0], to: "earth" }, "solarAttitudeSolarArray"],
      [-28]: [{ axis: [1, 0, 0], to: "sun" }, { axis: [0, 0, 1], to: "earth" }, "solarAttitudeSolarArray"],
      [-159]: [{ axis: [0, 1, 0], to: "sun" }, { axis: [0, 0, 1], to: "earth" }, "solarAttitudeSolarArray"],
    };
    const m = map[id];
    return m ? spec(m[0], m[1], attitudeNote(m[2])) : undefined;
  },
  has(_, prop: string) { return ATTITUDE_IDS.includes(Number(prop)); },
  ownKeys() { return ATTITUDE_IDS.map(String); },
  getOwnPropertyDescriptor(_, prop) { return ATTITUDE_IDS.includes(Number(prop)) ? { configurable: true, enumerable: true } : undefined; },
});

/** glTF（Y 向上）→ Cesium 模型局部系（Z 向上）：x→x, y→z, z→−y。 */
const fromGltf = (a: [number, number, number]) => new Cartesian3(a[0], -a[2], a[1]);

const scratch = { a: new Cartesian3(), b: new Cartesian3(), c: new Cartesian3(), p: new Cartesian3(), s: new Cartesian3(), tp: new Cartesian3(), ts: new Cartesian3(), tc: new Cartesian3() };

/** 由航天器位置、地球位置（太阳在原点）求姿态四元数；两条轴近似平行时退化为只用主轴。 */
export function attitudeQuaternion(rule: AttitudeSpec, craft: Cartesian3, earth: Cartesian3 | undefined, out: Quaternion, ctx?: AttitudeContext): Quaternion | null {
  // 位置尚未到达（全零）或与地球重合时无法定向，回退默认朝向，避免对零向量归一化抛错。
  if (Cartesian3.magnitudeSquared(craft) < 1) return null;
  const dir = (to: PointTarget, result: Cartesian3) => {
    if (to === "sun") return Cartesian3.normalize(Cartesian3.negate(craft, result), result);
    if (to === "velocity") return ctx?.velocity && Cartesian3.magnitudeSquared(ctx.velocity) > 0 ? Cartesian3.normalize(ctx.velocity, result) : null;
    if (to === "nadir") {
      if (!ctx?.parent) return null;
      Cartesian3.subtract(ctx.parent, craft, result);
      return Cartesian3.magnitudeSquared(result) < 1e-9 ? null : Cartesian3.normalize(result, result);
    }
    if (!earth) return null;
    Cartesian3.subtract(earth, craft, result);
    return Cartesian3.magnitudeSquared(result) < 1 ? null : Cartesian3.normalize(result, result);
  };
  const tp = dir(rule.primary.to, scratch.tp);
  const ts = dir(rule.secondary.to, scratch.ts);
  if (!tp || !ts) return null;
  const p = Cartesian3.normalize(fromGltf(rule.primary.axis), scratch.p);
  const s = Cartesian3.normalize(fromGltf(rule.secondary.axis), scratch.s);
  // 模型系正交基：p、s 去掉与 p 平行的分量后归一；世界系同理。
  const orthoS = (v: Cartesian3, axis: Cartesian3, result: Cartesian3) => {
    Cartesian3.subtract(v, Cartesian3.multiplyByScalar(axis, Cartesian3.dot(v, axis), new Cartesian3()), result);
    return Cartesian3.magnitudeSquared(result) < 1e-8 ? null : Cartesian3.normalize(result, result);
  };
  const mS = orthoS(s, p, scratch.a) ?? Cartesian3.cross(p, Math.abs(p.z) < 0.9 ? Cartesian3.UNIT_Z : Cartesian3.UNIT_X, scratch.a);
  const wS = orthoS(ts, tp, scratch.b) ?? Cartesian3.normalize(Cartesian3.cross(tp, Math.abs(tp.z) < 0.9 ? Cartesian3.UNIT_Z : Cartesian3.UNIT_X, scratch.b), scratch.b);
  Cartesian3.normalize(mS, mS);
  const mC = Cartesian3.cross(p, mS, scratch.c);
  const wC = Cartesian3.cross(tp, wS, scratch.tc);
  // R = W · Mᵀ，其中 M、W 以 (主轴, 副轴, 叉积) 为列
  const M = Matrix3.fromColumnMajorArray([p.x, p.y, p.z, mS.x, mS.y, mS.z, mC.x, mC.y, mC.z]);
  const W = Matrix3.fromColumnMajorArray([tp.x, tp.y, tp.z, wS.x, wS.y, wS.z, wC.x, wC.y, wC.z]);
  const R = Matrix3.multiply(W, Matrix3.transpose(M, new Matrix3()), new Matrix3());
  return Quaternion.fromRotationMatrix(R, out);
}

/**
 * 行星周围卫星的姿态：NASA Eyes 对近地与行星轨道器的做法——本体坐标系固定在轨道坐标系（LVLH）：
 * 仪器 / 对地面朝星下点（nadir），飞行方向沿速度。Eyes 的 glTF 以 Y 向上、−Y 为对地面制作，所以默认
 * 主轴 −Y → 星下点、副轴 +Z → 速度；个别模型（空间站桁架垂直于飞行方向）的轴向单独登记。
 * 这是「标称姿态」的可视化：天文台的科学指向、太阳翼与高增益天线的万向节转动不在此建模。
 */
const NADIR_VELOCITY: AttitudeSpec = {
  primary: { axis: [0, -1, 0], to: "nadir" },
  secondary: { axis: [0, 0, 1], to: "velocity" },
  get note() { return attitudeNote("solarAttitudeNadir"); },
};
const SAT_ATTITUDE_BY_MODEL: Record<string, AttitudeSpec> = {
  // 空间站：桁架（模型 X 轴，约 109 m）垂直于轨道面，舱段轴（Z）沿飞行方向，−Y 朝地
  "iss.glb": NADIR_VELOCITY,
};
export const satelliteAttitude = (modelFile: string | undefined): AttitudeSpec | undefined =>
  modelFile ? (SAT_ATTITUDE_BY_MODEL[modelFile] ?? NADIR_VELOCITY) : undefined;
