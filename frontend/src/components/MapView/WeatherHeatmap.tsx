/**
 * Weather heatmap rendered as a MapLibre raster image source.
 * This approach is geo-referenced — the overlay moves with the map,
 * handles projection, and correctly clips to the data bbox.
 */

import { useEffect, useCallback, useRef } from "react";
import maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useMapStore } from "../../store/mapStore";
import apiClient from "../../api/client";
import { usePolling } from "../../hooks/usePolling";

interface GridPoint {
  lat: number; lon: number;
  temperature_2m: number | null;
  precipitation: number | null;
  cloud_cover: number | null;
  pressure_msl: number | null;
  [key: string]: number | null | string;
}

interface GridData {
  bbox: number[]; resolution: number;
  cols: number; rows: number;
  points: GridPoint[];
  ranges: Record<string, number[]>;
}

// ── Colour scales ─────────────────────────────────────────────────────────────

function tempColor(r: number): [number, number, number, number] {
  // -30°C (deep blue) → 0°C (cyan) → 15°C (green) → 25°C (yellow) → 40°C (red)
  let R: number, G: number, B: number;
  if      (r < 0.15) { const t=r/0.15;          R=Math.round(20+60*t);   G=Math.round(50+150*t);  B=Math.round(200+55*t); }
  else if (r < 0.35) { const t=(r-0.15)/0.2;    R=Math.round(80+120*t);  G=Math.round(200+55*t);  B=Math.round(255-155*t); }
  else if (r < 0.5)  { const t=(r-0.35)/0.15;   R=Math.round(200+55*t);  G=255;                    B=Math.round(100-100*t); }
  else if (r < 0.7)  { const t=(r-0.5)/0.2;     R=255;                    G=Math.round(255-155*t); B=0; }
  else               { const t=(r-0.7)/0.3;     R=Math.round(255-55*t);  G=Math.round(100-100*t); B=0; }
  return [R, G, B, 160];
}

function precipColor(r: number): [number, number, number, number] {
  if (r < 0.01) return [0, 0, 0, 0]; // transparent for no rain
  let R: number, G: number, B: number;
  if      (r < 0.2)  { const t=r/0.2;           R=0;                      G=Math.round(120+100*t); B=255; }
  else if (r < 0.5)  { const t=(r-0.2)/0.3;     R=Math.round(100*t);     G=Math.round(220-120*t); B=255; }
  else if (r < 0.8)  { const t=(r-0.5)/0.3;     R=Math.round(100+155*t); G=Math.round(100-100*t); B=Math.round(255-100*t); }
  else               { R=255; G=0; B=Math.round(155-155*(r-0.8)/0.2); }
  const alpha = Math.min(220, 60 + r * 180);
  return [R, G, B, Math.round(alpha)];
}

function cloudColor(r: number): [number, number, number, number] {
  // Clouds: transparent (clear) → white semi-opaque (overcast)
  const v = 255;
  const alpha = Math.round(r * r * 160); // quadratic for more realistic look
  return [v, v, v, alpha];
}

function pressureColor(r: number): [number, number, number, number] {
  let R: number, G: number, B: number;
  if      (r < 0.33) { const t=r/0.33;          R=Math.round(40+215*t);  G=Math.round(40+215*t);  B=255; }
  else if (r < 0.66) { const t=(r-0.33)/0.33;   R=255;                    G=Math.round(255-155*t); B=Math.round(255-200*t); }
  else               { const t=(r-0.66)/0.34;   R=Math.round(255-55*t);  G=Math.round(100-50*t);  B=Math.round(55+100*t); }
  return [R, G, B, 150];
}

type ColorFn = (r: number) => [number, number, number, number];

// ── MapLibre layer management ─────────────────────────────────────────────────

const SRC_ID   = "ggip-weather-heatmap";
const LAYER_ID = "ggip-weather-heatmap-layer";

// OpenWeatherMap weather map tile layers (real data, native geo-referenced tiles).
const OWM_KEY = ((import.meta as any).env?.VITE_OPENWEATHER_API_KEY ?? "").trim();
const OWM_LAYER: Record<string, string> = {
  temperature_2m: "temp_new",
  precipitation:  "precipitation_new",
  cloud_cover:    "clouds_new",
  pressure_msl:   "pressure_new",
};

function firstSymbolId(map: maplibregl.Map): string | undefined {
  try {
    for (const layer of map.getStyle().layers ?? []) {
      if (layer.type === "symbol") return layer.id;
    }
  } catch { /* style not ready */ }
  return undefined;
}

