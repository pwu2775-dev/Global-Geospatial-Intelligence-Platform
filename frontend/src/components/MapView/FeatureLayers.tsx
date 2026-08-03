/**
 * 杀手级数据图层（GeoJSON 点/线，按需加载）：
 *  - 海底光缆（TeleGeography）
 *  - 火山（Smithsonian GVP）
 *  - 数据中心（云区域）
 *  - 核电站
 * 稳定订阅 + 幂等协调，互不干扰；点击弹窗。
 */

import { useEffect, useRef, useCallback } from "react";
import maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useMapStore } from "../../store/mapStore";
import { esc, safeUrl } from "../../utils/html";
import { STATIC_LAYERS, STATIC_POPUP_NOTE } from "../../utils/layerFreshness";
import { showSharedPopup } from "../../utils/sharedPopup";

const API = ((import.meta as any).env?.VITE_API_BASE_URL || "/api/v1").replace(/\/$/, "");

interface FeatureDef {
  id: string;
  endpoint: string;
  kind: "line" | "circle" | "heatmap";
  paint: Record<string, unknown>;
  popup: (p: any) => string;
  cursor?: boolean;
}

/** 与公共 utils/html 的 row() 不同：空值整行省略（而非渲染占位符）。值一律转义。 */
function row(label: string, val: unknown): string {
  return val == null || val === "" ? "" :
    `<div class="row"><span class="label">${esc(label, "")}</span><span class="val">${esc(val)}</span></div>`;
}

