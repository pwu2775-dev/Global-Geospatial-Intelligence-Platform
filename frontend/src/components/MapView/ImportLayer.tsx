/**
 * 导入图层渲染：把 importStore 里所有可见图层合并成一份 FeatureCollection，
 * 用一个 GeoJSON source 画点/线/面（数据驱动颜色、线宽、填充、点半径），
 * 点选要素后用全局单例弹窗展示其原始属性字段。
 *
 * 与 PlotLayer 同构：useReconcile 幂等建层，数据只在 effect 里写入 source。
 */

import { useCallback, useEffect, useRef } from "react";
import maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useMapStore } from "../../store/mapStore";
import { IMPORT_LAYER_ID, useImportStore, type ImportLayer } from "../../store/importStore";
import { useReconcile } from "../../hooks/useReconcile";
import { styleReady } from "../../utils/styleReady";
import { showSharedPopup, closeSharedPopup, isSharedPopupOwnedBy } from "../../utils/sharedPopup";
import { esc } from "../../utils/html";
import { syncGeoJSONData } from "../../utils/mapSourceSync";
import { textOf, fill } from "../../i18n/catalog";
import { currentLanguage } from "../../i18n/store";
import { P6A_MAP_SMALL } from "../../i18n/catalogs/p6aMapSmall";

const SRC = "user-import-src";
const LAYERS = ["user-import-fill", "user-import-line", "user-import-outline", "user-import-point", "user-import-label"];
const OWNER = "user-import";

const tx = (id: string, v?: Record<string, string | number>) => {
  const s = textOf(currentLanguage(), P6A_MAP_SMALL[id], "p6aMapSmall", id);
  return v ? fill(s, v) : s;
};

/** 按字段值着色的确定性调色板（categorical，循环取色）。 */
const PALETTE = ["#5ec8ff", "#ff9f43", "#7ddc7d", "#c792ea", "#ff5a5a", "#ffd24d", "#4db8a8", "#f06ca6"];

function categoryColor(value: unknown): string {
  if (value === null || value === undefined || value === "") return "#9aa8b4";
  const key = String(value);
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  return PALETTE[h % PALETTE.length];
}

/** 合并可见图层为一份带内联样式属性的 FeatureCollection，并保留原始属性供 popup。 */
function buildData(layers: ImportLayer[]): GeoJSON.FeatureCollection {
  const features: GeoJSON.Feature[] = [];
  for (const layer of layers) {
    if (!layer.visible) continue;
    for (const f of layer.data.features) {
      const props: Record<string, unknown> = { ...(f.properties ?? {}) };
      // 内联样式：统一颜色或按字段着色
      const catValue = layer.styledBy ? props[layer.styledBy] : null;
      const color = layer.styledBy ? categoryColor(catValue) : layer.color;
      props._c = color;
      props._lw = layer.lineWidth;
      props._fo = layer.fillOpacity;
      props._pr = layer.pointRadius;
      props._lid = layer.id;
      if (layer.labelField) {
        const label = props[layer.labelField];
        props._label = label === null || label === undefined ? "" : String(label);
      } else {
        props._label = "";
      }
      features.push({ type: "Feature", geometry: f.geometry, properties: props });
    }
  }
  return { type: "FeatureCollection", features };
}

function popupHtml(props: Record<string, unknown>): string {
  const rows = Object.entries(props)
    .filter(([k]) => !k.startsWith("_"))
    .slice(0, 12)
    .map(([k, v]) => {
      const val = v === null || v === undefined || v === "" ? "—" : String(v);
      return `<div class="row"><span class="label">${esc(k)}</span><span class="val">${esc(val)}</span></div>`;
    })
    .join("");
  return `<div class="ggip-popup-inner"><div class="popup-title">${tx("importPopupTitle")}</div>${rows || '<div class="row"><span class="val">' + tx("importNoAttributes") + '</span></div>'}</div>`;
}

