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
import { finishPolygonDraft, cancelAreaDraw } from "../../utils/urbanThermal/areaDraw";
import { markThermalClickConsumed } from "../../utils/urbanThermal/clickGuard";
import { cellIndexAt } from "../../utils/urbanThermal/gridGeometry";
import {
  areaOutlineFeatures, circlePolygon, computeColorRange, draftFeatures, emptyFC, rectRing, gridToFeatureCollection, selectedCellFeatures,
  transectFeatures, updraftFeatures, updraftRange, windArrowFeatures,
} from "../../utils/urbanThermal/mapGeometry";
import { useCatalog } from "../../i18n/catalog";
import { P6A_MAP_LAYERS } from "../../i18n/catalogs/p6aMapLayers";

const S_GRID = "ggip-uth-grid";
const S_UP = "ggip-uth-updraft";
const S_WIND = "ggip-uth-wind";
const S_SEL = "ggip-uth-selected";
const S_TRANSECT = "ggip-uth-transect";
const S_RANGE = "ggip-uth-range";
const S_AREA = "ggip-uth-area";
const S_DRAFT = "ggip-uth-draft";

const L_GRID = "ggip-uth-grid-fill";
const L_UP = "ggip-uth-updraft-fill";
const L_WIND = "ggip-uth-wind-line";
const L_SEL = "ggip-uth-selected-line";
const L_TLINE = "ggip-uth-transect-line";
const L_TPT = "ggip-uth-transect-pt";
const L_RANGE = "ggip-uth-range-line";
const L_AREA_LINE = "ggip-uth-area-line";
const L_DRAFT_FILL = "ggip-uth-draft-fill";
const L_DRAFT_LINE = "ggip-uth-draft-line";
const L_DRAFT_PT = "ggip-uth-draft-pt";

const SOURCES = [S_GRID, S_UP, S_WIND, S_SEL, S_TRANSECT, S_RANGE, S_AREA, S_DRAFT];
const LAYERS = [L_DRAFT_PT, L_DRAFT_LINE, L_DRAFT_FILL, L_AREA_LINE, L_RANGE, L_TPT, L_TLINE, L_SEL, L_WIND, L_UP, L_GRID];

type FC = GeoJSON.FeatureCollection;
type Frames = Record<string, FC>;

const setData = (map: maplibregl.Map, id: string, fc: FC) => {
  const src = map.getSource(id) as maplibregl.GeoJSONSource | undefined;
  if (src) src.setData(fc);
};

