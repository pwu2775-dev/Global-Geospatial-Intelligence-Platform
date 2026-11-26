/**
 * 图层分组（"类型"）：图层面板的分组与状态栏图层负载弹窗共用同一份定义。
 * 分组按图层 id 前缀推断（与后端 overlays 的命名约定一致），没有前缀的归入「实时数据」。
 * 中文分组名的字面量在 i18n/catalogs/layerDesc.ts；这里仍导出同样的 GROUP_ZH。
 */

import { textOf } from "../i18n/catalog";
import { GROUP_TEXT } from "../i18n/catalogs/layerDesc";
import type { Language } from "../i18n/types";

export const GROUP_ORDER = ["Real-time", "Road", "Conflict", "Military", "Space", "Weather", "OSINT", "Broadcast", "Biology", "Energy", "Research", "Strategic", "Routes", "Infrastructure", "Boundaries", "Terrain", "Environment", "Grid", "Annotations"];

/** 中文分组名。值与搬进 i18n 之前相同，layerGroups.test 只要求每组为真。 */
export const GROUP_ZH: Record<string, string> = Object.fromEntries(
  Object.entries(GROUP_TEXT).map(([id, row]) => [id, row["zh-CN"]]),
);

/** 取分组显示名。在渲染里调用。中文用 GROUP_ZH，英 / 日缺条目回退中文。 */
export function groupLabel(group: string, lang: Language): string {
  const row = GROUP_TEXT[group];
  if (!row) return group;
  if (lang === "zh-CN") return row["zh-CN"];
  return textOf(lang, row, "layerGroup", group);
}

/** 每个分组一个固定色（深色界面上可区分；弹窗里用它标识图层类型）。 */export const GROUP_COLOR: Record<string, string> = {
  "Real-time":      "#4fc3f7",
  "Road":           "#ffb74d",
  "Conflict":       "#ef5350",
  "Military":       "#c0ca33",
  "Space":          "#b39ddb",
  "Weather":        "#4dd0e1",
  "OSINT":          "#f06292",
  "Broadcast":      "#ba68c8",
  "Biology":        "#81c784",
  "Energy":         "#ffd54f",
  "Research":       "#7986cb",
  "Strategic":      "#ff8a65",
  "Routes":         "#64b5f6",
  "Infrastructure": "#a1887f",
  "Boundaries":     "#90a4ae",
  "Terrain":        "#aed581",
  "Environment":    "#26a69a",
  "Grid":           "#78909c",
  "Annotations":    "#fff176",
};

const PREFIX_GROUP: [string, string][] = [
  ["road-", "Road"], ["geology-", "Environment"], ["astro-", "Space"], ["conflict-", "Conflict"],
  ["mil-", "Military"], ["weather-", "Weather"], ["broadcast-", "Broadcast"], ["osint-", "OSINT"],
  ["bio-", "Biology"], ["space-", "Space"], ["energy-", "Energy"], ["research-", "Research"],
  ["strategic-", "Strategic"], ["admin-", "Boundaries"], ["infrastructure-", "Infrastructure"],
  ["routes-", "Routes"], ["terrain-", "Terrain"], ["grid-", "Grid"],
];

export function layerGroupOf(id: string): string {
  if (id === "night-lights") return "Environment";
  for (const [prefix, group] of PREFIX_GROUP) if (id.startsWith(prefix)) return group;
  if (id === "user-pins" || id === "user-plot" || id === "user-import") return "Annotations";
  return "Real-time";
}
