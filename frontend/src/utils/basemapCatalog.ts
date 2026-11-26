import { OHM_BASEMAP_ID, OHM_SOURCE_URL } from "./openHistoricalMap";
import { zhBasemapNote } from "../i18n/catalogs/basemapNotes";

export interface BasemapOption { id: string; name: string; note: string; source: string; sourceUrl: string }
const esri = "https://services.arcgisonline.com/ArcGIS/rest/services";
export function basemapCatalog(hasMaptilerKey: boolean): BasemapOption[] {
  const vector = hasMaptilerKey
    ? [
      ["carto-dark", "MapTiler Streets v2 Dark", "streets-v2"],
      ["carto-positron", "MapTiler Streets v2 Light", "streets-v2"],
      ["carto-voyager", "MapTiler Voyager v2", "voyager"],
    ]
    : [
      ["carto-dark", "CARTO Dark Matter", "dark-matter"],
      ["carto-positron", "CARTO Positron", "positron"],
      ["carto-voyager", "CARTO Voyager", "voyager"],
    ];
  return [
    ...vector.map(([id, name]) => ({ id, name,
      source: hasMaptilerKey ? "MapTiler · OpenStreetMap" : "CARTO · OpenStreetMap",
      sourceUrl: hasMaptilerKey ? "https://www.maptiler.com/maps/" : "https://carto.com/basemaps/",
      note: zhBasemapNote(id),
    })),
    { id: OHM_BASEMAP_ID, name: "OpenHistoricalMap · 历史地图", source: "OpenHistoricalMap 贡献者", sourceUrl: OHM_SOURCE_URL, note: zhBasemapNote(OHM_BASEMAP_ID) },
    { id: "protomaps-dark", name: "Protomaps Dark · 兜底矢量", source: "Protomaps · OpenStreetMap", sourceUrl: "https://protomaps.com/", note: zhBasemapNote("protomaps-dark") },
    { id: "protomaps-light", name: "Protomaps Light · 兜底矢量", source: "Protomaps · OpenStreetMap", sourceUrl: "https://protomaps.com/", note: zhBasemapNote("protomaps-light") },
    { id: "satellite-global-hd", name: "全球高清卫星 · EOX + Esri", source: "EOX / Copernicus Sentinel-2 + Esri World Imagery", sourceUrl: "https://eox.at/2025/03/sentinel-2-cloudless-2024/", note: zhBasemapNote("satellite-global-hd") },
    ...(hasMaptilerKey ? [
      { id: "maptiler-satellite", name: "MapTiler Satellite Hybrid", source: "MapTiler", sourceUrl: "https://www.maptiler.com/maps/satellite/", note: zhBasemapNote("maptiler-satellite") },
      { id: "maptiler-terrain", name: "MapTiler Outdoor v2", source: "MapTiler · OpenStreetMap", sourceUrl: "https://www.maptiler.com/maps/outdoor/", note: zhBasemapNote("maptiler-terrain") },
    ] : []),
    { id: "esri-satellite", name: "Esri World Imagery · 高清卫星", source: "Esri 与影像贡献方", sourceUrl: `${esri}/World_Imagery/MapServer`, note: zhBasemapNote("esri-satellite") },
    ...(!hasMaptilerKey ? [{ id: "esri-terrain", name: "Esri World Terrain Base", source: "Esri", sourceUrl: `${esri}/World_Terrain_Base/MapServer`, note: zhBasemapNote("esri-terrain") }] : []),
    { id: "eox-s2cloudless", name: "EOX Sentinel-2 cloudless 2025", source: "EOX · Copernicus Sentinel-2", sourceUrl: "https://cloudless.eox.at/", note: zhBasemapNote("eox-s2cloudless") },
    { id: "gibs-truecolor", name: "NASA GIBS · VIIRS True Color", source: "NASA EOSDIS · Suomi NPP / VIIRS", sourceUrl: "https://www.earthdata.nasa.gov/data/tools/gibs", note: zhBasemapNote("gibs-truecolor") },
    { id: "esri-wayback", name: "Esri World Imagery Wayback", source: "Esri Living Atlas", sourceUrl: "https://livingatlas.arcgis.com/wayback/", note: zhBasemapNote("esri-wayback") },
    { id: "bing-satellite", name: "Microsoft Bing Maps Aerial", source: "Microsoft · Bing Maps", sourceUrl: "https://www.bing.com/maps", note: zhBasemapNote("bing-satellite") },
    { id: "tianditu-satellite", name: "天地图影像（卫星）", source: "天地图 · 国家基础地理信息中心", sourceUrl: "https://lbs.tianditu.gov.cn/", note: zhBasemapNote("tianditu-satellite") },
    { id: "gsi-pale", name: "GSI Japan · 淡色地図", source: "日本国土地理院", sourceUrl: "https://maps.gsi.go.jp/development/ichiran.html", note: zhBasemapNote("gsi-pale") },
    { id: "gsi-photo", name: "GSI Japan · 航空写真", source: "日本国土地理院", sourceUrl: "https://maps.gsi.go.jp/development/ichiran.html", note: zhBasemapNote("gsi-photo") },
    { id: "osm-standard", name: "OpenStreetMap Standard", source: "OpenStreetMap 贡献者", sourceUrl: "https://www.openstreetmap.org/copyright", note: zhBasemapNote("osm-standard") },
    { id: "carto-dark-raster", name: "CARTO Dark 路网（栅格叠加）", source: "CARTO · OpenStreetMap", sourceUrl: "https://carto.com/basemaps/", note: zhBasemapNote("carto-dark-raster") },
    { id: "carto-positron-raster", name: "CARTO Positron 路网（栅格叠加）", source: "CARTO · OpenStreetMap", sourceUrl: "https://carto.com/basemaps/", note: zhBasemapNote("carto-positron-raster") },
    { id: "carto-voyager-raster", name: "CARTO Voyager 路网（栅格叠加）", source: "CARTO · OpenStreetMap", sourceUrl: "https://carto.com/basemaps/", note: zhBasemapNote("carto-voyager-raster") },
  ];
}
