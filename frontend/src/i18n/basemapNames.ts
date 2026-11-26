/**
 * 底图目录的多语言名称与说明。
 *
 * 中文名称仍以 utils/basemapCatalog.ts 为唯一来源；英 / 日缺名称时回退中文。
 * 说明的三语在 catalogs/basemapNotes.ts。目录的 note 字段保持中文。
 * 说明在渲染时用 localizedBasemapNote(id, lang, bm.note)，不要直接画目录里的中文 note。
 */

import type { Language } from "./types";
import { textOf } from "./catalog";
import { BASEMAP_NOTES } from "./catalogs/basemapNotes";

const EN: Record<string, string> = {
  OHM: "OpenHistoricalMap · historical",
  openhistoricalmap: "OpenHistoricalMap · historical",
  "protomaps-dark": "Protomaps Dark · fallback vector",
  "protomaps-light": "Protomaps Light · fallback vector",
  "satellite-global-hd": "Global HD satellite · EOX + Esri",
  "esri-satellite": "Esri World Imagery · HD satellite",
  "gibs-truecolor": "NASA GIBS · VIIRS True Color",
  "tianditu-satellite": "Tianditu imagery (satellite)",
  "gsi-pale": "GSI Japan · pale map",
  "gsi-photo": "GSI Japan · aerial photo",
  "carto-dark-raster": "CARTO Dark roads (raster overlay)",
  "carto-positron-raster": "CARTO Positron roads (raster overlay)",
  "carto-voyager-raster": "CARTO Voyager roads (raster overlay)",
};

const JA: Record<string, string> = {
  OHM: "OpenHistoricalMap · 歴史地図",
  openhistoricalmap: "OpenHistoricalMap · 歴史地図",
  "protomaps-dark": "Protomaps Dark · フォールバックベクター",
  "protomaps-light": "Protomaps Light · フォールバックベクター",
  "satellite-global-hd": "全球高解像度衛星 · EOX + Esri",
  "esri-satellite": "Esri World Imagery · 高解像度衛星",
  "gibs-truecolor": "NASA GIBS · VIIRS トゥルーカラー",
  "tianditu-satellite": "天地図画像（衛星）",
  "gsi-pale": "GSI Japan · 淡色地図",
  "gsi-photo": "GSI Japan · 航空写真",
  "carto-dark-raster": "CARTO Dark 道路網（ラスターオーバーレイ）",
  "carto-positron-raster": "CARTO Positron 道路網（ラスターオーバーレイ）",
  "carto-voyager-raster": "CARTO Voyager 道路網（ラスターオーバーレイ）",
};

/** 取底图显示名：中文走目录原文，英 / 日按本表，缺条目回退中文。 */
export function localizedBasemapName(id: string, lang: Language, zhName: string): string {
  if (lang === "en") return EN[id] ?? zhName;
  if (lang === "ja") return JA[id] ?? zhName;
  return zhName;
}

/** 取底图说明。zh-CN 用传入的中文，不警告；英 / 日缺失时回退中文并在开发环境警告一次。 */
export function localizedBasemapNote(id: string, lang: Language, zhNote: string): string {
  if (lang === "zh-CN") return zhNote;
  return textOf(lang, BASEMAP_NOTES[id], "basemapNote", id, zhNote);
}