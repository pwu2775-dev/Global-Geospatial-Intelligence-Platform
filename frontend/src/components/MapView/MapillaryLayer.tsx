/** Mapillary coverage vector tiles and click-to-open routing. */

import { useCallback, useEffect, useRef } from "react";
import type maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useReconcile } from "../../hooks/useReconcile";
import { useMapStore } from "../../store/mapStore";
import { useStreetviewStore } from "../../store/streetviewStore";
import { activeMapillaryKey, hasAnyMapillaryKey } from "../../utils/mapillaryKeys";

const SRC = "ggip-mapillary-src";
const OVERVIEW = "ggip-mapillary-overview";
const SEQUENCE = "ggip-mapillary-sequence";
const IMAGE = "ggip-mapillary-image";
const ACTIVE_IMAGE = "ggip-mapillary-image-active";
const LAYERS = [ACTIVE_IMAGE, IMAGE, SEQUENCE, OVERVIEW];

export const MAPILLARY_PICK_LAYERS = [OVERVIEW, SEQUENCE, IMAGE];

function removeCoverage(map: maplibregl.Map) {
  for (const id of LAYERS) if (map.getLayer(id)) map.removeLayer(id);
  if (map.getSource(SRC)) map.removeSource(SRC);
}

export default function MapillaryLayer() {
  const map = useMap();
  const active = useMapStore((s) => s.activeLayerIds.has("osint-mapillary"));
  const progressiveDetail = useStreetviewStore((s) => s.progressiveDetail);
  const configRef = useRef({ active, hasKey: hasAnyMapillaryKey(), progressiveDetail });
  configRef.current = { active, hasKey: hasAnyMapillaryKey(), progressiveDetail };

  const reconcile = useCallback(() => {
    if (!map) return;
    if (!configRef.current.active || !configRef.current.hasKey) {
      try { removeCoverage(map); } catch { /* 样式尚未就绪，无需清理 */ }
      return;
    }

    // 刻意不用 map.isStyleLoaded() 当挂载门：地形/卫星瓦片持续流式加载期间
    // 它会长期为 false，饿死这里的挂载（本项目已多次踩过这坑，见
    // GraticuleLayer.tsx 等同类修复）。直接尝试 add，失败就等下一次
    // styledata/idle 重试，幂等自愈。
    try {
      if (!map.getSource(SRC)) {
        map.addSource(SRC, {
          type: "vector",
          tiles: [`https://tiles.mapillary.com/maps/vtp/mly1_public/2/{z}/{x}/{y}?access_token=${activeMapillaryKey()}`],
          minzoom: 0,
          maxzoom: 14,
        });
      }
      // 仿 Google Earth 街景：低缩放下密集影像点合并显示为聚合点(overview)/
      // 序列线(sequence)，放大后才细分为逐张精确点位(image)。可在「外观」
      // 设置里关闭——关闭后全程只保留精确点位图层，overview/sequence 直接
      // 不挂载（而不是挂载后再靠 paint 隐藏，避免不必要的瓦片解析开销）。
      if (configRef.current.progressiveDetail) {
        if (!map.getLayer(OVERVIEW)) map.addLayer({
          id: OVERVIEW, type: "circle", source: SRC, "source-layer": "overview", maxzoom: 6,
          paint: {
            "circle-color": "#4a9eff", "circle-opacity": 0.7,
            "circle-radius": ["interpolate", ["linear"], ["zoom"], 0, 1.5, 6, 4],
          },
        } as any);
        if (!map.getLayer(SEQUENCE)) map.addLayer({
          id: SEQUENCE, type: "line", source: SRC, "source-layer": "sequence", minzoom: 6,
          paint: {
            "line-color": "#4a9eff", "line-opacity": 0.75,
            "line-width": ["interpolate", ["linear"], ["zoom"], 6, 1.5, 18, 3],
          },
        } as any);
      } else {
        if (map.getLayer(OVERVIEW)) map.removeLayer(OVERVIEW);
        if (map.getLayer(SEQUENCE)) map.removeLayer(SEQUENCE);
      }
      if (!map.getLayer(IMAGE)) map.addLayer({
        id: IMAGE, type: "circle", source: SRC, "source-layer": "image", minzoom: 14,
        paint: {
          "circle-color": "#4a9eff",
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 14, 4, 20, 9],
          "circle-stroke-color": "#fff", "circle-stroke-width": 1.2,
        },
      } as any);
      if (!map.getLayer(ACTIVE_IMAGE)) map.addLayer({
        id: ACTIVE_IMAGE, type: "circle", source: SRC, "source-layer": "image", minzoom: 14,
        filter: ["==", "id", ""],
        paint: {
          "circle-color": "#ffd24d",
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 14, 6, 20, 12],
          "circle-stroke-color": "#fff", "circle-stroke-width": 2,
        },
      } as any);
    } catch { /* 样式尚未就绪：下次 reconcile 再试 */ }
  }, [map]);

  useReconcile(map, reconcile);
  useEffect(() => { reconcile(); }, [active, progressiveDetail, reconcile]);

  useEffect(() => {
    if (!map || !active || !hasAnyMapillaryKey()) return;
    const openImage = (event: maplibregl.MapLayerMouseEvent) => {
      const id = event.features?.[0]?.properties?.id;
      if (id) useStreetviewStore.getState().open(String(id));
    };
    const openRepresentativeImage = (event: maplibregl.MapLayerMouseEvent) => {
      // These source-layers do not guarantee an image ID. Only use Mapillary's
      // explicit image_id field; do not treat a sequence/cluster id as an image id.
      const id = event.features?.[0]?.properties?.image_id;
      if (id) useStreetviewStore.getState().open(String(id));
    };
    map.on("click", IMAGE, openImage);
    // overview/sequence 图层只在渐进细分开启时才挂载，关闭时这两个图层根本
    // 不存在——绑定不存在图层的点击监听会导致每次地图点击都触发"图层不存在"
    // 的诊断错误，所以这里跟随开关一起注册/不注册。
    if (progressiveDetail) {
      map.on("click", SEQUENCE, openRepresentativeImage);
      map.on("click", OVERVIEW, openRepresentativeImage);
    }
    return () => {
      for (const [id, handler] of [[IMAGE, openImage], [SEQUENCE, openRepresentativeImage], [OVERVIEW, openRepresentativeImage]] as const) {
        try { map.off("click", id, handler); } catch { /* style reset */ }
      }
    };
  }, [active, progressiveDetail, map]);

  useEffect(() => () => {
    if (!map) return;
    try { removeCoverage(map); } catch { /* style reset */ }
  }, [map]);

  return null;
}
