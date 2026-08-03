/**
 * 人道主义 / 冲突事件图层（三个独立开关）：
 *  - conflict-events    ACLED 武装冲突事件（按事件类型着色、按伤亡数缩放）
 *  - osint-humanitarian ReliefWeb（UN OCHA）灾害与人道危机
 *  - osint-outbreaks    WHO 疾病暴发通报
 *
 * ACLED / ReliefWeb 需免费凭据，未配置时后端返回空并附申请说明，图层静默为空。
 * 注意：国家质心纬度可能为 0（如刚果金），判空一律用 != null，不可用真值判断。
 */

import { useEffect } from "react";
import maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useMapStore } from "../../store/mapStore";
import apiClient from "../../api/client";

const ACLED_SRC = "ggip-acled", ACLED_LYR = "ggip-acled-layer";
const RW_SRC = "ggip-reliefweb", RW_LYR = "ggip-reliefweb-layer";
const WHO_SRC = "ggip-who", WHO_LYR = "ggip-who-layer";

export const HUM_PICK_LAYERS = [ACLED_LYR, RW_LYR, WHO_LYR];

/** 外部信源文本进入 popup 前必须转义，避免 HTML 注入 */
function esc(s: unknown): string {
  return String(s ?? "—").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));
}

const EVENT_ZH: Record<string, string> = {
  "Battles": "武装冲突",
  "Explosions/Remote violence": "爆炸/远程打击",
  "Violence against civilians": "针对平民的暴力",
  "Protests": "抗议",
  "Riots": "骚乱",
  "Strategic developments": "战略动向",
};

const STATUS_ZH: Record<string, string> = { alert: "预警", ongoing: "持续中", past: "已结束" };

function fmtDate(v: unknown): string {
  if (!v) return "—";
  const d = new Date(String(v));
  return isNaN(d.getTime()) ? String(v) : d.toLocaleDateString("zh-CN");
}

