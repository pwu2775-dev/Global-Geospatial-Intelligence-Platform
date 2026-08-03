/**
 * 坐标参考系网格图层（可堆叠开关）：
 *  - 经纬网 (grid-geo)：随缩放自适应的经纬度网格 + 度分标注。
 *  - UTM/MGRS 分区 (grid-utm)：6°×8° 网格区划 GZD（如 50S、31U）。
 *  - MGRS 网格 (grid-mgrs)：军用 100km 方格（UTM 投影计算 + mgrs 库标注），高缩放启用。
 * 三者互不影响，可任意叠加。
 */

import { useEffect, useRef, useCallback } from "react";
import maplibregl from "maplibre-gl";
import * as mgrs from "mgrs";
import { useMap } from "./MapView";
import { useMapStore } from "../../store/mapStore";
import { useReconcile } from "../../hooks/useReconcile";

// ── 大地/UTM 数学（WGS84）────────────────────────────────────────────────────
const A = 6378137, F = 1 / 298.257223563, E2 = F * (2 - F), K0 = 0.9996;
const EP2 = E2 / (1 - E2);
const toRad = (x: number) => (x * Math.PI) / 180;
const toDeg = (x: number) => (x * 180) / Math.PI;
const utmZone = (lon: number) => Math.floor((((lon + 180) % 360) / 6)) + 1;

function latLonToUTM(lat: number, lon: number, zone: number) {
  const rlat = toRad(lat);
  const lon0 = toRad((zone - 1) * 6 - 180 + 3);
  const N = A / Math.sqrt(1 - E2 * Math.sin(rlat) ** 2);
  const T = Math.tan(rlat) ** 2;
  const C = EP2 * Math.cos(rlat) ** 2;
  const Aa = Math.cos(rlat) * (toRad(lon) - lon0);
  const M = A * ((1 - E2 / 4 - 3 * E2 * E2 / 64 - 5 * E2 ** 3 / 256) * rlat
    - (3 * E2 / 8 + 3 * E2 * E2 / 32 + 45 * E2 ** 3 / 1024) * Math.sin(2 * rlat)
    + (15 * E2 * E2 / 256 + 45 * E2 ** 3 / 1024) * Math.sin(4 * rlat)
    - (35 * E2 ** 3 / 3072) * Math.sin(6 * rlat));
  const easting = K0 * N * (Aa + (1 - T + C) * Aa ** 3 / 6
    + (5 - 18 * T + T * T + 72 * C - 58 * EP2) * Aa ** 5 / 120) + 500000;
  let northing = K0 * (M + N * Math.tan(rlat) * (Aa * Aa / 2
    + (5 - T + 9 * C + 4 * C * C) * Aa ** 4 / 24
    + (61 - 58 * T + T * T + 600 * C - 330 * EP2) * Aa ** 6 / 720));
  if (lat < 0) northing += 10000000;
  return { easting, northing };
}

function utmToLatLon(easting: number, northing: number, zone: number, northern: boolean): [number, number] {
  const x = easting - 500000;
  const y = northern ? northing : northing - 10000000;
  const lon0 = toRad((zone - 1) * 6 - 180 + 3);
  const M = y / K0;
  const mu = M / (A * (1 - E2 / 4 - 3 * E2 * E2 / 64 - 5 * E2 ** 3 / 256));
  const e1 = (1 - Math.sqrt(1 - E2)) / (1 + Math.sqrt(1 - E2));
  const phi1 = mu + (3 * e1 / 2 - 27 * e1 ** 3 / 32) * Math.sin(2 * mu)
    + (21 * e1 * e1 / 16 - 55 * e1 ** 4 / 32) * Math.sin(4 * mu)
    + (151 * e1 ** 3 / 96) * Math.sin(6 * mu)
    + (1097 * e1 ** 4 / 512) * Math.sin(8 * mu);
  const N1 = A / Math.sqrt(1 - E2 * Math.sin(phi1) ** 2);
  const T1 = Math.tan(phi1) ** 2;
  const C1 = EP2 * Math.cos(phi1) ** 2;
  const R1 = A * (1 - E2) / Math.pow(1 - E2 * Math.sin(phi1) ** 2, 1.5);
  const D = x / (N1 * K0);
  const lat = phi1 - (N1 * Math.tan(phi1) / R1) * (D * D / 2
    - (5 + 3 * T1 + 10 * C1 - 4 * C1 * C1 - 9 * EP2) * D ** 4 / 24
    + (61 + 90 * T1 + 298 * C1 + 45 * T1 * T1 - 252 * EP2 - 3 * C1 * C1) * D ** 6 / 720);
  const lon = lon0 + (D - (1 + 2 * T1 + C1) * D ** 3 / 6
    + (5 - 2 * C1 + 28 * T1 - 3 * C1 * C1 + 8 * EP2 + 24 * T1 * T1) * D ** 5 / 120) / Math.cos(phi1);
  return [toDeg(lon), toDeg(lat)];
}

