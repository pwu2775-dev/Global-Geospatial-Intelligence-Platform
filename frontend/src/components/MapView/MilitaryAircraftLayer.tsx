/** 实时军用航空器图层（公开 ADS-B / adsb.lol）。轮询 + 方向三角符号。 */

import { useEffect, useRef, useCallback } from "react";
import maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useMapStore } from "../../store/mapStore";
import apiClient from "../../api/client";

const SRC = "ggip-mil-ac";
const LYR = "ggip-mil-ac-layer";

export default function MilitaryAircraftLayer() {
  const map = useMap();
  const on = useMapStore((s) => s.activeLayerIds.has("mil-aircraft"));
  const onRef = useRef(on); onRef.current = on;
  const dataRef = useRef<GeoJSON.FeatureCollection>({ type: "FeatureCollection", features: [] });
  const popupRef = useRef<maplibregl.Popup | null>(null);

  const remove = useCallback(() => {
    if (!map) return;
    if (map.getLayer(LYR)) map.removeLayer(LYR);
    if (map.getSource(SRC)) map.removeSource(SRC);
  }, [map]);

  const reconcile = useCallback(() => {
    if (!map) return;
    if (!onRef.current) { remove(); return; }
    if (!map.isStyleLoaded()) return;
    const src = map.getSource(SRC) as maplibregl.GeoJSONSource | undefined;
    if (src) { src.setData(dataRef.current); return; }
    map.addSource(SRC, { type: "geojson", data: dataRef.current });
    map.addLayer({
      id: LYR, type: "symbol", source: SRC,
      layout: {
        "text-field": "▲",
        "text-font": ["Open Sans Regular", "Arial Unicode MS Regular"],
        "text-size": 15,
        "text-rotate": ["get", "track"],
        "text-rotation-alignment": "map",
        "text-allow-overlap": true, "text-ignore-placement": true,
      },
      paint: { "text-color": "#ffb020", "text-halo-color": "rgba(0,0,0,0.8)", "text-halo-width": 1.1 },
    });
  }, [map, remove]);

  // 轮询
  useEffect(() => {
    if (!map || !on) { if (!on) { dataRef.current = { type: "FeatureCollection", features: [] }; remove(); } return; }
    let alive = true;
    const load = () => apiClient.get<GeoJSON.FeatureCollection>("/osint/mil-aircraft", { timeout: 25000 })
      .then((r) => { if (alive) { dataRef.current = r.data; reconcile(); } })
      .catch((e) => console.warn("mil-aircraft:", e));
    load();
    const t = setInterval(load, 30000);
    return () => { alive = false; clearInterval(t); };
  }, [map, on, reconcile, remove]);

  // 稳定订阅 + 点击
  useEffect(() => {
    if (!map) return;
    reconcile();
    map.on("styledata", reconcile);   // 不监听 idle：reconcile 会 setData，监听 idle 会死循环闪烁
    const onClick = (e: maplibregl.MapLayerMouseEvent) => {
      const f = e.features?.[0]; if (!f) return;
      const p = f.properties as any;
      popupRef.current?.remove();
      popupRef.current = new maplibregl.Popup({ offset: 8, maxWidth: "240px" })
        .setLngLat((f.geometry as GeoJSON.Point).coordinates as [number, number])
        .setHTML(`
          <div class="ggip-popup-inner">
            <div class="popup-title">${p.flight || p.hex || "军用航空器"}</div>
            <div class="row"><span class="label">机型</span><span class="val">${p.type ?? "—"}</span></div>
            <div class="row"><span class="label">HEX</span><span class="val">${(p.hex || "").toUpperCase()}</span></div>
            <div class="row"><span class="label">高度</span><span class="val">${p.alt != null ? p.alt + " ft" : "—"}</span></div>
            <div class="row"><span class="label">地速</span><span class="val">${p.gs != null ? Math.round(p.gs) + " kt" : "—"}</span></div>
          </div>`)
        .addTo(map);
    };
    map.on("click", LYR, onClick);
    return () => {
      map.off("styledata", reconcile);
      map.off("click", LYR, onClick); remove();
    };
  }, [map, reconcile, remove]);

  return null;
}
