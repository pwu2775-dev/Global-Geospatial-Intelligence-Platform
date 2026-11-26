/**
 * 右键菜单里仍写死的外部搜索 / 地图名称，以及第三方标注用的短标题。
 * OpenHistoricalMap、OpenStreetMap、Google Earth 是专名，三语相同。
 */

import type { Trio } from "../catalog";

const row = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });
const same = (s: string): Trio => row(s, s, s);

export const MAP_MENU_UI: Record<string, Trio> = {
  "eng.google": row("谷歌搜索", "Google search", "Google 検索"),
  "eng.bing": row("必应搜索", "Bing search", "Bing 検索"),
  "eng.baidu": row("百度搜索", "Baidu search", "Baidu 検索"),
  "eng.yandex": row("Yandex搜索", "Yandex search", "Yandex 検索"),
  "eng.ddg": row("DuckDuckGo搜索", "DuckDuckGo search", "DuckDuckGo 検索"),

  "map.google": row("谷歌地图", "Google Maps", "Google マップ"),
  "map.tencent": row("腾讯地图", "Tencent Maps", "Tencent マップ"),
  "map.baidu": row("百度地图", "Baidu Maps", "Baidu マップ"),
  "map.apple": row("Apple 地图", "Apple Maps", "Apple マップ"),
  "map.earth": same("Google Earth"),
  "map.osm": same("OpenStreetMap"),
  "map.ohm": same("OpenHistoricalMap"),
  "map.yandex": row("Yandex 地图", "Yandex Maps", "Yandex マップ"),

  markerTitle: row("位置", "Location", "位置"),
  markerBody: row("经纬度", "Coordinates", "経緯度"),
};
