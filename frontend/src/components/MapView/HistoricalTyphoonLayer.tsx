/**
 * 历史台风路径图层：typhoonHistoryStore.selected 非空时显示，清空时移除(无需图层开关)。
 * 原生 MapLibre GeoJSON source + layers，id 全部使用 ggip-histtc 前缀，与现役台风 ggip-cyclones* 互不冲突。
 * 数据是 IBTrACS 最佳路径(事后分析)，不是实时预报。
 */

import { useCallback, useEffect, useRef } from "react";
import type maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useReconcile } from "../../hooks/useReconcile";
import { useTyphoonHistoryStore } from "../../store/typhoonHistoryStore";
import { showSharedPopup, closeSharedPopup } from "../../utils/sharedPopup";
import { esc } from "../../utils/html";
import { ktToKmh, pointFeatures, segmentFeatures, timeLabel, trackBounds } from "../../utils/globalClimate/typhoonTrack";
import { markHistoryTyphoonClickConsumed, setHistoryTyphoonHitTester } from "../../utils/globalClimate/typhoonClickGuard";
import type { StormDetail } from "../../utils/globalClimate/types";
import { onLayerHover } from "../../utils/layerHover";
import { currentLanguage } from "../../i18n/store";
import { textOf, fill } from "../../i18n/catalog";
import { HISTORICAL_TYPHOON_UI } from "../../i18n/catalogs/historicalTyphoonUi";

export const HISTTC_SRC = "ggip-histtc-src";
export const HISTTC_HL_SRC = "ggip-histtc-hl-src";
const L_LINE = "ggip-histtc-line";
const L_PT = "ggip-histtc-pt";
const L_PEAK = "ggip-histtc-peak";
const L_PEAK_LABEL = "ggip-histtc-peak-label";
const L_END = "ggip-histtc-end";
const L_NAME = "ggip-histtc-name";
const L_HL = "ggip-histtc-hl";
const ALL_LAYERS = [L_HL, L_NAME, L_END, L_PEAK_LABEL, L_PEAK, L_PT, L_LINE];
const PICK_LAYERS = [L_PT, L_PEAK, L_LINE];
const OWNER = "history-typhoon";
const FONT = ["Open Sans Regular", "Arial Unicode MS Regular"];

const empty = (): GeoJSON.FeatureCollection => ({ type: "FeatureCollection", features: [] });

/** 选中风暴 -> 图层数据：分段线 + 路径点 + 峰值标注 + 起终点 + 名称。
 *  标注文字在调用期按当前语言取（不在模块顶层固化翻译）。 */
export function buildCollection(d: StormDetail): GeoJSON.FeatureCollection {
  const lang = currentLanguage();
  const tagStart = textOf(lang, HISTORICAL_TYPHOON_UI.layerTagStart, "historicalTyphoon", "layerTagStart");
  const tagEnd = textOf(lang, HISTORICAL_TYPHOON_UI.layerTagEnd, "historicalTyphoon", "layerTagEnd");
  const unnamed = textOf(lang, HISTORICAL_TYPHOON_UI.layerUnnamed, "historicalTyphoon", "layerUnnamed");
  const pts = d.points;
  const features: GeoJSON.Feature[] = [...segmentFeatures(pts), ...pointFeatures(pts)];
  if (pts.length) {
    const first = pts[0], last = pts[pts.length - 1];
    features.push(
      { type: "Feature", geometry: { type: "Point", coordinates: [first.lon, first.lat] }, properties: { kind: "start", tag: tagStart, color: first.color } },
      { type: "Feature", geometry: { type: "Point", coordinates: [last.lon, last.lat] }, properties: { kind: "end", tag: tagEnd, color: last.color } },
      { type: "Feature", geometry: { type: "Point", coordinates: [first.lon, first.lat] }, properties: { kind: "name", name: `${d.name ?? unnamed} ${d.season}` } },
    );
  }
  return { type: "FeatureCollection", features };
}

function removeAll(map: maplibregl.Map) {
  for (const id of ALL_LAYERS) if (map.getLayer(id)) map.removeLayer(id);
  for (const id of [HISTTC_SRC, HISTTC_HL_SRC]) if (map.getSource(id)) map.removeSource(id);
}

