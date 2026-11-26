/**
 * Overpass 查询结果图层（对标 overpass-turbo）——渲染 dataStore.overpass 的 GeoJSON：
 *  - 面/线/点 三类几何分别着色，点击弹窗显示 OSM 标签
 * 数据由「OSM 查询」面板写入 store；本组件只负责渲染。
 */

import { useEffect, useRef, useCallback } from "react";
import maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useDataStore } from "../../store/dataStore";
import { useMapStore } from "../../store/mapStore";
import { esc, row } from "../../utils/html";
import { showSharedPopup, closeSharedPopup } from "../../utils/sharedPopup";
import { useReconcile } from "../../hooks/useReconcile";
import { styleReady } from "../../utils/styleReady";
import { textOf, fill } from "../../i18n/catalog";
import { currentLanguage } from "../../i18n/store";
import { P6A_MAP_SMALL } from "../../i18n/catalogs/p6aMapSmall";

const SRC = "ggip-overpass-src";
const FILL = "ggip-op-fill";
const LINE = "ggip-op-line";
const PT = "ggip-op-pt";
export const OVERPASS_PICK_LAYERS = [PT, LINE, FILL];
const POPUP_OWNER = "overpass";
const EMPTY: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };

const tx = (id: string, v?: Record<string, string | number>) => {
  const s = textOf(currentLanguage(), P6A_MAP_SMALL[id], "p6aMapSmall", id);
  return v ? fill(s, v) : s;
};

export default function OverpassLayer() {
  const map = useMap();
  const overpass = useDataStore((s) => s.overpass);
  const opRef = useRef(overpass); opRef.current = overpass;

  // 结构性、幂等：用 opRef 读取最新查询结果起建，不在图层已存在时重复写入
  // （数据更新交给下方直接由 overpass 变化触发的 effect）。可安全交给中央调度器。
  const ensureLayer = useCallback(() => {
    if (!map || !styleReady(map)) return;
    const data = opRef.current;
    const want = !!(data && data.features.length);
    if (!want) {
      if (map.getLayer(PT)) {
        for (const id of [PT, LINE, FILL]) if (map.getLayer(id)) map.removeLayer(id);
        if (map.getSource(SRC)) map.removeSource(SRC);
      }
      return;
    }
    if (map.getSource(SRC)) return;   // 已建
    try {
      map.addSource(SRC, { type: "geojson", data: data || EMPTY });
      map.addLayer({
        id: FILL, type: "fill", source: SRC,
        filter: ["==", ["geometry-type"], "Polygon"],
        paint: { "fill-color": "#ffb300", "fill-opacity": 0.18 },
      } as any);
      map.addLayer({
        id: LINE, type: "line", source: SRC,
        filter: ["!=", ["geometry-type"], "Point"],
        paint: { "line-color": "#ffb300", "line-width": 2, "line-opacity": 0.85 },
      } as any);
      map.addLayer({
        id: PT, type: "circle", source: SRC,
        filter: ["==", ["geometry-type"], "Point"],
        paint: {
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, 3.5, 12, 6],
          "circle-color": "#ffb300", "circle-opacity": 0.85,
          "circle-stroke-color": "#1a1200", "circle-stroke-width": 1,
        },
      } as any);
    } catch { /* */ }
  }, [map]);

  useReconcile(map, ensureLayer);

  // 数据更新（setData 驱动）：overpass 变化时直接写入，与 map 生命周期事件无关，
  // 不挂到中央调度器上（否则每次 styledata/idle 都会重写数据，形成刷新死循环——
  // 这正是此前必须写"故意不加 idle"警告注释的原因）。
  useEffect(() => {
    if (!map || !styleReady(map)) return;
    const want = !!(overpass && overpass.features.length);
    if (!want) { ensureLayer(); return; }   // 清空查询结果时走结构性移除
    const src = map.getSource(SRC) as maplibregl.GeoJSONSource | undefined;
    if (src) src.setData(overpass || EMPTY);
    else ensureLayer();
  }, [map, overpass, ensureLayer]);

  useEffect(() => {
    if (!map) return;
    const boxAround = (pt: maplibregl.Point, pad: number): [maplibregl.PointLike, maplibregl.PointLike] =>
      [[pt.x - pad, pt.y - pad], [pt.x + pad, pt.y + pad]];
    const onClick = (e: maplibregl.MapMouseEvent) => {
      const ms = useMapStore.getState();
      if (ms.measureMode !== "off" || ms.queryMode !== "off") return;
      const layers = OVERPASS_PICK_LAYERS.filter((id) => map.getLayer(id));
      if (!layers.length) return;
      const feats = map.queryRenderedFeatures(boxAround(e.point, 5), { layers });
      if (!feats.length) return;
      const p = feats[0].properties as any;
      // OSM 标签的键与值均为全球任何人可编辑，务必转义后再进 HTML
      const title = p.name || p.amenity || p.shop || p.man_made || p.military || tx("overpassFeatureFallback");
      const rows = Object.keys(p).slice(0, 12)
        .map((k) => row(k, String(p[k]).slice(0, 40))).join("");
      showSharedPopup(map, e.lngLat,
        `<div class="ggip-popup-inner"><div class="popup-title">${esc(title)}</div>${rows}<div style="font-size:9px;color:var(--text-3);margin-top:6px">Overpass · OSM</div></div>`,
        POPUP_OWNER, { offset: 8, maxWidth: "280px" });
    };
    map.on("click", onClick);

    return () => {
      map.off("click", onClick);
      closeSharedPopup(POPUP_OWNER);
      for (const id of [PT, LINE, FILL]) { try { if (map.getLayer(id)) map.removeLayer(id); } catch { /* */ } }
      try { if (map.getSource(SRC)) map.removeSource(SRC); } catch { /* */ }
    };
  }, [map]);

  return null;
}