const DEFS: FeatureDef[] = [
  // ── 能源 ──
  {
    id: "energy-wind", endpoint: "/osint/power-wind", kind: "circle",
    paint: { "circle-radius": 5, "circle-color": "#6cc0ff", "circle-opacity": 0.5, "circle-stroke-color": "#bfe6ff", "circle-stroke-width": 1.2 }, cursor: true,
    popup: (p) => `<div class="ggip-popup-inner"><div class="popup-title">${esc(p.name)}</div>${row("国家", p.country)}${row("装机", p.mw ? p.mw.toLocaleString() + " MW" : "")}${row("类型", "风力发电")}</div>`,
  },
  {
    id: "energy-solar", endpoint: "/osint/power-solar", kind: "circle",
    paint: { "circle-radius": 5, "circle-color": "#ffd040", "circle-opacity": 0.55, "circle-stroke-color": "#fff0a0", "circle-stroke-width": 1.2 }, cursor: true,
    popup: (p) => `<div class="ggip-popup-inner"><div class="popup-title">${esc(p.name)}</div>${row("国家", p.country)}${row("装机", p.mw ? p.mw.toLocaleString() + " MW" : "")}${row("类型", "太阳能")}</div>`,
  },
  {
    id: "energy-thermal", endpoint: "/osint/power-thermal", kind: "circle",
    paint: { "circle-radius": 5, "circle-color": "#d08050", "circle-opacity": 0.55, "circle-stroke-color": "#f0b890", "circle-stroke-width": 1.2 }, cursor: true,
    popup: (p) => `<div class="ggip-popup-inner"><div class="popup-title">${esc(p.name)}</div>${row("国家", p.country)}${row("燃料", p.type)}${row("装机", p.mw ? p.mw.toLocaleString() + " MW" : "")}</div>`,
  },
  // ── 科研设施 ──
  {
    id: "research-polar", endpoint: "/osint/polar-stations", kind: "circle",
    paint: { "circle-radius": 5, "circle-color": "#80e0ff", "circle-opacity": 0.6, "circle-stroke-color": "#d0f4ff", "circle-stroke-width": 1.3 }, cursor: true,
    popup: (p) => `<div class="ggip-popup-inner"><div class="popup-title">${esc(p.name)}</div>${row("国家", p.country)}${row("区域", p.region)}${row("类型", "极地科考站")}</div>`,
  },
  {
    id: "research-radio", endpoint: "/osint/radio-telescopes", kind: "circle",
    paint: { "circle-radius": 5, "circle-color": "#b080ff", "circle-opacity": 0.55, "circle-stroke-color": "#ddc0ff", "circle-stroke-width": 1.3 }, cursor: true,
    popup: (p) => `<div class="ggip-popup-inner"><div class="popup-title">${esc(p.name)}</div>${row("国家", p.country)}${row("类型", p.type)}${row("设施", "射电望远镜")}</div>`,
  },
  {
    id: "research-observatory", endpoint: "/osint/observatories", kind: "circle",
    paint: { "circle-radius": 5, "circle-color": "#ffa0e0", "circle-opacity": 0.55, "circle-stroke-color": "#ffd0f0", "circle-stroke-width": 1.3 }, cursor: true,
    popup: (p) => `<div class="ggip-popup-inner"><div class="popup-title">${esc(p.name)}</div>${row("国家", p.country)}${row("海拔", p.alt)}${row("设施", "光学天文台")}</div>`,
  },
  // ── 战略设施 ──
  {
    id: "strategic-oil", endpoint: "/osint/oil-fields", kind: "circle",
    paint: { "circle-radius": 5, "circle-color": "#c0a060", "circle-opacity": 0.55, "circle-stroke-color": "#e8d8a0", "circle-stroke-width": 1.2 }, cursor: true,
    popup: (p) => `<div class="ggip-popup-inner"><div class="popup-title">${esc(p.name)}</div>${row("国家", p.country)}${row("类型", "油田")}</div>`,
  },
  {
    id: "strategic-offshore", endpoint: "/osint/offshore-platforms", kind: "circle",
    paint: { "circle-radius": 5, "circle-color": "#60c0a0", "circle-opacity": 0.55, "circle-stroke-color": "#b0f0d8", "circle-stroke-width": 1.2 }, cursor: true,
    popup: (p) => `<div class="ggip-popup-inner"><div class="popup-title">${esc(p.name)}</div>${row("国家", p.country)}${row("类型", p.type)}${row("设施", "海上平台")}</div>`,
  },
  {
    id: "strategic-special", endpoint: "/osint/special-facilities", kind: "circle",
    paint: { "circle-radius": 5, "circle-color": "#ff80a0", "circle-opacity": 0.55, "circle-stroke-color": "#ffc0d0", "circle-stroke-width": 1.3 }, cursor: true,
    popup: (p) => `<div class="ggip-popup-inner"><div class="popup-title">${esc(p.name)}</div>${row("国家", p.country)}${row("类型", p.type)}</div>`,
  },
  {
    id: "strategic-cables", endpoint: "/osint/cables", kind: "line",
    paint: {
      "line-color": ["coalesce", ["get", "color"], "#4ad0e6"],
      "line-width": ["interpolate", ["linear"], ["zoom"], 2, 0.5, 6, 1.2],
      "line-opacity": 0.55,
    },
    popup: (p) => `<div class="ggip-popup-inner"><div class="popup-title">${esc(p.name ?? "海底光缆")}</div>${row("ID", p.id)}${row("类型", "Submarine Cable")}</div>`,
  },
  {
    id: "osint-volcanoes", endpoint: "/osint/volcanoes", kind: "circle",
    paint: {
      "circle-radius": ["interpolate", ["linear"], ["zoom"], 2, 2.2, 6, 4.5],
      "circle-color": "#e0533a", "circle-opacity": 0.7,
      "circle-stroke-color": "#ffc24d", "circle-stroke-width": 0.6,
    },
    cursor: true,
    popup: (p) => `<div class="ggip-popup-inner"><div class="popup-title">${esc(p.Volcano_Name ?? "火山")}</div>${row("类型", p.Primary_Volcano_Type)}${row("国家", p.Country)}${row("末次喷发", p.Last_Eruption_Year)}${row("海拔", p.Elevation ? p.Elevation + " m" : "")}</div>`,
  },
  // ── 批次三：环境 / 赛博 / 全球新闻 ──
  {
    id: "space-aurora", endpoint: "/osint/aurora", kind: "heatmap",
    paint: {
      "heatmap-weight": ["interpolate", ["linear"], ["get", "prob"], 0, 0, 100, 1],
      "heatmap-intensity": ["interpolate", ["linear"], ["zoom"], 0, 1, 6, 2.4],
      "heatmap-radius": ["interpolate", ["linear"], ["zoom"], 0, 6, 4, 20, 8, 44],
      "heatmap-opacity": 0.6,
      "heatmap-color": ["interpolate", ["linear"], ["heatmap-density"],
        0, "rgba(0,0,0,0)", 0.2, "rgba(36,180,99,0.35)", 0.5, "rgba(46,220,120,0.65)",
        0.8, "rgba(140,255,170,0.9)", 1, "rgba(210,255,225,1)"],
    },
    popup: () => "",
  },
  {
    id: "osint-airquality", endpoint: "/osint/air-quality", kind: "circle",
    paint: {
      "circle-radius": ["interpolate", ["linear"], ["zoom"], 2, 5, 6, 9],
      "circle-color": ["step", ["to-number", ["coalesce", ["get", "us_aqi"], 0]],
        "#009966", 51, "#ffde33", 101, "#ff9933", 151, "#cc0033", 201, "#660099", 301, "#7e0023"],
      "circle-opacity": 0.8, "circle-stroke-color": "#10161e", "circle-stroke-width": 1,
    },
    cursor: true,
    popup: (p) => {
      const a = Number(p.us_aqi) || 0;
      const band = a <= 50 ? "优" : a <= 100 ? "良" : a <= 150 ? "轻度污染" : a <= 200 ? "中度污染" : a <= 300 ? "重度污染" : "严重污染";
      return `<div class="ggip-popup-inner"><div class="popup-title">${esc(p.name)}</div>${row("PM2.5", p.pm2_5 != null ? p.pm2_5 + " µg/m³" : "")}${row("US AQI", p.us_aqi)}${row("等级", band)}</div>`;
    },
  },
  {
    id: "osint-cyber", endpoint: "/osint/cyber-threats", kind: "circle",
    paint: {
      "circle-radius": ["interpolate", ["linear"], ["zoom"], 2, 4, 6, 7],
      "circle-color": "#ff3b3b", "circle-opacity": 0.75,
      "circle-stroke-color": "#ff9a9a", "circle-stroke-width": 1,
    },
    cursor: true,
    popup: (p) => `<div class="ggip-popup-inner"><div class="popup-title">C2 服务器</div>${row("IP", p.ip)}${row("恶意家族", p.malware)}${row("端口", p.port)}${row("归属", p.as_name)}${row("国家", p.country)}${row("最近在线", p.last_online)}</div>`,
  },
  {
    id: "osint-gdelt", endpoint: "/osint/gdelt", kind: "circle",
    paint: {
      "circle-radius": ["interpolate", ["linear"], ["zoom"], 2, 3.5, 6, 6],
      "circle-color": "#4ad0e6", "circle-opacity": 0.7,
      "circle-stroke-color": "#bdf0fa", "circle-stroke-width": 0.8,
    },
    cursor: true,
    popup: (p) => `<div class="ggip-popup-inner"><div class="popup-title">全球新闻热点</div><div style="font-size:11px;color:var(--text-2);line-height:1.5;margin:4px 0">${esc(p.name, "")}</div>${p.url ? `<div style="font-size:9px;margin-top:4px"><a href="${safeUrl(p.url)}" target="_blank" rel="noopener noreferrer" style="color:var(--accent-hi)">阅读原文 ↗</a></div>` : ""}<div style="font-size:9px;color:var(--text-3);margin-top:4px">GDELT</div></div>`,
  },
  // ── 批次四：CCTV / 互联网中断 / Telegram ──
  {
    id: "osint-cctv", endpoint: "/osint/cctv", kind: "circle",
    paint: {
      "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, 2.5, 10, 5],
      "circle-color": "#30d0c0", "circle-opacity": 0.75,
      "circle-stroke-color": "#0a1a1a", "circle-stroke-width": 0.6,
    },
    cursor: true,
    popup: (p) => `<div class="ggip-popup-inner"><div class="popup-title">${esc(p.name ?? "摄像头")}</div>${p.feed_url ? `<img src="${safeUrl(p.feed_url)}" referrerpolicy="no-referrer" style="width:100%;max-height:150px;object-fit:cover;margin:4px 0;border:1px solid var(--border)"/>` : ""}${row("城市", p.city)}${row("来源", p.source)}</div>`,
  },
  {
    id: "osint-outages", endpoint: "/osint/internet-outages", kind: "circle",
    paint: {
      "circle-radius": ["interpolate", ["linear"], ["zoom"], 2, 5, 6, 10],
      "circle-color": "#ff6a3a", "circle-opacity": 0.6,
      "circle-stroke-color": "#ffd0b0", "circle-stroke-width": 1,
    },
    cursor: true,
    popup: (p) => `<div class="ggip-popup-inner"><div class="popup-title">互联网中断</div>${row("国家/地区", p.country)}${row("评分", p.score)}${row("探测源", p.datasource)}${row("时长", p.duration ? Math.round(p.duration / 3600) + " 小时" : "")}</div>`,
  },
  {
    id: "osint-telegram", endpoint: "/osint/telegram", kind: "circle",
    paint: {
      "circle-radius": ["interpolate", ["linear"], ["zoom"], 2, 4, 6, 7],
      "circle-color": ["interpolate", ["linear"], ["to-number", ["coalesce", ["get", "risk"], 1]],
        1, "#4ad0e6", 5, "#e0a020", 10, "#e23b3b"],
      "circle-opacity": 0.85, "circle-stroke-color": "#10161e", "circle-stroke-width": 0.8,
    },
    cursor: true,
    popup: (p) => `<div class="ggip-popup-inner"><div class="popup-title">Telegram · ${esc(p.channel ?? "")}</div><div style="font-size:11px;color:var(--text-2);line-height:1.5;margin:4px 0">${esc((p.text ?? "").slice(0, 240), "")}</div>${row("风险评分", p.risk)}${p.link ? `<div style="font-size:9px;margin-top:4px"><a href="${safeUrl(p.link)}" target="_blank" rel="noopener noreferrer" style="color:var(--accent-hi)">查看原帖 ↗</a></div>` : ""}</div>`,
  },
  {
    id: "strategic-datacenters", endpoint: "/osint/datacenters", kind: "circle",
    paint: {
      "circle-radius": 4.5,
      "circle-color": ["match", ["get", "provider"],
        "AWS", "#ff9900", "Azure", "#0089d6", "GCP", "#34a853",
        "Oracle", "#f80000", "Alibaba", "#ff6a00", "Tencent", "#1296db", "Huawei", "#cf0a2c",
        "#cccccc"],
      "circle-opacity": 0.85, "circle-stroke-color": "#ffffff", "circle-stroke-width": 0.7,
    },
    cursor: true,
    popup: (p) => `<div class="ggip-popup-inner"><div class="popup-title">${esc(p.name)}</div>${row("云服务商", p.provider)}${row("类型", "数据中心区域")}</div>`,
  },
  {
    id: "space-launch", endpoint: "/osint/launch-sites", kind: "circle",
    paint: {
      "circle-radius": 5,
      "circle-color": "#00d0ff", "circle-opacity": 0.5,
      "circle-stroke-color": "#aef0ff", "circle-stroke-width": 1.4,
    },
    cursor: true,
    popup: (p) => `<div class="ggip-popup-inner"><div class="popup-title">▲ ${esc(p.name)}</div>${row("国家/地区", p.country)}${row("运营方", p.operator)}${row("类型", "航天发射场")}</div>`,
  },
  {
    id: "mil-nuclear", endpoint: "/osint/nuclear-military", kind: "circle",
    paint: {
      "circle-radius": 5,
      "circle-color": "#c060ff", "circle-opacity": 0.5,
      "circle-stroke-color": "#e0b0ff", "circle-stroke-width": 1.4,
    },
    cursor: true,
    popup: (p) => `<div class="ggip-popup-inner"><div class="popup-title">☢ ${esc(p.name)}</div>${row("国家/地区", p.country)}${row("设施类型", p.type)}</div>`,
  },
  {
    id: "mil-bases", endpoint: "/osint/military-bases", kind: "circle",
    paint: {
      "circle-radius": 5,
      "circle-color": "#d04030", "circle-opacity": 0.5,
      "circle-stroke-color": "#ff7a5a", "circle-stroke-width": 1.4,
    },
    cursor: true,
    popup: (p) => `<div class="ggip-popup-inner"><div class="popup-title">⬢ ${esc(p.name)}</div>${row("国家/地区", p.country)}${row("类型", "军事基地")}</div>`,
  },
  {
    id: "strategic-nuclear", endpoint: "/osint/nuclear", kind: "circle",
    paint: {
      "circle-radius": ["interpolate", ["linear"], ["get", "capacity_mw"], 1000, 4, 8000, 11],
      "circle-color": "#ffe600", "circle-opacity": 0.55,
      "circle-stroke-color": "#ffe600", "circle-stroke-width": 1.2,
    },
    cursor: true,
    popup: (p) => `<div class="ggip-popup-inner"><div class="popup-title">☢ ${esc(p.name)}</div>${row("国家", p.country)}${row("装机容量", p.capacity_mw ? p.capacity_mw.toLocaleString() + " MW" : "")}</div>`,
  },
];

