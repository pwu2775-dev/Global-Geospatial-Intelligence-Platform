/**
 * 搜索结果类型分组的展示文案（三语）。
 *
 * 分组 id 由 utils/searchResultFormat 的 resultTypeGroup() 决定，
 * 这里只放展示文案；缺条目时 textOf 会回退中文并在开发环境警告一次。
 */

import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const SEARCH_RESULT_TYPE_TEXT = {
  country: r("国家", "Country", "国"),
  administrative: r("行政区", "Administrative area", "行政区"),
  settlement: r("聚居地", "Settlement", "集落"),
  airport: r("机场", "Airport", "空港"),
  water: r("水域", "Water body", "水域"),
  natural: r("自然地物", "Natural feature", "自然地物"),
  road: r("道路", "Road", "道路"),
  place: r("地点", "Place", "地点"),
} satisfies Record<string, Trio>;
