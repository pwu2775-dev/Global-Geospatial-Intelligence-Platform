/**
 * 机场实测飞行类别图层（NOAA/NWS AWC 全球 METAR 快照，约 5,200 个报站）。
 *
 * 数据来源：后端 `/api/v1/aviation/metar/global` 返回的 GeoJSON 点集，每个点是一份
 * 近实时 METAR 报文，属性含 flight_category（VFR/MVFR/IFR/LIFR，缺失为字面量 "null"）。
 *
 * 口径与配色：沿用 aviationWeather.ts 的共用四档判据（VFR 绿 / MVFR 蓝 / IFR 红 /
 * LIFR 紫）。**硬约定**：类别缺失绝不回退成 VFR 的颜色——那等于把"没有观测"画成
 * "天气良好"，paint 的 match 表达式中未收录类别回退为透明，弹窗中明说"未给出"。
 *
 * 生命周期：完全照 PortsLayer 的范式——稳定订阅 + 幂等协调 + 卸载清理；点击弹窗按
 * DisasterLayers 的 sharedPopup 约定（owner="aviation-metar"）。
 */

import { useCallback, useEffect, useRef } from "react";
import maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useMapStore } from "../../store/mapStore";
import { useReconcile } from "../../hooks/useReconcile";
import { styleReady } from "../../utils/styleReady";
import { esc } from "../../utils/html";
import { showSharedPopup, closeSharedPopup } from "../../utils/sharedPopup";
import { textOf, fill } from "../../i18n/catalog";
import { currentLanguage } from "../../i18n/store";
import { P6A_MAP_LAYERS } from "../../i18n/catalogs/p6aMapLayers";
import {
  FLIGHT_CATEGORY_COLORS, normalizeCategory, categoryNameZh,
} from "../../utils/aviationWeather";

const tx = (id: string, v?: Record<string, string | number>) => {
  const s = textOf(currentLanguage(), P6A_MAP_LAYERS[id], "p6aMapLayers", id);
  return v ? fill(s, v) : s;
};

const API = ((import.meta as any).env?.VITE_API_BASE_URL || "/api/v1").replace(/\/$/, "");

export const AWX_LAYER_ID = "weather-aviation-metar";
/** 必须以 -src 结尾：layerRegistry 靠 -src 后缀反查图层。 */
export const AWX_SRC = "weather-aviation-metar-src";
export const AWX_POINT = "ggip-awx-pt";
export const AWX_PICK_LAYERS = [AWX_POINT];
const OWNER = "aviation-metar";

export const AWX_PAINT: Record<string, unknown> = {
  "circle-radius": ["interpolate", ["linear"], ["zoom"], 3, 2.5, 8, 5, 14, 7],
  "circle-color": [
    "match", ["get", "flight_category"],
    "VFR", FLIGHT_CATEGORY_COLORS.VFR,
    "MVFR", FLIGHT_CATEGORY_COLORS.MVFR,
    "IFR", FLIGHT_CATEGORY_COLORS.IFR,
    "LIFR", FLIGHT_CATEGORY_COLORS.LIFR,
    "rgba(0,0,0,0)",          // 未收录/缺失类别 → 透明，绝不能回退成 VFR 的颜色
  ],
  "circle-opacity": 0.9,
  "circle-stroke-color": "#0a0f0c",
  "circle-stroke-width": 0.8,
};

/** 观测时刻（ISO 串）→ zh-CN 本地时间；解析失败原样回退。 */
function fmtObserved(v: unknown): string {
  if (v == null || v === "") return "";
  const d = new Date(String(v));
  if (Number.isNaN(d.getTime())) return String(v);
  return d.toLocaleString("zh-CN", { hour12: false });
}

/** 生成一行 "标签 / 值"；值为 null/undefined/空行的整行省略（不渲染 null 占位）。 */
function row(label: string, val: string | null): string {
  if (val == null || val === "") return "";
  return `<div class="row"><span class="label">${esc(label)}</span><span class="val">${esc(val)}</span></div>`;
}

