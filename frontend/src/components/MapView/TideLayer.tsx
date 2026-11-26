/**
 * 潮汐验潮站图层（weather-tides）：NOAA CO-OPS 站点（美国及领地）。
 * 点击站点 → 弹窗显示实时水位 + 未来 48h 高低潮预报。
 */

import { useEffect, useRef, useCallback } from "react";
import maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useMapStore } from "../../store/mapStore";
import apiClient from "../../api/client";
import { esc, row } from "../../utils/html";
import { showSharedPopup, closeSharedPopup, isSharedPopupOwnedBy } from "../../utils/sharedPopup";
import { useReconcile } from "../../hooks/useReconcile";
import { styleReady } from "../../utils/styleReady";
import { onLayerHover } from "../../utils/layerHover";
import { textOf, fill } from "../../i18n/catalog";
import { currentLanguage } from "../../i18n/store";
import { P6A_MAP_LAYERS } from "../../i18n/catalogs/p6aMapLayers";

const tx = (id: string, v?: Record<string, string | number>) => {
  const s = textOf(currentLanguage(), P6A_MAP_LAYERS[id], "p6aMapLayers", id);
  return v ? fill(s, v) : s;
};

const SRC = "tide-src";
export const TIDE_LAYER = "weather-tides-flyr";
export const TIDE_PICK_LAYERS = [TIDE_LAYER];
const POPUP_OWNER = "tide";

const EMPTY: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };

function firstSymbolId(map: maplibregl.Map): string | undefined {
  try { for (const l of map.getStyle().layers ?? []) if (l.type === "symbol") return l.id; }
  catch { /* */ }
  return undefined;
}

export default function TideLayer() {
  const map = useMap();
  const active = useMapStore((s) => s.activeLayerIds.has("weather-tides"));
  const dataRef = useRef<GeoJSON.FeatureCollection | null>(null);
  const loadingRef = useRef(false);

  const load = useCallback(async () => {
    if (dataRef.current || loadingRef.current) return;
    loadingRef.current = true;
    try {
      const r = await apiClient.get("/weather/tide-stations");
      dataRef.current = r.data ?? EMPTY;
    } catch { dataRef.current = EMPTY; }
    finally { loadingRef.current = false; }
  }, []);

  const reconcile = useCallback(() => {
    if (!map || !styleReady(map)) return;
    const on = useMapStore.getState().activeLayerIds.has("weather-tides");
    if (!on || !dataRef.current) {
      if (map.getLayer(TIDE_LAYER)) map.removeLayer(TIDE_LAYER);
      if (map.getSource(SRC)) map.removeSource(SRC);
      return;
    }
    if (!map.getSource(SRC)) map.addSource(SRC, { type: "geojson", data: dataRef.current });
    if (!map.getLayer(TIDE_LAYER)) {
      map.addLayer({
        id: TIDE_LAYER, type: "circle", source: SRC,
        paint: {
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 3, 3, 8, 6],
          "circle-color": "#38d6e0",
          "circle-opacity": 0.9,
          "circle-stroke-color": "#06212a",
          "circle-stroke-width": 1,
        },
      }, firstSymbolId(map));
    }
  }, [map]);

  useReconcile(map, reconcile);

  // 点击站点 → 拉取实时水位 + 高低潮，弹窗
  const openPopup = useCallback(async (lngLat: maplibregl.LngLat, props: any) => {
    if (!map) return;
    const name = props.name || props.id;
    const opts = { closeButton: true, maxWidth: "260px" };
    showSharedPopup(map, lngLat,
      `<div class="ggip-popup-inner"><div class="popup-title">${esc(name)}${tx("tideTitleSuffix")}</div><div class="row"><span class="label">${tx("tideLoading")}</span></div></div>`,
      POPUP_OWNER, opts);
    try {
      const r = await apiClient.get("/weather/tide", { params: { station: props.id } });
      const d = r.data || {};
      const lv = d.latest?.v != null ? `${Number(d.latest.v).toFixed(2)} m` : "—";
      const lt = d.latest?.t ? `${d.latest.t} UTC` : "";
      const preds = (d.predictions || []).slice(0, 6).map((p: any) =>
        row(`${p.type === "H" ? tx("tideHigh") : tx("tideLow")} ${p.t?.slice(5) ?? ""}`, `${Number(p.v).toFixed(2)} m`)).join("");
      // 数据到达前用户可能已点开别的要素，共享弹窗归属已变——此时不再覆盖
      if (!isSharedPopupOwnedBy(POPUP_OWNER)) return;
      showSharedPopup(map, lngLat,
        `<div class="ggip-popup-inner"><div class="popup-title">${esc(name)}${tx("tideTitleSuffix")}</div>` +
        row(tx("tideRowLevel"), lv) +
        (lt ? row(tx("tideRowObserved"), lt) : "") +
        (preds ? `<div style="margin-top:5px;border-top:1px solid var(--border);padding-top:4px;">${preds}</div>` : "") +
        `<div style="margin-top:5px;font-size:9px;color:var(--text-muted);">${tx("tideSource", { id: esc(props.id, "") })}</div></div>`,
        POPUP_OWNER, opts);
    } catch {
      if (!isSharedPopupOwnedBy(POPUP_OWNER)) return;
      showSharedPopup(map, lngLat,
        `<div class="ggip-popup-inner"><div class="popup-title">${esc(name)}${tx("tideTitleSuffix")}</div><div class="row"><span class="label">${tx("tideUnavailable")}</span></div></div>`,
        POPUP_OWNER, opts);
    }
  }, [map]);

  useEffect(() => {
    if (!map) return;
    if (active) load().then(reconcile);
    else { closeSharedPopup(POPUP_OWNER); reconcile(); }
  }, [map, active, load, reconcile]);

  useEffect(() => {
    if (!map) return;
    const onClick = (e: maplibregl.MapLayerMouseEvent) => {
      const f = e.features?.[0];
      if (f) openPopup(e.lngLat, f.properties);
    };
    const onEnter = () => { map.getCanvas().style.cursor = "pointer"; };
    const onLeave = () => { map.getCanvas().style.cursor = ""; };
    map.on("click", TIDE_LAYER, onClick);
    const offHover = onLayerHover(map, [TIDE_LAYER], { enter: onEnter, leave: onLeave }); // OPT-002
    return () => {
      map.off("click", TIDE_LAYER, onClick);
      offHover();
    };
  }, [map, reconcile, openPopup]);

  return null;
}
