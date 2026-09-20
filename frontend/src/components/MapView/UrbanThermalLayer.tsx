/**
 * 城市热环境地图层：温度格网 / 风矢量 / 上升气流 / 选中格 / 剖面线 / 分析范围圆。
 * 原生 MapLibre GeoJSON 图层（缩放、旋转、三维地球下天然投影正确）；始终挂载，
 * 由 urbanThermalStore 的 result 驱动。不使用 isStyleLoaded 当门：
 * 结构性增删走 useReconcile，且在 try/catch 内进行。
 */

import { useCallback, useEffect, useMemo, useRef } from "react";
import type maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useReconcile } from "../../hooks/useReconcile";
import { useUrbanThermalStore } from "../../store/urbanThermalStore";
import { markThermalClickConsumed } from "../../utils/urbanThermal/clickGuard";
import { cellIndexAt } from "../../utils/urbanThermal/gridGeometry";
import {
  circlePolygon, computeColorRange, emptyFC, gridToFeatureCollection, selectedCellFeatures,
  transectFeatures, updraftFeatures, updraftRange, windArrowFeatures,
} from "../../utils/urbanThermal/mapGeometry";

const S_GRID = "ggip-uth-grid";
const S_UP = "ggip-uth-updraft";
const S_WIND = "ggip-uth-wind";
const S_SEL = "ggip-uth-selected";
const S_TRANSECT = "ggip-uth-transect";
const S_RANGE = "ggip-uth-range";

const L_GRID = "ggip-uth-grid-fill";
const L_UP = "ggip-uth-updraft-fill";
const L_WIND = "ggip-uth-wind-line";
const L_SEL = "ggip-uth-selected-line";
const L_TLINE = "ggip-uth-transect-line";
const L_TPT = "ggip-uth-transect-pt";
const L_RANGE = "ggip-uth-range-line";

const SOURCES = [S_GRID, S_UP, S_WIND, S_SEL, S_TRANSECT, S_RANGE];
const LAYERS = [L_RANGE, L_TPT, L_TLINE, L_SEL, L_WIND, L_UP, L_GRID];

type FC = GeoJSON.FeatureCollection;
type Frames = Record<string, FC>;

const setData = (map: maplibregl.Map, id: string, fc: FC) => {
  const src = map.getSource(id) as maplibregl.GeoJSONSource | undefined;
  if (src) src.setData(fc);
};

