/**
 * OpenInfraMap 扩展基础设施图层（在已有电网之外补齐）：
 *  - 油气管道 energy-pipelines（petroleum 瓦片）
 *  - 通信网络 infrastructure-telecom（telecoms 瓦片）
 *  - 供水管网 infrastructure-water（water 瓦片）
 * 数据 © OpenStreetMap (ODbL) · 渲染 OpenInfraMap (CC-BY)。瓦片自带分级细化。
 * 稳定订阅 + 幂等协调；点击弹窗。
 *
 * 多语言：弹窗的类别、字段名、枚举取值、口径单位与空态说明全部走
 * INFRA_EXTRA_TEXT 三语目录。弹窗在点击时才拼装，取词因此发生在渲染期：
 * 组件 useCatalog 得到 tx，点击处理器读 ref 里的最新值。模块顶层零翻译调用。
 * OSM 原始属性（name / operator / 未收录的取值）一律原样显示，属后端数据。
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
import {
  INFRA_CAT_KEY, INFRA_EXTRA_TEXT, INFRA_LOC_KEY, INFRA_SUB_KEY, INFRA_TYPE_KEY, INFRA_USE_KEY,
} from "../../i18n/catalogs/infraExtraLayersUi";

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

// ── 弹窗文案：按真实瓦片属性键整理（实测 OpenInfraMap 瓦片 schema，2026-11）──
// 枚举映射（图层 id → 类别、location/substance/type/usage 取值 → 文案键）放在
// i18n/catalogs/infraExtraLayersUi.ts，与目录一起收口并由守门测试校验。

/** 弹窗取词函数（与 useCatalog 返回值同签名）。 */
export type InfraPopupText = (id: string, values?: Record<string, string | number>) => string;

/** 弹窗上下文：t 为当前语言的取词函数，lang 供 Intl 数字格式。 */
export interface InfraPopupContext {
  t: InfraPopupText;
  lang: Language;
}

/** 枚举取值取词：未收录的取值原样返回（OSM 世界可写，不能吞掉）。 */
function enumOf(t: InfraPopupText, keys: Record<string, string>, raw: unknown): unknown {
  if (raw === undefined || raw === null || raw === "") return raw;
  const s = String(raw);
  const key = keys[s] ?? keys[s.toLowerCase()];
  return key ? t(key) : raw;
}

/**
 * 拼装点击弹窗 HTML（纯函数：数据进、HTML 出，零副作用）。
 * ctx 由调用方在渲染期取词后传入；省略时调用方应保证外面已有兜底。
 */
export function buildInfraExtraPopup(p: any, layerId: string, ctx: InfraPopupContext): string {
  const { t, lang } = ctx;
  // 类别按被点中的图层（而非固定文案）；名称缺失时用类别兜底——
  // OpenInfraMap 不少要素（水库/信号塔等）只有类别没有名字。
  const catKey = INFRA_CAT_KEY[layerId];
  const cat = catKey ? t(catKey) : t("infraFacility");
  const title = p.name || p.name_zh || p.name_en || cat;
  const dia = p.diameter;
  const diaText = dia
    ? t("millimeterUnit", {
        v: Number.isFinite(Number(dia)) ? formatNumber(Number(dia), lang) : String(dia),
      })
    : null;
  const rows = [
    [t("rowCategory"), cat],
    [t("rowOperator"), p.operator],
    [t("rowNameEn"), p.name_en && p.name_en !== p.name ? p.name_en : null],
    [t("rowLocation"), enumOf(t, INFRA_LOC_KEY, p.location)],
    [t("rowSubstance"), enumOf(t, INFRA_SUB_KEY, p.substance)],
    [t("rowType"), enumOf(t, INFRA_TYPE_KEY, p.type)],
    [t("rowUsage"), enumOf(t, INFRA_USE_KEY, p.usage)],
    [t("rowDiameter"), diaText],
  ].filter(([, v]) => v !== undefined && v !== null && v !== "")
    .map(([k, v]) => row(k, String(v))).join("");
  // 属性极少的要素（如只有 type=reservoir 的水塘点）如实说明，而非空弹窗
  const emptyNote = rows
    ? ""
    : `<div style="font-size:10px;color:var(--text-3);margin-top:4px">${esc(t("emptyNote"))}</div>`;
  return `<div class="ggip-popup-inner"><div class="popup-title">${esc(title)}</div>${rows}${emptyNote}`
    + `<div style="font-size:9px;color:var(--text-3);margin-top:6px">OpenInfraMap · OSM</div></div>`;
}

export default function InfraExtraLayers() {
  const map = useMap();
  // 弹窗文案在渲染期取词：语言变化时 useCatalog 给出新的 tx，点击时读 ref 里的最新值。
  const tx = useCatalog(INFRA_EXTRA_TEXT, "infraExtra");
  const { language } = useI18n();
  const ctxRef = useRef<InfraPopupContext>({ t: tx, lang: language });
  ctxRef.current = { t: tx, lang: language };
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
      const html = buildInfraExtraPopup(p, f.layer.id, ctxRef.current);
      showSharedPopup(map, e.lngLat, html, POPUP_OWNER, { offset: 8, maxWidth: "260px" });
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
