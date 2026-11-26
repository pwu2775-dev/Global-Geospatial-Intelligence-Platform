/** TomTom 事故、施工与封路图层（road-incidents）。 */

import { useCallback, useEffect, useRef } from "react";
import { useCatalog } from "../../i18n/catalog";
import { BANNER } from "../../i18n/catalogs/banner";
import { P6A_MAP_LAYERS } from "../../i18n/catalogs/p6aMapLayers";
import { useNotice } from "../../hooks/useNotice";
import maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useMapStore } from "../../store/mapStore";
import { useTrafficIncidentsStore } from "../../store/trafficIncidentsStore";
import { useReconcile } from "../../hooks/useReconcile";
import apiClient from "../../api/client";
import { layerStatus } from "../../store/layerStatusStore";
import { esc } from "../../utils/html";
import { showSharedPopup, closeSharedPopup } from "../../utils/sharedPopup";
import type { TrafficIncident } from "../../types";
import { styleReady } from "../../utils/styleReady";
import { syncGeoJSONData } from "../../utils/mapSourceSync";

const SRC = "ggip-traffic-incidents";
const POINTS = "ggip-traffic-incidents-points";
const LINES = "ggip-traffic-incidents-lines";
const PICK_LAYERS = [POINTS, LINES];
const OWNER = "traffic-incidents";
const MIN_ZOOM = 7;
const HALF_SPAN_DEG = 0.7;

type BBox = [number, number, number, number]; // south, west, north, east

function containsBBox(outer: BBox, inner: BBox): boolean {
  return outer[0] <= inner[0] && outer[1] <= inner[1] && outer[2] >= inner[2] && outer[3] >= inner[3];
}

function requestBBox(bounds: maplibregl.LngLatBounds): BBox {
  const center = bounds.getCenter();
  const q = (value: number) => Math.round(value * 100) / 100;
  return [
    Math.max(-90, q(center.lat - HALF_SPAN_DEG)),
    Math.max(-180, q(center.lng - HALF_SPAN_DEG)),
    Math.min(90, q(center.lat + HALF_SPAN_DEG)),
    Math.min(180, q(center.lng + HALF_SPAN_DEG)),
  ];
}

function colorExpression() {
  return [
    "match", ["coalesce", ["get", "magnitude_of_delay"], 0],
    1, "#ffd08a", 2, "#ff9d3b", 3, "#ef4b3e", 4, "#8f1d2c", "#88919b",
  ];
}

function toFeatureCollection(incidents: TrafficIncident[]): GeoJSON.FeatureCollection {
  return {
    type: "FeatureCollection",
    features: incidents.map((incident) => ({
      type: "Feature" as const,
      geometry: incident.geometry,
      properties: {
        id: incident.id,
        icon_category_zh: incident.icon_category_zh,
        magnitude_of_delay: incident.magnitude_of_delay,
        magnitude_of_delay_zh: incident.magnitude_of_delay_zh,
        delay_s: incident.delay_s,
        description: incident.description,
      },
    })),
  };
}

