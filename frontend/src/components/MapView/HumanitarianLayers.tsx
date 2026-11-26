/**
 * 人道主义 / 冲突事件图层（三个独立开关）：
 *  - conflict-events    ACLED 武装冲突事件（按事件类型着色、按伤亡数缩放）
 *  - osint-humanitarian ReliefWeb（UN OCHA）灾害与人道危机
 *  - osint-outbreaks    WHO 疾病暴发通报
 *
 * ACLED / ReliefWeb 需免费凭据，未配置时后端返回空并附申请说明，图层静默为空。
 * 注意：国家质心纬度可能为 0（如刚果金），判空一律用 != null，不可用真值判断。
 *
 * 结构约定（2026-08-30 重构，与 RadioStationLayer 同款）：取数只写 dataRef，
 * ensure() 幂等建图层 + 写数据，交给 useReconcile（styledata/idle 兜底）。
 * 此前图层在 .then() 回调里内联创建、且以响应到达那一刻的 isStyleLoaded() 为门——
 * 图层开关持久化的页面在样式就绪前挂载时，响应一回来就被丢弃且无事件再补救
 * （灾害图层同款缺陷）；切底图后图层也不会重建。
 *
 * 变化增量引擎（2026-09-06 新增）：三个信源开启后除首次取数外还会按后端缓存
 * 周期轮询（15/30/60 分钟），每轮结果在写入地图数据之前额外喂给
 * `feedStore.recordSnapshot()`——纯比对逻辑在 utils/sweepDelta.ts，只产出与
 * 上一轮相比「新增/升级/降级/消失」的条目，由侧栏「动态」面板呈现，而不是
 * 让用户在每次整包刷新的图层里自己肉眼找差异。ACLED 用伤亡数当严重度，
 * ReliefWeb 用 status（alert>ongoing>past）映射严重度，WHO 无严重度概念、
 * 只产生新增/消失。首轮（无基线）只建立快照、不产生事件。
 */

import { useCallback, useEffect, useRef } from "react";
import maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useMapStore } from "../../store/mapStore";
import apiClient from "../../api/client";
import { esc, safeUrl } from "../../utils/html";
import { showSharedPopup, closeSharedPopup } from "../../utils/sharedPopup";
import { useReconcile } from "../../hooks/useReconcile";
import { syncGeoJSONData } from "../../utils/mapSourceSync";
import { usePolling } from "../../hooks/usePolling";
import { useFeedStore } from "../../store/feedStore";
import type { SweepItem } from "../../utils/sweepDelta";
import { styleReady } from "../../utils/styleReady";
import { currentLanguage } from "../../i18n/store";
import { fill, textOf } from "../../i18n/catalog";
import { P6A_MAP_POPUPS } from "../../i18n/catalogs/p6aMapPopups";

const tr = (id: string, values?: Record<string, string | number>): string =>
  fill(textOf(currentLanguage(), P6A_MAP_POPUPS[id], "p6aMapPopups", id, id), values ?? {});

/** ReliefWeb 状态到"变化增量"引擎严重度的映射——alert 最紧急，past 最不紧急，
 *  数值越大代表越紧急，status 从 past 变为 alert 即判定为"升级" */
const RW_STATUS_SEVERITY: Record<string, number> = { alert: 2, ongoing: 1, past: 0 };

const ACLED_SRC = "ggip-acled", ACLED_LYR = "ggip-acled-layer";
const RW_SRC = "ggip-reliefweb", RW_LYR = "ggip-reliefweb-layer";
const WHO_SRC = "ggip-who", WHO_LYR = "ggip-who-layer";

export const HUM_PICK_LAYERS = [ACLED_LYR, RW_LYR, WHO_LYR];
const OWNER_ACLED = "acled", OWNER_RW = "reliefweb", OWNER_WHO = "who";

/** 外部信源文本进入 popup 前必须转义，避免 HTML 注入 */
const EVENT_ZH: Record<string, string> = {
  "Battles": "humEventBattles",
  "Explosions/Remote violence": "humEventExplosions",
  "Violence against civilians": "humEventViolenceCivilians",
  "Protests": "humEventProtests",
  "Riots": "humEventRiots",
  "Strategic developments": "humEventStrategic",
};

const STATUS_ZH: Record<string, string> = { alert: "humStatusAlert", ongoing: "humStatusOngoing", past: "humStatusPast" };

function fmtDate(v: unknown): string {
  if (!v) return "—";
  const d = new Date(String(v));
  // 解析失败时原样回显来源字段，此处必须转义（该值来自 ReliefWeb / WHO 外部数据）
  return isNaN(d.getTime()) ? esc(v) : d.toLocaleDateString("zh-CN");
}

