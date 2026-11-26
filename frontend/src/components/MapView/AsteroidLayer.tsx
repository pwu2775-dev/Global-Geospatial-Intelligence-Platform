/**
 * 小行星撞击推演图层——MapLibre 纯展示层（二维平面与三维地球模式通用），
 * 只读 asteroidStore.result。效应分图层渲染，复用核爆推演的配色与标签机制：
 *   · 进入轨迹（来向地面投影，虚线）→ 撞击海啸（蓝）→ 热辐射（描边）→
 *     冲击波（红系填色）→ 喷出物（描边）→ 火球 → 撞击坑 → 撞击点。
 * 兼作撞击点取点：pickMode 开启时接管地图点击（MapInteractions 里已让位）。
 */

import { useCallback, useEffect } from "react";
import maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useAsteroidStore } from "../../store/asteroidStore";
import { useReconcile } from "../../hooks/useReconcile";
import { EFFECT_COLOR, buildEffectLabels } from "../../utils/nuclearSim";
import { esc, row } from "../../utils/html";
import { showSharedPopup, closeSharedPopup } from "../../utils/sharedPopup";
import { currentLanguage, useLanguageStore } from "../../i18n/store";
import { fill, textOf } from "../../i18n/catalog";
import { P6A_MAP_POPUPS } from "../../i18n/catalogs/p6aMapPopups";

const tr = (id: string, values?: Record<string, string | number>): string =>
  fill(textOf(currentLanguage(), P6A_MAP_POPUPS[id], "p6aMapPopups", id, id), values ?? {});

const SRC = "ggip-asteroid";
const LABEL_SRC = "ggip-asteroid-labels";
const EMPTY: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };

const L_TRAJECTORY = "ggip-asteroid-trajectory";
const L_DUST_FILL = "ggip-asteroid-dust-fill";
const L_DUST_LINE = "ggip-asteroid-dust-line";
const L_TSUNAMI_FILL = "ggip-asteroid-tsunami-fill";
const L_TSUNAMI_LINE = "ggip-asteroid-tsunami-line";
const L_THERMAL_LINE = "ggip-asteroid-thermal-line";
const L_OP_FILL = "ggip-asteroid-op-fill";
const L_OP_LINE = "ggip-asteroid-op-line";
const L_EJECTA_LINE = "ggip-asteroid-ejecta-line";
const L_FIREBALL = "ggip-asteroid-fireball";
const L_CRATER = "ggip-asteroid-crater";
const L_GZ = "ggip-asteroid-gz";
const L_AIRCRAFT = "ggip-asteroid-aircraft";
const L_SHIP = "ggip-asteroid-ship";
const L_LABEL_KEY = "ggip-asteroid-label-key";
const L_LABEL_SMALL = "ggip-asteroid-label-small";
const ALL_LAYERS = [
  L_TRAJECTORY, L_DUST_FILL, L_DUST_LINE, L_TSUNAMI_FILL, L_TSUNAMI_LINE,
  L_THERMAL_LINE, L_OP_FILL, L_OP_LINE, L_EJECTA_LINE, L_FIREBALL, L_CRATER, L_GZ, L_AIRCRAFT, L_SHIP,
];
const LABEL_LAYERS = [L_LABEL_KEY, L_LABEL_SMALL];

// 小行星专属配色（其余复用核爆 EFFECT_COLOR）
const TRAJECTORY_COLOR = "#7dd0ff";
const TSUNAMI_COLOR = "#3d9bff";
const EJECTA_COLOR = "#c9a227";
const DUST_COLOR = "#b07cff";
const AIRCRAFT_COLOR = "#48d0ff";

const isEffect = (kind: string) => ["==", ["get", "effect"], kind] as unknown as maplibregl.FilterSpecification;

// ── 航空器/船舶剪影图标（canvas 生成，随航向旋转，与实时图层的观感对齐）───────
const PLANE_IMG = "ggip-ast-plane";
const SHIP_IMG = "ggip-ast-ship";
const POPUP_OWNER = "asteroid-sim-points";

/** 机头朝上的对称多边形轮廓（mercator 无关，画布 26×26，坐标 ±12 内）。 */
const PLANE_PTS: [number, number][] = [
  [0, -11], [1.8, -8], [2.0, -3.2], [10.5, 3.8], [10.5, 5.8], [2.0, 2.8],
  [2.0, 7.4], [4.8, 10.6], [4.8, 12.2], [0.9, 10.8], [0, 10.2],
  [-0.9, 10.8], [-4.8, 12.2], [-4.8, 10.6], [-2.0, 7.4], [-2.0, 2.8],
  [-10.5, 5.8], [-10.5, 3.8], [-2.0, -3.2], [-1.8, -8],
];