export default function HumanitarianLayers() {
  const map = useMap();
  const showAcled = useMapStore((s) => s.activeLayerIds.has("conflict-events"));
  const showRw = useMapStore((s) => s.activeLayerIds.has("osint-humanitarian"));
  const showWho = useMapStore((s) => s.activeLayerIds.has("osint-outbreaks"));

  // ── ACLED ──────────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!map) return;
    let alive = true;
    let popup: maplibregl.Popup | null = null;

    const remove = () => {
      try {
        if (map.getLayer(ACLED_LYR)) map.removeLayer(ACLED_LYR);
        if (map.getSource(ACLED_SRC)) map.removeSource(ACLED_SRC);
      } catch { /* */ }
    };

    const onClick = (e: maplibregl.MapLayerMouseEvent) => {
      const f = e.features?.[0]; if (!f) return;
      const p = f.properties as any;
      popup?.remove();
      popup = new maplibregl.Popup({ offset: 10, maxWidth: "300px" })
        .setLngLat((f.geometry as GeoJSON.Point).coordinates as [number, number])
        .setHTML(`
          <div class="ggip-popup-inner">
            <div class="popup-title">${esc(EVENT_ZH[p.type] ?? p.type)}</div>
            <div class="row"><span class="label">细分</span><span class="val">${esc(p.sub_type)}</span></div>
            <div class="row"><span class="label">日期</span><span class="val">${esc(p.date)}</span></div>
            <div class="row"><span class="label">地点</span><span class="val">${esc(p.location)}${p.country ? " · " + esc(p.country) : ""}</span></div>
            <div class="row"><span class="label">伤亡</span><span class="val">${esc(p.fatalities)} 人</span></div>
            <div class="row"><span class="label">冲突方</span><span class="val">${esc(p.actor1)}${p.actor2 ? " / " + esc(p.actor2) : ""}</span></div>
            ${p.notes ? `<div style="margin-top:6px;font-size:10px;line-height:1.6;opacity:.8">${esc(p.notes).slice(0, 260)}</div>` : ""}
            <div style="margin-top:5px;font-size:9px;opacity:.55">来源 ACLED${p.source ? " · " + esc(p.source) : ""}</div>
          </div>`)
        .addTo(map);
    };

    if (!showAcled) { remove(); return; }

    apiClient.get("/humanitarian/acled", { params: { days: 30, limit: 600 } })
      .then((r) => {
        if (!alive || !map.isStyleLoaded()) return;
        const fc: GeoJSON.FeatureCollection = {
          type: "FeatureCollection",
          features: (r.data?.events ?? [])
            .filter((e: any) => e.lat != null && e.lon != null)
            .map((e: any) => ({
              type: "Feature" as const,
              geometry: { type: "Point" as const, coordinates: [e.lon, e.lat] },
              properties: {
                type: e.type, sub_type: e.sub_type, date: e.date, country: e.country,
                location: e.location, fatalities: e.fatalities ?? 0,
                actor1: e.actor1, actor2: e.actor2, notes: e.notes, source: e.source,
              },
            })),
        };
        if (map.getSource(ACLED_SRC)) {
          (map.getSource(ACLED_SRC) as maplibregl.GeoJSONSource).setData(fc);
          return;
        }
        map.addSource(ACLED_SRC, { type: "geojson", data: fc });
        map.addLayer({
          id: ACLED_LYR, type: "circle", source: ACLED_SRC,
          paint: {
            // 伤亡越多点越大（0 人也保留可见的最小尺寸）
            "circle-radius": ["interpolate", ["linear"], ["get", "fatalities"],
              0, 3.2, 5, 6, 25, 11, 100, 18],
            "circle-color": ["match", ["get", "type"],
              "Battles", "#e8443a",
              "Explosions/Remote violence", "#ff8c20",
              "Violence against civilians", "#b02a5a",
              "Protests", "#3f8ce8",
              "Riots", "#9a5ce0",
              "#8a8a8a"],
            "circle-opacity": 0.62,
            "circle-stroke-color": "#ffffff",
            "circle-stroke-width": 0.6,
            "circle-stroke-opacity": 0.55,
          },
        });
        map.on("click", ACLED_LYR, onClick);
      })
      .catch(() => { /* 未配置凭据/不可达 → 静默 */ });

    return () => {
      alive = false;
      popup?.remove();
      try { map.off("click", ACLED_LYR, onClick); } catch { /* */ }
      remove();
    };
  }, [map, showAcled]);

  // ── ReliefWeb ──────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!map) return;
    let alive = true;
    let popup: maplibregl.Popup | null = null;

    const remove = () => {
      try {
        if (map.getLayer(RW_LYR)) map.removeLayer(RW_LYR);
        if (map.getSource(RW_SRC)) map.removeSource(RW_SRC);
      } catch { /* */ }
    };

    const onClick = (e: maplibregl.MapLayerMouseEvent) => {
      const f = e.features?.[0]; if (!f) return;
      const p = f.properties as any;
      popup?.remove();
      popup = new maplibregl.Popup({ offset: 10, maxWidth: "300px" })
        .setLngLat((f.geometry as GeoJSON.Point).coordinates as [number, number])
        .setHTML(`
          <div class="ggip-popup-inner">
            <div class="popup-title">${esc(p.name)}</div>
            <div class="row"><span class="label">状态</span><span class="val">${esc(STATUS_ZH[p.status] ?? p.status)}</span></div>
            <div class="row"><span class="label">类型</span><span class="val">${esc(p.types)}</span></div>
            <div class="row"><span class="label">国家</span><span class="val">${esc(p.country)}</span></div>
            <div class="row"><span class="label">日期</span><span class="val">${fmtDate(p.date)}</span></div>
            ${p.description ? `<div style="margin-top:6px;font-size:10px;line-height:1.6;opacity:.8">${esc(p.description).slice(0, 260)}</div>` : ""}
            ${p.url ? `<div style="margin-top:6px"><a href="${esc(p.url)}" target="_blank" rel="noopener" style="font-size:10px">查看 ReliefWeb 页面</a></div>` : ""}
            <div style="margin-top:5px;font-size:9px;opacity:.55">来源 ReliefWeb (UN OCHA)</div>
          </div>`)
        .addTo(map);
    };

    if (!showRw) { remove(); return; }

    apiClient.get("/humanitarian/reliefweb", { params: { status: "alert,ongoing", limit: 200 } })
      .then((r) => {
        if (!alive || !map.isStyleLoaded()) return;
        const fc: GeoJSON.FeatureCollection = {
          type: "FeatureCollection",
          features: (r.data?.disasters ?? [])
            .filter((d: any) => d.lat != null && d.lon != null)
            .map((d: any) => ({
              type: "Feature" as const,
              geometry: { type: "Point" as const, coordinates: [d.lon, d.lat] },
              properties: {
                name: d.name, status: d.status, country: d.country,
                types: (d.types ?? []).join(" / "), date: d.date,
                description: d.description, url: d.url,
              },
            })),
        };
        if (map.getSource(RW_SRC)) {
          (map.getSource(RW_SRC) as maplibregl.GeoJSONSource).setData(fc);
          return;
        }
        map.addSource(RW_SRC, { type: "geojson", data: fc });
        map.addLayer({
          id: RW_LYR, type: "circle", source: RW_SRC,
          paint: {
            "circle-radius": ["interpolate", ["linear"], ["zoom"], 2, 5, 6, 8, 10, 11],
            "circle-color": ["match", ["get", "status"], "alert", "#ff5c3a", "#f0a830"],
            "circle-opacity": 0.6,
            "circle-stroke-color": "#ffffff",
            "circle-stroke-width": 0.8,
            "circle-stroke-opacity": 0.6,
          },
        });
        map.on("click", RW_LYR, onClick);
      })
      .catch(() => { /* */ });

    return () => {
      alive = false;
      popup?.remove();
      try { map.off("click", RW_LYR, onClick); } catch { /* */ }
      remove();
    };
  }, [map, showRw]);

  // ── WHO 疾病暴发 ───────────────────────────────────────────────────────────
  useEffect(() => {
    if (!map) return;
    let alive = true;
    let popup: maplibregl.Popup | null = null;

    const remove = () => {
      try {
        if (map.getLayer(WHO_LYR)) map.removeLayer(WHO_LYR);
        if (map.getSource(WHO_SRC)) map.removeSource(WHO_SRC);
      } catch { /* */ }
    };

    const onClick = (e: maplibregl.MapLayerMouseEvent) => {
      const f = e.features?.[0]; if (!f) return;
      const p = f.properties as any;
      popup?.remove();
      popup = new maplibregl.Popup({ offset: 10, maxWidth: "300px" })
        .setLngLat((f.geometry as GeoJSON.Point).coordinates as [number, number])
        .setHTML(`
          <div class="ggip-popup-inner">
            <div class="popup-title">${esc(p.title)}</div>
            <div class="row"><span class="label">日期</span><span class="val">${fmtDate(p.date)}</span></div>
            <div class="row"><span class="label">涉及国家</span><span class="val">${esc(p.countries)}</span></div>
            ${p.summary ? `<div style="margin-top:6px;font-size:10px;line-height:1.6;opacity:.8">${esc(p.summary).slice(0, 300)}</div>` : ""}
            ${p.url ? `<div style="margin-top:6px"><a href="${esc(p.url)}" target="_blank" rel="noopener" style="font-size:10px">查看 WHO 通报原文</a></div>` : ""}
            <div style="margin-top:5px;font-size:9px;opacity:.55">来源 WHO · 位置按标题国名解析，为国家质心</div>
          </div>`)
        .addTo(map);
    };

    if (!showWho) { remove(); return; }

    apiClient.get("/humanitarian/who", { params: { limit: 60 } })
      .then((r) => {
        if (!alive || !map.isStyleLoaded()) return;
        const fc: GeoJSON.FeatureCollection = {
          type: "FeatureCollection",
          features: (r.data?.outbreaks ?? [])
            .filter((o: any) => o.lat != null && o.lon != null)
            .map((o: any) => ({
              type: "Feature" as const,
              geometry: { type: "Point" as const, coordinates: [o.lon, o.lat] },
              properties: {
                title: o.title, date: o.date, summary: o.summary, url: o.url,
                countries: (o.countries ?? []).join(" / "),
              },
            })),
        };
        if (map.getSource(WHO_SRC)) {
          (map.getSource(WHO_SRC) as maplibregl.GeoJSONSource).setData(fc);
          return;
        }
        map.addSource(WHO_SRC, { type: "geojson", data: fc });
        map.addLayer({
          id: WHO_LYR, type: "circle", source: WHO_SRC,
          paint: {
            "circle-radius": ["interpolate", ["linear"], ["zoom"], 2, 5, 6, 8.5, 10, 12],
            "circle-color": "#2fc4a8",
            "circle-opacity": 0.55,
            "circle-stroke-color": "#d8fff5",
            "circle-stroke-width": 0.9,
            "circle-stroke-opacity": 0.7,
          },
        });
        map.on("click", WHO_LYR, onClick);
      })
      .catch(() => { /* */ });

    return () => {
      alive = false;
      popup?.remove();
      try { map.off("click", WHO_LYR, onClick); } catch { /* */ }
      remove();
    };
  }, [map, showWho]);

  return null;
}
