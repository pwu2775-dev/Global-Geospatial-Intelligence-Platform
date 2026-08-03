/**
 * 地图电台图层（broadcast-radio）：全球带地理坐标的热门电台点。
 * 点击某个电台点 → 直接收听（全局播放器）；点击空白城市区域 → 右侧详情列出本地可用节目。
 * 数据：后端 /broadcast/radio/top（Radio-Browser，含 geo 坐标）。
 */

import { useEffect, useRef, useCallback } from "react";
import maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useMapStore } from "../../store/mapStore";
import apiClient from "../../api/client";
import type { RadioStation } from "../../types";

export const RADIO_SRC = "broadcast-radio-src";
export const RADIO_LAYER = "broadcast-radio-flyr";
export const RADIO_LABEL = "broadcast-radio-label";
export const RADIO_PICK_LAYERS = [RADIO_LAYER];

function toGeoJSON(stations: RadioStation[]): GeoJSON.FeatureCollection {
  return {
    type: "FeatureCollection",
    features: stations
      .filter((s) => s.lat != null && s.lon != null && s.url)
      .map((s) => ({
        type: "Feature",
        geometry: { type: "Point", coordinates: [Number(s.lon), Number(s.lat)] },
        properties: {
          uuid: s.uuid, name: s.name, url: s.url,
          needs_resolve: s.needs_resolve ? 1 : 0,
          favicon: s.favicon ?? "", homepage: s.homepage ?? "",
          country: s.country ?? "", codec: (s.codec ?? "").toUpperCase(),
          bitrate: s.bitrate ?? 0, clickcount: s.clickcount ?? 0,
        },
      })),
  };
}

function firstSymbolId(map: maplibregl.Map): string | undefined {
  try { for (const l of map.getStyle().layers ?? []) if (l.type === "symbol") return l.id; }
  catch { /* */ }
  return undefined;
}

export default function RadioStationLayer() {
  const map = useMap();
  const active = useMapStore((s) => s.activeLayerIds.has("broadcast-radio"));
  const dataRef = useRef<GeoJSON.FeatureCollection | null>(null);
  const loadingRef = useRef(false);

  const load = useCallback(async () => {
    if (dataRef.current || loadingRef.current) return;
    loadingRef.current = true;
    try {
      const r = await apiClient.get("/broadcast/radio/top", { params: { limit: 600 } });
      dataRef.current = toGeoJSON(r.data?.stations ?? []);
    } catch {
      dataRef.current = { type: "FeatureCollection", features: [] };
    } finally {
      loadingRef.current = false;
    }
  }, []);

  const reconcile = useCallback(() => {
    if (!map || !map.isStyleLoaded()) return;
    const on = useMapStore.getState().activeLayerIds.has("broadcast-radio");
    if (!on) {
      for (const id of [RADIO_LABEL, RADIO_LAYER]) if (map.getLayer(id)) map.removeLayer(id);
      if (map.getSource(RADIO_SRC)) map.removeSource(RADIO_SRC);
      return;
    }
    if (!dataRef.current) return;   // 数据尚未就绪，加载完成后会再次 reconcile
    const before = firstSymbolId(map);
    if (!map.getSource(RADIO_SRC)) {
      map.addSource(RADIO_SRC, { type: "geojson", data: dataRef.current });
    } else {
      (map.getSource(RADIO_SRC) as maplibregl.GeoJSONSource).setData(dataRef.current);
    }
    if (!map.getLayer(RADIO_LAYER)) {
      map.addLayer({
        id: RADIO_LAYER, type: "circle", source: RADIO_SRC,
        paint: {
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 2, 2.4, 6, 4, 10, 6],
          "circle-color": "#44ff88",
          "circle-opacity": 0.9,
          "circle-stroke-color": "#04120a",
          "circle-stroke-width": 1,
        },
      }, before);
    }
    if (!map.getLayer(RADIO_LABEL)) {
      map.addLayer({
        id: RADIO_LABEL, type: "symbol", source: RADIO_SRC,
        minzoom: 6,
        layout: {
          "text-field": ["get", "name"],
          "text-size": 10,
          "text-offset": [0, 1.1],
          "text-anchor": "top",
          "text-font": ["Open Sans Regular", "Noto Sans Regular"],
          "text-allow-overlap": false,
        },
        paint: {
          "text-color": "#bfeed2", "text-halo-color": "#04120a", "text-halo-width": 1.4,
        },
      });
    }
  }, [map]);

  // 激活时惰性拉取数据，再 reconcile
  useEffect(() => {
    if (!map) return;
    if (active) load().then(reconcile);
    else reconcile();
  }, [map, active, load, reconcile]);

  useEffect(() => {
    if (!map) return;
    reconcile();
    // 故意不加 idle 兜底：reconcile 在 source 已存在时无条件 setData，
    // 若加 idle 会形成 idle→reconcile→setData→(渲染新帧)→idle→… 的刷新死循环。
    map.on("styledata", reconcile);
    return () => {
      map.off("styledata", reconcile);
      try {
        for (const id of [RADIO_LABEL, RADIO_LAYER]) if (map.getLayer(id)) map.removeLayer(id);
        if (map.getSource(RADIO_SRC)) map.removeSource(RADIO_SRC);
      } catch { /* */ }
    };
  }, [map, reconcile]);

  return null;
}