export default function UrbanThermalLayer() {
  const map = useMap();
  const inputs = useUrbanThermalStore((s) => s.inputs);
  const result = useUrbanThermalStore((s) => s.result);
  const hour = useUrbanThermalStore((s) => s.hour);
  const colorMode = useUrbanThermalStore((s) => s.colorMode);
  const showWind = useUrbanThermalStore((s) => s.showWind);
  const showUpdraft = useUrbanThermalStore((s) => s.showUpdraft);
  const selectedCell = useUrbanThermalStore((s) => s.selectedCell);
  const transect = useUrbanThermalStore((s) => s.transect);
  const center = useUrbanThermalStore((s) => s.center);
  const radiusKm = useUrbanThermalStore((s) => s.radiusKm);
  const pickingCenter = useUrbanThermalStore((s) => s.pickingCenter);
  const drawingTransect = useUrbanThermalStore((s) => s.drawingTransect);

  /** 剖面线绘制中的第一个端点（[lng, lat]），仅本组件持有。 */
  const firstPointRef = useRef<[number, number] | null>(null);

  // 量程只随 result / 模式变化（跨 24 小时统一，动画可比），换小时不重算
  const range = useMemo(() => (result ? computeColorRange(result, colorMode) : null), [result, colorMode]);
  const upRange = useMemo(() => (result ? updraftRange(result) : 1), [result]);

  // 结果与输入形状一致才使用（inputs 变化的瞬间两者可能不同步）
  const valid = !!(inputs && result && result.nCells === inputs.grid.cols * inputs.grid.rows
    && result.cols === inputs.grid.cols && result.rows === inputs.grid.rows);

  const frames: Frames = useMemo(() => {
    const f: Frames = {
      [S_GRID]: emptyFC(), [S_UP]: emptyFC(), [S_WIND]: emptyFC(),
      [S_SEL]: emptyFC(), [S_TRANSECT]: emptyFC(), [S_RANGE]: emptyFC(),
    };
    if (center && (result || inputs)) {
      const c: [number, number] = inputs ? inputs.grid.center : [center.lon, center.lat];
      f[S_RANGE] = { type: "FeatureCollection", features: [circlePolygon(c, radiusKm)] };
    }
    if (valid && inputs && result && range) {
      const h = ((Math.round(hour) % 24) + 24) % 24;
      const values = colorMode === "relative" ? result.anom[h] : result.temp[h];
      f[S_GRID] = gridToFeatureCollection(inputs.grid, values, colorMode, range);
      if (showWind) f[S_WIND] = windArrowFeatures(inputs.grid, result.windU[h], result.windV[h]);
      if (showUpdraft) f[S_UP] = updraftFeatures(inputs.grid, result.updraft[h], upRange);
      f[S_SEL] = selectedCellFeatures(inputs.grid, selectedCell);
    }
    const pts: [number, number][] = transect ? [transect[0], transect[1]] : [];
    f[S_TRANSECT] = transectFeatures(pts);
    return f;
  }, [valid, inputs, result, range, upRange, hour, colorMode, showWind, showUpdraft, selectedCell, transect, center, radiusKm]);

  const framesRef = useRef<Frames>(frames);
  framesRef.current = frames;

  const remove = useCallback(() => {
    if (!map) return;
    try {
      for (const id of LAYERS) if (map.getLayer(id)) map.removeLayer(id);
      for (const id of SOURCES) if (map.getSource(id)) map.removeSource(id);
    } catch { /* 样式切换中，下一轮 reconcile 会处理 */ }
  }, [map]);

  // 幂等：按需补建源与图层（样式重载后自动重建）
  const reconcile = useCallback(() => {
    if (!map) return;
    try {
      for (const id of SOURCES) {
        if (!map.getSource(id)) map.addSource(id, { type: "geojson", data: framesRef.current[id] });
      }
      if (!map.getLayer(L_GRID)) {
        map.addLayer({
          id: L_GRID, type: "fill", source: S_GRID,
          paint: { "fill-color": ["get", "color"], "fill-opacity": 0.62, "fill-antialias": false },
        });
      }
      if (!map.getLayer(L_UP)) {
        map.addLayer({
          id: L_UP, type: "fill", source: S_UP,
          paint: { "fill-color": ["get", "color"], "fill-opacity": 0.55 },
        });
      }
      if (!map.getLayer(L_WIND)) {
        map.addLayer({
          id: L_WIND, type: "line", source: S_WIND,
          layout: { "line-cap": "round", "line-join": "round" },
          paint: {
            "line-width": 1.6,
            "line-color": ["interpolate", ["linear"], ["get", "speed"], 0, "#e0f3f8", 2, "#fee090", 4, "#f46d43"],
          },
        });
      }
      if (!map.getLayer(L_SEL)) {
        map.addLayer({ id: L_SEL, type: "line", source: S_SEL, paint: { "line-color": "#ffffff", "line-width": 2.4 } });
      }
      if (!map.getLayer(L_TLINE)) {
        map.addLayer({
          id: L_TLINE, type: "line", source: S_TRANSECT, filter: ["==", ["get", "kind"], "line"],
          paint: { "line-color": "#ffd166", "line-width": 2.2, "line-dasharray": [2, 1.5] },
        });
      }
      if (!map.getLayer(L_TPT)) {
        map.addLayer({
          id: L_TPT, type: "circle", source: S_TRANSECT, filter: ["==", ["get", "kind"], "end"],
          paint: { "circle-radius": 5, "circle-color": "#ffd166", "circle-stroke-color": "#1a1a1a", "circle-stroke-width": 1.5 },
        });
      }
      if (!map.getLayer(L_RANGE)) {
        map.addLayer({
          id: L_RANGE, type: "line", source: S_RANGE,
          paint: { "line-color": "#ffffff", "line-opacity": 0.75, "line-width": 1.2, "line-dasharray": [4, 3] },
        });
      }
    } catch { /* 样式暂不可写：等下一次 styledata/idle */ }
  }, [map]);

  useReconcile(map, reconcile);

  // 数据推送
  useEffect(() => {
    if (!map) return;
    reconcile();
    try { for (const id of SOURCES) setData(map, id, frames[id]); } catch { /* 忽略 */ }
  }, [map, frames, reconcile]);

  // 新一次 load 成功（新的 inputs 对象）→ 飞到分析范围；同一 inputs 只飞一次
  const fittedRef = useRef<unknown>(null);
  useEffect(() => {
    if (!map || !inputs || fittedRef.current === inputs) return;
    fittedRef.current = inputs;
    try { map.fitBounds(inputs.grid.bbox, { padding: 60, duration: 800, maxZoom: 13 }); } catch { /* 忽略 */ }
  }, [map, inputs]);

  // 卸载清理
  useEffect(() => () => remove(), [remove]);

  // 退出绘制模式时丢弃半成品端点
  useEffect(() => {
    if (!drawingTransect) firstPointRef.current = null;
  }, [drawingTransect]);

  // 点击：选点 / 画线 / 选格
  useEffect(() => {
    if (!map) return;
    const onClick = (e: maplibregl.MapMouseEvent) => {
      const st = useUrbanThermalStore.getState();
      const { lng, lat } = e.lngLat;
      if (st.pickingCenter || st.drawingTransect) markThermalClickConsumed();
      if (st.pickingCenter) {
        st.setCenter({ lat, lon: lng });
        st.setPickingCenter(false);
        return;
      }
      if (st.drawingTransect) {
        if (!firstPointRef.current) {
          firstPointRef.current = [lng, lat];
          setData(map, S_TRANSECT, transectFeatures([[lng, lat]]));
        } else {
          const a = firstPointRef.current;
          firstPointRef.current = null;
          st.setTransect([a, [lng, lat]]);
          st.setDrawingTransect(false);
        }
        return;
      }
      if (!st.inputs || !st.result) return;
      const idx = cellIndexAt(st.inputs.grid, lng, lat);
      if (idx == null) return; // 格网之外的点击留给其他图层
      st.setSelectedCell(idx);
      st.setDashboardOpen(true);
    };
    map.on("click", onClick);
    return () => { map.off("click", onClick); };
  }, [map]);

  // 光标：选点/画线模式下 crosshair。MapInteractions 的 mousemove 会把光标改回
  // pointer/默认，这里在其后注册并每次移动时覆盖；退出模式时恢复。
  useEffect(() => {
    if (!map) return;
    const active = pickingCenter || drawingTransect;
    if (!active) return;
    const canvas = map.getCanvas();
    const apply = () => { canvas.style.cursor = "crosshair"; };
    apply();
    map.on("mousemove", apply);
    return () => {
      map.off("mousemove", apply);
      canvas.style.cursor = "";
    };
  }, [map, pickingCenter, drawingTransect]);

  return null;
}
