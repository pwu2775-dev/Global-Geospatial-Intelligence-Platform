/** 实时军用航空器图层（公开 ADS-B / adsb.lol）。轮询 + 方向三角符号。 */

import { useEffect, useRef, useCallback } from "react";
import maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useMapStore } from "../../store/mapStore";
import apiClient from "../../api/client";
import { esc, row } from "../../utils/html";
import { showSharedPopup, closeSharedPopup } from "../../utils/sharedPopup";
import { usePolling } from "../../hooks/usePolling";
import { useReconcile } from "../../hooks/useReconcile";
import { styleReady } from "../../utils/styleReady";
import { textOf, fill } from "../../i18n/catalog";
import { currentLanguage } from "../../i18n/store";
import { P6A_MAP_LAYERS } from "../../i18n/catalogs/p6aMapLayers";

const tx = (id: string, v?: Record<string, string | number>) => {
  const s = textOf(currentLanguage(), P6A_MAP_LAYERS[id], "p6aMapLayers", id);
  return v ? fill(s, v) : s;
};

const SRC = "ggip-mil-ac";
const LYR = "ggip-mil-ac-layer";
const POPUP_OWNER = "mil-aircraft";

export default function MilitaryAircraftLayer() {
  const map = useMap();
  const on = useMapStore((s) => s.activeLayerIds.has("mil-aircraft"));
  const onRef = useRef(on); onRef.current = on;
  const dataRef = useRef<GeoJSON.FeatureCollection>({ type: "FeatureCollection", features: [] });

  const remove = useCallback(() => {
    if (!map) return;
    if (map.getLayer(LYR)) map.removeLayer(LYR);
    if (map.getSource(SRC)) map.removeSource(SRC);
  }, [map]);

  // 结构性、幂等：只负责按需创建/移除图层（首次创建时用当前 dataRef 起建），
  // 不在图层已存在时重复写入数据——数据更新交给下方轮询驱动的 syncData。
  // 可安全交给中央调度器。
  const ensureLayer = useCallback(() => {
    if (!map) return;
    if (!onRef.current) { remove(); return; }
    if (!styleReady(map)) return;
    if (map.getSource(SRC)) return;   // 已建
    map.addSource(SRC, { type: "geojson", data: dataRef.current });
    map.addLayer({
      id: LYR, type: "symbol", source: SRC,
      layout: {
        "text-field": "▲",
        "text-font": ["Open Sans Regular", "Arial Unicode MS Regular"],
        "text-size": 15,
        "text-rotate": ["get", "track"],
        "text-rotation-alignment": "map",
        "text-allow-overlap": true, "text-ignore-placement": true,
      },
      paint: { "text-color": "#ffb020", "text-halo-color": "rgba(0,0,0,0.8)", "text-halo-width": 1.1 },
    });
  }, [map, remove]);

  useReconcile(map, ensureLayer);
  useEffect(() => { ensureLayer(); }, [on, ensureLayer]);

  // 轮询（图层关闭或页面不可见时不发请求）
  const aliveRef = useRef(true);
  useEffect(() => {
    aliveRef.current = true;
    if (!map || !on) { if (!on) { dataRef.current = { type: "FeatureCollection", features: [] }; remove(); } }
    return () => { aliveRef.current = false; };
  }, [map, on, remove]);

  // 数据更新（setData 驱动）：与 map 生命周期事件无关，只由轮询触发。
  // 图层尚未建好时改走 ensureLayer（用最新数据起建），不挂到中央调度器上。
  const load = useCallback(() => {
    apiClient.get<GeoJSON.FeatureCollection>("/osint/mil-aircraft", { timeout: 25000 })
      .then((r) => {
        if (!aliveRef.current) return;
        dataRef.current = r.data;
        if (!map) return;
        const src = map.getSource(SRC) as maplibregl.GeoJSONSource | undefined;
        if (src) src.setData(dataRef.current);
        else ensureLayer();
      })
      .catch((e) => console.warn("mil-aircraft:", e));
  }, [map, ensureLayer]);

  usePolling(load, 30000, { enabled: !!map && on });

  // 点击
  useEffect(() => {
    if (!map) return;
    const onClick = (e: maplibregl.MapLayerMouseEvent) => {
      const f = e.features?.[0]; if (!f) return;
      const p = f.properties as any;
      showSharedPopup(map, (f.geometry as GeoJSON.Point).coordinates as [number, number],
        `
          <div class="ggip-popup-inner">
            <div class="popup-title">${esc(p.flight || p.hex || tx("milPopupTitle"))}</div>
            ${row(tx("milRowType"), p.type)}
            ${row("HEX", (p.hex || "").toUpperCase())}
            ${row(tx("milRowAltitude"), p.alt != null ? `${p.alt} ft` : null)}
            ${row(tx("milRowGroundSpeed"), p.gs != null ? `${Math.round(p.gs)} kt` : null)}
          </div>`,
        POPUP_OWNER, { offset: 8, maxWidth: "240px" });
    };
    map.on("click", LYR, onClick);
    return () => {
      map.off("click", LYR, onClick); closeSharedPopup(POPUP_OWNER); remove();
    };
  }, [map, remove]);

  return null;
}