function makeSilhouetteIcon(color: string, pts: [number, number][],
                            extra?: { color: string; pts: [number, number][] }): ImageData | null {
  const size = 26;
  const canvas = document.createElement("canvas");
  canvas.width = size; canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.translate(size / 2, size / 2);
  ctx.scale(size / 26, size / 26);
  const draw = (poly: [number, number][]) => {
    ctx.beginPath();
    poly.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.shadowColor = "rgba(5,8,10,0.95)";
    ctx.shadowBlur = 2;
    ctx.fill();
  };
  if (extra) draw(extra.pts);          // 船舶上层建筑先画（被船体覆盖下缘）
  draw(pts);
  return ctx.getImageData(0, 0, size, size);
}

export default function AsteroidLayer() {
  const map = useMap();
  const language = useLanguageStore((s) => s.language);
  const result = useAsteroidStore((s) => s.result);
  const pickMode = useAsteroidStore((s) => s.pickMode);
  const setGroundZero = useAsteroidStore((s) => s.setGroundZero);

  const remove = useCallback(() => {
    if (!map) return;
    for (const id of [...LABEL_LAYERS, ...ALL_LAYERS]) if (map.getLayer(id)) map.removeLayer(id);
    if (map.getSource(LABEL_SRC)) map.removeSource(LABEL_SRC);
    if (map.getSource(SRC)) map.removeSource(SRC);
  }, [map]);

  const reconcile = useCallback(() => {
    if (!map) return;
    if (!result) { remove(); return; }
    try {
      if (!map.getSource(SRC)) addAll(map);
      if (!map.getSource(LABEL_SRC)) addLabelLayers(map);
    } catch { /* 样式尚未就绪：下次 reconcile 再试 */ }
  }, [map, result, remove]);

  useReconcile(map, reconcile);

  useEffect(() => {
    if (!map) return;
    if (!result) { remove(); return; }
    reconcile();
    const src = map.getSource(SRC) as maplibregl.GeoJSONSource | undefined;
    src?.setData(result);
    const labelSrc = map.getSource(LABEL_SRC) as maplibregl.GeoJSONSource | undefined;
    labelSrc?.setData(buildEffectLabels(result, true, language));
  }, [map, result, reconcile, remove, language]);

  useEffect(() => {
    if (!map || !pickMode) return;
    const onClick = (e: maplibregl.MapMouseEvent) => setGroundZero({ lat: e.lngLat.lat, lon: e.lngLat.lng });
    map.on("click", onClick);
    const canvas = map.getCanvas();
    const prevCursor = canvas.style.cursor;
    canvas.style.cursor = "crosshair";
    return () => { map.off("click", onClick); canvas.style.cursor = prevCursor; };
  }, [map, pickMode, setGroundZero]);

  // 推演快照里的航空器/船舶点可点击——弹出逐架/逐船的撞击影响判定
  useEffect(() => {
    if (!map) return;
    const acClick = (e: maplibregl.MapLayerMouseEvent) => {
      const f = e.features?.[0]; if (!f) return;
      const p = f.properties as Record<string, string | number | null>;
      showSharedPopup(map, (f.geometry as GeoJSON.Point).coordinates as [number, number], `
        <div class="ggip-popup-inner">
          <div class="popup-title">${esc(String(p.callsign || p.icao24 || tr("astFallbackAircraft")))}${tr("astSnapshotSuffix")}</div>
          ${row("ICAO24", p.icao24 ? String(p.icao24).toUpperCase() : null)}
          ${row(tr("astLabelAltitude"), p.altitude_m != null ? `${Math.round(Number(p.altitude_m))} m` : null)}
          ${row(tr("astLabelDistance"), p.distance_km != null ? `${p.distance_km} km` : null)}
          ${row(tr("astLabelImpact"), p.status ? String(p.status) : null)}
        </div>`, POPUP_OWNER, { offset: 8, maxWidth: "260px" });
    };
    const shipClick = (e: maplibregl.MapLayerMouseEvent) => {
      const f = e.features?.[0]; if (!f) return;
      const p = f.properties as Record<string, string | number | null>;
      showSharedPopup(map, (f.geometry as GeoJSON.Point).coordinates as [number, number], `
        <div class="ggip-popup-inner">
          <div class="popup-title">${esc(String(p.name || `MMSI ${p.mmsi ?? ""}`))}${tr("astSnapshotSuffix")}</div>
          ${row("MMSI", p.mmsi != null ? String(p.mmsi) : null)}
          ${row(tr("astLabelType"), p.type_name ? String(p.type_name) : null)}
          ${row(tr("astLabelSpeed"), p.sog != null ? `${Number(p.sog).toFixed(1)} kn` : null)}
          ${row(tr("astLabelDistance"), p.distance_km != null ? `${p.distance_km} km` : null)}
          ${row(tr("astLabelImpact"), p.status ? String(p.status) : null)}
        </div>`, POPUP_OWNER, { offset: 8, maxWidth: "260px" });
    };
    map.on("click", L_AIRCRAFT, acClick);
    map.on("click", L_SHIP, shipClick);
    return () => {
      map.off("click", L_AIRCRAFT, acClick);
      map.off("click", L_SHIP, shipClick);
      closeSharedPopup(POPUP_OWNER);
    };
  }, [map]);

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
  add(L_LABEL_SMALL, 10);
}