export default function ImportLayer() {
  const map = useMap();
  const layers = useImportStore((s) => s.layers);
  const active = useMapStore((s) => s.activeLayerIds.has(IMPORT_LAYER_ID));
  const dataRef = useRef<GeoJSON.FeatureCollection>({ type: "FeatureCollection", features: [] });

  useEffect(() => {
    dataRef.current = buildData(layers);
  }, [layers]);

  const reconcile = useCallback(() => {
    if (!map || !styleReady(map)) return;
    const on = useMapStore.getState().activeLayerIds.has(IMPORT_LAYER_ID);
    const has = !!map.getSource(SRC);
    if (!on) {
      if (has) {
        for (const id of LAYERS) if (map.getLayer(id)) map.removeLayer(id);
        if (map.getSource(SRC)) map.removeSource(SRC);
      }
      return;
    }
    if (!has) {
      map.addSource(SRC, { type: "geojson", data: dataRef.current });
      map.addLayer({
        id: "user-import-fill", type: "fill", source: SRC,
        filter: ["==", ["geometry-type"], "Polygon"],
        paint: { "fill-color": ["get", "_c"], "fill-opacity": ["get", "_fo"] },
      });
      map.addLayer({
        id: "user-import-line", type: "line", source: SRC,
        filter: ["all", ["==", ["geometry-type"], "LineString"], ["!=", ["get", "_lw"], 0]],
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": ["get", "_c"], "line-width": ["get", "_lw"] },
      });
      // 面边界：单独一层线，让 Polygon 有描边
      map.addLayer({
        id: "user-import-outline", type: "line", source: SRC,
        filter: ["==", ["geometry-type"], "Polygon"],
        paint: { "line-color": ["get", "_c"], "line-width": 1 },
      });
      map.addLayer({
        id: "user-import-point", type: "circle", source: SRC,
        filter: ["==", ["geometry-type"], "Point"],
        paint: { "circle-color": ["get", "_c"], "circle-radius": ["get", "_pr"], "circle-stroke-color": "#000", "circle-stroke-width": 1 },
      });
      map.addLayer({
        id: "user-import-label", type: "symbol", source: SRC,
        filter: ["!=", ["get", "_label"], ""],
        layout: {
          "text-field": ["get", "_label"],
          "text-size": 11,
          "text-anchor": "bottom",
          "text-offset": [0, -0.6],
          "text-allow-overlap": false,
        },
        paint: { "text-color": ["get", "_c"], "text-halo-color": "#000", "text-halo-width": 1.5 },
      });
      return;
    }
    // 数据变化：只 setData，不重建图层结构
    syncGeoJSONData(map.getSource(SRC) as maplibregl.GeoJSONSource | undefined, dataRef.current);
  }, [map]);

  // 图源数据更新（样式变化 / 显隐变化）也要反映；通过 reconcile 内的 setData 处理。
  useReconcile(map, reconcile);
  useEffect(() => {
    reconcile();
  }, [layers, active, reconcile]);

  // 清理 + 点击弹窗
  useEffect(() => {
    if (!map) return;
    const onClick = (e: maplibregl.MapMouseEvent & { features?: maplibregl.MapGeoJSONFeature[] }) => {
      const feats = map.queryRenderedFeatures(e.point, { layers: ["user-import-point", "user-import-line", "user-import-fill", "user-import-outline"] });
      if (!feats.length) return;
      const props = (feats[0].properties ?? {}) as Record<string, unknown>;
      showSharedPopup(map, e.lngLat, popupHtml(props), OWNER, { maxWidth: "280px" });
    };
    map.on("click", onClick);
    return () => {
      map.off("click", onClick);
    };
  }, [map]);

  useEffect(() => {
    return () => {
      if (!map) return;
      for (const id of LAYERS) if (map.getLayer(id)) map.removeLayer(id);
      if (map.getSource(SRC)) map.removeSource(SRC);
      if (isSharedPopupOwnedBy(OWNER)) closeSharedPopup(OWNER);
    };
  }, [map]);

  return null;
}