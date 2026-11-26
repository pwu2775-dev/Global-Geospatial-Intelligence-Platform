/**
 * 军标（APP-6 / MIL-STD-2525D，20 位 SIDC）——SIDC 拼装与 milsymbol 渲染。
 * 位序：版本(2)+语境(1)+标识(1)+符号集(2)+状态(1)+HQ/TF/假目标(1)+规模(2)+实体(6)+修饰(4)。
 */

import ms from "milsymbol";

export type Affiliation = "friend" | "hostile" | "neutral" | "unknown";
export const AFFILIATIONS: { id: Affiliation; digit: string; color: string }[] = [
  { id: "friend", digit: "3", color: "#5ec8ff" },
  { id: "hostile", digit: "6", color: "#ff5a5a" },
  { id: "neutral", digit: "4", color: "#7ddc7d" },
  { id: "unknown", digit: "1", color: "#ffd24d" },
];

export interface UnitType { id: string; set: string; entity: string }
export const UNIT_TYPES: UnitType[] = [
  { id: "infantry",  set: "10", entity: "121100" },
  { id: "mechinf",   set: "10", entity: "121000" },
  { id: "armor",     set: "10", entity: "120500" },
  { id: "artillery", set: "10", entity: "130300" },
  { id: "aad",       set: "10", entity: "130100" },
  { id: "recon",     set: "10", entity: "121300" },
  { id: "aviation",  set: "10", entity: "120600" },
  { id: "engineer",  set: "10", entity: "140700" },
  { id: "signal",    set: "10", entity: "110300" },
  { id: "supply",    set: "10", entity: "165000" },
  { id: "medical",   set: "10", entity: "163400" },
  { id: "hq",        set: "10", entity: "110000" },
  { id: "fixedwing", set: "01", entity: "110100" },
  { id: "heli",      set: "01", entity: "110200" },
  { id: "uav",       set: "01", entity: "110300" },
  { id: "warship",   set: "30", entity: "120000" },
  { id: "sub",       set: "35", entity: "110100" },
];

/** 规模（仅陆上单位有意义）：00 未指定 / 15 连 / 16 营 / 17 团 / 18 旅 / 19 师 */
export const ECHELONS: { id: string }[] = [
  { id: "00" }, { id: "15" }, { id: "16" },
  { id: "17" }, { id: "18" }, { id: "19" },
];

export function buildSidc(aff: Affiliation, unit: UnitType, echelon = "00"): string {
  const a = AFFILIATIONS.find((x) => x.id === aff)!;
  return `100${a.digit}${unit.set}00${unit.set === "10" ? echelon : "00"}${unit.entity}0000`;
}

/** 反解 SIDC → 标识（用于列表显示 / 编辑回填） */
export function parseSidc(sidc: string): { aff: Affiliation; unitId: string | null; echelon: string } {
  const digit = sidc[3];
  const aff = AFFILIATIONS.find((x) => x.digit === digit)?.id ?? "unknown";
  const set = sidc.slice(4, 6), entity = sidc.slice(10, 16);
  const unit = UNIT_TYPES.find((u) => u.set === set && u.entity === entity);
  return { aff, unitId: unit?.id ?? null, echelon: sidc.slice(8, 10) };
}

/** 渲染为 SVG data URL（UI 选择器缩略图用） */
export function symbolDataUrl(sidc: string, size = 28): string {
  const svg = new ms.Symbol(sidc, { size, simpleStatusModifier: true }).asSVG();
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/** 渲染为位图供 map.addImage（2x 像素比保证高清）。仅浏览器环境可用。 */
export function symbolImageData(sidc: string, size = 44): { data: ImageData; anchorY: number } | null {
  const sym = new ms.Symbol(sidc, { size, strokeWidth: 3, outlineColor: "rgba(0,0,0,0.55)", outlineWidth: 1.5 });
  const canvas = sym.asCanvas(2);
  const g = canvas.getContext("2d");
  if (!g) return null;
  return { data: g.getImageData(0, 0, canvas.width, canvas.height), anchorY: sym.getAnchor().y / sym.getSize().height };
}
