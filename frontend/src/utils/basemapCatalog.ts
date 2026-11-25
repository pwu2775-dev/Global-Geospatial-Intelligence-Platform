import { OHM_BASEMAP_ID, OHM_SOURCE_URL } from "./openHistoricalMap";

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
      note: "矢量参考底图 · 路网与地名更新由提供方决定",
    })),
    { id: OHM_BASEMAP_ID, name: "OpenHistoricalMap · 历史地图", source: "OpenHistoricalMap 贡献者", sourceUrl: OHM_SOURCE_URL, note: "按年份查看历史地名、边界和道路 · 覆盖随地区和年代而异" },
    { id: "protomaps-dark", name: "Protomaps Dark · 兜底矢量", source: "Protomaps · OpenStreetMap", sourceUrl: "https://protomaps.com/", note: "单文件 PMTiles 矢量底图（中文标注）· 零密钥零额度，MapTiler/CARTO 不可用时的自托管兜底 · 远程 daily build 或本地文件" },
    { id: "protomaps-light", name: "Protomaps Light · 兜底矢量", source: "Protomaps · OpenStreetMap", sourceUrl: "https://protomaps.com/", note: "同上，浅色主题 · © OpenStreetMap（ODbL 署名）" },
    { id: "satellite-global-hd", name: "全球高清卫星 · EOX + Esri", source: "EOX / Copernicus Sentinel-2 + Esri World Imagery", sourceUrl: "https://eox.at/2025/03/sentinel-2-cloudless-2024/", note: "远景：2024 无云合成约 10m；近景：Esri 高清镶嵌 · 清晰度/拍摄日期随地区不同 · EOX 非商用" },
    ...(hasMaptilerKey ? [
      { id: "maptiler-satellite", name: "MapTiler Satellite Hybrid", source: "MapTiler", sourceUrl: "https://www.maptiler.com/maps/satellite/", note: "卫星影像与矢量注记 · 多日期镶嵌，不代表实时现场" },
      { id: "maptiler-terrain", name: "MapTiler Outdoor v2", source: "MapTiler · OpenStreetMap", sourceUrl: "https://www.maptiler.com/maps/outdoor/", note: "户外地图与地形晕渲 · 参考底图" },
    ] : []),
    { id: "esri-satellite", name: "Esri World Imagery · 高清卫星", source: "Esri 与影像贡献方", sourceUrl: `${esri}/World_Imagery/MapServer`, note: "全球卫星/航空影像镶嵌 · 部分区域亚米级，清晰度与日期随地区变化" },
    ...(!hasMaptilerKey ? [{ id: "esri-terrain", name: "Esri World Terrain Base", source: "Esri", sourceUrl: `${esri}/World_Terrain_Base/MapServer`, note: "地形晕渲 · 参考底图" }] : []),
    { id: "eox-s2cloudless", name: "EOX Sentinel-2 cloudless 2025", source: "EOX · Copernicus Sentinel-2", sourceUrl: "https://cloudless.eox.at/", note: "2025 年度无云合成 · 约 10m 原始分辨率，非实时 · 非商用" },
    { id: "gibs-truecolor", name: "NASA GIBS · VIIRS True Color", source: "NASA EOSDIS · Suomi NPP / VIIRS", sourceUrl: "https://www.earthdata.nasa.gov/data/tools/gibs", note: "近实时真彩（约 T-1 日）· 含云层，最细 z9，只宜宏观判读" },
    { id: "esri-wayback", name: "Esri World Imagery Wayback", source: "Esri Living Atlas", sourceUrl: "https://livingatlas.arcgis.com/wayback/", note: "历史影像发布批次 · 发布日期不等于拍摄日期" },
    { id: "bing-satellite", name: "Microsoft Bing Maps Aerial", source: "Microsoft · Bing Maps", sourceUrl: "https://www.bing.com/maps", note: "多日期卫星/航空影像镶嵌 · 需 Bing Maps 密钥" },
    { id: "tianditu-satellite", name: "天地图影像（卫星）", source: "天地图 · 国家基础地理信息中心", sourceUrl: "https://lbs.tianditu.gov.cn/", note: "中国官方影像 · 需天地图密钥 · 中国境内 GCJ-02 加偏（与 WGS-84 底图偏移约 300–500 米），境外通常无偏" },
    { id: "gsi-pale", name: "GSI Japan · 淡色地図", source: "日本国土地理院", sourceUrl: "https://maps.gsi.go.jp/development/ichiran.html", note: "日本区域 · 国土地理院淡色地図" },
    { id: "gsi-photo", name: "GSI Japan · 航空写真", source: "日本国土地理院", sourceUrl: "https://maps.gsi.go.jp/development/ichiran.html", note: "日本区域 · 国土地理院无缝航空影像" },
    { id: "osm-standard", name: "OpenStreetMap Standard", source: "OpenStreetMap 贡献者", sourceUrl: "https://www.openstreetmap.org/copyright", note: "社区编辑的栅格标准样式 · © OpenStreetMap contributors" },
    { id: "carto-dark-raster", name: "CARTO Dark 路网（栅格叠加）", source: "CARTO · OpenStreetMap", sourceUrl: "https://carto.com/basemaps/", note: "暗色路网栅格版 · 可叠加在卫星图上并调透明度 · 缩放不如矢量锐利" },
    { id: "carto-positron-raster", name: "CARTO Positron 路网（栅格叠加）", source: "CARTO · OpenStreetMap", sourceUrl: "https://carto.com/basemaps/", note: "浅色路网栅格版 · 可叠加在卫星图上并调透明度 · 缩放不如矢量锐利" },
    { id: "carto-voyager-raster", name: "CARTO Voyager 路网（栅格叠加）", source: "CARTO · OpenStreetMap", sourceUrl: "https://carto.com/basemaps/", note: "路网+地名栅格版 · 可叠加在卫星图上并调透明度 · 缩放不如矢量锐利" },
  ];
}
