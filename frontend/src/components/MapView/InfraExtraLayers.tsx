/**
 * OpenInfraMap 扩展基础设施图层（在已有电网之外补齐）：
 *  - 油气管道 energy-pipelines（petroleum 瓦片）
 *  - 通信网络 infrastructure-telecom（telecoms 瓦片）
 *  - 供水管网 infrastructure-water（water 瓦片）
 * 数据 © OpenStreetMap (ODbL) · 渲染 OpenInfraMap (CC-BY)。瓦片自带分级细化。
 * 稳定订阅 + 幂等协调；点击弹窗。
 */

import { useEffect, useRef, useCallback } from "react";
import maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useMapStore } from "../../store/mapStore";
import { esc, row } from "../../utils/html";

const ATTR = "© OpenStreetMap (ODbL) · OpenInfraMap (CC-BY)";
const tiles = (theme: string) => `https://openinframap.org/map/${theme}/{z}/{x}/{y}.pbf`;

interface ThemeDef {
  toggle: string;           // 图层开关 id
  src: string;              // 矢量源 id
  theme: string;            // OpenInfraMap 主题(瓦片路径)
  layers: any[];            // 该主题下的图层定义(含 source-layer)
  pick: string[];           // 可点击图层(用于弹窗)
}

const DEFS: ThemeDef[] = [
  {
    toggle: "energy-pipelines", src: "ggip-oim-petro", theme: "petroleum",
    pick: ["oim-petro-pipe", "oim-petro-well"],
    layers: [
      { id: "oim-petro-site", type: "fill", "source-layer": "petroleum_site", minzoom: 9,
        paint: { "fill-color": "#d98a3a", "fill-opacity": 0.22, "fill-outline-color": "#f0c090" } },
      { id: "oim-petro-pipe", type: "line", "source-layer": "petroleum_pipeline", minzoom: 3,
        paint: { "line-color": "#d98a3a", "line-opacity": 0.85,
          "line-width": ["interpolate", ["linear"], ["zoom"], 3, 0.6, 10, 2.2] } },
      { id: "oim-petro-well", type: "circle", "source-layer": "petroleum_well", minzoom: 9,
        paint: { "circle-radius": 3, "circle-color": "#e0a050", "circle-opacity": 0.8,
          "circle-stroke-color": "#10161e", "circle-stroke-width": 0.7 } },
    ],
  },
  {
    toggle: "infrastructure-telecom", src: "ggip-oim-telecom", theme: "telecoms",
    pick: ["oim-tel-line", "oim-tel-dc"],
    layers: [
      { id: "oim-tel-line", type: "line", "source-layer": "telecoms_communication_line", minzoom: 4,
        paint: { "line-color": "#3ad0e0", "line-opacity": 0.8, "line-dasharray": [2, 1.5],
          "line-width": ["interpolate", ["linear"], ["zoom"], 4, 0.6, 10, 2] } },
      { id: "oim-tel-dc", type: "circle", "source-layer": "telecoms_data_center", minzoom: 6,
        paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 6, 3, 12, 6],
          "circle-color": "#5fe0ee", "circle-opacity": 0.85,
          "circle-stroke-color": "#0a1a1c", "circle-stroke-width": 0.9 } },
    ],
  },
  {
    toggle: "infrastructure-water", src: "ggip-oim-water", theme: "water",
    pick: ["oim-water-line", "oim-water-pt"],
    layers: [
      { id: "oim-water-poly", type: "fill", "source-layer": "water_reservoir", minzoom: 7,
        paint: { "fill-color": "#4a90d8", "fill-opacity": 0.25, "fill-outline-color": "#a0c8f0" } },
      { id: "oim-water-line", type: "line", "source-layer": "water_pipeline", minzoom: 4,
        paint: { "line-color": "#4a90d8", "line-opacity": 0.8,
          "line-width": ["interpolate", ["linear"], ["zoom"], 4, 0.6, 10, 2] } },
      { id: "oim-water-pt", type: "circle", "source-layer": "water_reservoir_point", minzoom: 8,
        paint: { "circle-radius": 3, "circle-color": "#6aa8e8", "circle-opacity": 0.8,
          "circle-stroke-color": "#0a141e", "circle-stroke-width": 0.7 } },
    ],
  },
];

export const INFRA_EXTRA_PICK_LAYERS = DEFS.flatMap((d) => d.pick);

export default function InfraExtraLayers() {
  const map = useMap();
  const activeIds = useMapStore((s) => s.activeLayerIds);
  const idsRef = useRef(activeIds); idsRef.current = activeIds;
  const popupRef = useRef<maplibregl.Popup | null>(null);

  const reconcile = useCallback(() => {
    if (!map || !map.isStyleLoaded()) return;
    for (const d of DEFS) {
      const on = idsRef.current.has(d.toggle);
      const has = !!map.getLayer(d.layers[0].id);
      if (on && !has) {
        try {
          if (!map.getSource(d.src))
            map.addSource(d.src, { type: "vector", tiles: [tiles(d.theme)], maxzoom: 17, attribution: ATTR } as any);
          for (const l of d.layers) map.addLayer({ ...l, source: d.src } as any);
        } catch { /* */ }
      } else if (!on && has) {
        for (const l of d.layers) if (map.getLayer(l.id)) map.removeLayer(l.id);
        if (map.getSource(d.src)) map.removeSource(d.src);
      }
    }
  }, [map]);

  useEffect(() => {
    if (!map) return;
    reconcile();
    // 仅监听 styledata 有竞态：开关的那一刻 map.isStyleLoaded() 恰好为 false 时会静默失败，
    // 此后未必再有 styledata 补触发；加 idle 作兜底（该函数幂等、无 setData，重复调用安全）。
    map.on("styledata", reconcile);
    map.on("idle", reconcile);

    const boxAround = (pt: maplibregl.Point, pad: number): [maplibregl.PointLike, maplibregl.PointLike] =>
      [[pt.x - pad, pt.y - pad], [pt.x + pad, pt.y + pad]];
    const onClick = (e: maplibregl.MapMouseEvent) => {
      const ms = useMapStore.getState();
      if (ms.measureMode !== "off" || ms.queryMode !== "off") return;
      const layers = INFRA_EXTRA_PICK_LAYERS.filter((id) => map.getLayer(id));
      if (!layers.length) return;
      const feats = map.queryRenderedFeatures(boxAround(e.point, 5), { layers });
      if (!feats.length) return;
      const p = feats[0].properties as any;
      const rows = ["operator", "owner", "material", "usage", "substance", "voltage", "capacity"]
        .filter((k) => p[k]).map((k) => row(k, p[k])).join("");
      popupRef.current?.remove();
      popupRef.current = new maplibregl.Popup({ offset: 8, maxWidth: "260px" })
        .setLngLat(e.lngLat)
        .setHTML(`<div class="ggip-popup-inner"><div class="popup-title">${esc(p.name || "基础设施")}</div>${rows}<div style="font-size:9px;color:var(--text-3);margin-top:6px">OpenInfraMap · OSM</div></div>`)
        .addTo(map);
    };
    map.on("click", onClick);

    return () => {
      map.off("styledata", reconcile); map.off("idle", reconcile);
      map.off("click", onClick);
      popupRef.current?.remove();
      for (const d of DEFS) {
        for (const l of d.layers) { try { if (map.getLayer(l.id)) map.removeLayer(l.id); } catch { /* */ } }
        try { if (map.getSource(d.src)) map.removeSource(d.src); } catch { /* */ }
      }
    };
  }, [map, reconcile]);

  useEffect(() => { reconcile(); }, [activeIds, reconcile]);

  return null;
}