export default function HumanitarianLayers() {
  const map = useMap();
  const showAcled = useMapStore((s) => s.activeLayerIds.has("conflict-events"));
  const showRw = useMapStore((s) => s.activeLayerIds.has("osint-humanitarian"));
  const showWho = useMapStore((s) => s.activeLayerIds.has("osint-outbreaks"));

  // 点击处理器只注册一次，与图层的创建/重建时机解耦（MapLibre 的图层点击事件
  // 在图层被移除/重建后仍由同一监听器命中，不需要随 styledata 重挂）
  useEffect(() => {
    if (!map) return;

    const onAcledClick = (e: maplibregl.MapLayerMouseEvent) => {
      const f = e.features?.[0]; if (!f) return;
      const p = f.properties as any;
      showSharedPopup(map, (f.geometry as GeoJSON.Point).coordinates as [number, number],
        `
          <div class="ggip-popup-inner">
            <div class="popup-title">${esc(tr(EVENT_ZH[p.type] ?? String(p.type ?? "")))}</div>
            <div class="row"><span class="label">${tr("humAcledLabelSubtype")}</span><span class="val">${esc(p.sub_type)}</span></div>
            <div class="row"><span class="label">${tr("humAcledLabelDate")}</span><span class="val">${esc(p.date)}</span></div>
            <div class="row"><span class="label">${tr("humAcledLabelLocation")}</span><span class="val">${esc(p.location)}${p.country ? " · " + esc(p.country) : ""}</span></div>
            <div class="row"><span class="label">${tr("humAcledLabelFatalities")}</span><span class="val">${tr("humAcledFatalities", { n: esc(p.fatalities) })}</span></div>
            <div class="row"><span class="label">${tr("humAcledLabelActors")}</span><span class="val">${esc(p.actor1)}${p.actor2 ? " / " + esc(p.actor2) : ""}</span></div>
            ${p.notes ? `<div style="margin-top:6px;font-size:10px;line-height:1.6;opacity:.8">${esc(p.notes).slice(0, 260)}</div>` : ""}
            <div style="margin-top:5px;font-size:9px;opacity:.55">${esc(tr("humAcledSource", { source: p.source ? " · " + esc(p.source) : "" }))}</div>
          </div>`,
        OWNER_ACLED, { offset: 10, maxWidth: "300px" });
    };
    const onRwClick = (e: maplibregl.MapLayerMouseEvent) => {
      const f = e.features?.[0]; if (!f) return;
      const p = f.properties as any;
      showSharedPopup(map, (f.geometry as GeoJSON.Point).coordinates as [number, number],
        `
          <div class="ggip-popup-inner">
            <div class="popup-title">${esc(p.name)}</div>
            <div class="row"><span class="label">${tr("humRwLabelStatus")}</span><span class="val">${esc(tr(STATUS_ZH[p.status] ?? String(p.status ?? "")))}</span></div>
            <div class="row"><span class="label">${tr("humRwLabelType")}</span><span class="val">${esc(p.types)}</span></div>
            <div class="row"><span class="label">${tr("humRwLabelCountry")}</span><span class="val">${esc(p.country)}</span></div>
            <div class="row"><span class="label">${tr("humRwLabelDate")}</span><span class="val">${fmtDate(p.date)}</span></div>
            ${p.description ? `<div style="margin-top:6px;font-size:10px;line-height:1.6;opacity:.8">${esc(p.description).slice(0, 260)}</div>` : ""}
            ${p.url ? `<div style="margin-top:6px"><a href="${safeUrl(p.url)}" target="_blank" rel="noopener noreferrer" style="font-size:10px">${tr("humRwLink")}</a></div>` : ""}
            <div style="margin-top:5px;font-size:9px;opacity:.55">${tr("humRwSource")}</div>
          </div>`,
        OWNER_RW, { offset: 10, maxWidth: "300px" });
    };
    const onWhoClick = (e: maplibregl.MapLayerMouseEvent) => {
      const f = e.features?.[0]; if (!f) return;
      const p = f.properties as any;
      showSharedPopup(map, (f.geometry as GeoJSON.Point).coordinates as [number, number],
        `
          <div class="ggip-popup-inner">
            <div class="popup-title">${esc(p.title)}</div>
            <div class="row"><span class="label">${tr("humWhoLabelDate")}</span><span class="val">${fmtDate(p.date)}</span></div>
            <div class="row"><span class="label">${tr("humWhoLabelCountries")}</span><span class="val">${esc(p.countries)}</span></div>
            ${p.summary ? `<div style="margin-top:6px;font-size:10px;line-height:1.6;opacity:.8">${esc(p.summary).slice(0, 300)}</div>` : ""}
            ${p.url ? `<div style="margin-top:6px"><a href="${safeUrl(p.url)}" target="_blank" rel="noopener noreferrer" style="font-size:10px">${tr("humWhoLink")}</a></div>` : ""}
            <div style="margin-top:5px;font-size:9px;opacity:.55">${tr("humWhoSource")}</div>
          </div>`,
        OWNER_WHO, { offset: 10, maxWidth: "300px" });
    };

    map.on("click", ACLED_LYR, onAcledClick);
    map.on("click", RW_LYR, onRwClick);
    map.on("click", WHO_LYR, onWhoClick);
    return () => {
      map.off("click", ACLED_LYR, onAcledClick);
      map.off("click", RW_LYR, onRwClick);
      map.off("click", WHO_LYR, onWhoClick);
      closeSharedPopup(OWNER_ACLED);
      closeSharedPopup(OWNER_RW);
      closeSharedPopup(OWNER_WHO);
    };
  }, [map]);

  // ── ACLED ──────────────────────────────────────────────────────────────────
  const acledRef = useRef<GeoJSON.FeatureCollection | null>(null);
  const acledLoadingRef = useRef(false);

  const removeAcled = (m: maplibregl.Map) => {
    try {
      if (m.getLayer(ACLED_LYR)) m.removeLayer(ACLED_LYR);
      if (m.getSource(ACLED_SRC)) m.removeSource(ACLED_SRC);
    } catch { /* */ }
  };

  const ensureAcled = useCallback(() => {
    if (!map || !styleReady(map)) return;   // 样式未就绪：useReconcile 会在 styledata/idle 再调
    if (!useMapStore.getState().activeLayerIds.has("conflict-events")) { removeAcled(map); return; }
    if (!acledRef.current) return;              // 数据尚未就绪，加载完成后会再调
    const src = map.getSource(ACLED_SRC) as maplibregl.GeoJSONSource | undefined;
    if (src) { syncGeoJSONData(src, acledRef.current); return; }
    map.addSource(ACLED_SRC, { type: "geojson", data: acledRef.current });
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
  }, [map]);

  const loadAcled = useCallback(async () => {
    if (acledLoadingRef.current) return;
    acledLoadingRef.current = true;
    try {
      const r = await apiClient.get("/humanitarian/acled", { params: { days: 30, limit: 600 } });
      const events: any[] = (r.data?.events ?? []).filter((e: any) => e.lat != null && e.lon != null);
      acledRef.current = {
        type: "FeatureCollection",
        features: events.map((e: any) => ({
          type: "Feature" as const,
          geometry: { type: "Point" as const, coordinates: [e.lon, e.lat] },
          properties: {
            type: e.type, sub_type: e.sub_type, date: e.date, country: e.country,
            location: e.location, fatalities: e.fatalities ?? 0,
            actor1: e.actor1, actor2: e.actor2, notes: e.notes, source: e.source,
          },
        })),
      };
      ensureAcled();
      if (events.some((e) => e.id != null)) {
        useFeedStore.getState().recordSnapshot(
          "conflict-events",
          events.filter((e) => e.id != null).map((e): SweepItem => ({
            id: String(e.id),
            label: `${tr(EVENT_ZH[e.type] ?? e.type ?? "humFallbackConflictEvent")} · ${e.location ?? e.country ?? ""}`,
            severity: e.fatalities ?? 0,
            lat: e.lat, lon: e.lon,
          })),
        );
      }
    } catch { /* 未配置凭据/不可达：axios 拦截器已标红 */ }
    finally { acledLoadingRef.current = false; }
  }, [ensureAcled]);

  useReconcile(map, ensureAcled);
  useEffect(() => {
    if (!map) return;
    if (showAcled) loadAcled(); else ensureAcled();
  }, [map, showAcled, loadAcled, ensureAcled]);
  useEffect(() => {
    if (!map) return;
    return () => removeAcled(map);
  }, [map]);
  // 与后端 15 分钟缓存对齐——immediate:false 避免与上面开关触发的首次 loadAcled 重复请求
  usePolling(loadAcled, 15 * 60 * 1000, { enabled: showAcled, immediate: false });

  // ── ReliefWeb ──────────────────────────────────────────────────────────────
  const rwRef = useRef<GeoJSON.FeatureCollection | null>(null);
  const rwLoadingRef = useRef(false);

  const removeRw = (m: maplibregl.Map) => {
    try {
      if (m.getLayer(RW_LYR)) m.removeLayer(RW_LYR);
      if (m.getSource(RW_SRC)) m.removeSource(RW_SRC);
    } catch { /* */ }
  };

  const ensureRw = useCallback(() => {
    if (!map || !styleReady(map)) return;
    if (!useMapStore.getState().activeLayerIds.has("osint-humanitarian")) { removeRw(map); return; }
    if (!rwRef.current) return;
    const src = map.getSource(RW_SRC) as maplibregl.GeoJSONSource | undefined;
    if (src) { syncGeoJSONData(src, rwRef.current); return; }
    map.addSource(RW_SRC, { type: "geojson", data: rwRef.current });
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
  }, [map]);

  const loadRw = useCallback(async () => {
    if (rwLoadingRef.current) return;
    rwLoadingRef.current = true;
    try {
      const r = await apiClient.get("/humanitarian/reliefweb", { params: { status: "alert,ongoing", limit: 200 } });
      const disasters: any[] = (r.data?.disasters ?? []).filter((d: any) => d.lat != null && d.lon != null);
      rwRef.current = {
        type: "FeatureCollection",
        features: disasters.map((d: any) => ({
          type: "Feature" as const,
          geometry: { type: "Point" as const, coordinates: [d.lon, d.lat] },
          properties: {
            name: d.name, status: d.status, country: d.country,
            types: (d.types ?? []).join(" / "), date: d.date,
            description: d.description, url: d.url,
          },
        })),
      };
      ensureRw();
      if (disasters.some((d) => d.id != null)) {
        useFeedStore.getState().recordSnapshot(
          "osint-humanitarian",
          disasters.filter((d) => d.id != null).map((d): SweepItem => ({
            id: String(d.id),
            label: `${d.name ?? tr("humFallbackDisasterReport")} · ${d.country ?? ""}`,
            severity: RW_STATUS_SEVERITY[d.status] ?? undefined,
            lat: d.lat, lon: d.lon, url: d.url ?? null,
          })),
        );
      }
    } catch { /* */ }
    finally { rwLoadingRef.current = false; }
  }, [ensureRw]);

  useReconcile(map, ensureRw);
  useEffect(() => {
    if (!map) return;
    if (showRw) loadRw(); else ensureRw();
  }, [map, showRw, loadRw, ensureRw]);
  useEffect(() => {
    if (!map) return;
    return () => removeRw(map);
  }, [map]);
  usePolling(loadRw, 30 * 60 * 1000, { enabled: showRw, immediate: false });

  // ── WHO 疾病暴发 ───────────────────────────────────────────────────────────
  const whoRef = useRef<GeoJSON.FeatureCollection | null>(null);
  const whoLoadingRef = useRef(false);

  const removeWho = (m: maplibregl.Map) => {
    try {
      if (m.getLayer(WHO_LYR)) m.removeLayer(WHO_LYR);
      if (m.getSource(WHO_SRC)) m.removeSource(WHO_SRC);
    } catch { /* */ }
  };

  const ensureWho = useCallback(() => {
    if (!map || !styleReady(map)) return;
    if (!useMapStore.getState().activeLayerIds.has("osint-outbreaks")) { removeWho(map); return; }
    if (!whoRef.current) return;
    const src = map.getSource(WHO_SRC) as maplibregl.GeoJSONSource | undefined;
    if (src) { syncGeoJSONData(src, whoRef.current); return; }
    map.addSource(WHO_SRC, { type: "geojson", data: whoRef.current });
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
  }, [map]);

  const loadWho = useCallback(async () => {
    if (whoLoadingRef.current) return;
    whoLoadingRef.current = true;
    try {
      const r = await apiClient.get("/humanitarian/who", { params: { limit: 60 } });
      const outbreaks: any[] = (r.data?.outbreaks ?? []).filter((o: any) => o.lat != null && o.lon != null);
      whoRef.current = {
        type: "FeatureCollection",
        features: outbreaks.map((o: any) => ({
          type: "Feature" as const,
          geometry: { type: "Point" as const, coordinates: [o.lon, o.lat] },
          properties: {
            title: o.title, date: o.date, summary: o.summary, url: o.url,
            countries: (o.countries ?? []).join(" / "),
          },
        })),
      };
      ensureWho();
      // WHO 通报无严重度概念，只产生"新增/消失"，不产生"升级/降级"
      if (outbreaks.some((o) => o.id != null)) {
        useFeedStore.getState().recordSnapshot(
          "osint-outbreaks",
          outbreaks.filter((o) => o.id != null).map((o): SweepItem => ({
            id: String(o.id),
            label: o.title ?? tr("humFallbackWhoReport"),
            lat: o.lat, lon: o.lon, url: o.url ?? null,
          })),
        );
      }
    } catch { /* */ }
    finally { whoLoadingRef.current = false; }
  }, [ensureWho]);

  useReconcile(map, ensureWho);
  useEffect(() => {
    if (!map) return;
    if (showWho) loadWho(); else ensureWho();
  }, [map, showWho, loadWho, ensureWho]);
  useEffect(() => {
    if (!map) return;
    return () => removeWho(map);
  }, [map]);
  usePolling(loadWho, 60 * 60 * 1000, { enabled: showWho, immediate: false });

  return null;
}
