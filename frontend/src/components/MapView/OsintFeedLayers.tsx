/** OSINT 矢量信源 — USGS 地震（按震级着色/缩放，点击详情）。 */

import { useEffect } from "react";
import maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useMapStore } from "../../store/mapStore";
import apiClient from "../../api/client";
import { row } from "../../utils/html";
import { showSharedPopup, closeSharedPopup } from "../../utils/sharedPopup";

const Q_SRC = "ggip-quakes";
const Q_LYR = "ggip-quakes-layer";
const POPUP_OWNER = "osint-quakes";

export default function OsintFeedLayers() {
  const map = useMap();
  const showQuakes = useMapStore((s) => s.activeLayerIds.has("osint-quakes"));

  useEffect(() => {
    if (!map) return;
    let alive = true;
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
    };

    // 点击处理器只注册这一次，与 ensure() 的调用时机（数据到达才建图层）解耦；
    // 此前把它注册在 ensure() 内部，每次 showQuakes 关闭再打开都会重新建图层、
    // 重新注册一个新的 onClick，而 remove() 从不调用 map.off("click", ...)——
    // 旧的监听器从未被移除，来回切换开关会不断累积。
    const onClick = (e: maplibregl.MapLayerMouseEvent) => {
      const f = e.features?.[0]; if (!f) return;
      const p = f.properties as any;
      const t = p.time ? new Date(Number(p.time)).toLocaleString("zh-CN", { hour12: false }) : "—";
      showSharedPopup(map, (f.geometry as GeoJSON.Point).coordinates as [number, number],
        `
          <div class="ggip-popup-inner">
            <div class="popup-title">M ${Number(p.mag).toFixed(1)} 地震</div>
            ${row("地点", p.place)}
            ${row("深度", p.depth != null ? `${p.depth.toFixed(0)} km` : null)}
            ${row("时间", t)}
          </div>`,
        POPUP_OWNER, { offset: 10, maxWidth: "260px" });
    };
    map.on("click", Q_LYR, onClick);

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

    return () => { alive = false; map.off("click", Q_LYR, onClick); remove(); closeSharedPopup(POPUP_OWNER); };
  }, [map, showQuakes]);

  return null;
}
