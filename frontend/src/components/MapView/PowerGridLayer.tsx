/**
 * 全球电网基础设施图层（OpenInfraMap 矢量瓦片，数据源 OpenStreetMap/ODbL）——
 * 对标 OpenGridWorks 的核心能力：输电网 / 变电站 / 电厂(全量)。
 *  - 输电线：按电压等级着色（与 OpenInfraMap 同一配色：灰→蓝→绿→黄→橙→红→紫→青）
 *  - 变电站：点 + 面，按电压着色
 *  - 电厂：点 + 面 + 机组，按燃料类型分色
 *  - 瓦片自带分级细化(LOD)：低缩放只出高压主干，放大渐显全部（无需手动分级）
 *  - 点击 → 三语弹窗（名称/电压/燃料/装机/频率）
 * 三个独立开关：energy-grid-lines / energy-grid-substations / energy-grid-plants。
 * 稳定订阅 + 幂等协调。
 *
 * 多语言：弹窗标题、字段名、单位、燃料取值与数据来源注记全部走 POWER_GRID_TEXT 三语目录。
 * 弹窗在点击时才拼装，取词发生在渲染期（组件 useCatalog，点击处理器读 ref 里的最新值），
 * 模块顶层零翻译调用。图层名走 id → 译名映射（i18n/layerNames + LAYER_ZH）；
 * 数值走 Intl（formatNumber），单位符号保留 kV / Hz / MW。
 */

import { useEffect, useRef, useCallback } from "react";
import maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useMapStore } from "../../store/mapStore";
import { esc, row } from "../../utils/html";
import { showSharedPopup, closeSharedPopup } from "../../utils/sharedPopup";
import { useReconcile } from "../../hooks/useReconcile";
import { styleReady } from "../../utils/styleReady";
import { useCatalog } from "../../i18n/catalog";
import { formatNumber, useI18n, type Language } from "../../i18n";
import { localizedLayerName } from "../../i18n/layerNames";
import { LAYER_ZH } from "../../i18n/catalogs/layerZh";
import { POWER_FUEL_KEY, POWER_GRID_TEXT, POWER_TITLE_LAYER } from "../../i18n/catalogs/powerGridLayerUi";

const SRC = "ggip-oim-power";
const TILES = "https://openinframap.org/map/power/{z}/{x}/{y}.pbf";

/** 与 useCatalog 返回值同签名；只在渲染期 / 事件里调用，模块顶层不调用。 */
type LayerText = (id: string, values?: Record<string, string | number>) => string;

/** 点击时的取词上下文：语言切换后 ref 指向新的 tx 与 lang。 */
interface PopupCtx {
  t: LayerText;
  lang: Language;
}

/** 数值读数走 Intl；非纯数值（如 "380000 / 110000"）原样返回。 */
function numeric(v: unknown, lang: Language): string {
  const s = String(v).trim();
  if (!s) return String(v);
  const n = Number(s);
  return Number.isFinite(n) ? formatNumber(n, lang) : s;
}

/** 弹窗标题取图层译名：中文取 LAYER_ZH，英 / 日取 layerNames 的 id → 译名映射。 */
function layerTitle(id: string, c: PopupCtx): string {
  return localizedLayerName(id, c.lang, LAYER_ZH[id]?.name, c.t("powerFacility"));
}

// 图层 id
const L_LINE = "oim-power-line";
const L_SUB_AREA = "oim-sub-area";
const L_SUB_PT = "oim-sub-pt";
const L_PLANT_AREA = "oim-plant-area";
const L_PLANT_GEN = "oim-plant-gen";
const L_PLANT_PT = "oim-plant-pt";
const POPUP_OWNER = "power-grid";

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

function ensureSource(map: maplibregl.Map, attribution: string) {
  if (!map.getSource(SRC))
    map.addSource(SRC, { type: "vector", tiles: [TILES], maxzoom: 17, attribution } as any);
}

