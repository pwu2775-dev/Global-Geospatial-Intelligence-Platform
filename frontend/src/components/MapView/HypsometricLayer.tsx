/**
 * 分层设色地形图层（terrain-hypsometric）：MapLibre 原生 `color-relief` 图层 + 高程源
 * （默认 AWS Terrarium；视野内有 Mapterhorn 高精度覆盖时自动换用它，见 utils/demSource；
 * 与 2D 地形阴影独立建源，互不影响开关）。
 * 位置：放在底图的面/背景之后、第一个线/符号/建筑层之前——道路、边界、注记仍在色带之上；
 * 2D 地形阴影（hillshade）叠在色带之上，两者互补：色带表达高低、阴影表达坡向起伏。
 * 与地表覆盖/NDVI/卫星真彩/静止云图互斥（见 mapStore.LAYER_CONFLICTS）。
 */

import { useCallback, useEffect, useRef } from "react";
import type maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useMapStore } from "../../store/mapStore";
import { HYPSO_LAYER_ID, useHypsoStore } from "../../store/hypsoStore";
import { colorReliefExpr } from "../../utils/hypsometric";
import { useReconcile } from "../../hooks/useReconcile";
import { styleReady } from "../../utils/styleReady";
import { demSourceSpec, pickDemKind, type DemKind } from "../../utils/demSource";

const SRC = "ggip-hypso-dem", LYR = "ggip-hypso";

/** 色带插在哪个图层之前：优先 2D 晕渲，否则第一个不是 背景/面/栅格/晕渲/色带 的图层（线、符号、建筑…） */
function anchorId(map: maplibregl.Map): string | undefined {
  for (const id of ["ggip-hs-2d", "ggip-hillshade"]) if (map.getLayer(id)) return id;
  for (const l of map.getStyle()?.layers ?? []) {
    if (!["background", "fill", "raster", "hillshade", "color-relief"].includes(l.type)) return l.id;
  }
  return undefined;
}

function remove(map: maplibregl.Map) {
  if (map.getLayer(LYR)) map.removeLayer(LYR);
  if (map.getSource(SRC)) map.removeSource(SRC);
}

export default function HypsometricLayer() {
  const map = useMap();
  const active = useMapStore((s) => s.activeLayerIds.has(HYPSO_LAYER_ID));
  const scheme = useHypsoStore((s) => s.scheme);
  const opacity = useHypsoStore((s) => s.opacity);
  const ocean = useHypsoStore((s) => s.ocean);
  const demMode = useHypsoStore((s) => s.demMode);
  const kindRef = useRef<DemKind>("aws");
  const decideSeq = useRef(0);

  const ensure = useCallback(() => {
    if (!map || !styleReady(map)) return;
    const on = useMapStore.getState().activeLayerIds.has(HYPSO_LAYER_ID);
    if (!on) { if (map.getSource(SRC)) remove(map); return; }
    if (map.getLayer(LYR)) return;
    const h = useHypsoStore.getState();
    if (!map.getSource(SRC)) {
      const dem = demSourceSpec(kindRef.current);
      map.addSource(SRC, {
        type: "raster-dem", encoding: "terrarium", tileSize: dem.tileSize, maxzoom: dem.maxzoom,
        tiles: dem.tiles, attribution: dem.attribution,
      });
    }
    map.addLayer({
      id: LYR, type: "color-relief", source: SRC,
      paint: { "color-relief-color": colorReliefExpr(h.scheme, h.ocean) as any, "color-relief-opacity": h.opacity },
    } as any, anchorId(map));
  }, [map]);

  useReconcile(map, ensure);
  useEffect(() => { ensure(); }, [active, ensure]);

  // 高程源自动选择：开启后、以及每次移动结束（防抖）按视野判断；换源要重建 source+layer
  useEffect(() => {
    if (!map || !active) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const decide = async () => {
      const seq = ++decideSeq.current;
      const b = map.getBounds();
      const c = map.getCenter();
      const kind = await pickDemKind(demMode, { zoom: map.getZoom(), center: [c.lng, c.lat], bounds: [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()] });
      if (seq !== decideSeq.current) return;      // 期间又移动了：丢弃过期结果
      useHypsoStore.getState().setActiveDem(kind);
      if (kind === kindRef.current) return;
      kindRef.current = kind;
      if (map.getLayer(LYR) || map.getSource(SRC)) remove(map);
      ensure();
    };
    const onMove = () => { clearTimeout(timer); timer = setTimeout(() => { void decide(); }, 600); };
    map.on("moveend", onMove);
    void decide();
    return () => { map.off("moveend", onMove); clearTimeout(timer); decideSeq.current++; };
  }, [map, active, demMode, ensure]);

  // 设置变化：配色/海底改表达式，透明度单独改
  useEffect(() => {
    if (!map || !map.getLayer(LYR)) return;
    map.setPaintProperty(LYR, "color-relief-color", colorReliefExpr(scheme, ocean) as any);
  }, [map, scheme, ocean, active]);
  useEffect(() => {
    if (!map || !map.getLayer(LYR)) return;
    map.setPaintProperty(LYR, "color-relief-opacity", opacity);
  }, [map, opacity, active]);

  useEffect(() => () => { if (map) try { remove(map); } catch { /* 地图已销毁 */ } }, [map]);
  return null;
}
