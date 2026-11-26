/** OSINT 矢量信源 — USGS 地震 + NASA EONET 自然事件（按类别着色，点击详情）。 */

import { useCallback, useEffect, useRef } from "react";
import maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useMapStore } from "../../store/mapStore";
import apiClient from "../../api/client";
import { row, esc, safeUrl } from "../../utils/html";
import { showSharedPopup, closeSharedPopup } from "../../utils/sharedPopup";
import { useReconcile } from "../../hooks/useReconcile";
import { syncGeoJSONData } from "../../utils/mapSourceSync";
import { styleReady } from "../../utils/styleReady";
import { currentLanguage } from "../../i18n/store";
import { fill, textOf } from "../../i18n/catalog";
import { P6A_MAP_POPUPS } from "../../i18n/catalogs/p6aMapPopups";

const tr = (id: string, values?: Record<string, string | number>): string =>
  fill(textOf(currentLanguage(), P6A_MAP_POPUPS[id], "p6aMapPopups", id, id), values ?? {});

const Q_SRC = "ggip-quakes";
const Q_LYR = "ggip-quakes-layer";
const POPUP_OWNER = "osint-quakes";

export default function OsintFeedLayers() {
  return (
    <>
      <QuakesLayer />
      <EonetLayer />
    </>
  );
}

function QuakesLayer() {
  const map = useMap();
  const showQuakes = useMapStore((s) => s.activeLayerIds.has("osint-quakes"));
  // 取数只写 dataRef，ensure() 幂等建图层，交给 useReconcile（styledata/idle 兜底）。
  // 此前 ensure() 直接在 .then() 里调、且以响应那一刻的 isStyleLoaded() 为门——
  // 样式重载期间响应到达会被静默丢弃，且无任何事件再补救（灾害图层同款缺陷）。
  const dataRef = useRef<GeoJSON.FeatureCollection | null>(null);
  const stateRef = useRef({ showQuakes });
  stateRef.current = { showQuakes };

  const ensure = useCallback(() => {
    if (!map || !styleReady(map)) return;
    if (!stateRef.current.showQuakes || !dataRef.current) {
      if (!stateRef.current.showQuakes) {
        if (map.getLayer(Q_LYR)) map.removeLayer(Q_LYR);
        if (map.getSource(Q_SRC)) map.removeSource(Q_SRC);
      }
      return;
    }
    const src = map.getSource(Q_SRC) as maplibregl.GeoJSONSource | undefined;
    if (src) { syncGeoJSONData(src, dataRef.current); return; }
    map.addSource(Q_SRC, { type: "geojson", data: dataRef.current });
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
  }, [map]);

  useReconcile(map, ensure);
  useEffect(() => { ensure(); }, [showQuakes, ensure]);

  // 取数与开关解耦：开着就拉（保持每次激活都取最新 24h 数据），数据到达后 ensure()
  useEffect(() => {
    if (!map || !showQuakes) return;
    let alive = true;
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
        dataRef.current = fc;
        ensure();
      })
      .catch(() => { /* 拦截器已标红 */ });
    return () => { alive = false; };
  }, [map, showQuakes, ensure]);

  // 点击处理器只注册这一次，与 ensure() 的调用时机（数据到达才建图层）解耦；
  // 此前把它注册在 ensure() 内部，每次 showQuakes 关闭再打开都会重新建图层、
  // 重新注册一个新的 onClick，而 remove() 从不调用 map.off("click", ...)——
  // 旧的监听器从未被移除，来回切换开关会不断累积。
  useEffect(() => {
    if (!map) return;
    const onClick = (e: maplibregl.MapLayerMouseEvent) => {
      const f = e.features?.[0]; if (!f) return;
      const p = f.properties as any;
      const t = p.time ? new Date(Number(p.time)).toLocaleString("zh-CN", { hour12: false }) : "—";
      showSharedPopup(map, (f.geometry as GeoJSON.Point).coordinates as [number, number],
        `
          <div class="ggip-popup-inner">
            <div class="popup-title">${tr("osintQuakeTitle", { mag: Number(p.mag).toFixed(1) })}</div>
            ${row(tr("osintQuakeLabelPlace"), p.place)}
            ${row(tr("osintQuakeLabelDepth"), p.depth != null ? `${p.depth.toFixed(0)} km` : null)}
            ${row(tr("osintQuakeLabelTime"), t)}
          </div>`,
        POPUP_OWNER, { offset: 10, maxWidth: "260px" });
    };
    map.on("click", Q_LYR, onClick);
    return () => { map.off("click", Q_LYR, onClick); closeSharedPopup(POPUP_OWNER); };
  }, [map]);

  return null;
}


