/**
 * 台湾周边解放军活动图层（osint-taiwan-adiz）：防空识别区/海峡中线参考线 + 所选日期(区间)的
 * 活动区域多边形与气球轨迹。数据来自台湾国防部每日通报示意图（经 Median Monitor 配准），
 * 图形是示意、非实测航迹，署名与免责声明见图层面板与弹窗。
 * 渲染模式沿用 UserPinsLayer：useReconcile 幂等建层，数据在 effect 里写入（syncGeoJSONData 去重）。
 */

import { useCallback, useEffect } from "react";
import maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useMapStore } from "../../store/mapStore";
import { ADIZ_LAYER_ID, useTaiwanAdizStore } from "../../store/taiwanAdizStore";
import { useReconcile } from "../../hooks/useReconcile";
import { styleReady } from "../../utils/styleReady";
import { syncGeoJSONData, setPaintIfChanged } from "../../utils/mapSourceSync";
import { esc, safeUrl } from "../../utils/html";
import { showSharedPopup } from "../../utils/sharedPopup";
import { onLayerHover } from "../../utils/layerHover";
import { textOf, fill } from "../../i18n/catalog";
import { currentLanguage } from "../../i18n/store";
import { P6A_MAP_LAYERS } from "../../i18n/catalogs/p6aMapLayers";

const tx = (id: string, v?: Record<string, string | number>) => {
  const s = textOf(currentLanguage(), P6A_MAP_LAYERS[id], "p6aMapLayers", id);
  return v ? fill(s, v) : s;
};

const REF_SRC = "ggip-adiz-ref-src", ACT_SRC = "ggip-adiz-act-src";
const L_DEFACTO = "ggip-adiz-defacto", L_OUTER = "ggip-adiz-outer", L_LIMIT = "ggip-adiz-limit",
  L_MEDIAN = "ggip-adiz-median", L_CUT = "ggip-adiz-cut",
  L_ACT_FILL = "ggip-adiz-act-fill", L_ACT_LINE = "ggip-adiz-act-line", L_BALLOON = "ggip-adiz-balloon";
export const ADIZ_PICK_LAYERS = [L_ACT_FILL, L_BALLOON];
const ALL = [L_BALLOON, L_ACT_LINE, L_ACT_FILL, L_MEDIAN, L_CUT, L_LIMIT, L_OUTER, L_DEFACTO];
const EMPTY: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };

const layerIs = (...names: string[]): maplibregl.ExpressionSpecification =>
  ["in", ["get", "layer"], ["literal", names]];

function remove(map: maplibregl.Map) {
  for (const id of ALL) if (map.getLayer(id)) map.removeLayer(id);
  for (const s of [REF_SRC, ACT_SRC]) if (map.getSource(s)) map.removeSource(s);
}

const num = (v: unknown) => (typeof v === "number" ? String(v) : "—");

