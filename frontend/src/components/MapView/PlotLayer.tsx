/**
 * 战术标绘图层：渲染 plotStore 全部要素 + 处理绘制/选择/拖动交互。
 * 渲染沿用 UserPinsLayer 的模式（useReconcile 幂等建层，数据只在 effect 里写入）。
 *  - 军标：milsymbol 位图，按 SIDC 在 styleimagemissing 里懒生成
 *  - 线：实线/虚线各一层（line-dasharray 不能数据驱动），末端箭头用 SDF 三角形 symbol
 *  - 面：fill + 描边；文字：symbol text
 *  - 选中：高亮光晕层
 */

import { useCallback, useEffect, useRef } from "react";
import maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useMapStore } from "../../store/mapStore";
import { useMosaicStore } from "../../store/mosaicStore";
import { useRegionExportStore } from "../../store/regionExportStore";
import { PLOT_LAYER_ID, usePlotStore, toFeatureCollection, type LngLat, type PlotItem } from "../../store/plotStore";
import { usePlotUiStore } from "../../store/plotUiStore";
import { useReconcile } from "../../hooks/useReconcile";
import { styleReady } from "../../utils/styleReady";
import { symbolImageData } from "../../utils/plotSymbols";
import { bearingDeg, insertVertex, midpoints, moveVertex, removeVertex } from "../../utils/plotGeo";
import { textOf, fill } from "../../i18n/catalog";
import { currentLanguage } from "../../i18n/store";
import { P6A_MAP_SMALL } from "../../i18n/catalogs/p6aMapSmall";

const SRC = "user-plot-src", DRAFT = "user-plot-draft", EDIT = "user-plot-edit";
const EDIT_VTX = "user-plot-edit-vtx", EDIT_MID = "user-plot-edit-mid";
export const PLOT_PICK_LAYERS = ["user-plot-symbol", "user-plot-text", "user-plot-line", "user-plot-line-dash", "user-plot-fill"];
const ALL = [
  EDIT_VTX, EDIT_MID,
  "user-plot-draft-line", "user-plot-draft-pt", "user-plot-sel-line", "user-plot-sel-pt", "user-plot-fill",
  "user-plot-outline", "user-plot-line", "user-plot-line-dash", "user-plot-arrow", "user-plot-text", "user-plot-symbol",
];

type Expr = maplibregl.ExpressionSpecification;

const tx = (id: string, v?: Record<string, string | number>) => {
  const s = textOf(currentLanguage(), P6A_MAP_SMALL[id], "p6aMapSmall", id);
  return v ? fill(s, v) : s;
};

function arrowImage(): ImageData {
  const c = document.createElement("canvas"); c.width = 32; c.height = 32;
  const g = c.getContext("2d")!;
  g.fillStyle = "#fff"; g.beginPath(); g.moveTo(16, 3); g.lineTo(29, 29); g.lineTo(16, 22); g.lineTo(3, 29); g.closePath(); g.fill();
  return g.getImageData(0, 0, 32, 32);
}

function buildData(items: PlotItem[]): GeoJSON.FeatureCollection {
  const fc = toFeatureCollection(items);
  for (const it of items) {
    if (it.hidden || it.kind !== "line" || !it.arrow) continue;
    const n = it.coords.length;
    fc.features.push({
      type: "Feature",
      geometry: { type: "Point", coordinates: it.coords[n - 1] },
      properties: { kind: "arrow", id: it.id, color: it.color, bearing: bearingDeg(it.coords[n - 2], it.coords[n - 1]) },
    });
  }
  return fc;
}

function draftData(pts: LngLat[], cursor: LngLat | null, polygon: boolean): GeoJSON.FeatureCollection {
  const path = cursor ? [...pts, cursor] : pts;
  const feats: GeoJSON.Feature[] = pts.map((p) => ({ type: "Feature", geometry: { type: "Point", coordinates: p }, properties: {} }));
  if (path.length >= 2) {
    const ring = polygon && path.length >= 3 ? [...path, path[0]] : path;
    feats.push({ type: "Feature", geometry: { type: "LineString", coordinates: ring }, properties: {} });
  }
  return { type: "FeatureCollection", features: feats };
}

