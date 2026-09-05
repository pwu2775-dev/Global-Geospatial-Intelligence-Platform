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
import { latLonToUTM, utmToLatLon, utmZone } from "../../utils/utm";

// ── 标注格式 ──────────────────────────────────────────────────────────────────
export function geoStep(zoom: number): number {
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
const lineF = (coords: number[][], major = false, t?: string): GeoJSON.Feature =>
  ({ type: "Feature", geometry: { type: "LineString", coordinates: coords }, properties: { major, ...(t ? { t } : {}) } });
const labelF = (coord: number[], t: string, major = false): GeoJSON.Feature =>
  ({ type: "Feature", geometry: { type: "Point", coordinates: coord }, properties: { t, major } });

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
// 度数标注直接挂在线要素自身的属性上，用 symbol-placement:"line" 让 MapLibre
// 沿可见线段原生跟随缩放/平移连续重排——而不是我们手算一个"离视野角落 2%"的
// 定点坐标（那样每次 moveend 视野一变该点就整体跳动，缩放时观感是"卡一下
// 再跳到新位置"，2026-09-05 用户反馈的不连贯正是这个根因）。
function buildGeo(b: maplibregl.LngLatBounds, zoom: number): FC {
  const step = geoStep(zoom);
  const w = b.getWest(), e = b.getEast();
  const s = Math.max(-85, b.getSouth()), n = Math.min(85, b.getNorth());
  const feats: GeoJSON.Feature[] = [];
  let count = 0;
  for (let lon = Math.ceil(w / step) * step; lon <= e && count < 250; lon += step, count++) {
    const major = Math.abs(lon) < step / 1000; // 本初子午线
    feats.push(lineF([[lon, s], [lon, n]], major, fmtDeg(lon, false)));
  }
  for (let lat = Math.ceil(s / step) * step; lat <= n && count < 500; lat += step, count++) {
    const major = Math.abs(lat) < step / 1000; // 赤道
    feats.push(lineF([[w, lat], [e, lat]], major, fmtDeg(lat, true)));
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
  // 赤道/本初子午线等主线的加粗高亮（仅 grid-geo 使用，其余网格不设置则退化为普通线）
  majorLineColor?: string; majorLineWidth?: number; majorLineOpacity?: number;
  // "line"：标注挂在线要素上，沿可见线段原生跟随（grid-geo 用，见 buildGeo 顶部注释）
  // 缺省（"point"）：标注是独立的点要素，定位在区块中心（grid-utm/grid-mgrs 用）
  labelPlacement?: "line" | "point";
  build: (b: maplibregl.LngLatBounds, z: number) => FC;
}
const GRIDS: Record<string, GridDef> = {
  // 经纬网：加粗到可辨识的线宽/不透明度，赤道与本初子午线额外高亮作为定位基准
  "grid-geo":  { id: "grid-geo", lineColor: "#6f9bc2", lineWidth: 0.8, lineOpacity: 0.55,
                 labelColor: "#bcd6ec", labelSize: 10, labelOpacity: 0.9,
                 majorLineColor: "#a9cdec", majorLineWidth: 1.4, majorLineOpacity: 0.8,
                 labelPlacement: "line", build: buildGeo },
  // GZD 分区：暗金，比经纬网略粗以示"更粗一级的分区"，但原 0.7px/0.4 不透明度
  // 跟经纬网当初一样接近亚像素级、实际近乎不可见，同一轮一并加粗提亮
  "grid-utm":  { id: "grid-utm", lineColor: "#cc9933", lineWidth: 1.0, lineOpacity: 0.6,
                 labelColor: "#e0b050", labelSize: 10, labelOpacity: 0.78, build: buildGZD },
  // MGRS 方格：暗绿虚线，仍保持比经纬网/GZD更克制的视觉层级，但同样修正到可辨识的量级
  "grid-mgrs": { id: "grid-mgrs", lineColor: "#6f9a72", lineWidth: 0.75, lineOpacity: 0.5,
                 labelColor: "#a8d4ac", labelSize: 10, labelOpacity: 0.72, dash: [3, 2], build: buildMGRS },
};

function srcId(g: string) { return `${g}-src`; }
function lineId(g: string) { return `${g}-line`; }
function lblId(g: string) { return `${g}-label`; }

// 密度分档：判断"当前视野的网格间距是否变了"，只有分档变化或视野超出
// 已建数据的缓冲范围时才需要重建；同一分档内的小幅缩放/平移可以直接跳过。
export function densityBucket(key: string, z: number): number {
  if (key === "grid-geo") return geoStep(z);
  if (key === "grid-mgrs") return z < 7 ? -1 : z >= 12 ? 1000 : z >= 9 ? 10000 : 100000;
  return 0; // grid-utm（GZD 6°×8°）不随缩放变化
}

// 建库时按当前视野外扩一圈缓冲区（经纬各外扩视野宽高的 60%）。这样缩小地图
// 或平移到缓冲区内时，需要的网格线其实已经在已建数据里，可以跳过整体重建
// ——否则每次都拿"恰好当前视野"重建，新显露的区域在下一次 setData 之前完全
// 没有网格，一 setData 就整片突然冒出来，观感生硬且伴随明显卡顿
// （2026-09-05 用户反馈）。
export function padBounds(b: maplibregl.LngLatBounds, factor = 0.6): maplibregl.LngLatBounds {
  const w = b.getWest(), e = b.getEast(), s = b.getSouth(), n = b.getNorth();
  const padLon = (e - w) * factor, padLat = (n - s) * factor;
  return new maplibregl.LngLatBounds(
    [w - padLon, Math.max(-90, s - padLat)],
    [e + padLon, Math.min(90, n + padLat)],
  );
}

interface BuiltExtent { west: number; east: number; south: number; north: number; bucket: number }

export default function GraticuleLayer() {
  const map = useMap();
  const activeIds = useMapStore((s) => s.activeLayerIds);
  const idsRef = useRef(activeIds); idsRef.current = activeIds;
  const builtRef = useRef<Record<string, BuiltExtent>>({});

  // withData=true 时才重算并刷新网格数据（仅 moveend / 开关变化）；
  // idle/styledata 仅做"补建缺失图层",不调用 setData，避免触发 render→idle→setData 死循环导致闪烁。
  const reconcile = useCallback((withData = false) => {
    if (!map) return;
    const b = map.getBounds();
    const z = map.getZoom();
    const w = b.getWest(), e = b.getEast(), s = b.getSouth(), n = b.getNorth();

    for (const key of Object.keys(GRIDS)) {
      const def = GRIDS[key];
      const on = idsRef.current.has(key);
      const hasSrc = !!map.getSource(srcId(key));

      if (!on) {
        if (map.getLayer(lblId(key))) map.removeLayer(lblId(key));
        if (map.getLayer(lineId(key))) map.removeLayer(lineId(key));
        if (hasSrc) map.removeSource(srcId(key));
        delete builtRef.current[key];
        continue;
      }

      const bucket = densityBucket(key, z);
      const last = builtRef.current[key];
      const withinBuilt = !!last && last.bucket === bucket
        && w >= last.west && e <= last.east && s >= last.south && n <= last.north;

      if (!hasSrc) {
        // 刻意不用 map.isStyleLoaded() 当挂载门：地形/卫星瓦片持续流式加载期间
        // 它会长期为 false，饿死这里的挂载（本项目已多次踩过这坑，见
        // EarthquakeLayer.tsx 等同类修复）。直接尝试 add，失败就等下一次
        // styledata/idle 重试，幂等自愈。
        try {
          const padded = padBounds(b);
          map.addSource(srcId(key), { type: "geojson", data: def.build(padded, z) });
          builtRef.current[key] = {
            west: padded.getWest(), east: padded.getEast(),
            south: padded.getSouth(), north: padded.getNorth(), bucket,
          };
          const isMajor: any = ["==", ["get", "major"], true];
          map.addLayer({
            id: lineId(key), type: "line", source: srcId(key),
            filter: ["==", ["geometry-type"], "LineString"],
            paint: {
              "line-color": def.majorLineColor ? ["case", isMajor, def.majorLineColor, def.lineColor] : def.lineColor,
              "line-width": def.majorLineWidth ? ["case", isMajor, def.majorLineWidth, def.lineWidth] : def.lineWidth,
              "line-opacity": def.majorLineOpacity ? ["case", isMajor, def.majorLineOpacity, def.lineOpacity] : def.lineOpacity,
              ...(def.dash ? { "line-dasharray": def.dash } : {}),
            },
          });
          const linePlacement = def.labelPlacement === "line";
          map.addLayer({
            id: lblId(key), type: "symbol", source: srcId(key),
            filter: linePlacement ? ["==", ["geometry-type"], "LineString"] : ["==", ["geometry-type"], "Point"],
            layout: {
              "text-field": ["get", "t"],
              "text-font": ["Open Sans Regular", "Arial Unicode MS Regular"],
              "text-size": def.majorLineWidth ? ["case", isMajor, def.labelSize + 1, def.labelSize] : def.labelSize,
              "symbol-placement": linePlacement ? "line" : "point",
              // 沿线重复标注：可见线段每约 220px 重复一次度数，保证放大后线段变长
              // 时随处可读，而不是只在视野角落放一个孤零零的定点标注。
              ...(linePlacement ? { "symbol-spacing": 220, "text-rotation-alignment": "viewport", "text-pitch-alignment": "viewport" } : {}),
              // 三种坐标网格标注都是导航参考，一律允许压盖底图地名/其他要素标注——
              // 否则放大后会被更高优先级的地名标注挤掉，读不到度数/分区号
              // （2026-09-05 用户反馈，最初只给经纬网修了，GZD/MGRS 同样的根因一并修）。
              "text-allow-overlap": true,
              "text-ignore-placement": true,
            },
            paint: {
              "text-color": def.labelColor,
              "text-opacity": def.labelOpacity,
              "text-halo-color": "rgba(0,0,0,0.85)",
              "text-halo-width": 1.4,
            },
          });
        } catch { /* 样式尚未就绪：下次 reconcile 再试 */ }
      } else if (withData && !withinBuilt) {
        const padded = padBounds(b);
        (map.getSource(srcId(key)) as maplibregl.GeoJSONSource).setData(def.build(padded, z));
        builtRef.current[key] = {
          west: padded.getWest(), east: padded.getEast(),
          south: padded.getSouth(), north: padded.getNorth(), bucket,
        };
      }
    }
  }, [map]);

  // 结构性、幂等的那一半（withData=false：只补建缺失图层，不触发 setData）
  // 交给中央调度器；带数据重算的那一半仍由 moveend 直接触发。
  const reconcileStatic = useCallback(() => reconcile(false), [reconcile]);
  useReconcile(map, reconcileStatic);

  useEffect(() => {
    if (!map) return;
    // 连续滚轮缩放会连续触发多次 moveend，每次都全量重算+setData 容易让每一次
    // 滚动都"卡一下"；用短防抖合并到停下后再重算一次（2026-09-05 用户反馈）。
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;
    const onMove = () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => reconcile(true), 120);
    };
    reconcile(true);
    map.on("moveend", onMove);
    return () => {
      if (debounceTimer) clearTimeout(debounceTimer);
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