function removeLayer(map: maplibregl.Map) {
  try { if (map.getLayer(LAYER_ID))  map.removeLayer(LAYER_ID); }  catch {}
  try { if (map.getSource(SRC_ID))   map.removeSource(SRC_ID);  }  catch {}
}

/** Add OWM weather raster tiles below the labels. Real data, 3D-correct, no rate limit. */
function applyOwmTiles(map: maplibregl.Map, owmLayer: string, opacity: number) {
  removeLayer(map);
  if (!map.isStyleLoaded()) return;
  map.addSource(SRC_ID, {
    type: "raster",
    tiles: [`https://tile.openweathermap.org/map/${owmLayer}/{z}/{x}/{y}.png?appid=${OWM_KEY}`],
    tileSize: 256,
    attribution: "© OpenWeatherMap",
  });
  map.addLayer({
    id: LAYER_ID, type: "raster", source: SRC_ID,
    paint: { "raster-opacity": opacity },
  }, firstSymbolId(map));
}

function opacityFor(mode: string): number {
  return mode === "precipitation" ? 0.85 : mode === "cloud_cover" ? 0.6 : 0.7;
}

function applyLayer(
  map: maplibregl.Map,
  dataUrl: string,
  bbox: number[],
  opacity: number,
) {
  removeLayer(map);
  if (!dataUrl || !map.isStyleLoaded()) return;

  map.addSource(SRC_ID, {
    type: "image",
    url: dataUrl,
    // MapLibre coordinates: [NW, NE, SE, SW] as [lon, lat]
    coordinates: [
      [bbox[0], bbox[3]],
      [bbox[2], bbox[3]],
      [bbox[2], bbox[1]],
      [bbox[0], bbox[1]],
    ],
  });

  // Insert the heatmap *below* the first text/symbol layer so place labels,
  // roads and borders stay legible on top of the overlay.
  map.addLayer({
    id: LAYER_ID,
    type: "raster",
    source: SRC_ID,
    paint: {
      "raster-opacity": opacity,
      "raster-resampling": "linear",
    },
  }, firstSymbolId(map));
}

// ── Grid → ImageData ──────────────────────────────────────────────────────────

function buildImageData(
  points: GridPoint[],
  cols: number,
  rows: number,
  mode: string,
  vMin: number,
  vMax: number,
  colorFn: ColorFn,
): string {
  // Render at a high fixed resolution; MapLibre then stretches the geo-referenced
  // image with linear resampling. Smoothstep on the interpolation fraction
  // removes the blocky look of raw bilinear over a coarse grid.
  const SCALE = 22; // 16×16 grid → ~352px image
  const imgW = cols * SCALE, imgH = rows * SCALE;

  const offscreen = document.createElement("canvas");
  offscreen.width = imgW; offscreen.height = imgH;
  const ctx = offscreen.getContext("2d")!;
  const imageData = ctx.createImageData(imgW, imgH);
  const data = imageData.data;

  // smoothstep — softens grid-cell boundaries for a continuous field look
  const smooth = (t: number) => t * t * (3 - 2 * t);

  for (let py = 0; py < imgH; py++) {
    for (let px = 0; px < imgW; px++) {
      // Normalised position within the grid
      const fx = px / imgW * (cols - 1);
      const fy = py / imgH * (rows - 1);
      const ci = Math.max(0, Math.min(cols - 2, Math.floor(fx)));
      const ri = Math.max(0, Math.min(rows - 2, Math.floor(fy)));
      const tx = smooth(fx - ci), ty = smooth(fy - ri);

      const i00 = ri * cols + ci;
      const v00 = (points[i00]?.[mode]       as number) ?? vMin;
      const v10 = (points[i00 + 1]?.[mode]   as number) ?? v00;
      const v01 = (points[i00 + cols]?.[mode] as number) ?? v00;
      const v11 = (points[i00 + cols + 1]?.[mode] as number) ?? v00;

      const v = (v00*(1-tx)+v10*tx)*(1-ty) + (v01*(1-tx)+v11*tx)*ty;
      const ratio = vMax > vMin
        ? Math.max(0, Math.min(1, (v - vMin) / (vMax - vMin)))
        : 0;

      const [r, g, b, a] = colorFn(ratio);
      const idx = (py * imgW + px) * 4;
      data[idx] = r; data[idx+1] = g; data[idx+2] = b; data[idx+3] = a;
    }
  }

  ctx.putImageData(imageData, 0, 0);
  return offscreen.toDataURL("image/png");
}

