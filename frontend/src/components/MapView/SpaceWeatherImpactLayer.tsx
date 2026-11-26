/**
 * 空间天气对地球的影响（地球地图）：
 *  · space-hf-absorption：短波吸收（D-RAP 公式，按 GOES X 射线通量与太阳天顶角逐格计算）；
 *    开着广电「HF 接收机」图层时，落在吸收区（受影响频率 ≥ 5 MHz）的接收机加红圈。
 *  · space-aurora-kp：按 Kp 估算的极光赤道向边界（地磁坐标，偶极近似）、等离子体层顶足点（按前 24 小时最大 Kp）；
 *    SEP 事件期间加画极盖吸收区（地磁纬度 ≥ 60°）。
 *  · 从太阳系工作区「地球影响」跳来时：顶部横幅显示事件、影响时刻与当时的 R/G 等级，并可「在太阳系中查看来源」。
 * 实时模式用当前时间，5 分钟刷新；事件模式固定在请求的时刻。
 */

import { useCallback, useEffect, useRef, useState } from "react";
import maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useMapStore } from "../../store/mapStore";
import { useSpaceWeatherStore } from "../../store/spaceWeatherStore";
import { openSolarEvent } from "../../store/solarLinkStore";
import apiClient from "../../api/client";
import { useReconcile } from "../../hooks/useReconcile";
import { styleReady } from "../../utils/styleReady";
import { subsolarPoint } from "../../utils/terminatorBands";
import {
  auroraBoundaryLines, drapHaf, fluxToClass, gScale, geomagToGeo, rScale, scaleLabel, zenithDeg,
} from "../../utils/spaceWeatherEffects";
import { HF_SRC } from "./HFReceiverLayer";
import { footprintMlat, plasmapauseL } from "../../utils/magnetosphere";
import { useCatalog } from "../../i18n/catalog";
import { P6A_MAP_POPUPS } from "../../i18n/catalogs/p6aMapPopups";
import { useLanguageStore } from "../../i18n/store";

export const HF_LAYER_ID = "space-hf-absorption";
export const KP_LAYER_ID = "space-aurora-kp";
const HF_SRC_ID = "ggip-hfabs-src", HF_FILL = "ggip-hfabs-fill";
const RX_SRC = "ggip-hfabs-rx-src", RX_LYR = "ggip-hfabs-rx";
const KP_SRC = "ggip-aurorakp-src", KP_LINE = "ggip-aurorakp-line", PCA_FILL = "ggip-aurorakp-pca", LPP_LINE = "ggip-aurorakp-lpp";
const CELL = 3;           // 网格 3°
const AFFECTED_MHZ = 5;
const EMPTY: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };

export const HAF_STOPS: [number, string][] = [[1, "#3b2a5e"], [5, "#6d2f8f"], [10, "#c0397b"], [20, "#f06b3c"], [30, "#ffd23f"]];

/** 逐格受影响最高频率（MHz）多边形，只输出 > 0.5 MHz 的格子。 */
export function hfGrid(flux: number, ms: number): GeoJSON.FeatureCollection {
  const sub = subsolarPoint(ms);
  const feats: GeoJSON.Feature[] = [];
  for (let lat = -90; lat < 90; lat += CELL) {
    for (let lon = -180; lon < 180; lon += CELL) {
      const f = drapHaf(flux, zenithDeg(lat + CELL / 2, lon + CELL / 2, sub));
      if (f <= 0.5) continue;
      feats.push({
        type: "Feature", properties: { f: Math.round(f * 10) / 10 },
        geometry: { type: "Polygon", coordinates: [[[lon, lat], [lon + CELL, lat], [lon + CELL, lat + CELL], [lon, lat + CELL], [lon, lat]]] },
      });
    }
  }
  return { type: "FeatureCollection", features: feats };
}

/** 地磁纬度 ±mlat 的两条等值线（地理坐标折线）。 */
function mlatLines(mlat: number): [number, number][][] {
  const n: [number, number][] = [], s: [number, number][] = [];
  for (let i = 0; i <= 144; i++) {
    const a = geomagToGeo(mlat, -180 + i * 2.5), b = geomagToGeo(-mlat, -180 + i * 2.5);
    n.push([a.lon, a.lat]); s.push([b.lon, b.lat]);
  }
  return [n, s];
}

/**
 * 极光边界线（南北各一条）、等离子体层顶足点（Carpenter & Anderson 1992，按前 24 小时最大 Kp；偶极场线 cos²λ = 1/L）
 * 与可选的极盖吸收区（地磁纬度 ≥ 60° 的两个极冠）。
 */