// ── 标注格式 ──────────────────────────────────────────────────────────────────
function geoStep(zoom: number): number {
  if (zoom < 3) return 30; if (zoom < 4) return 20; if (zoom < 5) return 10;
  if (zoom < 6) return 5; if (zoom < 7) return 2; if (zoom < 8) return 1;
  if (zoom < 10) return 0.5; if (zoom < 12) return 0.25; if (zoom < 14) return 0.1;
  return 0.05;
}
function fmtDeg(v: number, isLat: boolean): string {
  const hemi = isLat ? (v >= 0 ? "N" : "S") : (v >= 0 ? "E" : "W");
  const a = Math.abs(v);
  const d = Math.floor(a);
  const m = Math.round((a - d) * 60);
  if (m === 60) return `${d + 1}°${hemi}`;
  return m ? `${d}°${String(m).padStart(2, "0")}′${hemi}` : `${d}°${hemi}`;
}

type FC = GeoJSON.FeatureCollection;
const lineF = (coords: number[][]): GeoJSON.Feature =>
  ({ type: "Feature", geometry: { type: "LineString", coordinates: coords }, properties: {} });
const labelF = (coord: number[], t: string): GeoJSON.Feature =>
  ({ type: "Feature", geometry: { type: "Point", coordinates: coord }, properties: { t } });

/** 用默认精度的 MGRS 串解析出 GZD 与 100km 方格字母（稳健，不依赖 accuracy=0 支持）。
 *  例如 "30UXC9915210446" → { gzd:"30U", sq:"XC" } */
function parseMGRS(lon: number, lat: number): { gzd: string; sq: string } | null {
  try {
    const s = mgrs.forward([lon, lat]) as string;
    const m = s.match(/^(\d{1,2}[C-X])([A-HJ-NP-Z]{2})/);
    return m ? { gzd: m[1], sq: m[2] } : null;
  } catch {
    return null;
  }
}

// ── 经纬网 ────────────────────────────────────────────────────────────────────
function buildGeo(b: maplibregl.LngLatBounds, zoom: number): FC {
  const step = geoStep(zoom);
  const w = b.getWest(), e = b.getEast();
  const s = Math.max(-85, b.getSouth()), n = Math.min(85, b.getNorth());
  const feats: GeoJSON.Feature[] = [];
  let count = 0;
  for (let lon = Math.ceil(w / step) * step; lon <= e && count < 250; lon += step, count++) {
    feats.push(lineF([[lon, s], [lon, n]]));
    feats.push(labelF([lon, s + (n - s) * 0.02], fmtDeg(lon, false)));
  }
  for (let lat = Math.ceil(s / step) * step; lat <= n && count < 500; lat += step, count++) {
    feats.push(lineF([[w, lat], [e, lat]]));
    feats.push(labelF([w + (e - w) * 0.02, lat], fmtDeg(lat, true)));
  }
  return { type: "FeatureCollection", features: feats };
}

// ── GZD 分区网格 (6°×8°) ──────────────────────────────────────────────────────
const BAND_LATS = [-80, -72, -64, -56, -48, -40, -32, -24, -16, -8, 0, 8, 16, 24, 32, 40, 48, 56, 64, 72, 84];
function buildGZD(b: maplibregl.LngLatBounds): FC {
  const w = Math.max(-180, b.getWest()), e = Math.min(180, b.getEast());
  const s = Math.max(-80, b.getSouth()), n = Math.min(84, b.getNorth());
  const feats: GeoJSON.Feature[] = [];
  // 经向线（每 6°）
  for (let lon = Math.ceil(w / 6) * 6; lon <= e; lon += 6) {
    feats.push(lineF([[lon, Math.max(s, -80)], [lon, Math.min(n, 84)]]));
  }
  // 纬向线（带边界）
  for (const lat of BAND_LATS) {
    if (lat >= s - 8 && lat <= n + 8) feats.push(lineF([[w, lat], [e, lat]]));
  }
  // GZD 标注（单元中心）
  for (let lon = Math.floor(w / 6) * 6; lon < e; lon += 6) {
    for (let bi = 0; bi < BAND_LATS.length - 1; bi++) {
      const la0 = BAND_LATS[bi], la1 = BAND_LATS[bi + 1];
      const cLat = (la0 + la1) / 2, cLon = lon + 3;
      if (cLat < s || cLat > n || cLon < w || cLon > e) continue;
      const r = parseMGRS(cLon, cLat);
      if (r) feats.push(labelF([cLon, cLat], r.gzd));
    }
  }
  return { type: "FeatureCollection", features: feats };
}

