/**
 * 核打击推演效应图层——纯展示层，不发起任何请求，只读 simulationStore.result
 * （由「模拟」面板的"运行推演"按钮获取）。
 *
 * 所有效应共用一个 GeoJSON 源、按 effect 属性拆成多个图层：
 *   · 图层顺序决定大类之间的压盖（沉降在最底、爆心在最顶）；
 *   · 同一图层内部由后端保证要素按半径降序，内圈才能盖在外圈之上。
 * 兼作爆心取点：pickMode 开启时接管地图点击（MapInteractions 里已让位）。
 */

import { useCallback, useEffect } from "react";
import maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useSimulationStore } from "../../store/simulationStore";
import { useReconcile } from "../../hooks/useReconcile";
import { EFFECT_COLOR, buildEffectLabels, filterByEffects } from "../../utils/nuclearSim";
import { useLanguageStore } from "../../i18n/store";

const SRC = "ggip-nuke";
const LABEL_SRC = "ggip-nuke-labels";
const EMPTY: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };

// 由底到顶：沉降跨度最大放最底，爆心标记恒在最上
const L_FALLOUT_FILL = "ggip-nuke-fallout-fill";
const L_FALLOUT_LINE = "ggip-nuke-fallout-line";
const L_THERMAL_LINE = "ggip-nuke-thermal-line";
const L_OP_FILL = "ggip-nuke-op-fill";
const L_OP_LINE = "ggip-nuke-op-line";
const L_RAD_LINE = "ggip-nuke-rad-line";
const L_FIREBALL = "ggip-nuke-fireball";
const L_CRATER = "ggip-nuke-crater";
const L_GZ = "ggip-nuke-gz";
const L_LABEL_KEY = "ggip-nuke-label-key";
const L_LABEL_SECONDARY = "ggip-nuke-label-secondary";
const L_LABEL_SMALL = "ggip-nuke-label-small";
const ALL_LAYERS = [
  L_FALLOUT_FILL, L_FALLOUT_LINE, L_THERMAL_LINE, L_OP_FILL, L_OP_LINE,
  L_RAD_LINE, L_FIREBALL, L_CRATER, L_GZ,
];
const LABEL_LAYERS = [L_LABEL_KEY, L_LABEL_SECONDARY, L_LABEL_SMALL];

const isEffect = (kind: string) => ["==", ["get", "effect"], kind] as unknown as maplibregl.FilterSpecification;

export default function NuclearBlastLayer() {
  const map = useMap();
  const language = useLanguageStore((s) => s.language);
  const result = useSimulationStore((s) => s.result);
  const visibleEffects = useSimulationStore((s) => s.visibleEffects);
  const showEffectLabels = useSimulationStore((s) => s.showEffectLabels);
  const pickMode = useSimulationStore((s) => s.pickMode);
  const setGroundZero = useSimulationStore((s) => s.setGroundZero);

  const remove = useCallback(() => {
    if (!map) return;
    for (const id of [...LABEL_LAYERS, ...ALL_LAYERS]) if (map.getLayer(id)) map.removeLayer(id);
    if (map.getSource(LABEL_SRC)) map.removeSource(LABEL_SRC);
    if (map.getSource(SRC)) map.removeSource(SRC);
  }, [map]);

  const reconcile = useCallback(() => {
    if (!map) return;
    if (!result) { remove(); return; }
    // 刻意不做 isStyleLoaded() 门：三维地形/卫星瓦片流式加载期间它会长期为
    // false，事件驱动的重试被彻底饿死，图层永远挂不上（本项目已在 GlobeFX 与
    // DisasterLayers 里记录过同一个坑）。改为幂等自愈——结构已在位就跳过，样式
    // 真没就绪就让 addSource/addLayer 抛出、由下一次 styledata/idle 补挂。
    try {
      if (!map.getSource(SRC)) addAll(map);
      if (showEffectLabels && !map.getSource(LABEL_SRC)) addLabelLayers(map);
      if (!showEffectLabels && map.getSource(LABEL_SRC)) removeLabels(map);
    } catch { /* 样式尚未就绪：下次 reconcile 再试 */ }
  }, [map, result, showEffectLabels, remove]);

  useReconcile(map, reconcile);

  useEffect(() => {
    if (!map) return;
    if (!result) { remove(); return; }
    reconcile();
    const src = map.getSource(SRC) as maplibregl.GeoJSONSource | undefined;
    const shown = filterByEffects(result, visibleEffects);
    src?.setData(shown);
    const labelSrc = map.getSource(LABEL_SRC) as maplibregl.GeoJSONSource | undefined;
    labelSrc?.setData(buildEffectLabels(shown, showEffectLabels, language));
  }, [map, result, visibleEffects, showEffectLabels, reconcile, remove, language]);

  // 爆心取点：只在 pickMode 期间挂载，避免常驻一个吃掉普通点击的 handler
  useEffect(() => {
    if (!map || !pickMode) return;
    const onClick = (e: maplibregl.MapMouseEvent) => {
      setGroundZero({ lat: e.lngLat.lat, lon: e.lngLat.lng });
    };
    map.on("click", onClick);
    const canvas = map.getCanvas();
    const prevCursor = canvas.style.cursor;
    canvas.style.cursor = "crosshair";
    return () => {
      map.off("click", onClick);
      canvas.style.cursor = prevCursor;
    };
  }, [map, pickMode, setGroundZero]);

  useEffect(() => remove, [remove]);

  return null;
}

