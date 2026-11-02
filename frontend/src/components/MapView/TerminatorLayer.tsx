/**
 * 晨昏线 / 昼夜分界（晨昏区）图层。按真实太阳位置计算,每分钟更新。
 * 高级视效开启时叠加民用/航海/天文暮光带（-6°/-12°/-18°太阳高度角），
 * 夜侧从晨昏线到夜半球中心呈渐变过渡，而不是一条硬边——计算见 utils/terminatorBands.ts。
 */

import { useEffect, useRef, useCallback } from "react";
import maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useMapStore } from "../../store/mapStore";
import { usePolling } from "../../hooks/usePolling";
import { useReconcile } from "../../hooks/useReconcile";
import { computeTerminator, computeTwilightBands } from "../../utils/terminatorBands";
import { styleReady } from "../../utils/styleReady";

const SRC = "ggip-terminator";
const FILL = "ggip-terminator-fill";
const LINE = "ggip-terminator-line";

// 夜影基础不透明度：基础模式单一 hard 边，高级模式四条暮光带（elev=0/-6/-12/-18）。
const NIGHT_OPACITY_BASE = ["case",
  ["==", ["get", "mode"], "basic"], 0.32,
  ["match", ["get", "elev"], 0, 0.10, -6, 0.09, -12, 0.09, -18, 0.10, 0.1],
] as unknown as maplibregl.ExpressionSpecification;

// 缩放淡化区间：z<=FADE_Z_LOW 保持基础强度，z>=FADE_Z_HIGH 乘到 fadeStrength，
// 之间按 zoom 线性插值。城市/街道级（约 z10+）已充分淡化，避免夜影盖住地景。
const FADE_Z_LOW = 3;
const FADE_Z_HIGH = 9;

// 夜影 fill-opacity：开启「随缩放淡化」时，基础不透明度再乘一个随 zoom 衰减的因子。
function nightOpacityExpr(fadeEnabled: boolean, strength: number): maplibregl.ExpressionSpecification {
  if (!fadeEnabled) return NIGHT_OPACITY_BASE;
  const k = Math.max(0, Math.min(1, strength));
  return ["*", NIGHT_OPACITY_BASE,
    ["interpolate", ["linear"], ["zoom"], FADE_Z_LOW, 1, FADE_Z_HIGH, k],
  ] as maplibregl.ExpressionSpecification;
}

function terminatorFC(now: number, advanced: boolean): GeoJSON.FeatureCollection {
  const { line } = computeTerminator(now);
  const features: GeoJSON.Feature[] = [];
  if (advanced) {
    for (const b of computeTwilightBands(now)) {
      features.push({
        type: "Feature", properties: { k: "night", elev: b.elevDeg },
        geometry: { type: "Polygon", coordinates: [b.night] },
      });
    }
  } else {
    const { night } = computeTerminator(now);
    features.push({ type: "Feature", properties: { k: "night", mode: "basic" }, geometry: { type: "Polygon", coordinates: [night] } });
  }
  features.push({ type: "Feature", properties: { k: "line" }, geometry: { type: "LineString", coordinates: line } });
  return { type: "FeatureCollection", features };
}

export default function TerminatorLayer() {
  const map = useMap();
  const on = useMapStore((s) => s.activeLayerIds.has("env-terminator"));
  const advancedFx = useMapStore((s) => s.globeAdvancedFx);
  const terminatorNightFade = useMapStore((s) => s.terminatorNightFade);
  const terminatorFadeStrength = useMapStore((s) => s.terminatorFadeStrength);
  const onRef = useRef(on); onRef.current = on;
  const advancedRef = useRef(advancedFx); advancedRef.current = advancedFx;
  const fadeRef = useRef(terminatorNightFade); fadeRef.current = terminatorNightFade;
  const strengthRef = useRef(terminatorFadeStrength); strengthRef.current = terminatorFadeStrength;

  // 结构性、幂等：只负责按需创建/移除图层（首次创建时用当前太阳位置起建），
  // 不在图层已存在时重复写入数据——可安全交给中央调度器。
  // fill-opacity/fill-color 用 mode/elev 属性驱动而非切换 paint：基础模式单一
  // "night" 要素（mode=basic）走硬边配色，高级模式四条暮光带（elev=0/-6/-12/-18）
  // 按高度角分级叠加，两种模式共用同一份静态图层定义，切换开关只需换数据。
  const ensureLayer = useCallback(() => {
    if (!map || !styleReady(map)) return;
    if (!onRef.current) {
      if (map.getLayer(LINE)) map.removeLayer(LINE);
      if (map.getLayer(FILL)) map.removeLayer(FILL);
      if (map.getSource(SRC)) map.removeSource(SRC);
      return;
    }
    if (map.getSource(SRC)) return;   // 已建；数据更新交给下方 recompute
    map.addSource(SRC, { type: "geojson", data: terminatorFC(Date.now(), advancedRef.current) });
    map.addLayer({
      id: FILL, type: "fill", source: SRC, filter: ["==", ["get", "k"], "night"],
      paint: {
        "fill-color": ["case",
          ["==", ["get", "mode"], "basic"], "#000022",
          ["match", ["get", "elev"], 0, "#0a1030", -6, "#071026", -12, "#04081a", -18, "#00040f", "#000022"],
        ],
        "fill-opacity": nightOpacityExpr(fadeRef.current, strengthRef.current),
      },
    });
    map.addLayer({
      id: LINE, type: "line", source: SRC, filter: ["==", ["get", "k"], "line"],
      paint: { "line-color": "#ffd060", "line-width": 1, "line-opacity": 0.5, "line-dasharray": [3, 2] },
    });
  }, [map]);

  useReconcile(map, ensureLayer);
  useEffect(() => { ensureLayer(); }, [on, ensureLayer]);

  // 数据更新（setData 驱动）：与 map 生命周期事件无关，只由定时轮询触发，
  // 不挂到中央调度器——否则每次 styledata/idle 都会重算太阳位置并 setData，
  // 形成刷新死循环（这正是此前必须写"故意不加 idle"警告注释的原因）。
  const recompute = useCallback(() => {
    if (!map || !onRef.current) return;
    const src = map.getSource(SRC) as maplibregl.GeoJSONSource | undefined;
    if (!src) return;   // 尚未建好；ensureLayer 首次创建时已带最新数据
    src.setData(terminatorFC(Date.now(), advancedRef.current));
  }, [map]);

  // 每分钟更新太阳位置；页面不可见时暂停（回到前台若已过期会立即补算）
  usePolling(recompute, 60_000, { enabled: !!map, immediate: false });
  // 高级视效开关切换时立即用新的要素结构重建数据（否则要等下一分钟轮询）
  useEffect(() => { recompute(); }, [advancedFx, recompute]);

  // 夜影「随缩放淡化」开关/强度变化：不需重建图层，直接更新 fill-opacity paint。
  useEffect(() => {
    if (!map || !onRef.current) return;
    if (!map.getLayer(FILL)) return;
    map.setPaintProperty(FILL, "fill-opacity", nightOpacityExpr(terminatorNightFade, terminatorFadeStrength));
  }, [map, terminatorNightFade, terminatorFadeStrength]);

  useEffect(() => {
    if (!map) return;
    return () => {
      if (map.getLayer(LINE)) map.removeLayer(LINE);
      if (map.getLayer(FILL)) map.removeLayer(FILL);
      if (map.getSource(SRC)) map.removeSource(SRC);
    };
  }, [map]);

  return null;
}
