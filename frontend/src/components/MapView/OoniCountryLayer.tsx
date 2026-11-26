/** OONI country-level network-interference aggregation as native map polygons. */

import { useCallback, useEffect, useRef } from "react";
import maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useMapStore } from "../../store/mapStore";
import { useAnalysisStore } from "../../store/analysisStore";
import { useOoniData } from "../../hooks/useOoniData";
import { useReconcile } from "../../hooks/useReconcile";
import { joinOoniCountries } from "../../utils/ooni";
import { esc } from "../../utils/html";
import { styleReady } from "../../utils/styleReady";
import { onLayerHover, type LayerHoverEvent } from "../../utils/layerHover";
import { textOf, fill } from "../../i18n/catalog";
import { currentLanguage } from "../../i18n/store";
import { P6A_MAP_LAYERS } from "../../i18n/catalogs/p6aMapLayers";

const tx = (id: string, v?: Record<string, string | number>) => {
  const s = textOf(currentLanguage(), P6A_MAP_LAYERS[id], "p6aMapLayers", id);
  return v ? fill(s, v) : s;
};

const API = ((import.meta as any).env?.VITE_API_BASE_URL || "/api/v1").replace(/\/$/, "");
const SOURCE = "ggip-ooni-countries-src";
export const OONI_FILL_LAYER = "ggip-ooni-countries-fill";
const LINE = "ggip-ooni-countries-line";
const SELECTED = "ggip-ooni-countries-selected";
export const OONI_PICK_LAYERS = [OONI_FILL_LAYER];

let boundaryPromise: Promise<GeoJSON.FeatureCollection> | null = null;
function boundaries(signal?: AbortSignal): Promise<GeoJSON.FeatureCollection> {
  if (!boundaryPromise) {
    boundaryPromise = fetch(`${API}/osint/boundaries?level=0`, { signal }).then((response) => {
      if (!response.ok) throw new Error(tx("ooniBoundaryFailed", { status: response.status }));
      return response.json();
    }).catch((error) => {
      boundaryPromise = null;
      throw error;
    });
  }
  return boundaryPromise;
}

function number(value: unknown): string {
  const n = Number(value);
  return Number.isFinite(n) ? n.toLocaleString() : "—";
}