// ── MGRS 方格（按缩放自适应：100km → 10km → 1km）──────────────────────────────
function buildMGRS(b: maplibregl.LngLatBounds, zoom: number): FC {
  if (zoom < 7) return { type: "FeatureCollection", features: [] };
  // 动态格网间距
  const gridM = zoom >= 12 ? 1000 : zoom >= 9 ? 10000 : 100000;
  const sampleM = Math.max(500, gridM / 10);  // 反算采样步长（保证线条平滑）
  const labelGrid = 100000;                    // 仅在 100km 单元标注，避免拥挤

  const west = b.getWest(), east = b.getEast();
  const south = Math.max(-80, b.getSouth()), north = Math.min(84, b.getNorth());
  const feats: GeoJSON.Feature[] = [];
  const z0 = utmZone(west), z1 = utmZone(east);
  const zones: number[] = [];
  for (let z = z0; z <= z1 && zones.length < 4; z++) zones.push(z);
  const northern = (north + south) / 2 >= 0;
  let lineBudget = 1200; // 防爆量

  for (const zone of zones) {
    const zlonW = (zone - 1) * 6 - 180, zlonE = zlonW + 6;
    const wlon = Math.max(west, zlonW), elon = Math.min(east, zlonE);
    if (elon <= wlon) continue;

    const samples = [];
    for (const la of [south, (south + north) / 2, north])
      for (const lo of [wlon, (wlon + elon) / 2, elon])
        samples.push(latLonToUTM(la, lo, zone));
    const Emin = Math.max(100000, Math.min(...samples.map((s) => s.easting)));
    const Emax = Math.min(900000, Math.max(...samples.map((s) => s.easting)));
    const Nmin = Math.min(...samples.map((s) => s.northing));
    const Nmax = Math.max(...samples.map((s) => s.northing));
    if (Emax <= Emin || Nmax <= Nmin) continue;

    for (let E = Math.ceil(Emin / gridM) * gridM; E <= Emax && lineBudget > 0; E += gridM, lineBudget--) {
      const pts: number[][] = [];
      for (let N = Nmin; N <= Nmax; N += sampleM) {
        const ll = utmToLatLon(E, N, zone, northern);
        if (ll[0] >= zlonW - 0.3 && ll[0] <= zlonE + 0.3) pts.push(ll);
      }
      if (pts.length > 1) feats.push(lineF(pts));
    }
    for (let N = Math.ceil(Nmin / gridM) * gridM; N <= Nmax && lineBudget > 0; N += gridM, lineBudget--) {
      const pts: number[][] = [];
      for (let E = Emin; E <= Emax; E += sampleM) pts.push(utmToLatLon(E, N, zone, northern));
      if (pts.length > 1) feats.push(lineF(pts));
    }
    // 100km 方格标注（仅在显示 100km 时；更细级别不标注以保持简洁）
    if (gridM === labelGrid) {
      for (let E = Math.floor(Emin / labelGrid) * labelGrid; E < Emax; E += labelGrid) {
        for (let N = Math.floor(Nmin / labelGrid) * labelGrid; N < Nmax; N += labelGrid) {
          const ll = utmToLatLon(E + 50000, N + 50000, zone, northern);
          if (ll[1] < south || ll[1] > north || ll[0] < wlon || ll[0] > elon) continue;
          const r = parseMGRS(ll[0], ll[1]);
          if (r) feats.push(labelF(ll, r.sq));
        }
      }
    }
  }
  return { type: "FeatureCollection", features: feats };
}

// ── 图层装配 ──────────────────────────────────────────────────────────────────
interface GridDef {
  id: string; lineColor: string; lineWidth: number; lineOpacity: number;
  labelColor: string; labelSize: number; labelOpacity: number; dash?: number[];
  build: (b: maplibregl.LngLatBounds, z: number) => FC;
}
const GRIDS: Record<string, GridDef> = {
  // 经纬网：克制冷灰蓝
  "grid-geo":  { id: "grid-geo", lineColor: "#4a6580", lineWidth: 0.5, lineOpacity: 0.35,
                 labelColor: "#6e90ad", labelSize: 9, labelOpacity: 0.7, build: buildGeo },
  // GZD 分区：暗金，低调（避免抢眼）
  "grid-utm":  { id: "grid-utm", lineColor: "#cc9933", lineWidth: 0.7, lineOpacity: 0.4,
                 labelColor: "#cc9933", labelSize: 10, labelOpacity: 0.6, build: buildGZD },
  // MGRS 方格：暗绿虚线，极克制
  "grid-mgrs": { id: "grid-mgrs", lineColor: "#6f9a72", lineWidth: 0.5, lineOpacity: 0.32,
                 labelColor: "#8fb892", labelSize: 9, labelOpacity: 0.55, dash: [3, 2], build: buildMGRS },
};