export function popupHtml(p: Record<string, any>, name: string): string {
  const lang = currentLanguage();
  const tx = (id: string, values?: Record<string, string | number>) =>
    fill(textOf(lang, HISTORICAL_TYPHOON_UI[id], "historicalTyphoon", id), values ?? {});
  const kt = p.wind_kt, kmh = p.wind_kmh ?? ktToKmh(kt);
  return `<strong>${esc(name)}</strong><br/><small>${esc(p.label ?? timeLabel(String(p.t ?? "")))} UTC`
    + `<br/>${tx("popupWind", { kt: kt == null ? "—" : `${esc(kt)} kt / ${esc(kmh)} km/h` })}`
    + `<br/>${tx("popupPres", { pres: p.pres_mb == null ? "—" : `${esc(p.pres_mb)} hPa` })}`
    + `<br/>${tx("popupCategory", { cat: esc(p.category) })}<br/>${tx("popupBestTrack")}</small>`;
}

export default function HistoricalTyphoonLayer() {
  const map = useMap();
  const selected = useTyphoonHistoryStore((s) => s.selected);
  const hoverIndex = useTyphoonHistoryStore((s) => s.hoverIndex);
  const selRef = useRef(selected); selRef.current = selected;

  const reconcile = useCallback(() => {
    if (!map) return;
    const sel = selRef.current;
    if (!sel) {
      try { removeAll(map); } catch { /* 样式重置，下次 reconcile 会再清理 */ }
      return;
    }
    try {
      if (!map.getSource(HISTTC_SRC)) map.addSource(HISTTC_SRC, { type: "geojson", data: buildCollection(sel) });
      if (!map.getSource(HISTTC_HL_SRC)) map.addSource(HISTTC_HL_SRC, { type: "geojson", data: empty() });
      const add = (spec: any) => { if (!map.getLayer(spec.id)) map.addLayer(spec); };
      add({ id: L_LINE, type: "line", source: HISTTC_SRC, filter: ["==", ["get", "kind"], "seg"],
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": ["get", "color"], "line-width": 3.5, "line-opacity": 0.95 } });
      add({ id: L_PT, type: "circle", source: HISTTC_SRC, filter: ["==", ["get", "kind"], "pt"],
        paint: { "circle-radius": 3.5, "circle-color": ["get", "color"], "circle-stroke-color": "rgba(0,0,0,0.75)", "circle-stroke-width": 0.8 } });
      add({ id: L_PEAK, type: "circle", source: HISTTC_SRC, filter: ["all", ["==", ["get", "kind"], "pt"], ["==", ["get", "peak"], true]],
        paint: { "circle-radius": 8, "circle-color": "rgba(0,0,0,0)", "circle-stroke-color": "#ffffff", "circle-stroke-width": 2 } });
      add({ id: L_PEAK_LABEL, type: "symbol", source: HISTTC_SRC, filter: ["all", ["==", ["get", "kind"], "pt"], ["==", ["get", "peak"], true]],
        layout: { "text-field": ["concat", textOf(currentLanguage(), HISTORICAL_TYPHOON_UI.layerPeakField, "historicalTyphoon", "layerPeakField"), ["to-string", ["get", "wind_kt"]], " kt"], "text-size": 11, "text-offset": [0, -1.4],
          "text-anchor": "bottom", "text-font": FONT, "text-allow-overlap": true },
        paint: { "text-color": "#ffffff", "text-halo-color": "rgba(0,0,0,0.85)", "text-halo-width": 1.2 } });
      add({ id: L_END, type: "symbol", source: HISTTC_SRC, filter: ["in", ["get", "kind"], ["literal", ["start", "end"]]],
        layout: { "text-field": ["get", "tag"], "text-size": 12, "text-font": FONT, "text-allow-overlap": true, "text-offset": [0, 1.3], "text-anchor": "top" },
        paint: { "text-color": "#ffd060", "text-halo-color": "rgba(0,0,0,0.9)", "text-halo-width": 1.4 } });
      add({ id: L_NAME, type: "symbol", source: HISTTC_SRC, filter: ["==", ["get", "kind"], "name"],
        layout: { "text-field": ["get", "name"], "text-size": 12, "text-font": FONT, "text-offset": [0, -1.2], "text-anchor": "bottom", "text-allow-overlap": true },
        paint: { "text-color": "#ffffff", "text-halo-color": "rgba(0,0,0,0.9)", "text-halo-width": 1.4 } });
      add({ id: L_HL, type: "circle", source: HISTTC_HL_SRC,
        paint: { "circle-radius": 9, "circle-color": "rgba(255,255,255,0.15)", "circle-stroke-color": "#00e5ff", "circle-stroke-width": 2.5 } });
    } catch { /* 不依赖 isStyleLoaded，交由 reconcile 重试 */ }
  }, [map]);
  useReconcile(map, reconcile);

  // 选中变化：更新/移除数据并飞到包围盒
  useEffect(() => {
    if (!map) return;
    reconcile();
    if (!selected) return;
    try {
      (map.getSource(HISTTC_SRC) as maplibregl.GeoJSONSource | undefined)?.setData(buildCollection(selected));
      const b = trackBounds(selected.points);
      if (b) map.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: 60, maxZoom: 7, duration: 1000 });
    } catch { /* 地图未就绪时忽略，reconcile 会带着最新数据重建 */ }
  }, [map, selected, reconcile]);

  // 强度曲线悬停 -> 地图高亮对应点
  useEffect(() => {
    if (!map) return;
    try {
      const src = map.getSource(HISTTC_HL_SRC) as maplibregl.GeoJSONSource | undefined;
      const p = selected && hoverIndex != null ? selected.points[hoverIndex] : null;
      src?.setData(p
        ? { type: "FeatureCollection", features: [{ type: "Feature", geometry: { type: "Point", coordinates: [p.lon, p.lat] }, properties: {} }] }
        : empty());
    } catch { /* 忽略 */ }
  }, [map, selected, hoverIndex]);

  // 悬停/点击路径点弹窗；点击命中即认领，避免同时触发位置检查器
  useEffect(() => {
    if (!map || !selected) return;
    const name = `${selected.name ?? textOf(currentLanguage(), HISTORICAL_TYPHOON_UI.layerUnnamed, "historicalTyphoon", "layerUnnamed")} ${selected.season}`;
    const show = (e: any) => {
      const f = e.features?.[0];
      if (!f?.properties) return;
      const c = (f.geometry as GeoJSON.Point).coordinates as [number, number];
      showSharedPopup(map, c, popupHtml(f.properties, name), OWNER, { maxWidth: "240px" });
    };
    const onClick = (e: any) => { markHistoryTyphoonClickConsumed(); show(e); };
    const onLineClick = () => { markHistoryTyphoonClickConsumed(); };
    const enter = () => { map.getCanvas().style.cursor = "pointer"; };
    const leave = () => { map.getCanvas().style.cursor = ""; };
    const onMove = (e: any) => { show(e); };
    const onOut = () => { leave(); closeSharedPopup(OWNER); };
    map.on("click", L_PT, onClick);
    map.on("click", L_PEAK, onClick);
    map.on("click", L_LINE, onLineClick);
    // OPT-002：委托 mousemove/enter/leave 会在拖拽中逐帧 queryRenderedFeatures，改用 onLayerHover
    const offHover = onLayerHover(map, [L_PT], { enter, move: onMove, leave: onOut });
    setHistoryTyphoonHitTester((ll) => {
      const px = map.project([ll.lng, ll.lat]);
      const layers = PICK_LAYERS.filter((id) => map.getLayer(id));
      if (!layers.length) return false;
      return map.queryRenderedFeatures([[px.x - 6, px.y - 6], [px.x + 6, px.y + 6]], { layers }).length > 0;
    });
    return () => {
      try {
        map.off("click", L_PT, onClick); map.off("click", L_PEAK, onClick); map.off("click", L_LINE, onLineClick);
        offHover();
      } catch { /* 样式重置 */ }
      setHistoryTyphoonHitTester(null);
      closeSharedPopup(OWNER);
    };
  }, [map, selected]);

  useEffect(() => () => { if (map) { try { removeAll(map); } catch { /* unmount */ } } }, [map]);

  return null;
}
