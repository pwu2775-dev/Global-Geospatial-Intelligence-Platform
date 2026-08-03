/**
 * 全球电网基础设施图层（OpenInfraMap 矢量瓦片，数据源 OpenStreetMap/ODbL）——
 * 对标 OpenGridWorks 的核心能力：输电网 / 变电站 / 电厂(全量)。
 *  - 输电线：按电压等级着色（与 OpenInfraMap 同一配色：灰→蓝→绿→黄→橙→红→紫→青）
 *  - 变电站：点 + 面，按电压着色
 *  - 电厂：点 + 面 + 机组，按燃料类型分色
 *  - 瓦片自带分级细化(LOD)：低缩放只出高压主干，放大渐显全部（无需手动分级）
 *  - 点击 → 中文弹窗（名称/电压/燃料/装机/频率）
 * 三个独立开关：energy-grid-lines / energy-grid-substations / energy-grid-plants。
 * 稳定订阅 + 幂等协调。
 */

import { useEffect, useRef, useCallback } from "react";
import maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useMapStore } from "../../store/mapStore";

const SRC = "ggip-oim-power";
const TILES = "https://openinframap.org/map/power/{z}/{x}/{y}.pbf";
const ATTR = "电力数据 © OpenStreetMap 贡献者 (ODbL) · 渲染 OpenInfraMap (CC-BY)";

// 图层 id
const L_LINE = "oim-power-line";
const L_SUB_AREA = "oim-sub-area";
const L_SUB_PT = "oim-sub-pt";
const L_PLANT_AREA = "oim-plant-area";
const L_PLANT_GEN = "oim-plant-gen";
const L_PLANT_PT = "oim-plant-pt";

// 供 MapInteractions 引用：抑制"点空白→天气"的命中图层
export const POWER_PICK_LAYERS = [L_LINE, L_SUB_AREA, L_SUB_PT, L_PLANT_AREA, L_PLANT_GEN, L_PLANT_PT];
const ALL_LAYERS = POWER_PICK_LAYERS;

// 电压数值（kV，瓦片已归一化）
const VNUM: any = ["to-number", ["coalesce", ["get", "voltage"], 0]];
// 电压配色（与 OpenInfraMap voltage_scale 一致）
const VOLT_COLOR: any = [
  "step", VNUM,
  "#7A7A85",
  9.99, "#6E97B8",
  24.99, "#55B555",
  51.99, "#B59F10",
  131.99, "#B55D00",
  219.99, "#C73030",
  309.99, "#B54EB2",
  549.99, "#00C1CF",
];
// 燃料配色
const FUEL_COLOR: any = [
  "match", ["get", "source"],
  "coal", "#5b5b66",
  "gas", "#c8862e", "oil", "#c8862e", "diesel", "#c8862e",
  "nuclear", "#d23b3b",
  "hydro", "#3a86c8",
  "solar", "#e6b422",
  "wind", "#4fb46a",
  "biomass", "#7a9a3a",
  "waste", "#9a7b3a",
  "geothermal", "#c8602e",
  "battery", "#9a6ec8",
  "#8a909a",
];

const FUEL_ZH: Record<string, string> = {
  coal: "燃煤", gas: "燃气", oil: "燃油", diesel: "柴油", nuclear: "核能",
  hydro: "水力", solar: "光伏", wind: "风力", biomass: "生物质", waste: "垃圾发电",
  geothermal: "地热", battery: "储能电池", tidal: "潮汐", wave: "波浪",
};

function ensureSource(map: maplibregl.Map) {
  if (!map.getSource(SRC))
    map.addSource(SRC, { type: "vector", tiles: [TILES], maxzoom: 17, attribution: ATTR } as any);
}