export default function PowerGridLayer() {
  const map = useMap();
  const onLines = useMapStore((s) => s.activeLayerIds.has("energy-grid-lines"));
  const onSubs = useMapStore((s) => s.activeLayerIds.has("energy-grid-substations"));
  const onPlants = useMapStore((s) => s.activeLayerIds.has("energy-grid-plants"));
  const ref = useRef({ onLines, onSubs, onPlants });
  ref.current = { onLines, onSubs, onPlants };
  // 弹窗文案在渲染期取词：语言变化时 useCatalog 重新给出 tx，点击时读 ref 里的最新值。
  const tx = useCatalog(POWER_GRID_TEXT, "powerGridLayer");
  const { language } = useI18n();
  const ctxRef = useRef<PopupCtx>({ t: tx, lang: language });
  ctxRef.current = { t: tx, lang: language };
  const reconcile = useCallback(() => {
    if (!map || !styleReady(map)) return;
    const { onLines: l, onSubs: s, onPlants: p } = ref.current;
    const anyOn = l || s || p;
    // 来源注记随语言取词；切换语言后重新开关图层即可刷新（source 只在首次创建时写入）。
    if (anyOn) ensureSource(map, ctxRef.current.t("attribution"));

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

  useReconcile(map, reconcile);

  useEffect(() => {
    if (!map) return;
    // reconcile() 首次调用与 styledata/idle 兜底已交给 useReconcile()（见下方）统一处理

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
      // 取词上下文在点击那一刻读取，语言切换后无需重建监听器
      const c = ctxRef.current;
      const name = pr.name || c.t("unnamed");
      const rows: string[] = [];
      let title = layerTitle(POWER_TITLE_LAYER.plant, c);

      if (sl === "power_line") {
        title = layerTitle(POWER_TITLE_LAYER.line, c);
        const volts = [pr.voltage, pr.voltage_2, pr.voltage_3]
          .filter((x: any) => x != null && x !== "")
          .map((x: any) => numeric(x, c.lang))
          .join(" / ");
        if (volts) rows.push(row(c.t("voltage"), c.t("kilovoltUnit", { v: volts })));
        if (pr.frequency != null && pr.frequency !== "")
          rows.push(row(c.t("frequency"), pr.frequency === "0"
            ? c.t("hvdc")
            : c.t("hertzUnit", { v: numeric(pr.frequency, c.lang) })));
        if (pr.ref) rows.push(row(c.t("ref"), pr.ref));
      } else if (sl === "power_substation" || sl === "power_substation_point") {
        title = layerTitle(POWER_TITLE_LAYER.substation, c);
        if (pr.voltage != null && pr.voltage !== "")
          rows.push(row(c.t("voltage"), c.t("kilovoltUnit", { v: numeric(pr.voltage, c.lang) })));
        if (pr.substation) rows.push(row(c.t("type"), pr.substation));
      } else {
        title = layerTitle(POWER_TITLE_LAYER.plant, c);
        const fuelKey = POWER_FUEL_KEY[pr.source];
        const fuel = fuelKey ? c.t(fuelKey) : pr.source;
        if (fuel) rows.push(row(c.t("fuelType"), fuel));
        if (pr.output != null && pr.output !== "")
          rows.push(row(c.t("capacity"), c.t("megawattUnit", { v: numeric(pr.output, c.lang) })));
      }

      showSharedPopup(map, e.lngLat,
        `<div class="ggip-popup-inner"><div class="popup-title">${esc(name)}</div>` +
          row(c.t("rowFacility"), title) +
          rows.join("") +
          `<div style="font-size:9px;color:var(--text-3);margin-top:6px">OpenInfraMap · OSM</div></div>`,
        POPUP_OWNER, { offset: 8, maxWidth: "260px" });
    };
    map.on("click", onClick);

    return () => {
      map.off("click", onClick);
      closeSharedPopup(POPUP_OWNER);
      for (const id of ALL_LAYERS) { try { if (map.getLayer(id)) map.removeLayer(id); } catch { /* */ } }
      try { if (map.getSource(SRC)) map.removeSource(SRC); } catch { /* */ }
    };
  }, [map, reconcile]);

  useEffect(() => { reconcile(); }, [onLines, onSubs, onPlants, reconcile]);

  return null;
}
