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
import { showSharedPopup, closeSharedPopup } from "../../utils/sharedPopup";
import { useReconcile } from "../../hooks/useReconcile";
import { styleReady } from "../../utils/styleReady";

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
const POPUP_OWNER = "infra-extra";

// ── 弹窗文案表：按真实瓦片属性键整理（实测 OpenInfraMap 瓦片 schema，2026-11）──
// 可点击图层 → 中文类别
const PICK_CAT: Record<string, string> = {
  "oim-petro-pipe": "油气管道",
  "oim-petro-well": "油井/油气设施",
  "oim-tel-line": "通信线路",
  "oim-tel-dc": "通信设施/数据中心",
  "oim-water-line": "供水/排水管网",
  "oim-water-pt": "水库/水塘设施",
};
const LOC_ZH: Record<string, string> = {
  underground: "地下", underwater: "水下", above_ground: "地面",
};
const SUB_ZH: Record<string, string> = {
  water: "水", gas: "燃气", oil: "石油", petroleum: "石油",
  sewage: "污水", hot_water: "热水", steam: "蒸汽",
};
const TYPE_ZH: Record<string, string> = {
  reservoir: "水库/水塘", exchange: "电话交换局", pipeline: "管道",
  tank: "储罐", manhole: "检修井", valve: "阀门", well: "井",
};
const USE_ZH: Record<string, string> = {
  transmission: "输送干线", distribution: "配送网", supply: "供水",
  discharge: "排放", abstraction: "取水",
};

export default function InfraExtraLayers() {
  const map = useMap();
  const activeIds = useMapStore((s) => s.activeLayerIds);
  const idsRef = useRef(activeIds); idsRef.current = activeIds;
  const reconcile = useCallback(() => {
    if (!map || !styleReady(map)) return;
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

  useReconcile(map, reconcile);

  useEffect(() => {
    if (!map) return;
    // reconcile() 首次调用与 styledata/idle 兜底已交给 useReconcile()（见下方）统一处理

    const boxAround = (pt: maplibregl.Point, pad: number): [maplibregl.PointLike, maplibregl.PointLike] =>
      [[pt.x - pad, pt.y - pad], [pt.x + pad, pt.y + pad]];
    const onClick = (e: maplibregl.MapMouseEvent) => {
      const ms = useMapStore.getState();
      if (ms.measureMode !== "off" || ms.queryMode !== "off") return;
      const layers = INFRA_EXTRA_PICK_LAYERS.filter((id) => map.getLayer(id));
      if (!layers.length) return;
      const feats = map.queryRenderedFeatures(boxAround(e.point, 5), { layers });
      if (!feats.length) return;
      const f = feats[0];
      const p = f.properties as any;
      // 类别按被点中的图层（而非固定文案）；名称缺失时用类别兜底——
      // OpenInfraMap 不少要素（水库/信号塔等）只有类别没有名字。
      const cat = PICK_CAT[f.layer.id] ?? "基础设施";
      const title = p.name || p.name_zh || p.name_en || cat;
      const rows = [
        ["类别", cat],
        ["运营方", p.operator],
        ["名称(英文)", p.name_en && p.name_en !== p.name ? p.name_en : null],
        ["敷设方式", LOC_ZH[p.location] ?? p.location],
        ["介质", SUB_ZH[p.substance] ?? p.substance],
        ["类型", TYPE_ZH[p.type] ?? p.type],
        ["用途", USE_ZH[p.usage] ?? p.usage],
        ["口径", p.diameter ? `${p.diameter} mm` : null],
      ].filter(([, v]) => v !== undefined && v !== null && v !== "")
        .map(([k, v]) => row(k, String(v))).join("");
      // 属性极少的要素（如只有 type=reservoir 的水塘点）如实说明，而非空弹窗
      const emptyNote = rows
        ? ""
        : `<div style="font-size:10px;color:var(--text-3);margin-top:4px">OSM 中该要素未标注更多属性（仅位置与类别）。</div>`;
      showSharedPopup(map, e.lngLat,
        `<div class="ggip-popup-inner"><div class="popup-title">${esc(title)}</div>${rows}${emptyNote}<div style="font-size:9px;color:var(--text-3);margin-top:6px">OpenInfraMap · OSM</div></div>`,
        POPUP_OWNER, { offset: 8, maxWidth: "260px" });
    };
    map.on("click", onClick);

    return () => {
      map.off("click", onClick);
      closeSharedPopup(POPUP_OWNER);
      for (const d of DEFS) {
        for (const l of d.layers) { try { if (map.getLayer(l.id)) map.removeLayer(l.id); } catch { /* */ } }
        try { if (map.getSource(d.src)) map.removeSource(d.src); } catch { /* */ }
      }
    };
  }, [map, reconcile]);

  useEffect(() => { reconcile(); }, [activeIds, reconcile]);

  return null;
}