function addLabelLayers(map: maplibregl.Map) {
  map.addSource(LABEL_SRC, { type: "geojson", data: EMPTY });
  const add = (id: string, minZoom: number) => map.addLayer({
    id, type: "symbol", source: LABEL_SRC, minzoom: minZoom,
    filter: ["==", ["get", "min_zoom"], minZoom],
    layout: {
      "text-field": ["get", "label"],
      "text-size": ["interpolate", ["linear"], ["zoom"], minZoom, 10, 13, 12],
      "text-font": ["Open Sans Semibold", "Arial Unicode MS Bold"],
      "text-anchor": "bottom-left",
      "text-offset": [0.45, -0.35],
      "text-allow-overlap": false,
      "text-ignore-placement": false,
      // 数字越小越先参与碰撞布局；buildEffectLabels 已把高优先级转成低 sort_key。
      "symbol-sort-key": ["get", "sort_key"],
    },
    paint: {
      "text-color": ["get", "color"],
      "text-halo-color": "rgba(5, 8, 10, 0.96)",
      "text-halo-width": 1.5,
      "text-halo-blur": 0.35,
    },
  });
  add(L_LABEL_KEY, 7);
  add(L_LABEL_SECONDARY, 10);
  add(L_LABEL_SMALL, 11);
}

function removeLabels(map: maplibregl.Map) {
  for (const id of LABEL_LAYERS) if (map.getLayer(id)) map.removeLayer(id);
  if (map.getSource(LABEL_SRC)) map.removeSource(LABEL_SRC);
}

/** 建源+建图层。整体幂等：由调用方保证源不存在时才进来。 */
function addAll(map: maplibregl.Map) {
    map.addSource(SRC, { type: "geojson", data: EMPTY });

    // 沉降羽流：剂量率越高越不透明；紫色系与冲击波的红色系区分开
    map.addLayer({
      id: L_FALLOUT_FILL, type: "fill", source: SRC, filter: isEffect("fallout"),
      paint: {
        "fill-color": EFFECT_COLOR.fallout,
        "fill-opacity": ["interpolate", ["linear"], ["get", "dose_rate"], 10, 0.10, 1000, 0.34],
      },
    });
    map.addLayer({
      id: L_FALLOUT_LINE, type: "line", source: SRC, filter: isEffect("fallout"),
      paint: { "line-color": EFFECT_COLOR.fallout, "line-width": 1, "line-opacity": 0.65 },
    });

    // 热辐射只画描边：三个同心圆若都填色会把下面的冲击波环完全糊掉
    map.addLayer({
      id: L_THERMAL_LINE, type: "line", source: SRC, filter: isEffect("thermal"),
      paint: {
        "line-color": EFFECT_COLOR.thermal, "line-opacity": 0.85,
        "line-width": ["match", ["get", "degree"], 3, 2.2, 2, 1.5, 1],
        "line-dasharray": [3, 2],
      },
    });

    // 冲击波：核心毁伤指标，唯一大面积填色的一组，超压越高越红越实
    map.addLayer({
      id: L_OP_FILL, type: "fill", source: SRC, filter: isEffect("overpressure"),
      paint: {
        "fill-color": ["interpolate", ["linear"], ["get", "psi"],
          1, "#ffd166", 5, "#ff8c42", 20, "#c1121f"],
        "fill-opacity": ["interpolate", ["linear"], ["get", "psi"], 1, 0.13, 20, 0.42],
      },
    });
    map.addLayer({
      id: L_OP_LINE, type: "line", source: SRC, filter: isEffect("overpressure"),
      paint: { "line-color": EFFECT_COLOR.overpressure, "line-width": 1.2, "line-opacity": 0.8 },
    });

    map.addLayer({
      id: L_RAD_LINE, type: "line", source: SRC, filter: isEffect("radiation"),
      paint: {
        "line-color": EFFECT_COLOR.radiation, "line-width": 1.6,
        "line-opacity": 0.9, "line-dasharray": [1, 2],
      },
    });

    map.addLayer({
      id: L_FIREBALL, type: "fill", source: SRC, filter: isEffect("fireball"),
      paint: { "fill-color": EFFECT_COLOR.fireball, "fill-opacity": 0.85 },
    });
    map.addLayer({
      id: L_CRATER, type: "fill", source: SRC, filter: isEffect("crater"),
      paint: { "fill-color": "#1a1a1a", "fill-opacity": 0.95 },
    });

    map.addLayer({
      id: L_GZ, type: "circle", source: SRC, filter: isEffect("ground-zero"),
      paint: {
        "circle-radius": 5, "circle-color": "#ffffff",
        "circle-stroke-color": "#c1121f", "circle-stroke-width": 2,
      },
    });
}
