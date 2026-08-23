/**
 * 搜索结果展示的两个纯函数：结果类型中文标签、关键词命中片段高亮。
 * 与匹配/排序逻辑无关，只管"怎么展示"，独立测试。
 */

const TYPE_GROUPS: Record<string, string> = {
  country: "国家", state: "行政区", region: "行政区", province: "行政区",
  city: "聚居地", town: "聚居地", village: "聚居地", hamlet: "聚居地", suburb: "聚居地",
  aerodrome: "机场", airport: "机场",
  water: "水域", sea: "水域", ocean: "水域", bay: "水域", river: "水域", lake: "水域", strait: "水域",
  peak: "自然地物", mountain: "自然地物", natural: "自然地物", volcano: "自然地物", island: "自然地物",
  road: "道路", highway: "道路", street: "道路", motorway: "道路",
  administrative: "行政区", boundary: "行政区",
};

/** 把 Nominatim 的 place_type/category 归到一个粗粒度中文标签，供结果行展示。 */
export function resultTypeLabel(placeType: string | null, category: string | null): string {
  if (placeType && TYPE_GROUPS[placeType]) return TYPE_GROUPS[placeType];
  if (category) {
    const first = category.split("/")[0]?.toLowerCase();
    if (first && TYPE_GROUPS[first]) return TYPE_GROUPS[first];
  }
  return "地点";
}

export interface HighlightSegment {
  text: string;
  matched: boolean;
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * 把 `text` 按 `query` 的空白分词逐个高亮，忽略大小写。
 * 空查询词或没有命中时返回单个未高亮片段（调用方原样渲染即可）。
 */
export function highlightMatches(text: string, query: string): HighlightSegment[] {
  const tokens = query.trim().split(/\s+/).filter(Boolean).map(escapeRegExp);
  if (!tokens.length) return [{ text, matched: false }];

  const re = new RegExp(`(${tokens.join("|")})`, "gi");
  const parts = text.split(re);
  if (parts.length === 1) return [{ text, matched: false }];

  return parts.filter((p) => p.length > 0).map((part) => ({
    text: part,
    matched: tokens.some((t) => new RegExp(`^${t}$`, "i").test(part)),
  }));
}
