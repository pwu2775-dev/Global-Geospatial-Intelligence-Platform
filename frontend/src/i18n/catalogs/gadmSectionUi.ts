import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const GADM_SECTION_TEXT: Record<string, Trio> = {
  globalAdministrativeBoundaries: r("全球行政区划（GADM）", "Global Administrative Boundaries (GADM)", "世界行政区画（GADM）"),
  gadmCountry: r("GADM 国家", "GADM Country", "GADM 国"),
  selectCountry: r("选择国家…", "Select Country…", "国を選択…"),
  loadingBoundary: r("正在加载边界（原始 GeoJSON 可能较大）…", "Loading boundaries (the original GeoJSON may be large)...", "境界線を読み込み中（元の GeoJSON が大きい可能性があります）…"),
  totalBoundaries: r("：共", "Total boundaries:", "境界線の合計数："),
  messageBoundariesClickTheNameToLocate: r("个边界。点击名称在地图上定位。", "boundaries. Click the name to locate on the map.", "境界。名前をクリックして地図上に表示します。"),
  noBoundariesReturned: r("该层级未返回边界。", "The level did not return boundaries.", "このレベルでは境界線が返却されませんでした。"),
  locateOnMap: r("在地图上定位", "Locate on map", "地図上に位置を表示"),
  noCoordinates: r("无坐标", "No coordinates", "座標なし"),
  messageGadmGlobalAdministrativeAreasDatabaseV4: r("GADM（全球行政区划数据库）· v4.1", "GADM (Global Administrative Areas Database) · v4.1", "GADM（グローバル行政区画データベース）・ v4.1"),
};
