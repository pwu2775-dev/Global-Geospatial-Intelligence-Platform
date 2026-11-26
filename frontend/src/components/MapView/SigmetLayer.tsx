/**
 * 全球 SIGMET 危险区图层（在效国际 SIGMET 多边形）。
 *
 * 数据来源：后端 `/api/v1/aviation/sigmets` 返回的 GeoJSON 多边形集，属性含
 * hazard（VA 火山灰 / TS 雷暴 / TURB 颠簸 / ICE 积冰 / TC 热带气旋 等）、fir 情报区
 * 代号、valid_from / valid_to（Unix 秒）、base_ft / top_ft 高度层与原始报文 raw。
 *
 * 口径与配色：沿用 aviationWeather.ts 的共用危险区色表；火山灰（VA）与热带气旋
 * （TC）对飞行最致命，绘制时给更高的不透明度（0.42 > 0.28）。弹窗顶部固定说明：
 * SIGMET 由各 FIR 气象当局签发，此处经 NOAA/NWS AWC 聚合。
 *
 * 生命周期：fill + line 双层按 DisasterLayers 范式，点击弹窗走 sharedPopup
 * （owner="aviation-sigmet"）。
 */

import { useCallback, useEffect, useRef } from "react";
import maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useMapStore } from "../../store/mapStore";
import { useReconcile } from "../../hooks/useReconcile";
import { styleReady } from "../../utils/styleReady";
import { esc } from "../../utils/html";
import { showSharedPopup, closeSharedPopup } from "../../utils/sharedPopup";
import {
  HAZARD_COLORS, UNKNOWN_HAZARD_COLOR, hazardNameZh,
} from "../../utils/aviationWeather";
import { textOf, fill } from "../../i18n/catalog";
import { currentLanguage } from "../../i18n/store";
import { P6A_MAP_LAYERS } from "../../i18n/catalogs/p6aMapLayers";

const tx = (id: string, v?: Record<string, string | number>) => {
  const s = textOf(currentLanguage(), P6A_MAP_LAYERS[id], "p6aMapLayers", id);
  return v ? fill(s, v) : s;
};

const API = ((import.meta as any).env?.VITE_API_BASE_URL || "/api/v1").replace(/\/$/, "");

export const SIGMET_LAYER_ID = "weather-aviation-sigmet";
/** 必须以 -src 结尾：layerRegistry 靠 -src 后缀反查图层。 */
export const SIGMET_SRC = "weather-aviation-sigmet-src";
export const SIGMET_FILL = "ggip-sigmet-fill";
export const SIGMET_LINE = "ggip-sigmet-line";
export const SIGMET_PICK_LAYERS = [SIGMET_FILL, SIGMET_LINE];
const OWNER = "aviation-sigmet";

export const SIGMET_FILL_PAINT: Record<string, unknown> = {
  "fill-color": [
    "match", ["get", "hazard"],
    "VA", HAZARD_COLORS.VA,
    "TS", HAZARD_COLORS.TS,
    "TURB", HAZARD_COLORS.TURB,
    "ICE", HAZARD_COLORS.ICE,
    "TC", HAZARD_COLORS.TC,
    UNKNOWN_HAZARD_COLOR,
  ],
  "fill-opacity": ["match", ["get", "hazard"], "VA", 0.42, "TC", 0.42, 0.28],
};

export const SIGMET_LINE_PAINT: Record<string, unknown> = {
  "line-color": [
    "match", ["get", "hazard"],
    "VA", HAZARD_COLORS.VA,
    "TS", HAZARD_COLORS.TS,
    "TURB", HAZARD_COLORS.TURB,
    "ICE", HAZARD_COLORS.ICE,
    "TC", HAZARD_COLORS.TC,
    UNKNOWN_HAZARD_COLOR,
  ],
  "line-width": 1.2,
  "line-opacity": 0.85,
};

/** Unix 秒 → zh-CN 本地时间；null/解析失败回空串（调用方据此省略整行）。 */
function fmtEpoch(sec: unknown): string {
  if (sec == null || sec === "") return "";
  const d = new Date(Number(sec) * 1000);
  if (Number.isNaN(d.getTime())) return String(sec);
  return d.toLocaleString("zh-CN", { hour12: false });
}

/** 高度层：0 → SFC，null/undefined → —，其他 → `<n> ft`（不加千位分隔符）。 */
function ftLabel(n: unknown): string {
  if (n == null || n === "") return "—";
  const v = Number(n);
  if (Number.isNaN(v)) return "—";
  return v === 0 ? "SFC" : `${v} ft`;
}

