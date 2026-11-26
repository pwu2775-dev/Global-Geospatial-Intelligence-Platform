/**
 * 用户手放图钉图层（user-pins）：数据来自 pinStore.pins（右键菜单"添加图钉"
 * 产生），渲染方式照抄 ReconLayers.tsx 的成熟模式——
 *  - ensure()：按 activeLayerIds 幂等建/删图层（交给 useReconcile 兜底）
 *  - pins 变化的 effect：source.setData（数据写入只在这里）
 *  - 点击处理器：与图层创建解耦、只注册一次，弹 sharedPopup（含删除按钮）
 */

import { useCallback, useEffect, useRef } from "react";
import maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useMapStore } from "../../store/mapStore";
import { PIN_LAYER_ID, usePinStore, type MapPin } from "../../store/pinStore";
import { useReconcile } from "../../hooks/useReconcile";
import { esc } from "../../utils/html";
import { showSharedPopup, getSharedPopupElement, closeSharedPopup } from "../../utils/sharedPopup";
import { formatDD } from "../../utils/coordinateFormat";
import { styleReady } from "../../utils/styleReady";
import { syncGeoJSONData } from "../../utils/mapSourceSync";
import { textOf, fill } from "../../i18n/catalog";
import { currentLanguage } from "../../i18n/store";
import { P6A_MAP_SMALL } from "../../i18n/catalogs/p6aMapSmall";

export const PIN_SRC = "user-pins-src";
export const PIN_DOT = "user-pins-dot";
export const PIN_LABEL = "user-pins-label";
const ALL = [PIN_LABEL, PIN_DOT];
const POPUP_OWNER = "user-pin";

const tx = (id: string, v?: Record<string, string | number>) => {
  const s = textOf(currentLanguage(), P6A_MAP_SMALL[id], "p6aMapSmall", id);
  return v ? fill(s, v) : s;
};

function toGeoJSON(pins: MapPin[]): GeoJSON.FeatureCollection {
  return {
    type: "FeatureCollection",
    features: pins.map((p) => ({
      type: "Feature",
      geometry: { type: "Point", coordinates: [p.lon, p.lat] },
      properties: { id: p.id, label: p.label, lon: p.lon, lat: p.lat },
    })),
  };
}

export default function UserPinsLayer() {
  const map = useMap();
  const active = useMapStore((s) => s.activeLayerIds.has(PIN_LAYER_ID));
  const pins = usePinStore((s) => s.pins);
  const pinsRef = useRef(pins);
  pinsRef.current = pins;

  // toGeoJSON 每次都新建对象，直接塞给 source 会让 MapLibre 每次都整源重切片
  // （ensure() 挂在 reconcile 上，idle 一次就重推一次）。按 pins 引用缓存结果，
  // 只有图钉真的变了才生成新对象。
  const geoCache = useRef<{ pins: typeof pins; fc: ReturnType<typeof toGeoJSON> } | null>(null);
  const geojsonOnce = () => {
    if (!geoCache.current || geoCache.current.pins !== pinsRef.current) {
      geoCache.current = { pins: pinsRef.current, fc: toGeoJSON(pinsRef.current) };
    }
    return geoCache.current.fc;
  };

  const ensure = useCallback(() => {
    if (!map || !styleReady(map)) return;
    const on = useMapStore.getState().activeLayerIds.has(PIN_LAYER_ID);
    const has = !!map.getLayer(PIN_DOT);
    if (!on) {
      if (has) {
        for (const id of ALL) if (map.getLayer(id)) map.removeLayer(id);
        if (map.getSource(PIN_SRC)) map.removeSource(PIN_SRC);
      }
      return;
    }
    if (map.getSource(PIN_SRC)) {
      syncGeoJSONData(map.getSource(PIN_SRC) as maplibregl.GeoJSONSource, geojsonOnce());
      return;
    }
    map.addSource(PIN_SRC, { type: "geojson", data: geojsonOnce() });
    map.addLayer({
      id: PIN_DOT, type: "circle", source: PIN_SRC,
      paint: {
        "circle-radius": 6,
        "circle-color": "#ffd24d",
        "circle-opacity": 0.9,
        "circle-stroke-color": "#3a2a06",
        "circle-stroke-width": 1.4,
      },
    });
    map.addLayer({
      id: PIN_LABEL, type: "symbol", source: PIN_SRC, minzoom: 2,
      layout: {
        "text-field": ["get", "label"],
        "text-font": ["Open Sans Semibold", "Arial Unicode MS Bold"],
        "text-size": 10.5,
        "text-offset": [0, 1.15],
        "text-anchor": "top",
        "text-optional": true,
        "text-allow-overlap": false,
      },
      paint: {
        "text-color": "#ffe8a8",
        "text-halo-color": "#241a04",
        "text-halo-width": 1.4,
      },
    });
  }, [map]);

  useReconcile(map, ensure);

  useEffect(() => {
    if (!map) return;
    if (useMapStore.getState().activeLayerIds.has(PIN_LAYER_ID)) ensure();
  }, [map, pins, ensure]);

  useEffect(() => {
    if (!map) return;
    const onClick = (e: maplibregl.MapLayerMouseEvent) => {
      const f = e.features?.[0];
      if (!f) return;
      const p = f.properties as { id: string; label: string; lon: number; lat: number };
      const coords = (f.geometry as GeoJSON.Point).coordinates as [number, number];
      showSharedPopup(map, coords, `
        <div class="ggip-popup-inner">
          <div class="popup-title">${esc(p.label)}</div>
          <div class="row"><span class="label">${tx("userPinCoordsLabel")}</span><span class="val">${esc(formatDD(p.lat, p.lon))}</span></div>
          <button type="button" class="popup-btn" data-pin-id="${esc(p.id)}">${tx("userPinDelete")}</button>
        </div>
      `, POPUP_OWNER);
      const el = getSharedPopupElement();
      const btn = el?.querySelector<HTMLButtonElement>(".popup-btn");
      if (btn) {
        btn.onclick = () => {
          usePinStore.getState().removePin(p.id);
          closeSharedPopup(POPUP_OWNER);
        };
      }
    };
    map.on("click", PIN_DOT, onClick);
    return () => { try { map.off("click", PIN_DOT, onClick); } catch { /* 地图已销毁 */ } };
  }, [map]);

  useEffect(() => {
    if (!map) return;
    return () => {
      try {
        for (const id of ALL) if (map.getLayer(id)) map.removeLayer(id);
        if (map.getSource(PIN_SRC)) map.removeSource(PIN_SRC);
      } catch { /* */ }
    };
  }, [map]);

  useEffect(() => { ensure(); }, [active, ensure]);

  return null;
}