export default function UrbanThermalLayer() {
  const tx = useCatalog(P6A_MAP_LAYERS, "p6aMapLayers");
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
  const areaMode = useUrbanThermalStore((s) => s.areaMode);
  const drawnArea = useUrbanThermalStore((s) => s.drawnArea);
  const drawingArea = useUrbanThermalStore((s) => s.drawingArea);
  const draftRing = useUrbanThermalStore((s) => s.draftRing);

  /** 剖面线绘制中的第一个端点（[lng, lat]），仅本组件持有。 */
  const firstPointRef = useRef<[number, number] | null>(null);
  /** 光标位置（橡皮筋线用），不进 React 状态，避免每次移动重渲染 */
  const cursorRef = useRef<[number, number] | null>(null);
  const lastClickRef = useRef<{ x: number; y: number; t: number } | null>(null);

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
      [S_AREA]: emptyFC(), [S_DRAFT]: emptyFC(),
    };
    // 只显示当前 areaMode 对应的范围轮廓
    if (areaMode !== "circle" && drawnArea && drawnArea.kind === areaMode) f[S_AREA] = areaOutlineFeatures(drawnArea.ring);
    if (areaMode === "circle" && center && (result || inputs)) {
      const c: [number, number] = inputs ? inputs.grid.center : [center.lon, center.lat];
      f[S_RANGE] = { type: "FeatureCollection", features: [circlePolygon(c, radiusKm)] };
    }
    if (valid && inputs && result && range) {
      const h = ((Math.round(hour) % 24) + 24) % 24;
      const values = colorMode === "relative" ? result.anom[h] : result.temp[h];
      f[S_GRID] = gridToFeatureCollection(inputs.grid, values, colorMode, range, inputs.mask);
      if (showWind) f[S_WIND] = windArrowFeatures(inputs.grid, result.windU[h], result.windV[h], undefined, inputs.mask);
      if (showUpdraft) f[S_UP] = updraftFeatures(inputs.grid, result.updraft[h], upRange, inputs.mask);
      f[S_SEL] = selectedCellFeatures(inputs.grid, selectedCell);
    }
    const pts: [number, number][] = transect ? [transect[0], transect[1]] : [];
    f[S_TRANSECT] = transectFeatures(pts);
    f[S_DRAFT] = draftFeatures(drawingArea, draftRing, cursorRef.current);
    return f;
  }, [areaMode, drawnArea, drawingArea, draftRing, valid, inputs, result, range, upRange, hour, colorMode, showWind, showUpdraft, selectedCell, transect, center, radiusKm]);

  const framesRef = useRef<Frames>(frames);
  framesRef.current = frames;

  // 工具未启用（没有中心/结果/范围、也不在选点或画线）时不挂任何源与图层：本组件常驻，
  // 8 个空 geojson 源也要每帧参与瓦片覆盖计算与三维地形纹理准备（2026-09-24 实测，
  // 倾斜视角下空源同样各占 26 块瓦片），纯属白付的开销。
  const engaged = !!(inputs || result || center || drawnArea || drawingArea || pickingCenter || drawingTransect || transect);
  const engagedRef = useRef(engaged);
  engagedRef.current = engaged;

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
    if (!engagedRef.current) { remove(); return; }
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
      if (!map.getLayer(L_AREA_LINE)) {
        map.addLayer({
          id: L_AREA_LINE, type: "line", source: S_AREA,
          paint: { "line-color": "#ffffff", "line-width": 2, "line-opacity": 0.9 },
        });
      }
      if (!map.getLayer(L_DRAFT_FILL)) {
        map.addLayer({
          id: L_DRAFT_FILL, type: "fill", source: S_DRAFT, filter: ["==", ["get", "kind"], "fill"],
          paint: { "fill-color": "#ffd166", "fill-opacity": 0.18 },
        });
      }
      if (!map.getLayer(L_DRAFT_LINE)) {
        map.addLayer({
          id: L_DRAFT_LINE, type: "line", source: S_DRAFT, filter: ["==", ["get", "kind"], "line"],
          paint: { "line-color": "#ffd166", "line-width": 2, "line-dasharray": [2, 1.5] },
        });
      }
      if (!map.getLayer(L_DRAFT_PT)) {
        map.addLayer({
          id: L_DRAFT_PT, type: "circle", source: S_DRAFT, filter: ["==", ["get", "kind"], "vertex"],
          paint: { "circle-radius": 4.5, "circle-color": "#ffd166", "circle-stroke-color": "#1a1a1a", "circle-stroke-width": 1.5 },
        });
      }
      if (!map.getLayer(L_RANGE)) {
        map.addLayer({
          id: L_RANGE, type: "line", source: S_RANGE,
          paint: { "line-color": "#ffffff", "line-opacity": 0.75, "line-width": 1.2, "line-dasharray": [4, 3] },
        });
      }
    } catch { /* 样式暂不可写：等下一次 styledata/idle */ }
  }, [map, remove]);

  useReconcile(map, reconcile);

  // 数据推送（engaged 变化也要跑：启用时建结构、停用时拆掉）
  useEffect(() => {
    if (!map) return;
    reconcile();
    try { for (const id of SOURCES) setData(map, id, frames[id]); } catch { /* 忽略 */ }
  }, [map, frames, engaged, reconcile]);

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
      if (st.pickingCenter || st.drawingTransect || st.drawingArea) markThermalClickConsumed();
      if (st.drawingArea === "rect") {
        const p: [number, number] = [lng, lat];
        if (st.draftRing.length === 0) { st.setDraftRing([p]); return; }
        const ring = rectRing(st.draftRing[0], p);
        st.setDrawnArea({ kind: "rect", bbox: [ring[0][0], ring[0][1], ring[2][0], ring[2][1]], ring });
        st.setDrawingArea(null);
        return;
      }
      if (st.drawingArea === "polygon") {
        // 双击的两次 click 会各触发一次：同位置 400 ms 内的重复点击忽略，避免双击多加重复顶点
        const now = Date.now();
        const px = e.point?.x ?? 0, py = e.point?.y ?? 0;
        const last = lastClickRef.current;
        lastClickRef.current = { x: px, y: py, t: now };
        if (last && now - last.t < 400 && Math.hypot(last.x - px, last.y - py) < 5) return;
        st.setDraftRing([...st.draftRing, [lng, lat]]);
        return;
      }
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
      const mk = st.inputs.mask;
      if (mk && mk.length === st.inputs.grid.cols * st.inputs.grid.rows && !mk[idx]) return; // 掩膜外的格不可选
      st.setSelectedCell(idx);
      st.setDashboardOpen(true);
    };
    map.on("click", onClick);
    return () => { map.off("click", onClick); };
  }, [map]);

  // 多边形绘制：禁用双击缩放；双击闭合；Esc 取消
  useEffect(() => {
    if (!map || drawingArea !== "polygon") return;
    map.doubleClickZoom?.disable();
    const onDbl = (e: maplibregl.MapMouseEvent) => {
      markThermalClickConsumed();
      (e as any).preventDefault?.();
      finishPolygonDraft();
    };
    map.on("dblclick", onDbl);
    return () => { map.off("dblclick", onDbl); map.doubleClickZoom?.enable(); };
  }, [map, drawingArea]);

  useEffect(() => {
    if (!map || !drawingArea) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") cancelAreaDraw(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [map, drawingArea]);

  // 橡皮筋线：光标移动只推送草稿源，不触发重渲染
  useEffect(() => {
    if (!map || !drawingArea) { cursorRef.current = null; return; }
    const onMove = (e: maplibregl.MapMouseEvent) => {
      cursorRef.current = [e.lngLat.lng, e.lngLat.lat];
      const st = useUrbanThermalStore.getState();
      try { setData(map, S_DRAFT, draftFeatures(st.drawingArea, st.draftRing, cursorRef.current)); } catch { /* 忽略 */ }
    };
    map.on("mousemove", onMove);
    return () => { map.off("mousemove", onMove); cursorRef.current = null; };
  }, [map, drawingArea]);

  // 光标：选点/画线模式下 crosshair。MapInteractions 的 mousemove 会把光标改回
  // pointer/默认，这里在其后注册并每次移动时覆盖；退出模式时恢复。
  useEffect(() => {
    if (!map) return;
    const active = pickingCenter || drawingTransect || !!drawingArea;
    if (!active) return;
    const canvas = map.getCanvas();
    const apply = () => { canvas.style.cursor = "crosshair"; };
    apply();
    map.on("mousemove", apply);
    return () => {
      map.off("mousemove", apply);
      canvas.style.cursor = "";
    };
  }, [map, pickingCenter, drawingTransect, drawingArea]);

  // 常驻状态条：有分析结果（或正在加载）时显示在地图上，不依赖当前侧栏标签——
  // 否则切到别的标签后，格网还在图上却找不到关闭的地方。
  const status = useUrbanThermalStore((s) => s.status);
  const dashboardOpen = useUrbanThermalStore((s) => s.dashboardOpen);
  if (!result && status !== "loading") return null;
  const chipBtn: React.CSSProperties = {
    padding: "3px 9px", fontSize: 11, cursor: "pointer", color: "var(--text-1)",
    background: "transparent", border: "1px solid var(--border-2)",
  };
  return (
    <div
      role="region"
      aria-label={tx("urbanThermalStatusAria")}
      style={{
        position: "absolute", top: 44, left: "50%", transform: "translateX(-50%)", zIndex: 31,
        display: "flex", alignItems: "center", gap: 8, padding: "5px 10px",
        background: "var(--bg-1)", border: "1px solid var(--border)", fontSize: 11, color: "var(--text-2)",
      }}
    >
      <span style={{ color: "var(--text-1)", fontWeight: 700 }}>{tx("urbanThermalTitle")}</span>
      <span style={{ fontFamily: "var(--font-mono)" }}>{status === "loading" ? tx("urbanThermalLoading") : `${String(hour).padStart(2, "0")}:00`}</span>
      {result && (
        <button style={chipBtn} onClick={() => useUrbanThermalStore.getState().setDashboardOpen(!dashboardOpen)}>
          {dashboardOpen ? tx("urbanThermalCollapseBoard") : tx("urbanThermalOpenBoard")}
        </button>
      )}
      <button
        style={{ ...chipBtn, borderColor: "var(--accent)", color: "var(--accent-hi)" }}
        title={tx("urbanThermalClearHint")}
        onClick={() => useUrbanThermalStore.getState().clear()}
      >
        {tx("urbanThermalExit")}
      </button>
    </div>
  );
}