export default function TrafficIncidentsLayer() {
  const map = useMap();
  const active = useMapStore((s) => s.activeLayerIds.has("road-incidents"));
  const incidents = useTrafficIncidentsStore((s) => s.incidents);
  const configured = useTrafficIncidentsStore((s) => s.configured);
  const tx = useCatalog(P6A_MAP_LAYERS, "p6aMapLayers");
  const setIncidents = useTrafficIncidentsStore((s) => s.setIncidents);
  const setConfigured = useTrafficIncidentsStore((s) => s.setConfigured);
  const dataRef = useRef({ active, data: toFeatureCollection(incidents) });
  dataRef.current = { active, data: toFeatureCollection(incidents) };
  const fetchedBBoxRef = useRef<BBox | null>(null);
  const inflightRef = useRef<AbortController | null>(null);

  const reconcile = useCallback(() => {
    if (!map || !styleReady(map)) return;
    if (!dataRef.current.active) {
      for (const id of [LINES, POINTS]) if (map.getLayer(id)) map.removeLayer(id);
      if (map.getSource(SRC)) map.removeSource(SRC);
      return;
    }
    if (!map.getSource(SRC)) map.addSource(SRC, { type: "geojson", data: dataRef.current.data });
    if (!map.getLayer(LINES)) map.addLayer({
      id: LINES, type: "line", source: SRC,
      filter: ["in", ["geometry-type"], ["literal", ["LineString", "MultiLineString"]]],
      paint: { "line-color": colorExpression(), "line-width": 4, "line-opacity": 0.9 },
    } as any);
    if (!map.getLayer(POINTS)) map.addLayer({
      id: POINTS, type: "circle", source: SRC,
      filter: ["==", ["geometry-type"], "Point"],
      paint: {
        "circle-radius": 6,
        "circle-color": colorExpression(),
        "circle-opacity": 0.9,
        "circle-stroke-color": "#fff4e5",
        "circle-stroke-width": 1,
      },
    } as any);
    syncGeoJSONData(map.getSource(SRC) as maplibregl.GeoJSONSource | undefined, dataRef.current.data);
  }, [map]);

  useReconcile(map, reconcile);
  useEffect(() => { reconcile(); }, [active, incidents, reconcile]);

  const fetchForViewport = useCallback(() => {
    if (!map || !active) return;
    if (map.getZoom() < MIN_ZOOM) {
      fetchedBBoxRef.current = null;
      setIncidents([]);
      return;
    }
    const requested = requestBBox(map.getBounds());
    const prev = fetchedBBoxRef.current;
    if (prev && containsBBox(prev, requested)) return;
    // 慢上游请求在移动地图时不中断，完成后下一次 moveend 再按新视野补拉。
    if (inflightRef.current) return;
    const controller = new AbortController();
    inflightRef.current = controller;
    layerStatus.loading("road-incidents");
    apiClient.get("/map/traffic-incidents", {
      params: { south: requested[0], west: requested[1], north: requested[2], east: requested[3] },
      signal: controller.signal,
      timeout: 120000,
    }).then((response) => {
      // 请求不中断，但缩小/关闭期间返回的旧视野数据不能越过门控重新渲染。
      if (controller.signal.aborted || !dataRef.current.active || map.getZoom() < MIN_ZOOM) return;
      const data = response.data ?? {};
      const nextConfigured = data.meta?.configured !== false;
      setConfigured(nextConfigured);
      setIncidents(nextConfigured ? (data.incidents ?? []) : []);
      fetchedBBoxRef.current = requested;
      if (!nextConfigured) {
        layerStatus.empty("road-incidents", tx("trafficStatusUnconfigured"));
      } else if (!(data.incidents ?? []).length) {
        layerStatus.empty("road-incidents", tx("trafficStatusEmpty"));
      }
    }).catch(() => {
      // 失败态由 endpoint→layer 注册表和 axios 拦截器显示；保留当前结果避免闪空。
    }).finally(() => {
      if (inflightRef.current === controller) inflightRef.current = null;
    });
  }, [active, map, setConfigured, setIncidents]);

  useEffect(() => {
    if (!map || !active) return;
    fetchForViewport();
    const onMoveEnd = () => fetchForViewport();
    map.on("moveend", onMoveEnd);
    return () => { map.off("moveend", onMoveEnd); };
  }, [map, active, fetchForViewport]);

  useEffect(() => {
    if (!map || !active) return;
    const onClick = (event: maplibregl.MapLayerMouseEvent) => {
      const props = (event.features?.[0]?.properties ?? {}) as Record<string, unknown>;
      const delay = props.delay_s == null ? Number.NaN : Number(props.delay_s);
      const delayRow = Number.isFinite(delay)
        ? `<div class="row"><span class="label">${tx("trafficRowDelay")}</span><span class="val">${Math.round(delay / 60)}${tx("trafficMinutes")}</span></div>` : "";
      showSharedPopup(map, event.lngLat, `
        <div class="ggip-popup-inner">
          <div class="popup-title">${tx("trafficPopupTitle")}</div>
          ${props.icon_category_zh ? `<div class="row"><span class="label">${tx("trafficRowType")}</span><span class="val">${esc(String(props.icon_category_zh))}</span></div>` : ""}
          ${props.magnitude_of_delay_zh ? `<div class="row"><span class="label">${tx("trafficRowLevel")}</span><span class="val">${esc(String(props.magnitude_of_delay_zh))}</span></div>` : ""}
          ${delayRow}
          ${props.description ? `<div style="margin-top:6px;font-size:10px;line-height:1.55">${esc(String(props.description))}</div>` : ""}
        </div>`, OWNER, { offset: 10, maxWidth: "300px" });
    };
    for (const layer of PICK_LAYERS) map.on("click", layer, onClick);
    return () => {
      closeSharedPopup(OWNER);
      for (const layer of PICK_LAYERS) { try { map.off("click", layer, onClick); } catch { /* style reset */ } }
    };
  }, [map, active]);

  useEffect(() => () => {
    if (!map) return;
    inflightRef.current?.abort();
    closeSharedPopup(OWNER);
    for (const id of [LINES, POINTS]) { try { if (map.getLayer(id)) map.removeLayer(id); } catch { /* style reset */ } }
    try { if (map.getSource(SRC)) map.removeSource(SRC); } catch { /* style reset */ }
  }, [map]);

  // 未配置提示统一走右下角通知横幅
  const tb = useCatalog(BANNER, "banner");
  useNotice("traffic-incidents-unconfigured", active && !configured ? tb("trafficUnconfigured") : null, { tone: "warn" });
  return null;
}
