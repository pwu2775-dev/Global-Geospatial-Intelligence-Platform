/**
 * 栅格底图瓦片配置的唯一来源（底层 buildRasterStyle 与多层叠加 overlay 共用）。
 *
 * 多底图叠加的约束：MapLibre 一张地图只能挂一个样式，矢量底图（carto 系 /
 * MapTiler 系）本身是完整样式，只能作为「底层」；栅格底图则可以任意张作为
 * 「叠加层」堆在底层之上（路网 + 卫星同时显示即：矢量/osm 底层 + 卫星叠加层，
 * 各自调不透明度）。
 */

import type maplibregl from "maplibre-gl";
import { GLOBAL_SATELLITE_ID, globalSatelliteStyle } from "./globalSatellite";
import { textOf } from "../i18n/catalog";
import { currentLanguage } from "../i18n/store";
import { P6D_BASEMAP_TEXT } from "../i18n/catalogs/p6dBasemap";

const API = ((import.meta as any).env?.VITE_API_BASE_URL || "/api/v1").replace(/\/$/, "");

export const WAYBACK_OVERLAY_RELEASE_FALLBACK = 26334;

/** 单张栅格底图的瓦片描述（叠加层按此建 source/layer）。 */
export interface BasemapOverlayPart {
  tiles: string[];
  attribution: string;
  maxzoom?: number;
  minzoom?: number;
  /** 叠加层创建时附带的 paint（如全球卫星 detail 层的近景渐显） */
  paint?: Record<string, unknown>;
}

export const RASTER_TILE_CONFIGS: Record<string, BasemapOverlayPart> = {
  "esri-satellite": {
    // blankTile=false：缺瓦片返回 404 让 MapLibre 请求有效父级瓦片（200 占位图会阻止回退）
    tiles: ["https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}?blankTile=false"],
    attribution: "© Esri",
  },
  "esri-terrain": {
    tiles: ["https://server.arcgisonline.com/ArcGIS/rest/services/World_Terrain_Base/MapServer/tile/{z}/{y}/{x}"],
    attribution: "© Esri",
  },
  "eox-s2cloudless": {
    tiles: ["https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2025_3857/default/g/{z}/{y}/{x}.jpg"],
    attribution: "© EOX IT Services GmbH · Sentinel-2 cloudless 2025 (含经处理的 Copernicus Sentinel 数据) · 非商用",
    maxzoom: 15,
  },
  // NASA GIBS 近实时真彩卫星影像（含真实云层，逐日更新，免密钥；日期取昨日 UTC）
  "gibs-truecolor": {
    tiles: [`https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_SNPP_CorrectedReflectance_TrueColor/default/${gibsDate()}/GoogleMapsCompatible_Level9/{z}/{y}/{x}.jpg`],
    attribution: `NASA EOSDIS GIBS / VIIRS · ${gibsDate()}`,
    maxzoom: 9,
  },
  "bing-satellite": {
    tiles: [`${API}/map/tile/bing/{z}/{x}/{y}.jpg`],
    attribution: "© Microsoft / Bing Maps",
    maxzoom: 19,
  },
  "osm-standard": {
    tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
    attribution: "© OpenStreetMap contributors",
  },
  "gsi-pale": {
    tiles: ["https://cyberjapandata.gsi.go.jp/xyz/pale/{z}/{x}/{y}.png"],
    attribution: "© 国土地理院 (GSI Japan)",
    maxzoom: 18,
  },
  "gsi-photo": {
    tiles: ["https://cyberjapandata.gsi.go.jp/xyz/seamlessphoto/{z}/{x}/{y}.jpg"],
    attribution: "© 国土地理院 (GSI Japan)",
    maxzoom: 18,
  },
  // 天地图影像（卫星）：经后端 /map/tile/tianditu-satellite 代理（密钥不下发浏览器）。
  // 中国境内为 GCJ-02 加偏（与 WGS-84 底图系统性偏移约 300–500 米），境外通常无偏；
  // 前端叠加时须标注此偏移，不做瓦片级纠偏。
  "tianditu-satellite": {
    tiles: [`${API}/map/tile/tianditu-satellite/{z}/{x}/{y}.jpg`],
    attribution: "天地图影像 · 国家基础地理信息中心（中国境内 GCJ-02 加偏）",
    maxzoom: 18,
  },
  // CARTO 路网「栅格叠加版」：普通路网底图（矢量样式）只能作底层、无法叠加调透明度。
  // 这里用 CARTO 同源的 rastertiles 栅格瓦片，让路网也能像卫星图一样叠加在底层之上、
  // 单独调「叠 N 不透明」。缩放时栅格会不如矢量锐利，仅作透明叠加展示用。
  "carto-dark-raster": {
    tiles: ["https://basemaps.cartocdn.com/rastertiles/dark_all/{z}/{x}/{y}.png"],
    attribution: "© CARTO · OpenStreetMap contributors",
    maxzoom: 20,
  },
  "carto-positron-raster": {
    tiles: ["https://basemaps.cartocdn.com/rastertiles/light_all/{z}/{x}/{y}.png"],
    attribution: "© CARTO · OpenStreetMap contributors",
    maxzoom: 20,
  },
  "carto-voyager-raster": {
    tiles: ["https://basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}.png"],
    attribution: "© CARTO · OpenStreetMap contributors",
    maxzoom: 20,
  },
};