/** 生成一行 "标签 / 值"；值为 null/undefined/空行的整行省略。 */
function row(label: string, val: string | null): string {
  if (val == null || val === "") return "";
  return `<div class="row"><span class="label">${esc(label)}</span><span class="val">${esc(val)}</span></div>`;
}

export function sigmetPopup(p: Record<string, any>): string {
  const from = fmtEpoch(p.valid_from);
  const to = fmtEpoch(p.valid_to);
  const valid = from && to ? row(tx("sigmetRowValid"), `${from} → ${to}`) : "";

  const raw = p.raw != null && p.raw !== ""
    ? `<div style="margin-top:6px;padding-top:6px;border-top:1px solid var(--border-2);font-size:10px;line-height:1.6;opacity:.85">${esc(p.raw)}</div>`
    : "";

  return `
    <div class="ggip-popup-inner">
      <div class="popup-title">${esc(hazardNameZh(p.hazard))} · ${esc(p.fir)}</div>
      ${row(tx("sigmetRowHazard"), p.hazard != null ? String(p.hazard) : null)}
      ${row(tx("sigmetRowDescription"), p.qualifier != null ? String(p.qualifier) : null)}
      ${valid}
      ${row(tx("sigmetRowFlightLevel"), `${ftLabel(p.base_ft)} → ${ftLabel(p.top_ft)}`)}
      ${row(tx("sigmetRowIssuingFir"), p.fir_name != null ? String(p.fir_name) : null)}
      ${raw}
      <div style="margin-top:5px;font-size:9px;line-height:1.5;opacity:.55">
        ${tx("sigmetSourceNote")}
      </div>
    </div>`;
}

export default function SigmetLayer(): null {
  const map = useMap();
  const on = useMapStore((s) => s.activeLayerIds.has(SIGMET_LAYER_ID));
  const onRef = useRef(on); onRef.current = on;

  const reconcile = useCallback(() => {
    if (!map || !styleReady(map)) return;
    const want = onRef.current;
    const has = !!map.getLayer(SIGMET_FILL);

    if (want && !has) {
      try {
        if (!map.getSource(SIGMET_SRC))
          map.addSource(SIGMET_SRC, { type: "geojson", data: `${API}/aviation/sigmets` });
        map.addLayer({
          id: SIGMET_FILL, type: "fill", source: SIGMET_SRC, paint: SIGMET_FILL_PAINT,
        } as any);
        map.addLayer({
          id: SIGMET_LINE, type: "line", source: SIGMET_SRC, paint: SIGMET_LINE_PAINT,
        } as any);
      } catch (e) {
        console.error("[SigmetLayer] addLayer failed:", e);
      }
    } else if (!want && has) {
      for (const id of [SIGMET_LINE, SIGMET_FILL]) if (map.getLayer(id)) map.removeLayer(id);
      if (map.getSource(SIGMET_SRC)) map.removeSource(SIGMET_SRC);
    }
  }, [map]);

  useReconcile(map, reconcile);

  // 点击 → 弹窗（fill 与 line 都参与拾取）
  useEffect(() => {
    if (!map) return;
    const onClick = (e: maplibregl.MapLayerMouseEvent) => {
      const f = e.features?.[0];
      if (!f) return;
      const props = (f.properties || {}) as Record<string, any>;
      try {
        showSharedPopup(map, e.lngLat, sigmetPopup(props), OWNER, { offset: 10, maxWidth: "300px" });
      } catch { /* */ }
    };
    for (const layer of SIGMET_PICK_LAYERS) map.on("click", layer, onClick);
    return () => {
      closeSharedPopup(OWNER);
      for (const layer of SIGMET_PICK_LAYERS) {
        try { map.off("click", layer, onClick); } catch { /* */ }
      }
    };
  }, [map]);

  // 卸载兜底清理（useReconcile 的 remove 只在回调触发时执行）
  useEffect(() => {
    if (!map) return;
    return () => {
      for (const id of [SIGMET_LINE, SIGMET_FILL]) {
        try { if (map.getLayer(id)) map.removeLayer(id); } catch { /* */ }
      }
      try { if (map.getSource(SIGMET_SRC)) map.removeSource(SIGMET_SRC); } catch { /* */ }
      closeSharedPopup(OWNER);
    };
  }, [map]);

  useEffect(() => { reconcile(); }, [on, reconcile]);

  return null;
}