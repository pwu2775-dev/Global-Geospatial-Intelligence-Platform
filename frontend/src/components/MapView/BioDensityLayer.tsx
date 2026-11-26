/**
 * GBIF 物种观测密度瓦片图层（bio-gbif-density）：
 *   api.gbif.org /v2/map/occurrence/density/{z}/{x}/{y}@1x.png?srs=EPSG:3857
 * 免密钥栅格。按生物面板当前选中的分类（bioStore.selectedTaxon）参数化瓦片
 * URL——选中变化时重建 source；**未选中任何分类时按全部物种渲染**，图层控制
 * 与生物面板互不依赖（面板关着也照常出瓦片）。
 *
 * 诚实口径（必须随图层传达）：瓦片反映的是 GBIF **聚合观测记录数**的空间分布，
 * 强烈受采样偏差影响（欧美/近岸记录多），「记录多」≠「物种多」，不代表该
 * 物种的完整分布，更不能当作「某地没有该物种」的证据。
 */

import { useCallback, useEffect, useRef } from "react";
import maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useMapStore } from "../../store/mapStore";
import { useBioStore } from "../../store/bioStore";
import { useReconcile } from "../../hooks/useReconcile";
import { styleReady } from "../../utils/styleReady";
import { textOf, fill } from "../../i18n/catalog";
import { currentLanguage } from "../../i18n/store";
import { P6A_MAP_SMALL } from "../../i18n/catalogs/p6aMapSmall";

const LAYER_ID = "bio-gbif-density";
const SRC_ID = `${LAYER_ID}-rsrc`;
const MAP_LAYER_ID = `${LAYER_ID}-rlyr`;

const DEFAULT_OPACITY = 0.85;
/** GBIF 密度瓦片有效深度（@1x）：放大到更深层级只会发糊，交给位图过采样。 */
const MAXZOOM = 9;

const tx = (id: string, v?: Record<string, string | number>) => {
  const s = textOf(currentLanguage(), P6A_MAP_SMALL[id], "p6aMapSmall", id);
  return v ? fill(s, v) : s;
};

const tileUrl = (taxonKey: number | null): string[] =>
  [
    `https://api.gbif.org/v2/map/occurrence/density/{z}/{x}/{y}@1x.png?srs=EPSG:3857` +
    (taxonKey !== null ? `&taxonKey=${taxonKey}` : ""),
  ];

function firstSymbolId(map: maplibregl.Map): string | undefined {
  try { for (const l of map.getStyle().layers ?? []) if (l.type === "symbol") return l.id; }
  catch { /* */ }
  return undefined;
}

export default function BioDensityLayer() {
  const map = useMap();
  const on = useMapStore((s) => s.activeLayerIds.has(LAYER_ID));
  const opacity = useMapStore((s) => s.layerOpacity[LAYER_ID]);
  const taxon = useBioStore((s) => s.selectedTaxon);

  const onRef = useRef(on); onRef.current = on;
  const opacityRef = useRef(opacity); opacityRef.current = opacity;
  const taxonRef = useRef(taxon); taxonRef.current = taxon;

  const reconcile = useCallback(() => {
    if (!map || !styleReady(map)) return;
    const active = onRef.current;
    const before = firstSymbolId(map);

    if (!active) {
      if (map.getLayer(MAP_LAYER_ID)) map.removeLayer(MAP_LAYER_ID);
      if (map.getSource(SRC_ID)) map.removeSource(SRC_ID);
      return;
    }

    const url = tileUrl(taxonRef.current ? taxonRef.current.key : null);
    const op = opacityRef.current ?? DEFAULT_OPACITY;

    if (!map.getSource(SRC_ID)) {
      try {
        map.addSource(SRC_ID, {
          type: "raster", tiles: url, tileSize: 256, maxzoom: MAXZOOM,
          attribution: tx("gbifDensityAttribution"),
        });
        map.addLayer({ id: MAP_LAYER_ID, type: "raster", source: SRC_ID, paint: { "raster-opacity": op } }, before);
      } catch { /* */ }
    } else {
      // 选中分类变化 → 瓦片 URL 变了，重建 source；透明度写死即可（此组件不调节）
      const s = map.getSource(SRC_ID) as maplibregl.RasterTileSource | undefined;
      if (s && s.tiles && (s.tiles as string[])[0] !== url[0]) {
        try {
          if (map.getLayer(MAP_LAYER_ID)) map.removeLayer(MAP_LAYER_ID);
          map.removeSource(SRC_ID);
          map.addSource(SRC_ID, {
            type: "raster", tiles: url, tileSize: 256, maxzoom: MAXZOOM,
            attribution: tx("gbifDensityAttribution"),
          });
          map.addLayer({ id: MAP_LAYER_ID, type: "raster", source: SRC_ID, paint: { "raster-opacity": op } }, before);
        } catch { /* */ }
      }
    }
  }, [map]);

  useReconcile(map, reconcile);

  useEffect(() => {
    if (!map) return;
    reconcile();
    return () => {
      try {
        if (map.getLayer(MAP_LAYER_ID)) map.removeLayer(MAP_LAYER_ID);
        if (map.getSource(SRC_ID)) map.removeSource(SRC_ID);
      } catch { /* */ }
    };
  }, [map, reconcile]);

  useEffect(() => { reconcile(); }, [on, opacity, taxon, reconcile]);

  // 选中分类展示在面板行内由 LayerPanel 的展开区处理，这里不出 UI
  return null;
}