export default function PowerGridLayer() {
  const map = useMap();
  const onLines = useMapStore((s) => s.activeLayerIds.has("energy-grid-lines"));
  const onSubs = useMapStore((s) => s.activeLayerIds.has("energy-grid-substations"));
  const onPlants = useMapStore((s) => s.activeLayerIds.has("energy-grid-plants"));
  const ref = useRef({ onLines, onSubs, onPlants });
  ref.current = { onLines, onSubs, onPlants };
  const popupRef = useRef<maplibregl.Popup | null>(null);

  const reconcile = useCallback(() => {
    if (!map || !map.isStyleLoaded()) return;
    const { onLines: l, onSubs: s, onPlants: p } = ref.current;
    const anyOn = l || s || p;
    if (anyOn) ensureSource(map);

    // ── 输电线 ──
    if (l && !map.getLayer(L_LINE)) {
      try {
        map.addLayer({
          id: L_LINE, type: "line", source: SRC, "source-layer": "power_line", minzoom: 2,
          layout: { "line-cap": "round", "line-join": "round" },
          paint: {
            "line-color": VOLT_COLOR,
            "line-opacity": 0.85,
            "line-width": ["interpolate", ["linear"], ["zoom"],
              3, ["case", [">", VNUM, 300], 1.4, [">", VNUM, 100], 0.9, 0.4],
              8, ["case", [">", VNUM, 300], 2.8, [">", VNUM, 100], 1.8, 0.9],
              14, ["case", [">", VNUM, 300], 5, [">", VNUM, 100], 3.2, 1.6]],
          },
        } as any);
      } catch { /* */ }
    } else if (!l && map.getLayer(L_LINE)) {
      map.removeLayer(L_LINE);
    }

    // ── 变电站（面 + 点）──
    if (s && !map.getLayer(L_SUB_PT)) {
      try {
        map.addLayer({
          id: L_SUB_AREA, type: "fill", source: SRC, "source-layer": "power_substation", minzoom: 11,
          paint: { "fill-color": VOLT_COLOR, "fill-opacity": 0.25, "fill-outline-color": "#e0e6ee" },
        } as any);
        map.addLayer({
          id: L_SUB_PT, type: "circle", source: SRC, "source-layer": "power_substation_point", minzoom: 6,
          paint: {
            "circle-radius": ["interpolate", ["linear"], ["zoom"], 6, 2, 10, 3.5, 14, 6],
            "circle-color": VOLT_COLOR, "circle-opacity": 0.85,
            "circle-stroke-color": "#10161e", "circle-stroke-width": 0.8,
          },
        } as any);
      } catch { /* */ }
    } else if (!s && map.getLayer(L_SUB_PT)) {
      for (const id of [L_SUB_AREA, L_SUB_PT]) if (map.getLayer(id)) map.removeLayer(id);
    }

    // ── 电厂（面 + 机组 + 点）──
    if (p && !map.getLayer(L_PLANT_PT)) {
      try {
        map.addLayer({
          id: L_PLANT_AREA, type: "fill", source: SRC, "source-layer": "power_plant", minzoom: 5,
          paint: { "fill-color": FUEL_COLOR, "fill-opacity": 0.30, "fill-outline-color": "#e8ecf2" },
        } as any);
        map.addLayer({
          id: L_PLANT_GEN, type: "fill", source: SRC, "source-layer": "power_generator_area", minzoom: 11,
          paint: { "fill-color": FUEL_COLOR, "fill-opacity": 0.22 },
        } as any);
        map.addLayer({
          id: L_PLANT_PT, type: "circle", source: SRC, "source-layer": "power_plant_point", minzoom: 3,
          paint: {
            // 半径按装机容量(MW)分级
            "circle-radius": ["interpolate", ["linear"], ["zoom"],
              3, ["interpolate", ["linear"], ["to-number", ["coalesce", ["get", "output"], 0]], 0, 1.6, 1000, 4],
              9, ["interpolate", ["linear"], ["to-number", ["coalesce", ["get", "output"], 0]], 0, 3, 1000, 8]],
            "circle-color": FUEL_COLOR, "circle-opacity": 0.85,
            "circle-stroke-color": "#10161e", "circle-stroke-width": 0.9,
          },
        } as any);
      } catch { /* */ }
    } else if (!p && map.getLayer(L_PLANT_PT)) {
      for (const id of [L_PLANT_AREA, L_PLANT_GEN, L_PLANT_PT]) if (map.getLayer(id)) map.removeLayer(id);
    }
  }, [map]);

  useEffect(() => {
    if (!map) return;
    reconcile();
    map.on("styledata", reconcile);

    const boxAround = (pt: maplibregl.Point, pad: number): [maplibregl.PointLike, maplibregl.PointLike] =>
      [[pt.x - pad, pt.y - pad], [pt.x + pad, pt.y + pad]];

    const onClick = (e: maplibregl.MapMouseEvent) => {
      const ms = useMapStore.getState();
      if (ms.measureMode !== "off" || ms.queryMode !== "off") return;
      const layers = ALL_LAYERS.filter((id) => map.getLayer(id));
      if (!layers.length) return;
      const feats = map.queryRenderedFeatures(boxAround(e.point, 5), { layers });
      if (!feats.length) return;
      const f = feats[0];
      const pr = f.properties as any;
      const sl = (f as any).sourceLayer as string;
      const name = pr.name || "未命名";
      const rows: string[] = [];
      let title = "电力设施";

      if (sl === "power_line") {
        title = "输电线路";
        const v = [pr.voltage, pr.voltage_2, pr.voltage_3].filter((x: any) => x != null && x !== "").join(" / ");
        if (v) rows.push(`<div class="row"><span class="label">电压</span><span class="val">${v} kV</span></div>`);
        if (pr.frequency != null && pr.frequency !== "")
          rows.push(`<div class="row"><span class="label">频率</span><span class="val">${pr.frequency === "0" ? "直流(HVDC)" : pr.frequency + " Hz"}</span></div>`);
        if (pr.ref) rows.push(`<div class="row"><span class="label">编号</span><span class="val">${pr.ref}</span></div>`);
      } else if (sl === "power_substation" || sl === "power_substation_point") {
        title = "变电站";
        if (pr.voltage != null && pr.voltage !== "")
          rows.push(`<div class="row"><span class="label">电压</span><span class="val">${pr.voltage} kV</span></div>`);
        if (pr.substation) rows.push(`<div class="row"><span class="label">类型</span><span class="val">${pr.substation}</span></div>`);
      } else {
        title = "发电厂";
        const fuel = FUEL_ZH[pr.source] || pr.source;
        if (fuel) rows.push(`<div class="row"><span class="label">燃料/类型</span><span class="val">${fuel}</span></div>`);
        if (pr.output != null && pr.output !== "")
          rows.push(`<div class="row"><span class="label">装机容量</span><span class="val">${pr.output} MW</span></div>`);
      }

      popupRef.current?.remove();
      popupRef.current = new maplibregl.Popup({ offset: 8, maxWidth: "260px" })
        .setLngLat(e.lngLat)
        .setHTML(`<div class="ggip-popup-inner"><div class="popup-title">${name}</div>` +
          `<div class="row"><span class="label">设施</span><span class="val">${title}</span></div>` +
          rows.join("") +
          `<div style="font-size:9px;color:var(--text-3);margin-top:6px">OpenInfraMap · OSM</div></div>`)
        .addTo(map);
    };
    map.on("click", onClick);

    return () => {
      map.off("styledata", reconcile);
      map.off("click", onClick);
      popupRef.current?.remove();
      for (const id of ALL_LAYERS) { try { if (map.getLayer(id)) map.removeLayer(id); } catch { /* */ } }
      try { if (map.getSource(SRC)) map.removeSource(SRC); } catch { /* */ }
    };
  }, [map, reconcile]);

  useEffect(() => { reconcile(); }, [onLines, onSubs, onPlants, reconcile]);

  return null;
}
