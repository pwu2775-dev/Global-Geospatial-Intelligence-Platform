import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const OPEN_CAGE_SECTION_TEXT: Record<string, Trio> = {
  querying: r("查询中…", "Querying…", "検索中…"),
  getMapCenter: r("取地图中心", "Get map center", "地図の中心を取得"),
  message: r("命中", "ヒット", "ヒット"),
  entries: r("条", "Entries", "件"),
  noCoordinates: r("无坐标", "No coordinates", "座標なし"),
};
