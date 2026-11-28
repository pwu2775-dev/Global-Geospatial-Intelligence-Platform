import { OHM_BASEMAP_ID, OHM_SOURCE_URL } from "./openHistoricalMap";
import { zhBasemapNote } from "../i18n/catalogs/basemapNotes";
import { textOf } from "../i18n/catalog";
import { currentLanguage } from "../i18n/store";
import { P6D_BASEMAP_TEXT } from "../i18n/catalogs/p6dBasemap";

const label = (id: string, fallback: string): string =>
  textOf(currentLanguage(), P6D_BASEMAP_TEXT[id], "p6dBasemap", id, fallback);

export interface BasemapOption { id: string; name: string; note: string; source: string; sourceUrl: string }
const esri = "https://services.arcgisonline.com/ArcGIS/rest/services";
export function basemapCatalog(hasMaptilerKey: boolean): BasemapOption[] {
  const all = fullCatalog(hasMaptilerKey);
  if (hasMaptilerKey) return all;
  // 没有 MapTiler 密钥：Protomaps（每日构建，更新比 CARTO 免费底图快）排最前，也是默认底图（见 basemapTone）
  const pm = all.filter((b) => b.id.startsWith("protomaps-"));
  return [...pm, ...all.filter((b) => !b.id.startsWith("protomaps-"))];
}

