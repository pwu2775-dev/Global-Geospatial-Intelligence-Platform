/** OSM 红绿灯位置（road-signals）：仅位置，绝不暗示实时相位。 */

import { useCallback, useEffect, useRef, useState } from "react";
import { useCatalog } from "../../i18n/catalog";
import { BANNER } from "../../i18n/catalogs/banner";
import { useNotice } from "../../hooks/useNotice";
import maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useMapStore } from "../../store/mapStore";
import { useReconcile } from "../../hooks/useReconcile";
import apiClient from "../../api/client";
import { showSharedPopup, closeSharedPopup } from "../../utils/sharedPopup";
import { styleReady } from "../../utils/styleReady";
import { syncGeoJSONData } from "../../utils/mapSourceSync";
import { textOf, fill } from "../../i18n/catalog";
import { currentLanguage } from "../../i18n/store";
import { P6A_MAP_SMALL } from "../../i18n/catalogs/p6aMapSmall";

/** 本地失败哨兵：渲染时换成当前语言的文案。 */
const SIGNALS_FAILED = "__signals_failed__";

const SRC = "ggip-traffic-signals";
const POINTS = "ggip-traffic-signals-points";
const OWNER = "traffic-signals";
const MIN_ZOOM = 14;
const EMPTY: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };

const tx = (id: string, v?: Record<string, string | number>) => {
  const s = textOf(currentLanguage(), P6A_MAP_SMALL[id], "p6aMapSmall", id);
  return v ? fill(s, v) : s;
};

function queryForBounds(bounds: maplibregl.LngLatBounds): string {
  const bbox = [bounds.getSouth(), bounds.getWest(), bounds.getNorth(), bounds.getEast()]
    .map((value) => value.toFixed(5)).join(",");
  return `[out:json][timeout:25];(node["highway"="traffic_signals"](${bbox}););out geom;`;
}

export default function TrafficSignalsLayer() {
  const map = useMap();
  const active = useMapStore((s) => s.activeLayerIds.has("road-signals"));
  const [fc, setFc] = useState<GeoJSON.FeatureCollection>(EMPTY);
  const [error, setError] = useState("");
  const dataRef = useRef({ active, fc });
  dataRef.current = { active, fc };
  const inflightRef = useRef<AbortController | null>(null);

  const reconcile = useCallback(() => {
    if (!map || !styleReady(map)) return;
    if (!dataRef.current.active) {
      if (map.getLayer(POINTS)) map.removeLayer(POINTS);
      if (map.getSource(SRC)) map.removeSource(SRC);
      return;
    }
    if (!map.getSource(SRC)) map.addSource(SRC, { type: "geojson", data: dataRef.current.fc });
    if (!map.getLayer(POINTS)) map.addLayer({
      id: POINTS, type: "circle", source: SRC,
      paint: {
        "circle-radius": 3,
        "circle-color": "#ffd23b",
        "circle-stroke-color": "#4d3d05",
        "circle-stroke-width": 0.6,
        "circle-opacity": 0.95,
      },
    } as any);
    syncGeoJSONData(map.getSource(SRC) as maplibregl.GeoJSONSource | undefined, dataRef.current.fc);
  }, [map]);

  useReconcile(map, reconcile);
  useEffect(() => { reconcile(); }, [active, fc, reconcile]);

  const fetchForViewport = useCallback(() => {
    if (!map || !active) return;
    if (map.getZoom() < MIN_ZOOM) {
      setFc(EMPTY);
      setError("");
      return;
    }
    // 与事故图层一致：视野移动不取消既有请求，避免频繁中断慢 Overpass 查询。
    if (inflightRef.current) return;
    const controller = new AbortController();
    inflightRef.current = controller;
    setError("");
    apiClient.post<GeoJSON.FeatureCollection>("/osint/overpass", { query: queryForBounds(map.getBounds()) }, {
      signal: controller.signal,
      timeout: 120000,
    }).then((response) => {
      // 不取消在途 Overpass 请求，但低缩放级别不能被晚到响应重新填回海量点位。
      if (!controller.signal.aborted && dataRef.current.active && map.getZoom() >= MIN_ZOOM) {
        setFc(response.data?.type === "FeatureCollection" ? response.data : EMPTY);
      }
    }).catch((err: unknown) => {
      if (!controller.signal.aborted) {
        const detail = (err as { response?: { data?: { detail?: string; error?: string } } })?.response?.data;
        setError(detail?.detail || detail?.error || SIGNALS_FAILED);
      }
    }).finally(() => {
      if (inflightRef.current === controller) inflightRef.current = null;
    });
  }, [active, map]);

  useEffect(() => {
    if (!map || !active) return;
    fetchForViewport();
    const onViewportEnd = () => fetchForViewport();
    map.on("moveend", onViewportEnd);
    map.on("zoomend", onViewportEnd);
    return () => {
      map.off("moveend", onViewportEnd);
      map.off("zoomend", onViewportEnd);
    };
  }, [map, active, fetchForViewport]);

  useEffect(() => {
    if (!map || !active) return;
    const onClick = (event: maplibregl.MapLayerMouseEvent) => {
      showSharedPopup(map, event.lngLat, `
        <div class="ggip-popup-inner">
          <div class="popup-title">${tx("signalsPopupTitle")}</div>
          <div style="font-size:10px;line-height:1.55;opacity:.8">${tx("signalsPopupNote")}</div>
        </div>`, OWNER, { offset: 8, maxWidth: "220px" });
    };
    map.on("click", POINTS, onClick);
    return () => { try { map.off("click", POINTS, onClick); } catch { /* style reset */ } closeSharedPopup(OWNER); };
  }, [map, active]);

  useEffect(() => () => {
    if (!map) return;
    inflightRef.current?.abort();
    closeSharedPopup(OWNER);
    try { if (map.getLayer(POINTS)) map.removeLayer(POINTS); } catch { /* style reset */ }
    try { if (map.getSource(SRC)) map.removeSource(SRC); } catch { /* style reset */ }
  }, [map]);

  // Overpass 查询失败等错误统一走右下角通知横幅
  const tb = useCatalog(BANNER, "banner");
  useNotice("traffic-signals-error", active && error ? (error === SIGNALS_FAILED ? tb("signalsFailed") : error) : null, { tone: "error" });
  return null;
}