// ── NASA EONET 自然事件（野火/风暴/火山/冰山/沙尘…；免密钥） ──────────────────────

const E_SRC = "ggip-eonet";
const E_LYR = "ggip-eonet-lyr";
const E_OWNER = "osint-eonet";

const E_CAT_COLOR: Record<string, string> = {
  eonetWildfire: "#ff6a3a", eonetSevereStorm: "#4ad0e6", eonetVolcano: "#d0503a", eonetSeaLakeIce: "#9ad0ff",
  eonetFlood: "#4a90d8", eonetEarthquake: "#f8d040", eonetDrought: "#e0c060", eonetDustHaze: "#d0a860",
  eonetLandslide: "#8a7a5a", eonetSnow: "#ffffff", eonetWaterColor: "#40b8a0", eonetExtremeTemp: "#ff4040",
};

function categoryColor(zh: string): string {
  for (const key of Object.keys(E_CAT_COLOR)) {
    if (textOf("zh-CN", P6A_MAP_POPUPS[key], "p6aMapPopups", key, key) === zh) return E_CAT_COLOR[key];
  }
  return "#9ad0ff";
}

function EonetLayer() {
  const map = useMap();
  const on = useMapStore((s) => s.activeLayerIds.has("osint-eonet"));
  const dataRef = useRef<GeoJSON.FeatureCollection | null>(null);

  const ensure = useCallback(() => {
    if (!map || !styleReady(map)) return;
    if (!on || !dataRef.current) {
      if (!on) {
        if (map.getLayer(E_LYR)) map.removeLayer(E_LYR);
        if (map.getSource(E_SRC)) map.removeSource(E_SRC);
      }
      return;
    }
    const src = map.getSource(E_SRC) as maplibregl.GeoJSONSource | undefined;
    if (src) { syncGeoJSONData(src, dataRef.current); return; }
    map.addSource(E_SRC, { type: "geojson", data: dataRef.current });
    map.addLayer({
      id: E_LYR, type: "circle", source: E_SRC,
      paint: {
        "circle-radius": 5,
        "circle-color": ["get", "color"],
        "circle-opacity": 0.6,
        "circle-stroke-color": "#ffffff",
        "circle-stroke-width": 0.7,
        "circle-stroke-opacity": 0.6,
      },
    } as any);
  }, [map]);

  useReconcile(map, ensure);
  useEffect(() => { ensure(); }, [on, ensure]);

  useEffect(() => {
    if (!map || !on) return;
    let alive = true;
    apiClient.get("/osint/eonet")
      .then((r) => {
        if (!alive) return;
        const fc = r.data as GeoJSON.FeatureCollection;
        for (const f of fc.features) {
          const pr = f.properties as any;
          f.properties = { ...pr, color: categoryColor(pr.category_zh) };
        }
        dataRef.current = fc;
        ensure();
      })
      .catch(() => { /* 拦截器已标红 */ });
    return () => { alive = false; };
  }, [map, on, ensure]);

  useEffect(() => {
    if (!map) return;
    const onClick = (e: maplibregl.MapLayerMouseEvent) => {
      const f = e.features?.[0]; if (!f) return;
      const p = f.properties as any;
      const link = p.link ? safeUrl(p.link) : null;
      showSharedPopup(map, (f.geometry as GeoJSON.Point).coordinates as [number, number],
        `
          <div class="ggip-popup-inner">
            <div class="popup-title">${esc(p.title)}</div>
            <div class="row"><span class="label">${tr("osintEonetLabelCategory")}</span><span class="val">${esc(p.category_zh)}（${esc(p.category)}）</span></div>
            <div class="row"><span class="label">${tr("osintEonetLabelDate")}</span><span class="val">${esc(p.date ? String(p.date).slice(0, 10) : "—")}</span></div>
            ${link ? `<div class="row"><span class="label">${tr("osintEonetLabelSource")}</span><span class="val"><a href="${link}" target="_blank" rel="noreferrer">NASA EONET</a></span></div>` : ""}
          </div>`,
        E_OWNER, { offset: 10, maxWidth: "280px" });
    };
    map.on("click", E_LYR, onClick);
    return () => { map.off("click", E_LYR, onClick); closeSharedPopup(E_OWNER); };
  }, [map]);

  return null;
}