export default function OoniCountryLayer() {
  useOoniData();
  const map = useMap();
  const active = useMapStore((s) => s.activeLayerIds.has("osint-ooni"));
  const countries = useAnalysisStore((s) => s.ooniCountries);
  const selected = useAnalysisStore((s) => s.ooniSelectedCountry);
  const popup = useRef<maplibregl.Popup | null>(null);
  const boundaryRef = useRef<GeoJSON.FeatureCollection | null>(null);
  const dataRef = useRef({ active, countries, selected });
  dataRef.current = { active, countries, selected };

  useEffect(() => {
    useAnalysisStore.getState().setOoniEnabled(active);
  }, [active]);

  useEffect(() => {
    if (!active || boundaryRef.current) return;
    const controller = new AbortController();
    boundaries(controller.signal).then((data) => {
      boundaryRef.current = data;
      if (styleReady(map)) updateData();
    }).catch(() => { /* API state displays the actionable error. */ });
    return () => controller.abort();
    // updateData intentionally reads refs and is stable for this effect.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, map]);

  const updateData = useCallback(() => {
    if (!map || !boundaryRef.current || !dataRef.current.countries) return;
    const source = map.getSource(SOURCE) as maplibregl.GeoJSONSource | undefined;
    if (source) source.setData(joinOoniCountries(
      boundaryRef.current, dataRef.current.countries.countries,
    ) as GeoJSON.FeatureCollection);
    if (map.getLayer(SELECTED)) {
      map.setFilter(SELECTED, ["==", ["get", "ooni_cc"], dataRef.current.selected || ""]);
    }
  }, [map]);

  const reconcile = useCallback(() => {
    if (!map || !styleReady(map)) return;
    if (!dataRef.current.active) {
      for (const id of [SELECTED, LINE, OONI_FILL_LAYER]) {
        if (map.getLayer(id)) map.removeLayer(id);
      }
      if (map.getSource(SOURCE)) map.removeSource(SOURCE);
      popup.current?.remove();
      return;
    }
    if (!boundaryRef.current || !dataRef.current.countries) return;
    const geojson = joinOoniCountries(boundaryRef.current, dataRef.current.countries.countries);
    if (!map.getSource(SOURCE)) map.addSource(SOURCE, { type: "geojson", data: geojson as any });
    if (!map.getLayer(OONI_FILL_LAYER)) map.addLayer({
      id: OONI_FILL_LAYER, type: "fill", source: SOURCE,
      paint: {
        "fill-color": ["case",
          ["!", ["get", "ooni_has_data"]], "#26353d",
          ["!", ["get", "ooni_sample_sufficient"]], "#40515a",
          ["interpolate", ["linear"], ["get", "ooni_anomaly_rate"],
            0, "#12382f", 0.02, "#1b5a49", 0.05, "#706124",
            0.1, "#7c472f", 0.15, "#9b4435"],
        ],
        "fill-opacity": ["case", ["get", "ooni_has_data"], 0.62, 0.15],
      },
    } as any);
    if (!map.getLayer(LINE)) map.addLayer({
      id: LINE, type: "line", source: SOURCE,
      paint: { "line-color": "#49616b", "line-width": 0.55, "line-opacity": 0.65 },
    } as any);
    if (!map.getLayer(SELECTED)) map.addLayer({
      id: SELECTED, type: "line", source: SOURCE,
      filter: ["==", ["get", "ooni_cc"], dataRef.current.selected || ""],
      paint: { "line-color": "#7ff0c3", "line-width": 2.2, "line-opacity": 0.95 },
    } as any);
    updateData();
  }, [map, updateData]);

  useReconcile(map, reconcile);
  useEffect(() => { reconcile(); }, [active, reconcile]);
  useEffect(() => { updateData(); }, [countries, selected, updateData]);

  useEffect(() => {
    if (!map) return;
    const hit = (event: maplibregl.MapMouseEvent) => map.getLayer(OONI_FILL_LAYER)
      ? map.queryRenderedFeatures(event.point, { layers: [OONI_FILL_LAYER] })[0]
      : undefined;
    // OPT-002：悬停走 onLayerHover（拖拽中不查询、每帧至多一次），不再每个 mousemove 同步 queryRenderedFeatures
    const onMove = (event: LayerHoverEvent) => {
      const feature = event.features[0];
      const properties = feature?.properties || {};
      if (!properties.ooni_has_data) {
        popup.current?.remove(); popup.current = null;
        map.getCanvas().style.cursor = "";
        return;
      }
      const rate = Number(properties.ooni_anomaly_rate);
      const sample = Boolean(properties.ooni_sample_sufficient);
      const name = properties.NAME_ZH || properties.NAME_EN || properties.NAME || properties.ooni_cc;
      popup.current?.remove();
      popup.current = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 8 })
        .setLngLat(event.lngLat)
        .setHTML(`<div class="ggip-popup-inner"><div class="popup-title">${esc(name)}</div>
          <div class="row"><span class="label">${tx("ooniRowCountry")}</span><span class="val">${esc(properties.ooni_cc)}</span></div>
          <div class="row"><span class="label">${tx("ooniRowValid")}</span><span class="val">${number(properties.ooni_valid_count)}</span></div>
          <div class="row"><span class="label">${tx("ooniRowAnomaly")}</span><span class="val">${number(properties.ooni_anomaly_count)} / ${number(properties.ooni_confirmed_count)}</span></div>
          <div class="row"><span class="label">${tx("ooniRowRate")}</span><span class="val">${Number.isFinite(rate) ? (rate * 100).toFixed(1) + "%" : "—"}</span></div>
          ${sample ? "" : `<div style="color:var(--elevated);font-size:9px;margin-top:5px">${tx("ooniSampleLow")}</div>`}</div>`)
        .addTo(map);
      map.getCanvas().style.cursor = "pointer";
    };
    const onLeave = () => {
      popup.current?.remove(); popup.current = null;
      map.getCanvas().style.cursor = "";
    };
    const onClick = (event: maplibregl.MapMouseEvent) => {
      const code = hit(event)?.properties?.ooni_cc;
      if (typeof code !== "string") return;
      const store = useAnalysisStore.getState();
      store.setOoniSelectedCountry(store.ooniSelectedCountry === code ? null : code);
    };
    const offHover = onLayerHover(map, [OONI_FILL_LAYER], { move: onMove, leave: onLeave });
    map.on("click", onClick);
    return () => {
      offHover();
      map.off("click", onClick);
      popup.current?.remove();
    };
  }, [map]);

  useEffect(() => {
    if (!map) return;
    return () => {
      for (const id of [SELECTED, LINE, OONI_FILL_LAYER]) {
        try { if (map.getLayer(id)) map.removeLayer(id); } catch { /* */ }
      }
      try { if (map.getSource(SOURCE)) map.removeSource(SOURCE); } catch { /* */ }
    };
  }, [map]);

  return null;
}