/** 建源+建图层。整体幂等：由调用方保证源不存在时才进来。 */
function addAll(map: maplibregl.Map) {
  map.addSource(SRC, { type: "geojson", data: EMPTY });

  // 进入轨迹：来向地面投影虚线（三维地球模式下同样贴地显示来向）
  map.addLayer({
    id: L_TRAJECTORY, type: "line", source: SRC, filter: isEffect("trajectory"),
    layout: { "line-cap": "round" },
    paint: {
      "line-color": TRAJECTORY_COLOR, "line-width": 2, "line-opacity": 0.85,
      "line-dasharray": [2, 1.5],
    },
  });

  // 撞击尘羽：紫色系羽流，浓度越高越实（航空禁飞/限制区）
  map.addLayer({
    id: L_DUST_FILL, type: "fill", source: SRC, filter: isEffect("dust"),
    paint: {
      "fill-color": DUST_COLOR,
      "fill-opacity": ["interpolate", ["linear"], ["get", "concentration_mg_m3"], 0.2, 0.07, 2, 0.14, 4, 0.24],
    },
  });
  map.addLayer({
    id: L_DUST_LINE, type: "line", source: SRC, filter: isEffect("dust"),
    paint: { "line-color": DUST_COLOR, "line-width": 1, "line-opacity": 0.7, "line-dasharray": [3, 2] },
  });

  // 撞击海啸：蓝色系，波幅越高越实
  map.addLayer({
    id: L_TSUNAMI_FILL, type: "fill", source: SRC, filter: isEffect("tsunami"),
    paint: {
      "fill-color": ["interpolate", ["linear"], ["get", "amplitude_m"], 1, "#1b4f8a", 5, "#3d9bff"],
      "fill-opacity": ["interpolate", ["linear"], ["get", "amplitude_m"], 1, 0.10, 5, 0.26],
    },
  });
  map.addLayer({
    id: L_TSUNAMI_LINE, type: "line", source: SRC, filter: isEffect("tsunami"),
    paint: { "line-color": TSUNAMI_COLOR, "line-width": 1, "line-opacity": 0.7, "line-dasharray": [3, 2] },
  });

  // 热辐射：只画描边（三个同心圆填色会把冲击波环糊掉）
  map.addLayer({
    id: L_THERMAL_LINE, type: "line", source: SRC, filter: isEffect("thermal"),
    paint: {
      "line-color": EFFECT_COLOR.thermal, "line-opacity": 0.85,
      "line-width": ["match", ["get", "degree"], 3, 2.2, 2, 1.5, 1],
      "line-dasharray": [3, 2],
    },
  });

  // 冲击波：核心毁伤指标，大面积填色，超压越高越红越实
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

  // 喷出物等厚线：土黄色虚线描边
  map.addLayer({
    id: L_EJECTA_LINE, type: "line", source: SRC, filter: isEffect("ejecta"),
    paint: { "line-color": EJECTA_COLOR, "line-width": 1.4, "line-opacity": 0.85, "line-dasharray": [1, 2] },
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

  // 范围内的实时航空器（ADS-B 快照）：青色飞机剪影，随航向旋转，叠在最上
  if (!map.hasImage(PLANE_IMG)) {
    const img = makeSilhouetteIcon(AIRCRAFT_COLOR, PLANE_PTS);
    if (img) map.addImage(PLANE_IMG, img);
  }
  if (!map.hasImage(SHIP_IMG)) {
    const img = makeSilhouetteIcon("#f08c2e", [[0, -10], [6.8, 4.2], [6.8, 6.6], [-6.8, 6.6], [-6.8, 4.2]],
      { color: "#f5b26b", pts: [[-2.2, -3.4], [2.2, -3.4], [2.2, 0.6], [-2.2, 0.6]] });
    if (img) map.addImage(SHIP_IMG, img);
  }
  map.addLayer({
    id: L_AIRCRAFT, type: "symbol", source: SRC, filter: isEffect("aircraft"),
    layout: {
      "icon-image": PLANE_IMG, "icon-size": 0.72,
      "icon-rotate": ["coalesce", ["get", "heading"], 0],
      "icon-rotation-alignment": "map", "icon-pitch-alignment": "map",
      "icon-allow-overlap": true, "icon-ignore-placement": true,
    },
  });

  // 范围内的实时船舶（AIS 快照）：橙色船形剪影随航向旋转，画在航空器之下
  map.addLayer({
    id: L_SHIP, type: "symbol", source: SRC, filter: isEffect("ship"),
    layout: {
      "icon-image": SHIP_IMG, "icon-size": 0.78,
      "icon-rotate": ["coalesce", ["get", "heading"], 0],
      "icon-rotation-alignment": "map", "icon-pitch-alignment": "map",
      "icon-allow-overlap": true, "icon-ignore-placement": true,
    },
  });
}