export function kpOverlay(kp: number, pca: boolean, kpMax24: number | null = null): GeoJSON.FeatureCollection {
  const { north, south } = auroraBoundaryLines(kp);
  const feats: GeoJSON.Feature[] = [
    { type: "Feature", properties: { kind: "aurora" }, geometry: { type: "LineString", coordinates: north } },
    { type: "Feature", properties: { kind: "aurora" }, geometry: { type: "LineString", coordinates: south } },
  ];
  if (kpMax24 != null) {
    const L = plasmapauseL(kpMax24);
    for (const line of mlatLines(footprintMlat(L))) {
      feats.push({ type: "Feature", properties: { kind: "lpp", L: Math.round(L * 10) / 10 }, geometry: { type: "LineString", coordinates: line } });
    }
  }
  if (pca) {
    for (const sign of [1, -1]) {
      const ring: [number, number][] = [];
      for (let i = 0; i <= 72; i++) { const p = geomagToGeo(60 * sign, -180 + i * 5); ring.push([p.lon, p.lat]); }
      // 极冠跨日界线：按经度排序后补到极点，MapLibre 才能正确填充
      ring.sort((a, b) => a[0] - b[0]);
      const pole = 90 * sign;
      const poly = [[-180, pole], ...ring, [180, pole], [-180, pole]] as [number, number][];
      feats.push({ type: "Feature", properties: { kind: "pca" }, geometry: { type: "Polygon", coordinates: [poly] } });
    }
  }
  return { type: "FeatureCollection", features: feats };
}

function firstSymbolId(map: maplibregl.Map): string | undefined {
  try { for (const l of map.getStyle().layers ?? []) if (l.type === "symbol") return l.id; } catch { /* */ }
  return undefined;
}

interface Reading { ms: number; flux: number | null; fluxApprox: boolean; kp: number | null; kpMax24: number | null }