function srcId(g: string) { return `${g}-src`; }
function lineId(g: string) { return `${g}-line`; }
function lblId(g: string) { return `${g}-label`; }

export default function GraticuleLayer() {
  const map = useMap();
  const activeIds = useMapStore((s) => s.activeLayerIds);
  const idsRef = useRef(activeIds); idsRef.current = activeIds;
  const lastKeyRef = useRef<string>("");

  // withData=true 时才重算并刷新网格数据（仅 moveend / 开关变化）；
  // idle/styledata 仅做"补建缺失图层",不调用 setData，避免触发 render→idle→setData 死循环导致闪烁。
  const reconcile = useCallback((withData = false) => {
    if (!map) return;
    const styleReady = map.isStyleLoaded();
    const b = map.getBounds();
    const z = map.getZoom();

    // 视野/缩放/开关 的变化签名：用于跳过无变化的重算
    const viewKey = `${Array.from(idsRef.current).filter((i) => i.startsWith("grid-")).sort().join(",")}|`
      + `${b.getWest().toFixed(2)},${b.getSouth().toFixed(2)},${b.getEast().toFixed(2)},${b.getNorth().toFixed(2)}|${z.toFixed(2)}`;
    const changed = viewKey !== lastKeyRef.current;
    if (withData && changed) lastKeyRef.current = viewKey;

    for (const key of Object.keys(GRIDS)) {
      const def = GRIDS[key];
      const on = idsRef.current.has(key);
      const hasSrc = !!map.getSource(srcId(key));

      if (!on) {
        if (map.getLayer(lblId(key))) map.removeLayer(lblId(key));
        if (map.getLayer(lineId(key))) map.removeLayer(lineId(key));
        if (hasSrc) map.removeSource(srcId(key));
        continue;
      }

      if (!hasSrc) {
        if (!styleReady) continue;
        try {
          map.addSource(srcId(key), { type: "geojson", data: def.build(b, z) });
          map.addLayer({
            id: lineId(key), type: "line", source: srcId(key),
            filter: ["==", ["geometry-type"], "LineString"],
            paint: {
              "line-color": def.lineColor,
              "line-width": def.lineWidth,
              "line-opacity": def.lineOpacity,
              ...(def.dash ? { "line-dasharray": def.dash } : {}),
            },
          });
          map.addLayer({
            id: lblId(key), type: "symbol", source: srcId(key),
            filter: ["==", ["geometry-type"], "Point"],
            layout: {
              "text-field": ["get", "t"],
              "text-font": ["Open Sans Regular", "Arial Unicode MS Regular"],
              "text-size": def.labelSize,
              "symbol-placement": "point",
              "text-allow-overlap": false,
            },
            paint: {
              "text-color": def.labelColor,
              "text-opacity": def.labelOpacity,
              "text-halo-color": "rgba(0,0,0,0.7)",
              "text-halo-width": 1,
            },
          });
        } catch { /* */ }
      } else if (withData && changed) {
        (map.getSource(srcId(key)) as maplibregl.GeoJSONSource).setData(def.build(b, z));
      }
    }
  }, [map]);

  // 结构性、幂等的那一半（withData=false：只补建缺失图层，不触发 setData）
  // 交给中央调度器；带数据重算的那一半仍由 moveend 直接触发。
  const reconcileStatic = useCallback(() => reconcile(false), [reconcile]);
  useReconcile(map, reconcileStatic);

  useEffect(() => {
    if (!map) return;
    const onMove = () => reconcile(true);    // 视野变了 → 重算数据
    reconcile(true);
    map.on("moveend", onMove);
    return () => {
      map.off("moveend", onMove);
      for (const key of Object.keys(GRIDS)) {
        try {
          if (map.getLayer(lblId(key))) map.removeLayer(lblId(key));
          if (map.getLayer(lineId(key))) map.removeLayer(lineId(key));
          if (map.getSource(srcId(key))) map.removeSource(srcId(key));
        } catch { /* */ }
      }
    };
  }, [map, reconcile]);

  useEffect(() => { reconcile(true); }, [activeIds, reconcile]);

  return null;
}
