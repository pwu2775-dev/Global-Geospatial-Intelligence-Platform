/**
 * 会遇冲突预警（CPA/TCPA）——按当前航向/航速线性外推，找出正在收敛、
 * 会在阈值时间内进入危险距离的目标对（同域比对：航班-航班 或 船舶-船舶）。
 *
 * 与 DensityGrid 同构：直接读 dataStore 的当前视野目标，不发起任何新请求；
 * 纯本地计算，原生 MapLibre 图层渲染（连线 + 目标高亮环），不用 DOM 覆盖层。
 *
 * 局限（弹窗与面板必须保留披露）：纯线性外推，不代表真实避让意图或未来机动，
 * 仅供态势参考，不构成飞行/航行安全建议。
 */

import { useCallback, useEffect, useRef } from "react";
import maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useDataStore } from "../../store/dataStore";
import { useAnalysisStore, type ConflictPairSummary } from "../../store/analysisStore";
import { useReconcile } from "../../hooks/useReconcile";
import { esc } from "../../utils/html";
import { showSharedPopup, closeSharedPopup } from "../../utils/sharedPopup";
import { findConvergingPairs, type ConflictTarget } from "../../utils/conflictAnalysis";
import { styleReady } from "../../utils/styleReady";
import { currentLanguage } from "../../i18n/store";
import { fill, textOf } from "../../i18n/catalog";
import { P6A_MAP_POPUPS } from "../../i18n/catalogs/p6aMapPopups";

const tr = (id: string, values?: Record<string, string | number>): string =>
  fill(textOf(currentLanguage(), P6A_MAP_POPUPS[id], "p6aMapPopups", id, id), values ?? {});

const SRC = "ggip-conflict";
const L_LINE = "ggip-conflict-line";
const L_PT = "ggip-conflict-pt";
const OWNER = "conflict-warning";

const KNOT_TO_MS = 0.514444;
// 两两比对是 O(n²)：400 个目标已是 8 万次比对，前端一帧内可接受；
// 超出则提示缩小视野/切换图层，而不是悄悄算一部分误导用户。
const SAFE_MAX_TARGETS = 400;
const EMPTY_FC: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };

function severityColor(tcpaSeconds: number): string {
  if (tcpaSeconds <= 300) return "#ff3b30";      // 5 分钟内
  if (tcpaSeconds <= 600) return "#ff9500";      // 10 分钟内
  return "#ffd60a";
}

function fmtTcpa(seconds: number): string {
  const m = Math.floor(seconds / 60), s = Math.round(seconds % 60);
  return tr("conflictTcpa", { m, s });
}
function fmtCpa(meters: number): string {
  return meters >= 1000 ? `${(meters / 1000).toFixed(2)} km` : `${meters.toFixed(0)} m`;
}

