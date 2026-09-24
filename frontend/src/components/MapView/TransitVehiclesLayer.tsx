/** Transitland 实时车辆位置：图层开启且选中信源时每分钟刷新。 */

import { useCallback, useEffect, useRef } from "react";
import type maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { usePolling } from "../../hooks/usePolling";
import { useReconcile } from "../../hooks/useReconcile";
import { useMapStore } from "../../store/mapStore";
import { useTransitStore } from "../../store/transitStore";
import apiClient from "../../api/client";
import { styleReady } from "../../utils/styleReady";

const SRC = "ggip-transit-vehicles-src";
const POINT = "ggip-transit-vehicles-point";
const EMPTY: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };
type VehiclesResponse = GeoJSON.FeatureCollection & { meta?: { has_realtime?: boolean } };

export default function TransitVehiclesLayer() {
  const map = useMap();
  const active = useMapStore((s) => s.activeLayerIds.has("transit-vehicles"));
  const selectedFeedId = useTransitStore((s) => s.selectedFeedId);
  const vehicles = useTransitStore((s) => s.vehicles);
  const setVehicles = useTransitStore((s) => s.setVehicles);
  const setHasRealtime = useTransitStore((s) => s.setHasRealtime);
  const dataRef = useRef({ active, data: EMPTY as GeoJSON.FeatureCollection });
  dataRef.current = {
    active,
    data: {
      type: "FeatureCollection",
      features: (vehicles?.features ?? []).filter((feature) => feature.geometry?.type === "Point"),
    },
  };

  const loadVehicles = useCallback(() => {
    if (!selectedFeedId) return;
    void apiClient.get<VehiclesResponse>("/transport/transit/feed-vehicles", { params: { feed_id: selectedFeedId } })
      .then(({ data }) => {
        setVehicles(data);
        setHasRealtime(data.meta?.has_realtime ?? false);
      })
      .catch(() => {});
  }, [selectedFeedId, setHasRealtime, setVehicles]);
  usePolling(loadVehicles, 60 * 1000, { enabled: active && !!selectedFeedId });

  const reconcile = useCallback(() => {
    if (!map || !styleReady(map)) return;
    if (!dataRef.current.active) {
      if (map.getLayer(POINT)) map.removeLayer(POINT);
      if (map.getSource(SRC)) map.removeSource(SRC);
      return;
    }
    if (!map.getSource(SRC)) map.addSource(SRC, { type: "geojson", data: dataRef.current.data });
    if (!map.getLayer(POINT)) map.addLayer({
      id: POINT, type: "circle", source: SRC,
      paint: { "circle-radius": 5, "circle-color": "#ffb23b", "circle-stroke-color": "#fff", "circle-stroke-width": 1 },
    } as any);
    (map.getSource(SRC) as maplibregl.GeoJSONSource | undefined)?.setData(dataRef.current.data);
  }, [map]);

  useReconcile(map, reconcile);
  useEffect(() => { reconcile(); }, [reconcile, active, vehicles]);
  useEffect(() => () => {
    if (!map) return;
    try { if (map.getLayer(POINT)) map.removeLayer(POINT); } catch { /* style reset */ }
    try { if (map.getSource(SRC)) map.removeSource(SRC); } catch { /* style reset */ }
  }, [map]);

  return null;
}
