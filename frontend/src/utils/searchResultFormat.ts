/**
 * 搜索结果展示的两个纯函数：结果类型标签、关键词命中片段高亮。
 * 与匹配/排序逻辑无关，只管"怎么展示"，独立测试。
 *
 * 类型标签走「稳定 id + 三语目录」：数据里只存分组 id，渲染时按语言取名。
 */

import { textOf } from "../i18n/catalog";
import { SEARCH_RESULT_TYPE_TEXT } from "../i18n/catalogs/searchResultTypes";
import type { Language } from "../i18n/types";

const TYPE_GROUPS: Record<string, string> = {
  country: "country", state: "administrative", region: "administrative", province: "administrative",
  city: "settlement", town: "settlement", village: "settlement", hamlet: "settlement", suburb: "settlement",
  aerodrome: "airport", airport: "airport",
  water: "water", sea: "water", ocean: "water", bay: "water", river: "water", lake: "water", strait: "water",
  peak: "natural", mountain: "natural", natural: "natural", volcano: "natural", island: "natural",
  road: "road", highway: "road", street: "road", motorway: "road",
  administrative: "administrative", boundary: "administrative",
};

type TypeGroupId = "country" | "administrative" | "settlement" | "airport" | "water" | "natural" | "road" | "place";

/** 把 Nominatim 的 place_type/category 归到一个稳定的粗粒度分组 id。 */
export function resultTypeGroup(placeType: string | null, category: string | null): TypeGroupId {
  if (placeType && TYPE_GROUPS[placeType]) return TYPE_GROUPS[placeType] as TypeGroupId;
  if (category) {
    const first = category.split("/")[0]?.toLowerCase();
    if (first && TYPE_GROUPS[first]) return TYPE_GROUPS[first] as TypeGroupId;
  }
  return "place";
}

/** 按语言取结果类型标签；默认 zh-CN 与既有行为一致。 */
export function resultTypeLabel(
  placeType: string | null,
  category: string | null,
  language: Language = "zh-CN",
): string {
  const group = resultTypeGroup(placeType, category);
  return textOf(language, SEARCH_RESULT_TYPE_TEXT[group], "searchResultType", group);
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