export const WAYBACK_ID = "esri-wayback";

export function gibsDate(): string {
  return new Date(Date.now() - 24 * 3600 * 1000).toISOString().slice(0, 10);
}

/** 哪些底图 id 可以作为叠加层（栅格瓦片类；矢量样式类不可叠加）。 */
export function isOverlayableBasemap(id: string): boolean {
  return id === GLOBAL_SATELLITE_ID || id === WAYBACK_ID || !!RASTER_TILE_CONFIGS[id];
}

/**
 * 取某底图的叠加层瓦片描述（自下而上排列；全球高清卫星是 远景/近景 两段）。
 * 返回 null 表示该底图不可叠加（矢量样式类）。
 */
export function basemapOverlayParts(id: string, waybackReleaseNum?: number | null): BasemapOverlayPart[] | null {
  if (id === GLOBAL_SATELLITE_ID) {
    const s = globalSatelliteStyle();
    const out: BasemapOverlayPart[] = [];
    for (const l of s.layers as maplibregl.LayerSpecification[]) {
      const src = s.sources[(l as any).source] as maplibregl.RasterSourceSpecification | undefined;
      if (!src) continue;
      out.push({
        tiles: src.tiles ?? [],
        attribution: (src.attribution as string) ?? "",
        maxzoom: src.maxzoom,
        minzoom: src.minzoom,
        paint: (l as any).paint,
      });
    }
    return out.length ? out : null;
  }
  if (id === WAYBACK_ID) {
    return [{
      tiles: [`https://wayback.maptiles.arcgis.com/arcgis/rest/services/World_Imagery/WMTS/1.0.0/default028mm/MapServer/tile/${waybackReleaseNum ?? WAYBACK_OVERLAY_RELEASE_FALLBACK}/{z}/{y}/{x}`],
      attribution: "Esri, Maxar, Earthstar Geographics (Wayback)",
      maxzoom: 19,
    }];
  }
  const cfg = RASTER_TILE_CONFIGS[id];
  if (!cfg) return null;
  if (id === "eox-s2cloudless") {
    return [{ ...cfg, attribution: textOf(currentLanguage(), P6D_BASEMAP_TEXT.eoxAttribution, "p6dBasemap", "eoxAttribution", cfg.attribution) }];
  }
  if (id === "tianditu-satellite") {
    return [{ ...cfg, attribution: textOf(currentLanguage(), P6D_BASEMAP_TEXT.tiandituAttribution, "p6dBasemap", "tiandituAttribution", cfg.attribution) }];
  }
  return [cfg];
}