const sId = (id: string) => `${id}-fsrc`;
const lId = (id: string) => `${id}-flyr`;

/** 本文件批量渲染的全部图层 id（供 foregroundClickLayers 判断"该点是否已命中更具体的要素"）。
 * 热力图(kind:"heatmap")无点击弹窗，不纳入。 */
export const ALL_FEATURE_LAYER_IDS = DEFS.filter((d) => d.kind !== "heatmap").map((d) => lId(d.id));

function firstSymbolId(map: maplibregl.Map): string | undefined {
  try { for (const l of map.getStyle().layers ?? []) if (l.type === "symbol") return l.id; }
  catch { /* */ }
  return undefined;
}

export default function FeatureLayers() {
  const map = useMap();
  const activeIds = useMapStore((s) => s.activeLayerIds);
  const idsRef = useRef(activeIds); idsRef.current = activeIds;

  // URL 数据源：MapLibre 在 Worker 中下载+解析，大数据(海缆/火山)不卡主线程；幂等无死循环。
  const reconcile = useCallback(() => {
    if (!map || !map.isStyleLoaded()) return;
    for (const def of DEFS) {
      const on = idsRef.current.has(def.id);
      const has = !!map.getLayer(lId(def.id));
      if (on && !has) {
        try {
          if (!map.getSource(sId(def.id)))
            map.addSource(sId(def.id), { type: "geojson", data: `${API}${def.endpoint}` });
          map.addLayer({ id: lId(def.id), type: def.kind, source: sId(def.id), paint: def.paint } as any,
            def.kind === "circle" ? undefined : firstSymbolId(map));
        } catch { /* */ }
      } else if (!on && has) {
        if (map.getLayer(lId(def.id))) map.removeLayer(lId(def.id));
        if (map.getSource(sId(def.id))) map.removeSource(sId(def.id));
      }
    }
  }, [map]);

  useEffect(() => {
    if (!map) return;
    reconcile();
    map.on("styledata", reconcile);
    map.on("idle", reconcile);

    // 点击弹窗 + 悬停指针
    const handlers: Array<[string, (e: maplibregl.MapLayerMouseEvent) => void]> = [];
    for (const def of DEFS) {
      if (def.kind === "heatmap") continue;   // 热力图无点击弹窗
      const onClick = (e: maplibregl.MapLayerMouseEvent) => {
        const f = e.features?.[0]; if (!f) return;
        const geom = f.geometry;
        const at = geom.type === "Point" ? (geom.coordinates as [number, number]) : e.lngLat;
        let html = def.popup(f.properties);
        // 静态资料图层（硬编码设施清单）：在弹窗末尾统一附加提示，
        // 所有模板均以外层容器的 </div> 收尾，插在其前即落在内边距范围内。
        if (STATIC_LAYERS.has(def.id) && html.endsWith("</div>")) {
          html = html.slice(0, -"</div>".length) + STATIC_POPUP_NOTE + "</div>";
        }
        showSharedPopup(map, at as any, html, `feature:${def.id}`, { offset: 8, maxWidth: "260px" });
      };
      map.on("click", lId(def.id), onClick);
      handlers.push([lId(def.id), onClick]);
    }

    return () => {
      map.off("styledata", reconcile);
      map.off("idle", reconcile);
      for (const [id, h] of handlers) map.off("click", id, h);
      for (const def of DEFS) {
        try {
          if (map.getLayer(lId(def.id))) map.removeLayer(lId(def.id));
          if (map.getSource(sId(def.id))) map.removeSource(sId(def.id));
        } catch { /* */ }
      }
    };
  }, [map, reconcile]);

  useEffect(() => { reconcile(); }, [activeIds, reconcile]);

  return null;
}