// ── Component ─────────────────────────────────────────────────────────────────

export default function WeatherHeatmap() {
  const map = useMap();
  const activeIds = useMapStore((s) => s.activeLayerIds);

  const showTemp     = activeIds.has("weather-temperature");
  const showPrecip   = activeIds.has("weather-precipitation");
  const showClouds   = activeIds.has("weather-clouds");
  const showPressure = activeIds.has("weather-pressure");

  const activeMode: string | null =
    showTemp ? "temperature_2m" :
    showPrecip ? "precipitation" :
    showClouds ? "cloud_cover" :
    showPressure ? "pressure_msl" : null;

  const pendingRef = useRef(false);

  const fetchAndRender = useCallback(async () => {
    if (!map || !activeMode || pendingRef.current) return;
    pendingRef.current = true;

    try {
      const b = map.getBounds();
      // Add small padding so the raster covers the full visible area
      const pad = 1;
      const bbox = [
        Math.max(-180, b.getWest()  - pad),
        Math.max( -90, b.getSouth() - pad),
        Math.min( 180, b.getEast()  + pad),
        Math.min(  90, b.getNorth() + pad),
      ];

      const span = bbox[2] - bbox[0];
      const res  = Math.max(0.25, span / 50);

      const resp = await apiClient.get<GridData>("/weather/grid", {
        params: { bbox: bbox.join(","), resolution: res },
      });
      // Use the SERVER's bbox — it snaps the request outward to a coarse grid
      // for cache stability, so the returned grid covers a larger area than
      // requested. The image must be geo-placed at the server bbox or it skews.
      const { points, cols, rows, ranges, bbox: gridBbox } = resp.data;
      if (!points.length || !map.isStyleLoaded()) return;

      const rangeKey =
        activeMode === "temperature_2m" ? "temperature"  :
        activeMode === "precipitation"  ? "precipitation" :
        activeMode === "cloud_cover"    ? "cloud_cover"  : "pressure";
      const [vMin, vMax] = ranges[rangeKey] ?? [0, 1];

      const colorFn: ColorFn =
        activeMode === "temperature_2m" ? tempColor  :
        activeMode === "precipitation"  ? precipColor :
        activeMode === "cloud_cover"    ? cloudColor  : pressureColor;

      const dataUrl = buildImageData(points, cols, rows, activeMode, vMin, vMax, colorFn);
      applyLayer(map, dataUrl, gridBbox, opacityFor(activeMode));
    } catch (e) {
      console.warn("WeatherHeatmap fetch:", e);
    } finally {
      pendingRef.current = false;
    }
  }, [map, activeMode]);

  // 定时刷新入口（实际实现随 activeMode 变化，故经 ref 传递）
  const renderRef = useRef<(() => void) | null>(null);
  usePolling(() => renderRef.current?.(), 600_000, { immediate: false });

  useEffect(() => {
    if (!map) return;

    if (!activeMode) {
      removeLayer(map);
      return;
    }

    // Prefer OpenWeatherMap raster tiles when a key is configured — real data,
    // native geo-referenced tiles (correct in 2D/3D), no per-point rate limit.
    const useOwm = !!OWM_KEY && activeMode in OWM_LAYER;

    const render = () => {
      if (!map.isStyleLoaded()) return;
      if (useOwm) applyOwmTiles(map, OWM_LAYER[activeMode], opacityFor(activeMode));
      else fetchAndRender();
    };
    renderRef.current = render;   // 供下方 usePolling 定时调用
    const onStyleData = () => render();

    render();
    // Tiles auto-load on pan; only the canvas-grid fallback needs moveend refetch.
    if (!useOwm) map.on("moveend", fetchAndRender);
    // 故意不加 idle 兜底：render 在数据模式下会 removeSource+addSource 重建（比 setData 更重），
    // 若加 idle 会形成刷新死循环；周期性更新已由上方 usePolling(10min) 承担。
    map.on("styledata", onStyleData);

    return () => {
      renderRef.current = null;
      map.off("moveend",   fetchAndRender);
      map.off("styledata", onStyleData);
      removeLayer(map);
    };
  }, [map, activeMode, fetchAndRender]);

  return null; // No DOM element — layer lives inside MapLibre WebGL canvas
}
