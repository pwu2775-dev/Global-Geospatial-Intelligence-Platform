/**
 * 海运战略要冲图层（海事 AIS 态势增强）：
 *  - 静态要冲位置(后端 /osint/chokepoints) + 实时叠加附近 AIS 船舶计数(复用 dataStore.ships)
 *  - 按风险等级着色，标注"名称(N船)"，点击弹窗显示风险/通行量/实时船数
 * 稳定订阅 + 幂等协调；船舶数据更新时刷新计数。
 */

import { useEffect, useRef, useCallback } from "react";
import maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useMapStore } from "../../store/mapStore";
import { useDataStore } from "../../store/dataStore";
import { esc, row } from "../../utils/html";
import { showSharedPopup, closeSharedPopup } from "../../utils/sharedPopup";
import { useReconcile } from "../../hooks/useReconcile";
import { styleReady } from "../../utils/styleReady";
import { currentLanguage } from "../../i18n/store";
import { fill, textOf } from "../../i18n/catalog";
import { P6A_MAP_POPUPS } from "../../i18n/catalogs/p6aMapPopups";

const tr = (id: string, values?: Record<string, string | number>): string =>
  fill(textOf(currentLanguage(), P6A_MAP_POPUPS[id], "p6aMapPopups", id, id), values ?? {});

const API = ((import.meta as any).env?.VITE_API_BASE_URL || "/api/v1").replace(/\/$/, "");

const POPUP_OWNER = "chokepoint";
const SRC = "ggip-chokepoint-src";
const GLOW = "ggip-chokepoint-glow";
const DOT = "ggip-chokepoint-dot";
const LABEL = "ggip-chokepoint-label";
const ALL = [LABEL, DOT, GLOW];

const RISK_COLOR: any = ["match", ["get", "risk"],
  "critical", "#b10026", "high", "#e0301e", "elevated", "#e0902e", "moderate", "#e0c92e", "low", "#4fb46a", "#8a909a"];
const RISK_ZH: Record<string, string> = { critical: "chokeRiskCritical", high: "chokeRiskHigh", elevated: "chokeRiskElevated", moderate: "chokeRiskModerate", low: "chokeRiskLow" };

function distKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const dx = (lon1 - lon2) * Math.cos(((lat1 + lat2) / 2) * Math.PI / 180);
  const dy = lat1 - lat2;
  return Math.sqrt(dx * dx + dy * dy) * 111.32;
}

// 日度通行统计（/transport/chokepoints/daily，TTL 12h）：仅用于弹窗增强。
interface DailyChokepoint {
  n_total: number; n_container: number; n_tanker: number;
  capacity: number; utilization: number; date: string;
}
// 静态要冲名与日度表 portname 的归一化匹配键：小写去空格
const normName = (s: unknown): string => String(s ?? "").toLowerCase().replace(/\s+/g, "");

