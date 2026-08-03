/**
 * 地图短波接收站图层（broadcast-hfsdr）：全球在线 KiwiSDR 接收机（约 800 台）。
 * 颜色区分可用/满员；点击某站 → 右侧详情展示状态并提供按频率调谐的直达链接。
 * 数据：后端 /hf/receivers（社区聚合列表，无需密钥）。
 *
 * 注意：KiwiSDR 音频走各站自身 WebSocket 客户端，无普通 HTTP 流，故不接入内置播放器。
 */

import { useEffect, useRef, useCallback } from "react";
import maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useMapStore } from "../../store/mapStore";
import apiClient from "../../api/client";

export const HF_SRC = "broadcast-hfsdr-src";
export const HF_LAYER = "broadcast-hfsdr-flyr";
export const HF_LABEL = "broadcast-hfsdr-label";
export const HF_PICK_LAYERS = [HF_LAYER];

export interface HFReceiver {
  id: string; name: string; loc: string; lat: number; lon: number;
  grid?: string; asl?: number; antenna?: string;
  users: number; users_max: number; full: boolean; snr: number;
  band_lo_khz: number; band_hi_khz: number; url: string;
  distance_km?: number;
}

function toGeoJSON(rx: HFReceiver[]): GeoJSON.FeatureCollection {
  return {
    type: "FeatureCollection",
    features: rx
      .filter((r) => r.lat != null && r.lon != null && r.url)
      .map((r) => ({
        type: "Feature",
        geometry: { type: "Point", coordinates: [Number(r.lon), Number(r.lat)] },
        properties: {
          id: r.id, name: r.name, loc: r.loc, url: r.url,
          users: r.users, users_max: r.users_max, full: r.full ? 1 : 0,
          snr: r.snr, antenna: r.antenna ?? "", grid: r.grid ?? "", asl: r.asl ?? 0,
          band_lo_khz: r.band_lo_khz, band_hi_khz: r.band_hi_khz,
        },
      })),
  };
}

function firstSymbolId(map: maplibregl.Map): string | undefined {
  try { for (const l of map.getStyle().layers ?? []) if (l.type === "symbol") return l.id; }
  catch { /* */ }
  return undefined;
}

export default function HFReceiverLayer() {
  const map = useMap();
  const active = useMapStore((s) => s.activeLayerIds.has("broadcast-hfsdr"));
  const dataRef = useRef<GeoJSON.FeatureCollection | null>(null);
  const loadingRef = useRef(false);

  const load = useCallback(async () => {
    if (dataRef.current || loadingRef.current) return;
    loadingRef.current = true;
    try {
      const r = await apiClient.get("/hf/receivers", { params: { limit: 900 } });
      dataRef.current = toGeoJSON(r.data?.receivers ?? []);
    } catch {
      dataRef.current = { type: "FeatureCollection", features: [] };
    } finally {
      loadingRef.current = false;
    }
  }, []);

  const reconcile = useCallback(() => {
    if (!map || !map.isStyleLoaded()) return;
    const on = useMapStore.getState().activeLayerIds.has("broadcast-hfsdr");
    if (!on) {
      for (const id of [HF_LABEL, HF_LAYER]) if (map.getLayer(id)) map.removeLayer(id);
      if (map.getSource(HF_SRC)) map.removeSource(HF_SRC);
      return;
    }
    if (!dataRef.current) return;   // 数据尚未就绪，加载完成后会再次 reconcile
    const before = firstSymbolId(map);
    if (!map.getSource(HF_SRC)) {
      map.addSource(HF_SRC, { type: "geojson", data: dataRef.current });
    } else {
      (map.getSource(HF_SRC) as maplibregl.GeoJSONSource).setData(dataRef.current);
    }
    if (!map.getLayer(HF_LAYER)) {
      map.addLayer({
        id: HF_LAYER, type: "circle", source: HF_SRC,
        paint: {
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 2, 2.6, 6, 4.4, 10, 6.5],
          // 可用=琥珀（短波/无线电意象），满员=暗灰
          "circle-color": ["case", ["==", ["get", "full"], 1], "#5c5140", "#ffb648"],
          "circle-opacity": 0.92,
          "circle-stroke-color": "#140d02",
          "circle-stroke-width": 1,
        },
      }, before);
    }
    if (!map.getLayer(HF_LABEL)) {
      map.addLayer({
        id: HF_LABEL, type: "symbol", source: HF_SRC,
        minzoom: 5,
        layout: {
          "text-field": ["get", "loc"],
          "text-size": 10,
          "text-offset": [0, 1.1],
          "text-anchor": "top",
          "text-font": ["Open Sans Regular", "Noto Sans Regular"],
          "text-allow-overlap": false,
        },
        paint: {
          "text-color": "#ffd9a0", "text-halo-color": "#140d02", "text-halo-width": 1.4,
        },
      });
    }
  }, [map]);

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
        for (const id of [HF_LABEL, HF_LAYER]) if (map.getLayer(id)) map.removeLayer(id);
        if (map.getSource(HF_SRC)) map.removeSource(HF_SRC);
      } catch { /* */ }
    };
  }, [map, reconcile]);

  return null;
}
