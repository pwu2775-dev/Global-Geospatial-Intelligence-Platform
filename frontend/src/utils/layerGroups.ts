/**
 * 图层分组（"类型"）：图层面板的分组与状态栏图层负载弹窗共用同一份定义。
 * 分组按图层 id 前缀推断（与后端 overlays 的命名约定一致），没有前缀的归入「实时数据」。
 */

export const GROUP_ORDER = ["Real-time", "Road", "Conflict", "Military", "Space", "Weather", "OSINT", "Broadcast", "Biology", "Energy", "Research", "Strategic", "Routes", "Infrastructure", "Boundaries", "Terrain", "Environment", "Grid", "Annotations"];

export const GROUP_ZH: Record<string, string> = {
  "Real-time":      "实时数据",
  "Road":           "道路交通",
  "Conflict":       "冲突态势",
  "Military":       "军事情报",
  "Space":          "航天",
  "Weather":        "气象图层",
  "OSINT":          "OSINT 信源",
  "Broadcast":      "广播电视",
  "Energy":         "能源设施",
  "Research":       "科研设施",
  "Strategic":      "战略设施",
  "Infrastructure": "基础设施",
  "Boundaries":     "行政区划",
  "Routes":         "航线网络",
  "Terrain":        "地形地势",
  "Environment":    "环境天象",
  "Biology":        "自然生态",
  "Grid":           "坐标参考系",
  "Annotations":    "标注",
};

/** 分组的英 / 日文名（中文继续用上面的 GROUP_ZH；缺条目回退中文）。 */
const GROUP_EN: Record<string, string> = {
  "Real-time": "Real-time", Road: "Road traffic", Conflict: "Conflict", Military: "Military",
  Space: "Space", Weather: "Weather", OSINT: "OSINT sources", Broadcast: "Broadcast",
  Energy: "Energy", Research: "Research", Strategic: "Strategic", Infrastructure: "Infrastructure",
  Boundaries: "Boundaries", Routes: "Routes", Terrain: "Terrain", Environment: "Environment",
  Biology: "Biology", Grid: "Grid reference", Annotations: "Annotations",
};

const GROUP_JA: Record<string, string> = {
  "Real-time": "リアルタイム", Road: "道路交通", Conflict: "紛争情勢", Military: "軍事情報",
  Space: "宇宙", Weather: "気象レイヤー", OSINT: "OSINT ソース", Broadcast: "放送",
  Energy: "エネルギー施設", Research: "研究施設", Strategic: "戦略施設", Infrastructure: "インフラ",
  Boundaries: "行政区画", Routes: "航路網", Terrain: "地形", Environment: "環境・天文",
  Biology: "自然生態", Grid: "座標参照系", Annotations: "注記",
};

/** 取分组显示名：中文用 GROUP_ZH，英 / 日按界面语言，缺条目回退中文。 */
export function groupLabel(group: string, lang: "zh-CN" | "en" | "ja"): string {
  if (lang === "en") return GROUP_EN[group] ?? GROUP_ZH[group] ?? group;
  if (lang === "ja") return GROUP_JA[group] ?? GROUP_ZH[group] ?? group;
  return GROUP_ZH[group] ?? group;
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