export default function TaiwanAdizLayer() {
  const map = useMap();
  const active = useMapStore((s) => s.activeLayerIds.has(ADIZ_LAYER_ID));
  const reference = useTaiwanAdizStore((s) => s.reference);
  const activity = useTaiwanAdizStore((s) => s.activity);
  const fillOpacity = useTaiwanAdizStore((s) => s.fillOpacity);
  const start = useTaiwanAdizStore((s) => s.start);
  const end = useTaiwanAdizStore((s) => s.end);
  const mode = useTaiwanAdizStore((s) => s.mode);
  const store = useTaiwanAdizStore.getState;

  // 开启时取数据；日期/模式变化时重取活动
  useEffect(() => {
    if (!active) return;
    void store().loadReference();
    if (!store().meta) void store().loadMeta();
  }, [active, store]);
  useEffect(() => { if (active && start) void store().loadActivity(); }, [active, start, end, mode, store]);

  const ensure = useCallback(() => {
    if (!map || !styleReady(map)) return;
    const on = useMapStore.getState().activeLayerIds.has(ADIZ_LAYER_ID);
    if (!on) { if (map.getSource(ACT_SRC)) remove(map); return; }
    if (map.getSource(ACT_SRC)) return;
    map.addSource(REF_SRC, { type: "geojson", data: EMPTY });
    map.addSource(ACT_SRC, { type: "geojson", data: EMPTY });
    // 参考线：实际防空识别区(浅橙填充)、边界(蓝)、海峡中线(橙虚线)
    map.addLayer({ id: L_DEFACTO, type: "fill", source: REF_SRC, filter: layerIs("defacto_adiz"),
      paint: { "fill-color": "#f6c97a", "fill-opacity": 0.14 } });
    map.addLayer({ id: L_OUTER, type: "line", source: REF_SRC, filter: layerIs("adiz_outer_limit"),
      paint: { "line-color": "#3aa0ff", "line-width": 1.4, "line-dasharray": [3, 2.5], "line-opacity": 0.85 } });
    map.addLayer({ id: L_LIMIT, type: "line", source: REF_SRC, filter: layerIs("adiz_defacto_limit"),
      paint: { "line-color": "#3aa0ff", "line-width": 1.6, "line-opacity": 0.9 } });
    map.addLayer({ id: L_CUT, type: "line", source: REF_SRC, filter: layerIs("defacto_cut"),
      paint: { "line-color": "#f2a33a", "line-width": 1.2, "line-dasharray": [2, 2], "line-opacity": 0.8 } });
    map.addLayer({ id: L_MEDIAN, type: "line", source: REF_SRC, filter: layerIs("median_line"),
      paint: { "line-color": "#f2a33a", "line-width": 2, "line-dasharray": [4, 3] } });
    // 活动：红色半透明区域 + 气球轨迹(暗红虚线)
    map.addLayer({ id: L_ACT_FILL, type: "fill", source: ACT_SRC,
      filter: ["all", ["==", ["get", "kind"], "activity"], ["==", ["geometry-type"], "Polygon"]],
      paint: { "fill-color": "#e0362c", "fill-opacity": useTaiwanAdizStore.getState().fillOpacity } });
    map.addLayer({ id: L_ACT_LINE, type: "line", source: ACT_SRC,
      filter: ["all", ["==", ["get", "kind"], "activity"], ["==", ["geometry-type"], "Polygon"]],
      paint: { "line-color": "#e0362c", "line-width": 1, "line-opacity": 0.7 } });
    map.addLayer({ id: L_BALLOON, type: "line", source: ACT_SRC, filter: ["==", ["get", "kind"], "balloon"],
      paint: { "line-color": "#a3241d", "line-width": 2.2, "line-dasharray": [2.5, 1.8] } });
  }, [map]);

  useReconcile(map, ensure);
  useEffect(() => { ensure(); }, [active, ensure]);

  // 数据写入（引用去重，避免无谓重绘）
  useEffect(() => {
    if (!map || !active) return;
    const ref = map.getSource(REF_SRC) as maplibregl.GeoJSONSource | undefined;
    if (ref) syncGeoJSONData(ref, reference ?? EMPTY);
    const act = map.getSource(ACT_SRC) as maplibregl.GeoJSONSource | undefined;
    if (act) syncGeoJSONData(act, activity ?? EMPTY);
  }, [map, active, reference, activity]);

  useEffect(() => {
    if (!map || !map.getLayer(L_ACT_FILL)) return;
    setPaintIfChanged(map, L_ACT_FILL, "fill-opacity", fillOpacity);
  }, [map, fillOpacity, active]);

  // 点击弹窗：日期 + 当日数字 + 出处，并声明示意性质
  useEffect(() => {
    if (!map) return;
    const onClick = (e: maplibregl.MapLayerMouseEvent) => {
      const p = (e.features?.[0]?.properties ?? {}) as Record<string, unknown>;
      const balloon = p.kind === "balloon";
      const src = typeof p.source_page === "string" ? safeUrl(p.source_page) : "";
      showSharedPopup(map, [e.lngLat.lng, e.lngLat.lat], `
        <div class="ggip-popup-inner">
          <div class="popup-title">${balloon ? tx("adizBalloonTitle") : tx("adizActivityTitle")}</div>
          <div class="row"><span class="label">${tx("adizRowDate")}</span><span class="val">${esc(String(p.activity_date ?? ""))}</span></div>
          <div class="row"><span class="label">${tx("adizRowSorties")}</span><span class="val">${esc(num(p.aircraft_sorties))}${tx("adizAdizIncursion", { n: esc(num(p.adiz_violation_sorties)) })}</span></div>
          <div class="row"><span class="label">${tx("adizRowCrossings")}</span><span class="val">${esc(num(p.median_line_crossings))}</span></div>
          <div class="row"><span class="label">${tx("adizRowVessels")}</span><span class="val">${tx("adizVesselDetail", { pla: esc(num(p.plan_vessels)), official: esc(num(p.official_ships)) })}</span></div>
          <div style="font-size:9px;opacity:.7;margin-top:4px;line-height:1.5">${tx("adizDisclaimer")}</div>
          ${src ? `<a href="${esc(src)}" target="_blank" rel="noopener noreferrer" style="font-size:10px">${tx("adizSourceLink")}</a>` : ""}
        </div>`, "taiwan-adiz");
    };
    const enter = () => { map.getCanvas().style.cursor = "pointer"; };
    const leave = () => { map.getCanvas().style.cursor = ""; };
    const layers = ADIZ_PICK_LAYERS;
    for (const id of layers) map.on("click", id, onClick);
    const offHover = onLayerHover(map, layers, { enter, leave }); // OPT-002：不用委托悬停事件
    return () => {
      offHover();
      try { for (const id of layers) map.off("click", id, onClick); } catch { /* 地图已销毁 */ }
    };
  }, [map]);

  useEffect(() => () => { if (map) try { remove(map); } catch { /* */ } }, [map]);
  return null;
}