export default function ChokepointLayer() {
  const map = useMap();
  const on = useMapStore((s) => s.activeLayerIds.has("routes-chokepoints"));
  const onRef = useRef(on); onRef.current = on;
  const ships = useDataStore((s) => s.ships);
  const baseRef = useRef<GeoJSON.Feature[]>([]);   // 静态要冲要素
  // 日度通行统计（激活时拉一次）：按归一化名称匹配到点击的要冲，弹窗追加读数。
  // 端点失败静默（弹窗少几行即可），不进图层面板标红。
  const dailyRef = useRef<Map<string, DailyChokepoint> | null>(null);

  useEffect(() => {
    if (!on || dailyRef.current) return;
    let cancelled = false;
    fetch(`${API}/transport/chokepoints/daily`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: any) => {
        if (cancelled || !d || !Array.isArray(d.chokepoints)) return;
        const m = new Map<string, DailyChokepoint>();
        for (const c of d.chokepoints) {
          if (!c || !c.name) continue;
          const entry = {
            n_total: Number(c.n_total) || 0,
            n_container: Number(c.n_container) || 0,
            n_tanker: Number(c.n_tanker) || 0,
            capacity: Number(c.capacity) || 0,
            utilization: Number(c.utilization) || 0,
            date: String(d.date ?? ""),
          };
          m.set(normName(c.name), entry);
          // 现有要冲图层要素用中文名——后端随附 name_zh 别名键
          if (c.name_zh) m.set(normName(c.name_zh), entry);
        }
        if (m.size > 0) dailyRef.current = m;
      })
      .catch(() => { /* 日度统计失败静默 */ });
    return () => { cancelled = true; };
  }, [on]);

  // 注入实时船舶计数后写入数据源
  const refreshData = useCallback(() => {
    if (!map || !map.getSource(SRC)) return;
    const arr = useDataStore.getState().ships;
    const feats = baseRef.current.map((f) => {
      const [lon, lat] = (f.geometry as GeoJSON.Point).coordinates as [number, number];
      let live = 0;
      for (const s of arr) {
        if (s.longitude == null || s.latitude == null) continue;
        if (distKm(lat, lon, s.latitude, s.longitude) < 120) live++;
      }
      return { ...f, properties: { ...f.properties, live } };
    });
    (map.getSource(SRC) as maplibregl.GeoJSONSource).setData({ type: "FeatureCollection", features: feats });
  }, [map]);

  const reconcile = useCallback(() => {
    if (!map || !styleReady(map)) return;
    const want = onRef.current;
    if (want && !map.getLayer(DOT)) {
      const add = () => {
        if (!map.getSource(SRC))
          map.addSource(SRC, { type: "geojson", data: { type: "FeatureCollection", features: baseRef.current } });
        map.addLayer({
          id: GLOW, type: "circle", source: SRC,
          paint: {
            "circle-radius": ["interpolate", ["linear"], ["zoom"], 2, 12, 6, 24],
            "circle-color": RISK_COLOR, "circle-opacity": 0.14, "circle-blur": 0.8,
          },
        } as any);
        map.addLayer({
          id: DOT, type: "circle", source: SRC,
          paint: {
            "circle-radius": ["interpolate", ["linear"], ["zoom"], 2, 5, 6, 9],
            "circle-color": RISK_COLOR, "circle-opacity": 0.9,
            "circle-stroke-color": "#0a0f14", "circle-stroke-width": 1.4,
          },
        } as any);
        map.addLayer({
          id: LABEL, type: "symbol", source: SRC, minzoom: 2,
          layout: {
            "text-field": ["concat", ["get", "name"], ["case", [">", ["coalesce", ["get", "live"], 0], 0],
              ["concat", "  ", ["to-string", ["get", "live"]], tr("chokeShipUnit")], ""]],
            "text-font": ["Open Sans Semibold", "Arial Unicode MS Bold"],
            "text-size": ["interpolate", ["linear"], ["zoom"], 2, 10, 6, 13],
            "text-offset": [0, 1.2], "text-anchor": "top", "text-optional": true,
          },
          paint: { "text-color": "#d8e6f0", "text-halo-color": "#0a0f14", "text-halo-width": 1.4 },
        } as any);
      };
      if (baseRef.current.length) { add(); refreshData(); }
      else {
        fetch(`${API}/osint/chokepoints`).then((r) => r.json()).then((fc) => {
          baseRef.current = fc.features || [];
          if (onRef.current && styleReady(map)) { add(); refreshData(); }
        }).catch(() => { /* */ });
      }
    } else if (!want && map.getLayer(DOT)) {
      for (const id of ALL) if (map.getLayer(id)) map.removeLayer(id);
      if (map.getSource(SRC)) map.removeSource(SRC);
    }
  }, [map, refreshData]);

  useReconcile(map, reconcile);

  useEffect(() => {
    if (!map) return;
    // reconcile() 首次调用与 styledata/idle 兜底已交给 useReconcile()（见下方）统一处理

    const onClick = (e: maplibregl.MapLayerMouseEvent) => {
      const ms = useMapStore.getState();
      if (ms.measureMode !== "off" || ms.queryMode !== "off") return;
      const f = e.features?.[0]; if (!f) return;
      const p = f.properties as any;
      // 日度统计按名称匹配（匹配不到就不追加这几行）
      const daily = dailyRef.current?.get(normName(p.name));
      showSharedPopup(map, e.lngLat,
        `<div class="ggip-popup-inner"><div class="popup-title">${esc(p.name)}</div>` +
          row(tr("chokeLabelRisk"), tr(RISK_ZH[p.risk] ?? String(p.risk ?? ""))) +
          row(tr("chokeLabelTraffic"), p.traffic) +
          row(tr("chokeLabelLiveShips"), tr("chokeLiveWithin", { n: p.live ?? 0 })) +
          (daily ? (
            row(tr("chokeLabelDailyTransit"), tr("chokeDailyShips", { n: daily.n_total.toLocaleString() })) +
            row(tr("chokeLabelUtilization"), tr("chokeUtilization", { pct: (daily.utilization * 100).toFixed(1), over: daily.utilization > 1 ? tr("chokeOverCapacity") : "" })) +
            row(tr("chokeLabelContainerTanker"), tr("chokeContainerTanker", { c: daily.n_container.toLocaleString(), t: daily.n_tanker.toLocaleString() })) +
            row(tr("chokeLabelDataDate"), daily.date || "—")
          ) : "") +
          `<div style="font-size:9px;color:var(--text-3);margin-top:6px">${tr("chokeFootnote", { daily: daily ? tr("chokeDailyFootnote") : "" })}</div></div>`,
        POPUP_OWNER, { offset: 10, maxWidth: "260px" });
    };
    map.on("click", DOT, onClick);

    return () => {
      map.off("click", DOT, onClick);
      closeSharedPopup(POPUP_OWNER);
      for (const id of ALL) { try { if (map.getLayer(id)) map.removeLayer(id); } catch { /* */ } }
      try { if (map.getSource(SRC)) map.removeSource(SRC); } catch { /* */ }
    };
  }, [map, reconcile]);

  useEffect(() => { reconcile(); }, [on, reconcile]);
  // 船舶数据刷新 → 重算要冲附近船数
  useEffect(() => { if (onRef.current) refreshData(); }, [ships, refreshData]);

  return null;
}