export default function PlotLayer() {
  const map = useMap();
  const items = usePlotStore((s) => s.items);
  const selectedId = usePlotStore((s) => s.selectedId);
  const active = useMapStore((s) => s.activeLayerIds.has(PLOT_LAYER_ID));
  const tool = usePlotUiStore((s) => s.tool);
  const itemsRef = useRef(items); itemsRef.current = items;
  const selRef = useRef(selectedId); selRef.current = selectedId;
  const cursorRef = useRef<LngLat | null>(null);

  const ensure = useCallback(() => {
    if (!map || !styleReady(map)) return;
    const on = useMapStore.getState().activeLayerIds.has(PLOT_LAYER_ID);
    const has = !!map.getSource(SRC);
    if (!on) {
      if (has) {
        for (const id of ALL) if (map.getLayer(id)) map.removeLayer(id);
        for (const s of [SRC, DRAFT, EDIT]) if (map.getSource(s)) map.removeSource(s);
      }
      return;
    }
    if (has) return;
    if (!map.hasImage("plot-arrow")) map.addImage("plot-arrow", arrowImage(), { sdf: true });
    map.addSource(SRC, { type: "geojson", data: buildData(itemsRef.current) });
    map.addSource(DRAFT, { type: "geojson", data: draftData([], null, false) });
    map.addSource(EDIT, { type: "geojson", data: { type: "FeatureCollection", features: [] } });
    const isKind = (k: string) => ["==", ["get", "kind"], k] as Expr;
    const w = ["coalesce", ["get", "width"], 3] as Expr;
    const hasLabel = ["!=", ["get", "label"], ""] as Expr;
    map.addLayer({ id: "user-plot-fill", type: "fill", source: SRC, filter: isKind("polygon"),
      paint: { "fill-color": ["get", "color"], "fill-opacity": ["coalesce", ["get", "fillOpacity"], 0.25] } });
    map.addLayer({ id: "user-plot-outline", type: "line", source: SRC, filter: isKind("polygon"),
      paint: { "line-color": ["get", "color"], "line-width": 2 } });
    map.addLayer({ id: "user-plot-line", type: "line", source: SRC,
      filter: ["all", isKind("line"), ["!=", ["get", "dashed"], true]],
      layout: { "line-cap": "round", "line-join": "round" },
      paint: { "line-color": ["get", "color"], "line-width": w } });
    map.addLayer({ id: "user-plot-line-dash", type: "line", source: SRC,
      filter: ["all", isKind("line"), ["==", ["get", "dashed"], true]],
      layout: { "line-join": "round" },
      paint: { "line-color": ["get", "color"], "line-width": w, "line-dasharray": [2.5, 1.8] } });
    map.addLayer({ id: "user-plot-arrow", type: "symbol", source: SRC, filter: isKind("arrow"),
      layout: { "icon-image": "plot-arrow", "icon-size": 0.62, "icon-rotate": ["get", "bearing"],
        "icon-rotation-alignment": "map", "icon-allow-overlap": true, "icon-ignore-placement": true },
      paint: { "icon-color": ["get", "color"] } });
    map.addLayer({ id: "user-plot-symbol", type: "symbol", source: SRC, filter: isKind("symbol"),
      layout: {
        "icon-image": ["concat", "plot-sym-", ["get", "sidc"]], "icon-size": 0.75,
        "icon-allow-overlap": true, "icon-ignore-placement": true,
        "text-field": ["get", "label"], "text-font": ["Open Sans Semibold", "Arial Unicode MS Bold"],
        "text-size": 11, "text-offset": [0, 2.3], "text-anchor": "top", "text-optional": true,
      },
      paint: { "text-color": "#ffffff", "text-halo-color": "#0a0f18", "text-halo-width": 1.5 } });
    map.addLayer({ id: "user-plot-text", type: "symbol", source: SRC,
      filter: ["any", isKind("text"), ["all", isKind("line"), hasLabel], ["all", isKind("polygon"), hasLabel]],
      layout: {
        "text-field": ["get", "label"], "text-font": ["Open Sans Semibold", "Arial Unicode MS Bold"],
        "text-size": 13, "text-allow-overlap": true,
      },
      paint: { "text-color": ["get", "color"], "text-halo-color": "#0a0f18", "text-halo-width": 1.8 } });
    const selId = selRef.current ?? "";
    map.addLayer({ id: "user-plot-sel-line", type: "line", source: SRC, filter: ["==", ["get", "id"], selId],
      paint: { "line-color": "#ffffff", "line-width": 1.5, "line-gap-width": 4, "line-opacity": 0.85 } });
    map.addLayer({ id: "user-plot-sel-pt", type: "circle", source: SRC,
      filter: ["all", ["==", ["get", "id"], selId], ["==", ["geometry-type"], "Point"], ["!=", ["get", "kind"], "arrow"]],
      paint: { "circle-radius": 26, "circle-color": "rgba(255,255,255,0.08)", "circle-stroke-color": "#ffffff", "circle-stroke-width": 1.5 } });
    map.addLayer({ id: EDIT_MID, type: "circle", source: EDIT, filter: ["==", ["get", "role"], "mid"],
      paint: { "circle-radius": 4.5, "circle-color": "rgba(0,0,0,0.55)", "circle-stroke-color": "#ffffff", "circle-stroke-width": 1.6 } });
    map.addLayer({ id: EDIT_VTX, type: "circle", source: EDIT, filter: ["==", ["get", "role"], "vtx"],
      paint: { "circle-radius": 6, "circle-color": "#ffffff", "circle-stroke-color": "#111111", "circle-stroke-width": 1.5 } });
    map.addLayer({ id: "user-plot-draft-line", type: "line", source: DRAFT, filter: ["==", ["geometry-type"], "LineString"],
      paint: { "line-color": "#ffffff", "line-width": 2, "line-dasharray": [2, 2] } });
    map.addLayer({ id: "user-plot-draft-pt", type: "circle", source: DRAFT, filter: ["==", ["geometry-type"], "Point"],
      paint: { "circle-radius": 4, "circle-color": "#ffffff", "circle-stroke-color": "#000000", "circle-stroke-width": 1 } });
  }, [map]);

  useReconcile(map, ensure);
  useEffect(() => { ensure(); }, [active, ensure]);

  // 军标位图懒生成
  useEffect(() => {
    if (!map) return;
    const onMissing = (e: { id: string }) => {
      if (!e.id.startsWith("plot-sym-") || map.hasImage(e.id)) return;
      try {
        const img = symbolImageData(e.id.slice(9));
        if (img) map.addImage(e.id, img.data, { pixelRatio: 2 });
      } catch { /* 非法 SIDC：留空 */ }
    };
    map.on("styleimagemissing", onMissing as any);
    return () => { map.off("styleimagemissing", onMissing as any); };
  }, [map]);

  // 数据 + 选中高亮
  useEffect(() => {
    if (!map || !map.getSource(SRC)) return;
    (map.getSource(SRC) as maplibregl.GeoJSONSource).setData(buildData(items));
  }, [map, items, active]);
  useEffect(() => {
    if (!map || !map.getLayer("user-plot-sel-line")) return;
    const f: maplibregl.FilterSpecification = ["==", ["get", "id"], selectedId ?? ""];
    map.setFilter("user-plot-sel-line", f);
    map.setFilter("user-plot-sel-pt", ["all", f, ["==", ["geometry-type"], "Point"], ["!=", ["get", "kind"], "arrow"]]);
  }, [map, selectedId, active]);

  // 其它绘制/测量工具启用时收起标绘工具
  useEffect(() => {
    const off = () => { if (usePlotUiStore.getState().tool !== "off") usePlotUiStore.getState().setTool("off"); };
    const unsub = [
      useMapStore.subscribe((s, p) => { if ((s.measureMode !== "off" && s.measureMode !== p.measureMode) || (s.queryMode !== "off" && s.queryMode !== p.queryMode)) off(); }),
      useMosaicStore.subscribe((s, p) => { if (s.drawMode !== "off" && s.drawMode !== p.drawMode) off(); }),
      useRegionExportStore.subscribe((s, p) => { if (s.drawMode !== "off" && s.drawMode !== p.drawMode) off(); }),
    ];
    return () => unsub.forEach((u) => u());
  }, []);

  // 绘制交互
  useEffect(() => {
    if (!map || tool === "off") return;
    const canvas = map.getCanvas();
    const prevCursor = canvas.style.cursor;
    canvas.style.cursor = "crosshair";
    map.doubleClickZoom.disable();
    const ui = () => usePlotUiStore.getState();
    const style = () => { const u = ui(); return { color: u.color, arrow: u.arrow, dashed: u.dashed, label: u.label }; };
    const syncDraft = () => {
      const src = map.getSource(DRAFT) as maplibregl.GeoJSONSource | undefined;
      src?.setData(draftData(ui().draft, cursorRef.current, tool === "polygon"));
    };
    const finish = () => {
      const pts = ui().draft;
      const st = style();
      if (tool === "line") usePlotStore.getState().addLine(pts, st);
      else if (tool === "polygon") usePlotStore.getState().addPolygon(pts, st);
      ui().setDraft([]); cursorRef.current = null; syncDraft();
    };
    const onClick = (e: maplibregl.MapMouseEvent) => {
      const at: LngLat = [e.lngLat.lng, e.lngLat.lat];
      const st = style();
      if (tool === "symbol") {
        usePlotStore.getState().addSymbol(at, { sidc: ui().sidc, label: st.label, color: st.color });
      } else if (tool === "text") {
        const t = window.prompt(tx("plotTextPrompt"));
        if (t) usePlotStore.getState().addText(at, t, { color: st.color });
      } else {
        ui().setDraft([...ui().draft, at]); syncDraft();
      }
    };
    const onDbl = (e: maplibregl.MapMouseEvent) => {
      if (tool !== "line" && tool !== "polygon") return;
      e.preventDefault();
      // dblclick 前的两次 click 已各加一个顶点，去掉重复的最后一个
      const d = ui().draft;
      if (d.length >= 2) ui().setDraft(d.slice(0, -1));
      finish();
    };
    const onMove = (e: maplibregl.MapMouseEvent) => {
      if (tool !== "line" && tool !== "polygon") return;
      cursorRef.current = [e.lngLat.lng, e.lngLat.lat];
      if (ui().draft.length) syncDraft();
      canvas.style.cursor = "crosshair";
    };
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (e.key === "Escape") { ui().setDraft([]); cursorRef.current = null; syncDraft(); ui().setTool("off"); }
      else if (e.key === "Enter" && (tool === "line" || tool === "polygon")) finish();
      else if (e.key === "Backspace" && ui().draft.length) { ui().setDraft(ui().draft.slice(0, -1)); syncDraft(); }
    };
    map.on("click", onClick); map.on("dblclick", onDbl); map.on("mousemove", onMove);
    window.addEventListener("keydown", onKey);
    return () => {
      map.off("click", onClick); map.off("dblclick", onDbl); map.off("mousemove", onMove);
      window.removeEventListener("keydown", onKey);
      map.doubleClickZoom.enable();
      canvas.style.cursor = prevCursor;
      cursorRef.current = null;
      (map.getSource(DRAFT) as maplibregl.GeoJSONSource | undefined)?.setData(draftData([], null, false));
    };
  }, [map, tool]);

  // 选中路径/选区时显示顶点手柄：拖动顶点、拖动中点插入新顶点、双击顶点删除
  const editItem = tool === "off" ? items.find((x) => x.id === selectedId && (x.kind === "line" || x.kind === "polygon") && !x.hidden) ?? null : null;
  useEffect(() => {
    const src = map?.getSource(EDIT) as maplibregl.GeoJSONSource | undefined;
    if (!src) return;
    const feats: GeoJSON.Feature[] = [];
    if (editItem) {
      const closed = editItem.kind === "polygon";
      editItem.coords.forEach((c, i) => feats.push({ type: "Feature", geometry: { type: "Point", coordinates: c }, properties: { role: "vtx", i } }));
      midpoints(editItem.coords, closed).forEach((c, i) => feats.push({ type: "Feature", geometry: { type: "Point", coordinates: c }, properties: { role: "mid", i } }));
    }
    src.setData({ type: "FeatureCollection", features: feats });
  }, [map, editItem, active]);

  const editId = editItem?.id ?? null;
  useEffect(() => {
    if (!map || !editId) return;
    const cur = () => itemsRef.current.find((x) => x.id === editId);
    const at = (e: maplibregl.MapMouseEvent): LngLat => [e.lngLat.lng, e.lngLat.lat];
    let drag = -1;
    const pick = (e: maplibregl.MapMouseEvent, layer: string) =>
      map.getLayer(layer) ? map.queryRenderedFeatures(e.point, { layers: [layer] })[0] : undefined;
    const onDown = (e: maplibregl.MapMouseEvent) => {
      const it = cur(); if (!it) return;
      const v = pick(e, EDIT_VTX);
      const m = v ? undefined : pick(e, EDIT_MID);
      if (!v && !m) return;
      e.preventDefault();
      if (v) drag = (v.properties as any).i;
      else {
        const i = (m!.properties as any).i + 1;
        usePlotStore.getState().update(editId, { coords: insertVertex(it.coords, i, at(e)) });
        drag = i;
      }
      map.dragPan.disable();
      map.getCanvas().style.cursor = "grabbing";
    };
    const onMove = (e: maplibregl.MapMouseEvent) => {
      if (drag >= 0) {
        const it = cur(); if (!it) return;
        usePlotStore.getState().update(editId, { coords: moveVertex(it.coords, drag, at(e)) });
        return;
      }
      map.getCanvas().style.cursor = pick(e, EDIT_VTX) || pick(e, EDIT_MID) ? "grab" : "";
    };
    const onUp = () => { if (drag < 0) return; drag = -1; map.dragPan.enable(); map.getCanvas().style.cursor = ""; };
    const onDbl = (e: maplibregl.MapMouseEvent) => {
      const v = pick(e, EDIT_VTX); const it = cur();
      if (!v || !it) return;
      e.preventDefault();
      usePlotStore.getState().update(editId, { coords: removeVertex(it.coords, (v.properties as any).i, it.kind === "polygon" ? 3 : 2) });
    };
    map.on("mousedown", onDown); map.on("mousemove", onMove); map.on("mouseup", onUp); map.on("dblclick", onDbl);
    return () => {
      map.off("mousedown", onDown); map.off("mousemove", onMove); map.off("mouseup", onUp); map.off("dblclick", onDbl);
      if (drag >= 0) map.dragPan.enable();
    };
  }, [map, editId]);

  // 无工具时：点选要素；拖动军标/文字改位置
  useEffect(() => {
    if (!map || tool !== "off") return;
    const layers = () => PLOT_PICK_LAYERS.filter((id) => map.getLayer(id));
    const hit = (pt: maplibregl.PointLike) => map.queryRenderedFeatures(pt, { layers: layers() })[0];
    const onClick = (e: maplibregl.MapMouseEvent) => {
      const f = layers().length ? hit(e.point) : undefined;
      usePlotStore.getState().select((f?.properties as any)?.id ?? null);
    };
    let dragId: string | null = null;
    const onDown = (e: maplibregl.MapMouseEvent) => {
      const pts = ["user-plot-symbol", "user-plot-text"].filter((id) => map.getLayer(id));
      if (!pts.length) return;
      const id = (map.queryRenderedFeatures(e.point, { layers: pts })[0]?.properties as any)?.id;
      if (!id) return;
      const it = itemsRef.current.find((x) => x.id === id);
      if (!it || (it.kind !== "symbol" && it.kind !== "text")) return;
      dragId = id;
      usePlotStore.getState().select(id);
      e.preventDefault();
      map.dragPan.disable();
      map.getCanvas().style.cursor = "grabbing";
    };
    const onMove = (e: maplibregl.MapMouseEvent) => {
      if (dragId) { usePlotStore.getState().update(dragId, { coords: [[e.lngLat.lng, e.lngLat.lat]] }); return; }
      // 拖拽/相机移动中不做悬停命中（三维地形下 queryRenderedFeatures 会同步 readPixels，OPT-002）
      if (e.originalEvent.buttons || map.isMoving()) return;
      if (layers().length) map.getCanvas().style.cursor = hit(e.point) ? "pointer" : "";
    };
    const onUp = () => {
      if (!dragId) return;
      dragId = null; map.dragPan.enable(); map.getCanvas().style.cursor = "";
    };
    map.on("click", onClick); map.on("mousedown", onDown); map.on("mousemove", onMove); map.on("mouseup", onUp);
    return () => {
      map.off("click", onClick); map.off("mousedown", onDown); map.off("mousemove", onMove); map.off("mouseup", onUp);
      if (dragId) map.dragPan.enable();
    };
  }, [map, tool]);

  useEffect(() => {
    if (!map) return;
    return () => {
      try {
        for (const id of ALL) if (map.getLayer(id)) map.removeLayer(id);
        for (const s of [SRC, DRAFT, EDIT]) if (map.getSource(s)) map.removeSource(s);
      } catch { /* */ }
    };
  }, [map]);

  return null;
}
