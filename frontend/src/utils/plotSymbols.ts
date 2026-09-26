/**
 * 军标（APP-6 / MIL-STD-2525D，20 位 SIDC）——SIDC 拼装与 milsymbol 渲染。
 * 位序：版本(2)+语境(1)+标识(1)+符号集(2)+状态(1)+HQ/TF/假目标(1)+规模(2)+实体(6)+修饰(4)。
 */

import ms from "milsymbol";

export type Affiliation = "friend" | "hostile" | "neutral" | "unknown";
export const AFFILIATIONS: { id: Affiliation; label: string; digit: string; color: string }[] = [
  { id: "friend",  label: "我方", digit: "3", color: "#5ec8ff" },
  { id: "hostile", label: "敌方", digit: "6", color: "#ff5a5a" },
  { id: "neutral", label: "中立", digit: "4", color: "#7ddc7d" },
  { id: "unknown", label: "未知", digit: "1", color: "#ffd24d" },
];

export interface UnitType { id: string; label: string; set: string; entity: string }
export const UNIT_TYPES: UnitType[] = [
  { id: "infantry",  label: "步兵",   set: "10", entity: "121100" },
  { id: "mechinf",   label: "机械化", set: "10", entity: "121000" },
  { id: "armor",     label: "装甲",   set: "10", entity: "120500" },
  { id: "artillery", label: "炮兵",   set: "10", entity: "130300" },
  { id: "aad",       label: "防空",   set: "10", entity: "130100" },
  { id: "recon",     label: "侦察",   set: "10", entity: "121300" },
  { id: "aviation",  label: "陆航",   set: "10", entity: "120600" },
  { id: "engineer",  label: "工兵",   set: "10", entity: "140700" },
  { id: "signal",    label: "通信",   set: "10", entity: "110300" },
  { id: "supply",    label: "补给",   set: "10", entity: "165000" },
  { id: "medical",   label: "医疗",   set: "10", entity: "163400" },
  { id: "hq",        label: "指挥所", set: "10", entity: "110000" },
  { id: "fixedwing", label: "固定翼", set: "01", entity: "110100" },
  { id: "heli",      label: "直升机", set: "01", entity: "110200" },
  { id: "uav",       label: "无人机", set: "01", entity: "110300" },
  { id: "warship",   label: "水面舰艇", set: "30", entity: "120000" },
  { id: "sub",       label: "潜艇",   set: "35", entity: "110100" },
];

/** 规模（仅陆上单位有意义）：00 未指定 / 15 连 / 16 营 / 17 团 / 18 旅 / 19 师 */
export const ECHELONS: { id: string; label: string }[] = [
  { id: "00", label: "不标" }, { id: "15", label: "连" }, { id: "16", label: "营" },
  { id: "17", label: "团" }, { id: "18", label: "旅" }, { id: "19", label: "师" },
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