export default function SpaceWeatherImpactLayer() {
  const map = useMap();
  const language = useLanguageStore((s) => s.language);
  const tx = useCatalog(P6A_MAP_POPUPS, "p6aMapPopups");
  const hfOn = useMapStore((s) => s.activeLayerIds.has(HF_LAYER_ID));
  const kpOn = useMapStore((s) => s.activeLayerIds.has(KP_LAYER_ID));
  const request = useSpaceWeatherStore((s) => s.earthImpact);
  const [reading, setReading] = useState<Reading | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const dataRef = useRef<{ hf: GeoJSON.FeatureCollection; kp: GeoJSON.FeatureCollection; rx: GeoJSON.FeatureCollection }>({ hf: EMPTY, kp: EMPTY, rx: EMPTY });

  // 事件请求：自动打开相应图层（只开不关）
  useEffect(() => {
    if (!request) return;
    const st = useMapStore.getState();
    const want = request.kind === "flare" ? [HF_LAYER_ID] : [KP_LAYER_ID];
    for (const id of want) if (!st.activeLayerIds.has(id)) st.toggleLayer(id);
  }, [request]);

  // 取当时的 X 射线通量与 Kp
  const load = useCallback(async () => {
    const ms = request?.epochMs ?? Date.now();
    const at = new Date(ms).toISOString();
    const [x, c] = await Promise.allSettled([
      apiClient.get("/space/solar-system/heliosphere/xray", { params: { at } }),
      apiClient.get("/space/solar-system/heliosphere/conditions", {
        params: { start: new Date(ms - 24 * 3_600_000).toISOString(), end: new Date(ms + 3_600_000).toISOString() },
      }),
    ]);
    let kp: number | null = null, kpMax24: number | null = null;
    if (c.status === "fulfilled") {
      let best = Infinity;
      for (const r of c.value.data.rows ?? []) {
        const t = Date.parse(r.time);
        const dt = Math.abs(t - ms);
        if (r.kp != null && dt < best) { best = dt; kp = r.kp; }
        if (r.kp != null && t <= ms) kpMax24 = Math.max(kpMax24 ?? 0, r.kp);
      }
    }
    const flux = x.status === "fulfilled" ? x.value.data.flux ?? null : null;
    setErr(x.status === "rejected" && c.status === "rejected" ? tx("swxUnavailable") : null);
    setReading({ ms, flux, fluxApprox: x.status === "fulfilled" ? !!x.value.data.approx : false, kp, kpMax24 });
  }, [request, tx]);

  useEffect(() => {
    if (!hfOn && !kpOn && !request) return;
    void load();
    if (request) return;                                         // 事件模式固定时刻
    const t = setInterval(() => { if (!document.hidden) void load(); }, 300_000);
    return () => clearInterval(t);
  }, [hfOn, kpOn, request, load]);

  const reconcile = useCallback(() => {
    if (!map || !styleReady(map)) return;
    const st = useMapStore.getState().activeLayerIds;
    const before = firstSymbolId(map);
    const hf = st.has(HF_LAYER_ID), kp = st.has(KP_LAYER_ID);
    if (!hf) {
      for (const l of [RX_LYR, HF_FILL]) if (map.getLayer(l)) map.removeLayer(l);
      for (const s of [RX_SRC, HF_SRC_ID]) if (map.getSource(s)) map.removeSource(s);
    } else {
      if (!map.getSource(HF_SRC_ID)) map.addSource(HF_SRC_ID, { type: "geojson", data: dataRef.current.hf });
      if (!map.getLayer(HF_FILL)) map.addLayer({
        id: HF_FILL, type: "fill", source: HF_SRC_ID,
        paint: {
          "fill-color": ["interpolate", ["linear"], ["get", "f"], ...HAF_STOPS.flat()] as never,
          "fill-opacity": ["interpolate", ["linear"], ["get", "f"], 0.5, 0.08, 5, 0.32, 20, 0.5],
          "fill-antialias": false,
        },
      }, before);
      if (!map.getSource(RX_SRC)) map.addSource(RX_SRC, { type: "geojson", data: dataRef.current.rx });
      if (!map.getLayer(RX_LYR)) map.addLayer({
        id: RX_LYR, type: "circle", source: RX_SRC,
        paint: { "circle-radius": 8, "circle-color": "rgba(0,0,0,0)", "circle-stroke-color": "#ff4d4f", "circle-stroke-width": 2 },
      });
    }
    if (!kp) {
      for (const l of [LPP_LINE, KP_LINE, PCA_FILL]) if (map.getLayer(l)) map.removeLayer(l);
      if (map.getSource(KP_SRC)) map.removeSource(KP_SRC);
    } else {
      if (!map.getSource(KP_SRC)) map.addSource(KP_SRC, { type: "geojson", data: dataRef.current.kp });
      if (!map.getLayer(PCA_FILL)) map.addLayer({
        id: PCA_FILL, type: "fill", source: KP_SRC, filter: ["==", ["get", "kind"], "pca"],
        paint: { "fill-color": "#c084fc", "fill-opacity": 0.18 },
      }, before);
      if (!map.getLayer(KP_LINE)) map.addLayer({
        id: KP_LINE, type: "line", source: KP_SRC, filter: ["==", ["get", "kind"], "aurora"],
        paint: { "line-color": "#5dff9a", "line-width": 2, "line-dasharray": [3, 2] },
      });
      if (!map.getLayer(LPP_LINE)) map.addLayer({
        id: LPP_LINE, type: "line", source: KP_SRC, filter: ["==", ["get", "kind"], "lpp"],
        paint: { "line-color": "#f8fafc", "line-width": 1.4, "line-opacity": 0.8, "line-dasharray": [1, 2] },
      });
    }
  }, [map]);
  useReconcile(map, reconcile);

  // 读数 → 数据
  useEffect(() => {
    if (!map || !reading) return;
    const hf = reading.flux ? hfGrid(reading.flux, reading.ms) : EMPTY;
    const kp = reading.kp != null ? kpOverlay(reading.kp, request?.kind === "sep", reading.kpMax24) : EMPTY;
    let rx: GeoJSON.FeatureCollection = EMPTY;
    if (reading.flux && map.getSource(HF_SRC)) {
      const sub = subsolarPoint(reading.ms);
      const feats = map.querySourceFeatures(HF_SRC).filter((f) => {
        const [lon, lat] = (f.geometry as GeoJSON.Point).coordinates;
        return drapHaf(reading.flux!, zenithDeg(lat, lon, sub)) >= AFFECTED_MHZ;
      });
      rx = { type: "FeatureCollection", features: feats.map((f) => ({ type: "Feature", geometry: f.geometry as GeoJSON.Point, properties: {} })) };
    }
    dataRef.current = { hf, kp, rx };
    reconcile();
    (map.getSource(HF_SRC_ID) as maplibregl.GeoJSONSource | undefined)?.setData(hf);
    (map.getSource(KP_SRC) as maplibregl.GeoJSONSource | undefined)?.setData(kp);
    (map.getSource(RX_SRC) as maplibregl.GeoJSONSource | undefined)?.setData(rx);
  }, [map, reading, request, reconcile, hfOn, kpOn]);

  if (!request) return null;
  const r = reading;
  const rs = rScale(r?.flux ?? null), gs = gScale(r?.kp ?? null);
  return (
    <div className="ggip-swx-banner" role="status">
      <div className="ggip-swx-banner-head">
        <strong>{tx("swxTitle", { label: request.label })}</strong>
        <button aria-label={tx("swxClose")} onClick={() => useSpaceWeatherStore.getState().requestEarthImpact(null)}>✕</button>
      </div>
      <div className="ggip-swx-banner-body">
        <span>{tx("swxEpoch", { time: new Date(request.epochMs).toISOString().slice(0, 16).replace("T", " ") })}</span>
        {r?.flux != null && <span>{tx("swxXray", { value: `${fluxToClass(r.flux)}${r.fluxApprox ? tx("swxFlareApprox") : ""} · ${scaleLabel("R", rs, language)}` })}</span>}
        {r?.kp != null && <span>Kp {r.kp.toFixed(1)} · {scaleLabel("G", gs, language)}</span>}
        {r?.kpMax24 != null && <span>{tx("swxPlasmapause", { l: plasmapauseL(r.kpMax24).toFixed(1) })}</span>}
        {err && <span className="is-error">{err}</span>}
      </div>
      <div className="ggip-swx-banner-foot">
        <span>{tx("swxFootnote")}</span>
        <button onClick={() => openSolarEvent(request.sourceMs, request.eventId)}>{tx("swxOpenSource")}</button>
      </div>
    </div>
  );
}
