/** 实时军用航空器图层（公开 ADS-B / adsb.lol）。轮询 + 方向三角符号。 */

import { useEffect, useRef, useCallback } from "react";
import maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useMapStore } from "../../store/mapStore";
import apiClient from "../../api/client";
import { esc, row } from "../../utils/html";
import { showSharedPopup, closeSharedPopup } from "../../utils/sharedPopup";
import { usePolling } from "../../hooks/usePolling";

const SRC = "ggip-mil-ac";
const LYR = "ggip-mil-ac-layer";
const POPUP_OWNER = "mil-aircraft";

export default function MilitaryAircraftLayer() {
  const map = useMap();
  const on = useMapStore((s) => s.activeLayerIds.has("mil-aircraft"));
  const onRef = useRef(on); onRef.current = on;
  const dataRef = useRef<GeoJSON.FeatureCollection>({ type: "FeatureCollection", features: [] });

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

  // 轮询（图层关闭或页面不可见时不发请求）
  const aliveRef = useRef(true);
  useEffect(() => {
    aliveRef.current = true;
    if (!map || !on) { if (!on) { dataRef.current = { type: "FeatureCollection", features: [] }; remove(); } }
    return () => { aliveRef.current = false; };
  }, [map, on, remove]);

  const load = useCallback(() => {
    apiClient.get<GeoJSON.FeatureCollection>("/osint/mil-aircraft", { timeout: 25000 })
      .then((r) => { if (aliveRef.current) { dataRef.current = r.data; reconcile(); } })
      .catch((e) => console.warn("mil-aircraft:", e));
  }, [reconcile]);

  usePolling(load, 30000, { enabled: !!map && on });

  // 稳定订阅 + 点击
  useEffect(() => {
    if (!map) return;
    reconcile();
    map.on("styledata", reconcile);   // 不监听 idle：reconcile 会 setData，监听 idle 会死循环闪烁
    const onClick = (e: maplibregl.MapLayerMouseEvent) => {
      const f = e.features?.[0]; if (!f) return;
      const p = f.properties as any;
      showSharedPopup(map, (f.geometry as GeoJSON.Point).coordinates as [number, number],
        `
          <div class="ggip-popup-inner">
            <div class="popup-title">${esc(p.flight || p.hex || "军用航空器")}</div>
            ${row("机型", p.type)}
            ${row("HEX", (p.hex || "").toUpperCase())}
            ${row("高度", p.alt != null ? `${p.alt} ft` : null)}
            ${row("地速", p.gs != null ? `${Math.round(p.gs)} kt` : null)}
          </div>`,
        POPUP_OWNER, { offset: 8, maxWidth: "240px" });
    };
    map.on("click", LYR, onClick);
    return () => {
      map.off("styledata", reconcile);
      map.off("click", LYR, onClick); closeSharedPopup(POPUP_OWNER); remove();
    };
  }, [map, reconcile, remove]);

  return null;
}
