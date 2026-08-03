/**
 * Overpass 查询结果图层（对标 overpass-turbo）——渲染 dataStore.overpass 的 GeoJSON：
 *  - 面/线/点 三类几何分别着色，点击弹窗显示 OSM 标签
 * 数据由「OSM 查询」面板写入 store；本组件只负责渲染。
 */

import { useEffect, useRef, useCallback } from "react";
import maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useDataStore } from "../../store/dataStore";
import { useMapStore } from "../../store/mapStore";
import { esc, row } from "../../utils/html";

const SRC = "ggip-overpass-src";
const FILL = "ggip-op-fill";
const LINE = "ggip-op-line";
const PT = "ggip-op-pt";
export const OVERPASS_PICK_LAYERS = [PT, LINE, FILL];
const EMPTY: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };

export default function OverpassLayer() {
  const map = useMap();
  const overpass = useDataStore((s) => s.overpass);
  const opRef = useRef(overpass); opRef.current = overpass;
  const popupRef = useRef<maplibregl.Popup | null>(null);

  const reconcile = useCallback(() => {
    if (!map || !map.isStyleLoaded()) return;
    const data = opRef.current;
    const want = !!(data && data.features.length);
    if (want && !map.getLayer(PT)) {
      try {
        if (!map.getSource(SRC)) map.addSource(SRC, { type: "geojson", data: data || EMPTY });
        map.addLayer({
          id: FILL, type: "fill", source: SRC,
          filter: ["==", ["geometry-type"], "Polygon"],
          paint: { "fill-color": "#ffb300", "fill-opacity": 0.18 },
        } as any);
        map.addLayer({
          id: LINE, type: "line", source: SRC,
          filter: ["!=", ["geometry-type"], "Point"],
          paint: { "line-color": "#ffb300", "line-width": 2, "line-opacity": 0.85 },
        } as any);
        map.addLayer({
          id: PT, type: "circle", source: SRC,
          filter: ["==", ["geometry-type"], "Point"],
          paint: {
            "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, 3.5, 12, 6],
            "circle-color": "#ffb300", "circle-opacity": 0.85,
            "circle-stroke-color": "#1a1200", "circle-stroke-width": 1,
          },
        } as any);
      } catch { /* */ }
    } else if (!want && map.getLayer(PT)) {
      for (const id of [PT, LINE, FILL]) if (map.getLayer(id)) map.removeLayer(id);
      if (map.getSource(SRC)) map.removeSource(SRC);
    } else if (want && map.getSource(SRC)) {
      (map.getSource(SRC) as maplibregl.GeoJSONSource).setData(data || EMPTY);
    }
  }, [map]);

  useEffect(() => {
    if (!map) return;
    reconcile();
    // 故意不加 idle 兜底：reconcile 在 want 且 source 已存在时无条件 setData，
    // 若加 idle 会形成 idle→reconcile→setData→(渲染新帧)→idle→… 的刷新死循环。
    map.on("styledata", reconcile);

    const boxAround = (pt: maplibregl.Point, pad: number): [maplibregl.PointLike, maplibregl.PointLike] =>
      [[pt.x - pad, pt.y - pad], [pt.x + pad, pt.y + pad]];
    const onClick = (e: maplibregl.MapMouseEvent) => {
      const ms = useMapStore.getState();
      if (ms.measureMode !== "off" || ms.queryMode !== "off") return;
      const layers = OVERPASS_PICK_LAYERS.filter((id) => map.getLayer(id));
      if (!layers.length) return;
      const feats = map.queryRenderedFeatures(boxAround(e.point, 5), { layers });
      if (!feats.length) return;
      const p = feats[0].properties as any;
      // OSM 标签的键与值均为全球任何人可编辑，务必转义后再进 HTML
      const title = p.name || p.amenity || p.shop || p.man_made || p.military || "OSM 要素";
      const rows = Object.keys(p).slice(0, 12)
        .map((k) => row(k, String(p[k]).slice(0, 40))).join("");
      popupRef.current?.remove();
      popupRef.current = new maplibregl.Popup({ offset: 8, maxWidth: "280px" })
        .setLngLat(e.lngLat)
        .setHTML(`<div class="ggip-popup-inner"><div class="popup-title">${esc(title)}</div>${rows}<div style="font-size:9px;color:var(--text-3);margin-top:6px">Overpass · OSM</div></div>`)
        .addTo(map);
    };
    map.on("click", onClick);

    return () => {
      map.off("styledata", reconcile);
      map.off("click", onClick);
      popupRef.current?.remove();
      for (const id of [PT, LINE, FILL]) { try { if (map.getLayer(id)) map.removeLayer(id); } catch { /* */ } }
      try { if (map.getSource(SRC)) map.removeSource(SRC); } catch { /* */ }
    };
  }, [map, reconcile]);

  useEffect(() => { reconcile(); }, [overpass, reconcile]);

  return null;
}