export default function ConflictWarningLayer() {
  const map = useMap();
  const enabled = useAnalysisStore((s) => s.conflictEnabled);
  const domain = useAnalysisStore((s) => s.conflictDomain);
  const maxCpaKm = useAnalysisStore((s) => s.conflictMaxCpaKm);
  const maxTcpaMin = useAnalysisStore((s) => s.conflictMaxTcpaMin);
  const setStats = useAnalysisStore((s) => s.setConflictStats);
  const aircraft = useDataStore((s) => s.aircraft);
  const ships = useDataStore((s) => s.ships);

  const dataRef = useRef<GeoJSON.FeatureCollection>(EMPTY_FC);
  const pairsRef = useRef<ConflictPairSummary[]>([]);

  const remove = useCallback(() => {
    if (!map) return;
    for (const id of [L_PT, L_LINE]) if (map.getLayer(id)) map.removeLayer(id);
    if (map.getSource(SRC)) map.removeSource(SRC);
  }, [map]);

  const reconcile = useCallback(() => {
    if (!map) return;
    if (!enabled) { remove(); return; }
    if (!styleReady(map)) return;
    if (map.getSource(SRC)) return;

    map.addSource(SRC, { type: "geojson", data: dataRef.current });
    map.addLayer({
      id: L_LINE, type: "line", source: SRC,
      filter: ["==", ["geometry-type"], "LineString"],
      paint: {
        "line-color": ["get", "color"],
        "line-width": 2, "line-dasharray": [1.5, 1.5], "line-opacity": 0.85,
      },
    });
    map.addLayer({
      id: L_PT, type: "circle", source: SRC,
      filter: ["==", ["geometry-type"], "Point"],
      paint: {
        "circle-radius": 12, "circle-color": ["get", "color"],
        "circle-opacity": 0.18, "circle-stroke-color": ["get", "color"], "circle-stroke-width": 1.5,
      },
    });
  }, [map, enabled, remove]);

  const recompute = useCallback(() => {
    if (!enabled) return;
    const source = domain === "aircraft"
      ? aircraft
        .filter((a) => a.latitude != null && a.longitude != null && a.velocity != null && a.heading != null && !a.on_ground)
        .map((a): ConflictTarget => ({
          id: a.icao24, label: a.callsign?.trim() || a.icao24,
          lat: a.latitude, lon: a.longitude, speedMs: a.velocity as number, courseDeg: a.heading as number,
        }))
      : ships
        .filter((s) => s.sog != null && (s.cog != null || s.heading != null))
        .map((s): ConflictTarget => ({
          id: String(s.mmsi), label: s.name?.trim() || String(s.mmsi),
          lat: s.latitude, lon: s.longitude,
          speedMs: (s.sog as number) * KNOT_TO_MS, courseDeg: (s.cog ?? s.heading) as number,
        }));

    if (source.length > SAFE_MAX_TARGETS) {
      dataRef.current = EMPTY_FC; pairsRef.current = [];
      const src = map?.getSource(SRC) as maplibregl.GeoJSONSource | undefined;
      src?.setData(EMPTY_FC);
      setStats({ scannedCount: source.length, pairs: [], overflow: true });
      return;
    }

    const pairs = findConvergingPairs(source, {
      maxCpaMeters: maxCpaKm * 1000, maxTcpaSeconds: maxTcpaMin * 60, limit: 12,
    });

    const features: GeoJSON.Feature[] = [];
    const summaries: ConflictPairSummary[] = [];
    for (const pair of pairs) {
      const color = severityColor(pair.tcpaSeconds);
      const midpoint: [number, number] = [(pair.a.lon + pair.b.lon) / 2, (pair.a.lat + pair.b.lat) / 2];
      features.push({
        type: "Feature", properties: { color, cpaMeters: pair.cpaMeters, tcpaSeconds: pair.tcpaSeconds,
          aLabel: pair.a.label, bLabel: pair.b.label },
        geometry: { type: "LineString", coordinates: [[pair.a.lon, pair.a.lat], [pair.b.lon, pair.b.lat]] },
      });
      features.push({ type: "Feature", properties: { color }, geometry: { type: "Point", coordinates: [pair.a.lon, pair.a.lat] } });
      features.push({ type: "Feature", properties: { color }, geometry: { type: "Point", coordinates: [pair.b.lon, pair.b.lat] } });
      summaries.push({
        aId: pair.a.id, aLabel: pair.a.label, bId: pair.b.id, bLabel: pair.b.label,
        cpaMeters: pair.cpaMeters, tcpaSeconds: pair.tcpaSeconds, midpoint,
      });
    }

    dataRef.current = { type: "FeatureCollection", features };
    pairsRef.current = summaries;
    const src = map?.getSource(SRC) as maplibregl.GeoJSONSource | undefined;
    src?.setData(dataRef.current);
    setStats({ scannedCount: source.length, pairs: summaries, overflow: false });
  }, [map, enabled, domain, maxCpaKm, maxTcpaMin, aircraft, ships, setStats]);

  useReconcile(map, reconcile);

  useEffect(() => {
    if (!enabled) { setStats(null); remove(); return; }
    reconcile();
    recompute();
  }, [enabled, domain, maxCpaKm, maxTcpaMin, aircraft, ships, reconcile, recompute, remove, setStats]);

  useEffect(() => {
    if (!map) return;
    const onClick = (e: maplibregl.MapLayerMouseEvent) => {
      const f = e.features?.[0]; if (!f) return;
      const p = f.properties as any;
      showSharedPopup(map, e.lngLat, `
        <div class="ggip-popup-inner">
          <div class="popup-title">${tr("conflictTitle")}</div>
          <div class="row"><span class="label">${tr("conflictLabelA")}</span><span class="val">${esc(p.aLabel)}</span></div>
          <div class="row"><span class="label">${tr("conflictLabelB")}</span><span class="val">${esc(p.bLabel)}</span></div>
          <div class="row"><span class="label">${tr("conflictLabelCpa")}</span><span class="val">${esc(fmtCpa(Number(p.cpaMeters)))}</span></div>
          <div class="row"><span class="label">${tr("conflictLabelTcpa")}</span><span class="val">${esc(fmtTcpa(Number(p.tcpaSeconds)))}</span></div>
          <div style="margin-top:5px;font-size:9px;line-height:1.5;opacity:.55">
            ${tr("conflictDisclaimer1")}
            ${tr("conflictDisclaimer2")}
          </div>
        </div>`, OWNER, { offset: 10, maxWidth: "260px" });
    };
    map.on("click", L_LINE, onClick);
    return () => { map.off("click", L_LINE, onClick); closeSharedPopup(OWNER); };
  }, [map]);

  useEffect(() => () => { closeSharedPopup(OWNER); }, []);

  return null;
}