function fullCatalog(hasMaptilerKey: boolean): BasemapOption[] {
  const vector = hasMaptilerKey
    ? [
      ["carto-dark", "MapTiler Streets v2 Dark", "streets-v2", "maptilerDarkName"],
      ["carto-positron", "MapTiler Streets v2 Light", "streets-v2", "maptilerPositronName"],
      ["carto-voyager", "MapTiler Voyager v2", "voyager", "maptilerVoyagerName"],
    ]
    : [
      ["carto-dark", "CARTO Dark Matter", "dark-matter", "cartoDarkName"],
      ["carto-positron", "CARTO Positron", "positron", "cartoPositronName"],
      ["carto-voyager", "CARTO Voyager", "voyager", "cartoVoyagerName"],
    ];
  return [
    ...vector.map(([id, name, , nameKey]) => ({ id, name: label(nameKey, name),
      source: label(hasMaptilerKey ? "maptilerVectorSource" : "cartoVectorSource", hasMaptilerKey ? "MapTiler · OpenStreetMap" : "CARTO · OpenStreetMap"),
      sourceUrl: hasMaptilerKey ? "https://www.maptiler.com/maps/" : "https://carto.com/basemaps/",
      note: zhBasemapNote(id),
    })),
    { id: OHM_BASEMAP_ID, name: label("ohmName", "OpenHistoricalMap · 历史地图"), source: label("ohmSource", "OpenHistoricalMap 贡献者"), sourceUrl: OHM_SOURCE_URL, note: zhBasemapNote(OHM_BASEMAP_ID) },
    { id: "protomaps-dark", name: label("protomapsDarkName", "Protomaps Dark · 兜底矢量"), source: label("protomapsSource", "Protomaps · OpenStreetMap"), sourceUrl: "https://protomaps.com/", note: zhBasemapNote("protomaps-dark") },
    { id: "protomaps-light", name: label("protomapsLightName", "Protomaps Light · 兜底矢量"), source: label("protomapsSource", "Protomaps · OpenStreetMap"), sourceUrl: "https://protomaps.com/", note: zhBasemapNote("protomaps-light") },
    { id: "satellite-global-hd", name: label("satelliteGlobalHdName", "全球高清卫星 · EOX + Esri"), source: label("satelliteGlobalHdSource", "EOX / Copernicus Sentinel-2 + Esri World Imagery"), sourceUrl: "https://eox.at/2025/03/sentinel-2-cloudless-2024/", note: zhBasemapNote("satellite-global-hd") },
    ...(hasMaptilerKey ? [
      { id: "maptiler-satellite", name: label("maptilerSatelliteName", "MapTiler Satellite Hybrid"), source: label("maptilerSatelliteSource", "MapTiler"), sourceUrl: "https://www.maptiler.com/maps/satellite/", note: zhBasemapNote("maptiler-satellite") },
      { id: "maptiler-terrain", name: label("maptilerTerrainName", "MapTiler Outdoor v2"), source: label("maptilerTerrainSource", "MapTiler · OpenStreetMap"), sourceUrl: "https://www.maptiler.com/maps/outdoor/", note: zhBasemapNote("maptiler-terrain") },
    ] : []),
    { id: "esri-satellite", name: label("esriSatelliteName", "Esri World Imagery · 高清卫星"), source: label("esriSatelliteSource", "Esri 与影像贡献方"), sourceUrl: `${esri}/World_Imagery/MapServer`, note: zhBasemapNote("esri-satellite") },
    ...(!hasMaptilerKey ? [{ id: "esri-terrain", name: label("esriTerrainName", "Esri World Terrain Base"), source: label("esriTerrainSource", "Esri"), sourceUrl: `${esri}/World_Terrain_Base/MapServer`, note: zhBasemapNote("esri-terrain") }] : []),
    { id: "eox-s2cloudless", name: label("eoxName", "EOX Sentinel-2 cloudless 2025"), source: label("eoxSource", "EOX · Copernicus Sentinel-2"), sourceUrl: "https://cloudless.eox.at/", note: zhBasemapNote("eox-s2cloudless") },
    { id: "gibs-truecolor", name: label("gibsName", "NASA GIBS · VIIRS True Color"), source: label("gibsSource", "NASA EOSDIS · Suomi NPP / VIIRS"), sourceUrl: "https://www.earthdata.nasa.gov/data/tools/gibs", note: zhBasemapNote("gibs-truecolor") },
    { id: "esri-wayback", name: label("esriWaybackName", "Esri World Imagery Wayback"), source: label("esriWaybackSource", "Esri Living Atlas"), sourceUrl: "https://livingatlas.arcgis.com/wayback/", note: zhBasemapNote("esri-wayback") },
    { id: "bing-satellite", name: label("bingName", "Microsoft Bing Maps Aerial"), source: label("bingSource", "Microsoft · Bing Maps"), sourceUrl: "https://www.bing.com/maps", note: zhBasemapNote("bing-satellite") },
    { id: "tianditu-satellite", name: label("tiandituName", "天地图影像（卫星）"), source: label("tiandituSource", "天地图 · 国家基础地理信息中心"), sourceUrl: "https://lbs.tianditu.gov.cn/", note: zhBasemapNote("tianditu-satellite") },
    { id: "gsi-pale", name: label("gsiPaleName", "GSI Japan · 淡色地図"), source: label("gsiSource", "日本国土地理院"), sourceUrl: "https://maps.gsi.go.jp/development/ichiran.html", note: zhBasemapNote("gsi-pale") },
    { id: "gsi-photo", name: label("gsiPhotoName", "GSI Japan · 航空写真"), source: label("gsiSource", "日本国土地理院"), sourceUrl: "https://maps.gsi.go.jp/development/ichiran.html", note: zhBasemapNote("gsi-photo") },
    { id: "osm-standard", name: label("osmName", "OpenStreetMap Standard"), source: label("osmSource", "OpenStreetMap 贡献者"), sourceUrl: "https://www.openstreetmap.org/copyright", note: zhBasemapNote("osm-standard") },
    { id: "carto-dark-raster", name: label("cartoDarkRasterName", "CARTO Dark 路网（栅格叠加）"), source: label("cartoRasterSource", "CARTO · OpenStreetMap"), sourceUrl: "https://carto.com/basemaps/", note: zhBasemapNote("carto-dark-raster") },
    { id: "carto-positron-raster", name: label("cartoPositronRasterName", "CARTO Positron 路网（栅格叠加）"), source: label("cartoRasterSource", "CARTO · OpenStreetMap"), sourceUrl: "https://carto.com/basemaps/", note: zhBasemapNote("carto-positron-raster") },
    { id: "carto-voyager-raster", name: label("cartoVoyagerRasterName", "CARTO Voyager 路网（栅格叠加）"), source: label("cartoRasterSource", "CARTO · OpenStreetMap"), sourceUrl: "https://carto.com/basemaps/", note: zhBasemapNote("carto-voyager-raster") },
  ];
}
