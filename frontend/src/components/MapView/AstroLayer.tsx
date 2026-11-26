/**
 * 天体星下点图层（astro-subpoints）——太阳/月亮当前位于天顶的地理位置。
 * 纯本地历算（utils/astronomy.ts），60 秒刷新；太阳黄圈、月亮白圈 + 名称标注。
 */

import { useCallback, useEffect, useRef } from "react";
import { useLanguageStore, currentLanguage } from "../../i18n/store";
import maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useMapStore } from "../../store/mapStore";
import { useReconcile } from "../../hooks/useReconcile";
import { usePolling } from "../../hooks/usePolling";
import { sunSubpoint, moonSubpoint } from "../../utils/astronomy";
import { esc } from "../../utils/html";
import { showSharedPopup, closeSharedPopup } from "../../utils/sharedPopup";
import { styleReady } from "../../utils/styleReady";
import { textOf, fill } from "../../i18n/catalog";
import { P6A_MAP_LAYERS } from "../../i18n/catalogs/p6aMapLayers";

const tx = (id: string, v?: Record<string, string | number>) => {
  const s = textOf(currentLanguage(), P6A_MAP_LAYERS[id], "p6aMapLayers", id);
  return v ? fill(s, v) : s;
};

const SRC = "astro-subpoints-src";
const SUN_LYR = "astro-sun-dot";
const MOON_LYR = "astro-moon-dot";
const LABEL = "astro-label";
const PICK = [SUN_LYR, MOON_LYR];
const ALL = [SUN_LYR, MOON_LYR, LABEL];

function toFC(): GeoJSON.FeatureCollection {
  const s = sunSubpoint(new Date());
  const mo = moonSubpoint(new Date());
  const sunName = tx("astroSun");
  const moonName = tx("astroMoon");
  return {
    type: "FeatureCollection",
    features: [
      { type: "Feature", geometry: { type: "Point", coordinates: [s.lon, s.lat] },
        properties: { kind: "sun", name: sunName, lat: s.lat, lon: s.lon } },
      { type: "Feature", geometry: { type: "Point", coordinates: [mo.lon, mo.lat] },
        properties: { kind: "moon", name: moonName, lat: mo.lat, lon: mo.lon } },
    ],
  };
}

export default function AstroLayer() {
  const map = useMap();
  const language = useLanguageStore((s) => s.language);
  const on = useMapStore((s) => s.activeLayerIds.has("astro-subpoints"));
  const onRef = useRef(on); onRef.current = on;

  const reconcile = useCallback(() => {
    if (!map || !styleReady(map)) return;
    const want = onRef.current;
    const has = !!map.getLayer(SUN_LYR);
    if (want && !has) {
      try {
        if (!map.getSource(SRC)) map.addSource(SRC, { type: "geojson", data: toFC() });
        map.addLayer({
          id: SUN_LYR, type: "circle", source: SRC,
          filter: ["==", ["get", "kind"], "sun"],
          paint: {
            "circle-radius": 7, "circle-color": "#ffd60a", "circle-opacity": 0.95,
            "circle-stroke-color": "#7a5c00", "circle-stroke-width": 1.4,
          },
        });
        map.addLayer({
          id: MOON_LYR, type: "circle", source: SRC,
          filter: ["==", ["get", "kind"], "moon"],
          paint: {
            "circle-radius": 6.5, "circle-color": "#e8f0ff", "circle-opacity": 0.95,
            "circle-stroke-color": "#3a4452", "circle-stroke-width": 1.4,
          },
        });
        map.addLayer({
          id: LABEL, type: "symbol", source: SRC,
          layout: {
            "text-field": ["get", "name"],
            "text-font": ["Open Sans Semibold", "Arial Unicode MS Bold"],
            "text-size": 10, "text-offset": [0, 1.1], "text-anchor": "top",
          },
          paint: { "text-color": "#e8f0f8", "text-halo-color": "#0a0f14", "text-halo-width": 1.3 },
        });
      } catch (e) {
        console.error("[AstroLayer] addLayer failed:", e);
      }
    } else if (!want && has) {
      for (const id of ALL) { try { if (map.getLayer(id)) map.removeLayer(id); } catch { /* */ } }
      try { if (map.getSource(SRC)) map.removeSource(SRC); } catch { /* */ }
    }
  }, [map]);

  useReconcile(map, reconcile);
  useEffect(() => { reconcile(); }, [on, reconcile]);
  useEffect(() => {
    const src = map?.getSource(SRC) as maplibregl.GeoJSONSource | undefined;
    if (src && onRef.current) src.setData(toFC());
  }, [map, language]);

  // 星下点每分钟西移 ~15°：60 秒刷新
  usePolling(() => {
    const src = map?.getSource(SRC) as maplibregl.GeoJSONSource | undefined;
    if (src && onRef.current) src.setData(toFC());
  }, 60000, { enabled: on, immediate: false });

  useEffect(() => {
    if (!map) return;
    const onClick = (e: maplibregl.MapLayerMouseEvent) => {
      const f = e.features?.[0]; if (!f) return;
      const p = f.properties as any;
      showSharedPopup(map, [Number(p.lon), Number(p.lat)] as [number, number],
        `<div class="ggip-popup-inner">
          <div class="popup-title">${esc(p.name)}${tx("astroSubpointSuffix")}</div>
          <div class="row"><span class="label">${tx("astroRowPosition")}</span><span class="val">${Number(p.lat).toFixed(2)}°, ${Number(p.lon).toFixed(2)}°</span></div>
          <div style="font-size:9px;color:var(--text-faint);margin-top:4px;line-height:1.5">${tx("astroNote")}</div>
        </div>`, "astro-subpoints", { offset: 10, maxWidth: "240px" });
    };
    for (const layer of PICK) map.on("click", layer, onClick);
    return () => {
      for (const layer of PICK) { try { map.off("click", layer, onClick); } catch { /* */ } }
      closeSharedPopup("astro-subpoints");
    };
  }, [map]);

  useEffect(() => {
    if (!map) return;
    return () => {
      for (const id of ALL) { try { if (map.getLayer(id)) map.removeLayer(id); } catch { /* */ } }
      try { if (map.getSource(SRC)) map.removeSource(SRC); } catch { /* */ }
    };
  }, [map]);

  return null;
}
