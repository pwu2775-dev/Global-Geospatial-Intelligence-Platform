import type { StyleSpecification } from "maplibre-gl";

export const GLOBAL_SATELLITE_ID = "satellite-global-hd";
/** World view stays uniform; local view gradually uses the higher-resolution imagery mosaic. */
export function globalSatelliteStyle(): StyleSpecification {
  return {
    version: 8,
    sources: {
      overview: {
        type: "raster", tileSize: 256, maxzoom: 14,
        tiles: ["https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2024_3857/default/g/{z}/{y}/{x}.jpg"],
        attribution: 'Sentinel-2 cloudless — <a href="https://s2maps.eu">https://s2maps.eu</a> by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2024) · CC BY-NC-SA 4.0',
      },
      detail: {
        type: "raster", tileSize: 256, minzoom: 6, maxzoom: 19,
        // 真实缺失返回 404，让 MapLibre 请求有效父级瓦片；200 占位图会阻止回退。
        tiles: ["https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}?blankTile=false"],
        attribution: '© <a href="https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer">Esri World Imagery</a> and imagery contributors',
      },
    },
    layers: [
      { id: "global-overview", type: "raster", source: "overview" },
      { id: "global-detail", type: "raster", source: "detail", minzoom: 6,
        paint: { "raster-opacity": ["interpolate", ["linear"], ["zoom"], 6, 0, 9, 1] } },
    ],
  };
}
