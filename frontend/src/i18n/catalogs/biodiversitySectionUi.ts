import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const BIODIVERSITY_SECTION_TEXT: Record<string, Trio> = {
  all: r("全部", "All", "すべて"),
  searching: r("检索中…", "Searching…", "検索中…"),
  noCoordinates: r("无坐标", "No coordinates", "座標なし"),
};
