/**
 * NASA FIRMS 活动火点图层（osint-firms，VIIRS 近实时，需免费 FIRMS_MAP_KEY）。
 *
 * 视口感知：FIRMS area API 按范围查询，随视野平移（800ms 防抖）取当前 bbox 的
 * 火点，60s 轮询保持新鲜；页面不可见时轮询自动暂停。未配置密钥时后端返回
 * enabled=false + 指引文案，面板静态标注「需密钥」。
 */

import { useCallback, useEffect, useRef } from "react";
import maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useMapStore } from "../../store/mapStore";
import apiClient from "../../api/client";
import { row } from "../../utils/html";
import { showSharedPopup, closeSharedPopup } from "../../utils/sharedPopup";
import { useReconcile } from "../../hooks/useReconcile";
import { syncGeoJSONData } from "../../utils/mapSourceSync";
import { usePolling } from "../../hooks/usePolling";
import { styleReady } from "../../utils/styleReady";
import { textOf, fill } from "../../i18n/catalog";
import { currentLanguage } from "../../i18n/store";
import { P6A_MAP_LAYERS } from "../../i18n/catalogs/p6aMapLayers";

const tx = (id: string, v?: Record<string, string | number>) => {
  const s = textOf(currentLanguage(), P6A_MAP_LAYERS[id], "p6aMapLayers", id);
  return v ? fill(s, v) : s;
};

export const FIRMS_SRC = "ggip-firms";
export const FIRMS_LYR = "ggip-firms-lyr";
const OWNER = "osint-firms";

function bboxOf(map: maplibregl.Map): [number, number, number, number] {
  const b = map.getBounds();
  return [
    Math.max(-180, b.getWest()), Math.max(-85, b.getSouth()),
    Math.min(180, b.getEast()), Math.min(85, b.getNorth()),
  ];
}

export default function FirmsLayer() {
  const map = useMap();
  const on = useMapStore((s) => s.activeLayerIds.has("osint-firms"));
  const dataRef = useRef<GeoJSON.FeatureCollection | null>(null);
  const bboxRef = useRef<string>("");
  const loadingRef = useRef(false);

  const ensure = useCallback(() => {
    if (!map || !styleReady(map)) return;
    if (!on || !dataRef.current) {
      if (!on) {
        if (map.getLayer(FIRMS_LYR)) map.removeLayer(FIRMS_LYR);
        if (map.getSource(FIRMS_SRC)) map.removeSource(FIRMS_SRC);
      }
      return;
    }
    const src = map.getSource(FIRMS_SRC) as maplibregl.GeoJSONSource | undefined;
    if (src) { syncGeoJSONData(src, dataRef.current); return; }
    map.addSource(FIRMS_SRC, { type: "geojson", data: dataRef.current });
    map.addLayer({
      id: FIRMS_LYR, type: "circle", source: FIRMS_SRC,
      paint: {
        "circle-radius": ["interpolate", ["linear"], ["get", "bright"], 300, 2.5, 340, 4, 380, 6.5],
        "circle-color": ["interpolate", ["linear"], ["get", "bright"], 300, "#ff8c3a", 350, "#ff4d1a", 400, "#ffd23a"],
        "circle-opacity": 0.55,
        "circle-stroke-color": "#ffd9a0",
        "circle-stroke-width": 0.6,
        "circle-stroke-opacity": 0.5,
      },
    } as any);
  }, [map]);

  useReconcile(map, ensure);
  useEffect(() => { ensure(); }, [on, ensure]);

  const load = useCallback(async () => {
    if (!map || loadingRef.current) return;
    const [w, s, e, n] = bboxOf(map);
    // bbox 收敛到 2° 粒度，避免平移时键值抖动导致重复请求
    const bboxKey = `${Math.round(w / 2) * 2},${Math.round(s / 2) * 2},${Math.round(e / 2) * 2},${Math.round(n / 2) * 2}`;
    if (bboxKey === bboxRef.current && dataRef.current) return;
    loadingRef.current = true;
    bboxRef.current = bboxKey;
    try {
      const r = await apiClient.get("/osint/firms", {
        params: { west: w, south: s, east: e, north: n, day: 1 }, timeout: 35000,
      });
      dataRef.current = r.data as GeoJSON.FeatureCollection;
      ensure();
    } catch { /* 拦截器已标红（无密钥 400 / 上游 502） */ }
    finally { loadingRef.current = false; }
  }, [map, ensure]);

  // 激活即取一次；视野移动后由 moveend 触发；60s 轮询保新鲜（不可见时停表）
  useEffect(() => {
    if (!map || !on) return;
    load();
    const onMove = () => { load(); };
    map.on("moveend", onMove);
    return () => { map.off("moveend", onMove); };
  }, [map, on, load]);
  usePolling(load, 60_000, { enabled: !!map && on, immediate: false });

  useEffect(() => {
    if (!map) return;
    const onClick = (e: maplibregl.MapLayerMouseEvent) => {
      const f = e.features?.[0]; if (!f) return;
      const p = f.properties as any;
      showSharedPopup(map, (f.geometry as GeoJSON.Point).coordinates as [number, number],
        `
          <div class="ggip-popup-inner">
            <div class="popup-title">${tx("firmsTitle")}</div>
            ${row(tx("firmsRowBright"), p.bright != null ? `${Number(p.bright).toFixed(0)} K` : null)}
            ${row(tx("firmsRowAcq"), p.acq_date ? `${p.acq_date} ${String(p.acq_time ?? "").padStart(4, "0").replace(/(\d{2})(\d{2})/, "$1:$2")} UTC` : null)}
            ${row(tx("firmsRowConfidence"), p.confidence)}
            ${row(tx("firmsRowDayNight"), p.daynight === "D" ? tx("firmsDay") : p.daynight === "N" ? tx("firmsNight") : null)}
          </div>`,
        OWNER, { offset: 10, maxWidth: "240px" });
    };
    map.on("click", FIRMS_LYR, onClick);
    return () => { map.off("click", FIRMS_LYR, onClick); closeSharedPopup(OWNER); };
  }, [map]);

  useEffect(() => {
    if (!map) return;
    return () => {
      if (map.getLayer(FIRMS_LYR)) map.removeLayer(FIRMS_LYR);
      if (map.getSource(FIRMS_SRC)) map.removeSource(FIRMS_SRC);
    };
  }, [map]);

  return null;
}