export function awxPopup(p: Record<string, any>): string {
  const cat = normalizeCategory(p.flight_category);
  const catRow = cat
    ? row(tx("awxRowCategory"), `${categoryNameZh(p.flight_category)}（${String(p.flight_category).toUpperCase()}）`)
    // 上游缺失时明说，不臆造类别
    : row(tx("awxRowCategory"), tx("awxCategoryMissing"));

  const observed = fmtObserved(p.observed_at);

  // 温度 / 露点
  let tempDew = "";
  if (p.temp_c != null || p.dewp_c != null) {
    const t = p.temp_c != null ? String(p.temp_c) + "°C" : "—";
    const d = p.dewp_c != null ? String(p.dewp_c) + "°C" : "—";
    tempDew = row(tx("awxRowTempDew"), `${t} / ${d}`);
  }

  // 风向风速（含阵风）
  let wind = "";
  if (p.wind_dir != null || p.wind_kt != null || p.gust_kt != null) {
    const base = `${p.wind_dir != null ? String(p.wind_dir) + "°" : "—"} ${p.wind_kt != null ? String(p.wind_kt) + " kt" : "—"}`;
    wind = row(tx("awxRowWind"), p.gust_kt != null ? `${base}${tx("awxGust", { kt: String(p.gust_kt) })}` : base);
  }

  // 站名来自 AWC 站点参考表（本地优先）；取不到就不显示，不退化成编造的占位
  const name = p.name != null && p.name !== "" ? String(p.name) : "";
  const vis = p.visibility != null && p.visibility !== ""
    ? row(tx("awxRowVisibility"), String(p.visibility))
    : "";
  const qnh = p.qnh_hpa != null ? row(tx("awxRowQnh"), `${String(p.qnh_hpa)} hPa`) : "";
  const elev = p.elev_m != null ? row(tx("awxRowElevation"), `${String(p.elev_m)} m`) : "";
  const raw = p.raw != null && p.raw !== ""
    ? `<div style="margin-top:6px;padding-top:6px;border-top:1px solid var(--border-2);font-size:10px;line-height:1.6;opacity:.85">${esc(p.raw)}</div>`
    : "";

  const where = p.country != null && p.country !== "" ? row(tx("awxRowCountry"), String(p.country)) : "";

  return `
    <div class="ggip-popup-inner">
      <div class="popup-title">${esc(p.station ?? tx("awxUnknownStation"))}</div>
      ${name ? `<div style="font-size:10px;color:var(--text-2);margin-bottom:3px">${esc(name)}</div>` : ""}
      ${catRow}
      ${observed ? row(tx("awxRowObserved"), observed) : ""}
      ${tempDew}${wind}${vis}${qnh}${elev}${where}
      ${raw}
      <div style="margin-top:5px;font-size:9px;line-height:1.5;opacity:.55">
        ${tx("awxSourceBase")}${name
          ? tx("awxSourceNamed") : tx("awxSourceUnnamed")}
      </div>
    </div>`;
}

export default function AirportWeatherLayer(): null {
  const map = useMap();
  const on = useMapStore((s) => s.activeLayerIds.has(AWX_LAYER_ID));
  const onRef = useRef(on); onRef.current = on;

  const reconcile = useCallback(() => {
    if (!map || !styleReady(map)) return;
    const want = onRef.current;
    const has = !!map.getLayer(AWX_POINT);

    if (want && !has) {
      try {
        if (!map.getSource(AWX_SRC))
          map.addSource(AWX_SRC, { type: "geojson", data: `${API}/aviation/metar/global` });
        map.addLayer({
          id: AWX_POINT, type: "circle", source: AWX_SRC, minzoom: 3, paint: AWX_PAINT,
        } as any);
      } catch (e) {
        console.error("[AirportWeatherLayer] addLayer failed:", e);
      }
    } else if (!want && has) {
      if (map.getLayer(AWX_POINT)) map.removeLayer(AWX_POINT);
      if (map.getSource(AWX_SRC)) map.removeSource(AWX_SRC);
    }
  }, [map]);

  useReconcile(map, reconcile);

  // 点击 → 弹窗
  useEffect(() => {
    if (!map) return;
    const onClick = (e: maplibregl.MapLayerMouseEvent) => {
      const f = e.features?.[0];
      if (!f) return;
      const props = (f.properties || {}) as Record<string, any>;
      const g = f.geometry;
      const coords: [number, number] = g.type === "Point"
        ? (g.coordinates as [number, number])
        : [e.lngLat.lng, e.lngLat.lat];
      try {
        showSharedPopup(map, coords, awxPopup(props), OWNER, { offset: 8, maxWidth: "280px" });
      } catch { /* */ }
    };
    for (const layer of AWX_PICK_LAYERS) map.on("click", layer, onClick);
    return () => {
      closeSharedPopup(OWNER);
      for (const layer of AWX_PICK_LAYERS) {
        try { map.off("click", layer, onClick); } catch { /* */ }
      }
    };
  }, [map]);

  // 卸载兜底清理（useReconcile 的 remove 只在回调触发时执行）
  useEffect(() => {
    if (!map) return;
    return () => {
      try { if (map.getLayer(AWX_POINT)) map.removeLayer(AWX_POINT); } catch { /* */ }
      try { if (map.getSource(AWX_SRC)) map.removeSource(AWX_SRC); } catch { /* */ }
      closeSharedPopup(OWNER);
    };
  }, [map]);

  useEffect(() => { reconcile(); }, [on, reconcile]);

  return null;
}