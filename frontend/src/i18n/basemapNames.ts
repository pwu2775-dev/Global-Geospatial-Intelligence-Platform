/**
 * 底图目录的多语言名称映射。
 *
 * 与 layerNames.ts 同一策略：中文（含说明）仍以 utils/basemapCatalog.ts 为唯一来源，
 * 英 / 日只登记「与中文不同」的名称，缺条目自动回退中文（即保留原名）。
 * 说明（note）暂只保留中文基准，见 README「已知未翻译范围」。
 */

import type { Language } from "./types";

const EN: Record<string, string> = {
  OHM: "OpenHistoricalMap · historical",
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
  "protomaps-dark": "Protomaps Dark · フォールバック矢量",
  "protomaps-light": "Protomaps Light · フォールバック矢量",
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