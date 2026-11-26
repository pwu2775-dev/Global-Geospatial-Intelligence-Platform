/**
 * 太阳直射点图层（env-subsolar）：此刻太阳位于天顶的地面位置 + 未来 24 小时的日下点轨迹。
 * 位置由客户端天文计算（utils/subsolar，与晨昏线同源，精度约 0.1°），每 30 秒更新（日下点约 0.004°/秒）。
 * 数据更新只由定时轮询触发，不挂到中央调度器（否则每次 styledata/idle 都会 setData 形成刷新死循环，见 TerminatorLayer）。
 */

import { useCallback, useEffect, useRef } from "react";
import maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useMapStore } from "../../store/mapStore";
import { usePolling } from "../../hooks/usePolling";
import { useReconcile } from "../../hooks/useReconcile";
import { styleReady } from "../../utils/styleReady";
import { fmtLat, fmtLon, subsolarInfo, subsolarTrack } from "../../utils/subsolar";
import { showSharedPopup } from "../../utils/sharedPopup";
import { onLayerHover } from "../../utils/layerHover";
import { currentLanguage } from "../../i18n/store";
import { fill, textOf } from "../../i18n/catalog";
import { P6A_MAP_POPUPS } from "../../i18n/catalogs/p6aMapPopups";

const tr = (id: string, values?: Record<string, string | number>): string =>
  fill(textOf(currentLanguage(), P6A_MAP_POPUPS[id], "p6aMapPopups", id, id), values ?? {});

const SRC = "ggip-subsolar";
const L_TRACK = "ggip-subsolar-track", L_GLOW = "ggip-subsolar-glow", L_RING = "ggip-subsolar-ring", L_CORE = "ggip-subsolar-core", L_LABEL = "ggip-subsolar-label";
export const SUBSOLAR_PICK_LAYERS = [L_CORE, L_GLOW];
const ALL = [L_LABEL, L_CORE, L_RING, L_GLOW, L_TRACK];

function build(now: number): GeoJSON.FeatureCollection {
  const info = subsolarInfo(now);
  const feats: GeoJSON.Feature[] = subsolarTrack(now, 24, 10).map((seg) => ({
    type: "Feature", properties: { k: "track" }, geometry: { type: "LineString", coordinates: seg },
  }));
  feats.push({
    type: "Feature", geometry: { type: "Point", coordinates: [info.lon, info.lat] },
    properties: { k: "sun", label: tr("subsolarMapLabel", { lat: fmtLat(info.lat), lon: fmtLon(info.lon) }), lat: info.lat, lon: info.lon },
  });
  return { type: "FeatureCollection", features: feats };
}

function remove(map: maplibregl.Map) {
  for (const id of ALL) if (map.getLayer(id)) map.removeLayer(id);
  if (map.getSource(SRC)) map.removeSource(SRC);
}

export default function SubsolarLayer() {
  const map = useMap();
  const on = useMapStore((s) => s.activeLayerIds.has("env-subsolar"));
  const onRef = useRef(on); onRef.current = on;

  const ensure = useCallback(() => {
    if (!map || !styleReady(map)) return;
    if (!onRef.current) { if (map.getSource(SRC)) remove(map); return; }
    if (map.getSource(SRC)) return;
    map.addSource(SRC, { type: "geojson", data: build(Date.now()) });
    map.addLayer({ id: L_TRACK, type: "line", source: SRC, filter: ["==", ["get", "k"], "track"],
      paint: { "line-color": "#ffcf5a", "line-width": 1.2, "line-opacity": 0.6, "line-dasharray": [2, 2.5] } });
    map.addLayer({ id: L_GLOW, type: "circle", source: SRC, filter: ["==", ["get", "k"], "sun"],
      paint: { "circle-radius": 22, "circle-color": "#ffb020", "circle-opacity": 0.22, "circle-blur": 0.9, "circle-pitch-alignment": "map" } });
    map.addLayer({ id: L_RING, type: "circle", source: SRC, filter: ["==", ["get", "k"], "sun"],
      paint: { "circle-radius": 13, "circle-color": "rgba(0,0,0,0)", "circle-stroke-color": "#ffd23a", "circle-stroke-width": 1.4, "circle-stroke-opacity": 0.9, "circle-pitch-alignment": "map" } });
    map.addLayer({ id: L_CORE, type: "circle", source: SRC, filter: ["==", ["get", "k"], "sun"],
      paint: { "circle-radius": 6, "circle-color": "#fff3b0", "circle-stroke-color": "#ff9d00", "circle-stroke-width": 2, "circle-pitch-alignment": "map" } });
    map.addLayer({ id: L_LABEL, type: "symbol", source: SRC, filter: ["==", ["get", "k"], "sun"],
      layout: {
        "text-field": ["get", "label"], "text-font": ["Open Sans Semibold", "Arial Unicode MS Bold"], "text-size": 11,
        "text-offset": [0, 1.9], "text-anchor": "top", "text-allow-overlap": true, "text-justify": "center",
      },
      paint: { "text-color": "#ffe9a8", "text-halo-color": "#1a1200", "text-halo-width": 1.6 } });
  }, [map]);

  useReconcile(map, ensure);
  useEffect(() => { ensure(); }, [on, ensure]);

  const recompute = useCallback(() => {
    if (!map || !onRef.current) return;
    const src = map.getSource(SRC) as maplibregl.GeoJSONSource | undefined;
    if (src) src.setData(build(Date.now()));
  }, [map]);
  usePolling(recompute, 30_000, { enabled: !!map, immediate: false });

  // 点击弹窗
  useEffect(() => {
    if (!map) return;
    const onClick = () => {
      const now = Date.now();
      const i = subsolarInfo(now);
      showSharedPopup(map, [i.lon, i.lat], `
        <div class="ggip-popup-inner">
          <div class="popup-title">${tr("subsolarPopupTitle")}</div>
          <div class="row"><span class="label">${tr("subsolarLabelPosition")}</span><span class="val">${fmtLat(i.lat)} · ${fmtLon(i.lon)}</span></div>
          <div class="row"><span class="label">${tr("subsolarLabelDeclination")}</span><span class="val">${i.declination.toFixed(2)}°</span></div>
          <div class="row"><span class="label">${tr("subsolarLabelTropic")}</span><span class="val">${i.tropic}</span></div>
          <div class="row"><span class="label">${tr("subsolarLabelHemisphere")}</span><span class="val">${i.hemisphere}</span></div>
          <div class="row"><span class="label">${tr("subsolarLabelUtc")}</span><span class="val">${new Date(now).toISOString().slice(0, 19).replace("T", " ")}</span></div>
          <div style="font-size:9px;opacity:.7;margin-top:4px;line-height:1.5">${tr("subsolarNote")}</div>
        </div>`, "subsolar");

    };
    const enter = () => { map.getCanvas().style.cursor = "pointer"; };
    const leave = () => { map.getCanvas().style.cursor = ""; };
    for (const id of SUBSOLAR_PICK_LAYERS) map.on("click", id, onClick);
    // 悬停用 onLayerHover：委托 mouseenter/leave 会在拖拽中逐帧 queryRenderedFeatures（OPT-002）
    const offHover = onLayerHover(map, SUBSOLAR_PICK_LAYERS, { enter, leave });
    return () => {
      offHover();
      try { for (const id of SUBSOLAR_PICK_LAYERS) map.off("click", id, onClick); } catch { /* 地图已销毁 */ }
    };
  }, [map]);

  useEffect(() => () => { if (map) try { remove(map); } catch { /* */ } }, [map]);
  return null;
}
