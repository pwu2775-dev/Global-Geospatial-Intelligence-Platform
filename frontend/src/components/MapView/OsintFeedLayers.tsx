/** OSINT 矢量信源 — USGS 地震（按震级着色/缩放，点击详情）。 */

import { useEffect } from "react";
import maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useMapStore } from "../../store/mapStore";
import apiClient from "../../api/client";

const Q_SRC = "ggip-quakes";
const Q_LYR = "ggip-quakes-layer";

export default function OsintFeedLayers() {
  const map = useMap();
  const showQuakes = useMapStore((s) => s.activeLayerIds.has("osint-quakes"));

  useEffect(() => {
    if (!map) return;
    let alive = true;
    let popup: maplibregl.Popup | null = null;

    const remove = () => {
      if (map.getLayer(Q_LYR)) map.removeLayer(Q_LYR);
      if (map.getSource(Q_SRC)) map.removeSource(Q_SRC);
    };

    const ensure = (data: GeoJSON.FeatureCollection) => {
      if (!map.isStyleLoaded()) return;
      if (map.getSource(Q_SRC)) { (map.getSource(Q_SRC) as maplibregl.GeoJSONSource).setData(data); return; }
      map.addSource(Q_SRC, { type: "geojson", data });
      map.addLayer({
        id: Q_LYR, type: "circle", source: Q_SRC,
        paint: {
          "circle-radius": ["interpolate", ["linear"], ["get", "mag"], 2, 3, 5, 8, 7, 16, 9, 28],
          "circle-color": ["interpolate", ["linear"], ["get", "mag"],
            2.5, "#f8d040", 4.5, "#f89020", 6, "#f8503a", 7.5, "#d0203a"],
          "circle-opacity": 0.55,
          "circle-stroke-color": "#ffffff",
          "circle-stroke-width": 0.6,
          "circle-stroke-opacity": 0.6,
        },
      });

      const onClick = (e: maplibregl.MapLayerMouseEvent) => {
        const f = e.features?.[0]; if (!f) return;
        const p = f.properties as any;
        const t = p.time ? new Date(Number(p.time)).toLocaleString("zh-CN", { hour12: false }) : "—";
        popup?.remove();
        popup = new maplibregl.Popup({ offset: 10, maxWidth: "260px" })
          .setLngLat((f.geometry as GeoJSON.Point).coordinates as [number, number])
          .setHTML(`
            <div class="ggip-popup-inner">
              <div class="popup-title">M ${Number(p.mag).toFixed(1)} 地震</div>
              <div class="row"><span class="label">地点</span><span class="val">${p.place ?? "—"}</span></div>
              <div class="row"><span class="label">深度</span><span class="val">${p.depth != null ? p.depth.toFixed(0) + " km" : "—"}</span></div>
              <div class="row"><span class="label">时间</span><span class="val">${t}</span></div>
            </div>`)
          .addTo(map);
      };
      map.on("click", Q_LYR, onClick);
    };

    if (showQuakes) {
      apiClient.get("/osint/earthquakes", { params: { period: "day", min_mag: 2.5 } })
        .then((r) => {
          if (!alive) return;
          // USGS GeoJSON → 注入扁平属性
          const fc = r.data as GeoJSON.FeatureCollection;
          for (const f of fc.features) {
            const pr = f.properties as any;
            const g = f.geometry as GeoJSON.Point;
            f.properties = { mag: pr.mag ?? 0, place: pr.place, time: pr.time, depth: g.coordinates?.[2] };
          }
          ensure(fc);
        })
        .catch(() => {});
    } else {
      remove();
    }

    return () => { alive = false; remove(); };
  }, [map, showQuakes]);

  return null;
}
