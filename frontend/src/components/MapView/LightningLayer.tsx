/**
 * 闪电图层（weather-lightning）：Blitzortung 实时闪电，按年龄分档着色（越新越亮），最新一批带光晕。
 *
 * 性能：点位分两个 source ——
 *   · recent（年龄 < 90 s，几百点）：每次轮询（4 s）重建，承载「刚发生」的闪烁与分档变化；
 *   · aged（年龄 ≥ 75 s，可到数万点）：只每 15 s 重建一次，交互期间（拖拽/缩放/俯仰）不重建，
 *     避免与地图操作争抢 worker。两者在 75–90 s 重叠区同色同位，不会视觉叠加变形。
 * 数据来自 lightningStore（与气候页共用同一个轮询器）。
 */

import { useCallback, useEffect } from "react";
import maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useMapStore } from "../../store/mapStore";
import { acquireLightning, useLightningStore } from "../../store/lightningStore";
import { AGE_COLORS, toFeatures } from "../../utils/lightning";
import { useReconcile } from "../../hooks/useReconcile";
import { styleReady } from "../../utils/styleReady";
import { isCameraBusy } from "../../utils/cameraGesture";
import { onLayerHover } from "../../utils/layerHover";
import { esc, row } from "../../utils/html";
import { showSharedPopup, closeSharedPopup } from "../../utils/sharedPopup";
import { currentLanguage } from "../../i18n/store";
import { fill, textOf } from "../../i18n/catalog";
import { P6A_MAP_POPUPS } from "../../i18n/catalogs/p6aMapPopups";

const tr = (id: string, values?: Record<string, string | number>): string =>
  fill(textOf(currentLanguage(), P6A_MAP_POPUPS[id], "p6aMapPopups", id, id), values ?? {});

const SRC_AGED = "ggip-lightning-aged-src";
const SRC_RECENT = "ggip-lightning-recent-src";
const L_AGED = "ggip-lightning-aged";
const L_RECENT = "ggip-lightning-recent";
const L_HALO = "ggip-lightning-halo";
const PICK = [L_RECENT, L_AGED];
const POPUP_OWNER = "lightning";
const EMPTY: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };
const AGED_REBUILD_MS = 15000;

const colorExpr = ["match", ["get", "b"],
  0, AGE_COLORS[0], 1, AGE_COLORS[1], 2, AGE_COLORS[2], 3, AGE_COLORS[3], 4, AGE_COLORS[4], AGE_COLORS[5]] as unknown as maplibregl.ExpressionSpecification;

function firstSymbolId(map: maplibregl.Map): string | undefined {
  try { for (const l of map.getStyle().layers ?? []) if (l.type === "symbol") return l.id; } catch { /* */ }
  return undefined;
}

export default function LightningLayer() {
  const map = useMap();
  const active = useMapStore((s) => s.activeLayerIds.has("weather-lightning"));

  const ensure = useCallback(() => {
    if (!map || !styleReady(map)) return false;
    const on = useMapStore.getState().activeLayerIds.has("weather-lightning");
    if (!on) {
      for (const id of [L_HALO, L_RECENT, L_AGED]) if (map.getLayer(id)) map.removeLayer(id);
      for (const id of [SRC_RECENT, SRC_AGED]) if (map.getSource(id)) map.removeSource(id);
      return false;
    }
    if (!map.getSource(SRC_AGED)) map.addSource(SRC_AGED, { type: "geojson", data: EMPTY });
    if (!map.getSource(SRC_RECENT)) map.addSource(SRC_RECENT, { type: "geojson", data: EMPTY });
    const before = firstSymbolId(map);
    const r = ["interpolate", ["linear"], ["zoom"], 1, 1.4, 5, 2.6, 9, 4.5, 13, 7];
    if (!map.getLayer(L_AGED)) {
      map.addLayer({
        id: L_AGED, type: "circle", source: SRC_AGED,
        paint: { "circle-radius": r as never, "circle-color": colorExpr, "circle-opacity": 0.85, "circle-blur": 0.15 },
      }, before);
    }
    if (!map.getLayer(L_HALO)) {
      map.addLayer({
        id: L_HALO, type: "circle", source: SRC_RECENT, filter: ["==", ["get", "f"], 1],
        paint: {
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 1, 7, 5, 12, 9, 20, 13, 30] as never,
          "circle-color": "#fff6a8", "circle-opacity": 0.22, "circle-blur": 1,
        },
      }, before);
    }
    if (!map.getLayer(L_RECENT)) {
      map.addLayer({
        id: L_RECENT, type: "circle", source: SRC_RECENT,
        paint: {
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 1, 2, 5, 3.6, 9, 6, 13, 9] as never,
          "circle-color": colorExpr, "circle-opacity": 0.95,
          "circle-stroke-color": "rgba(0,0,0,0.55)", "circle-stroke-width": 0.6,
        },
      }, before);
    }
    return true;
  }, [map]);

  useReconcile(map, () => { ensure(); });

  // 数据 → source
  useEffect(() => {
    if (!map || !active) return;
    const release = acquireLightning();
    let lastAged = 0;
    let lastVersion = -1;
    let lastPoll = 0;

    const push = (forceAged: boolean) => {
      if (!ensure()) return;
      const st = useLightningStore.getState();
      const now = Date.now();
      const recentSrc = map.getSource(SRC_RECENT) as maplibregl.GeoJSONSource | undefined;
      const agedSrc = map.getSource(SRC_AGED) as maplibregl.GeoJSONSource | undefined;
      if (!recentSrc || !agedSrc) return;
      if (st.version !== lastVersion || now - lastPoll > 3500) {
        // 「新到」= 上一轮推送之后到达的闪电（首轮不加光晕，避免整窗数据同时发光）
        const fresh = lastPoll ? lastPoll - 1000 : Infinity;
        recentSrc.setData({ type: "FeatureCollection", features: toFeatures(st.strikes, now, 0, 90, fresh) });
        lastPoll = now;
      }
      const due = forceAged || now - lastAged > AGED_REBUILD_MS;
      if (due && !isCameraBusy(map)) {
        agedSrc.setData({ type: "FeatureCollection", features: toFeatures(st.strikes, now, 75, Infinity) });
        lastAged = now;
      }
      lastVersion = st.version;
    };

    push(true);
    const unsub = useLightningStore.subscribe((s, prev) => { if (s.version !== prev.version) push(s.windowMin !== prev.windowMin); });
    const tick = setInterval(() => { if (!document.hidden) push(false); }, 4000);
    return () => { unsub(); clearInterval(tick); release(); };
  }, [map, active, ensure]);

  // 关闭图层时清理；点击/悬停
  useEffect(() => {
    if (!map) return;
    if (!active) { closeSharedPopup(POPUP_OWNER); ensure(); return; }
    const onClick = (e: maplibregl.MapLayerMouseEvent) => {
      const f = e.features?.[0];
      if (!f) return;
      const p = f.properties as { t: number; n: number };
      const d = new Date(p.t);
      const age = Math.max(0, Math.round((Date.now() - p.t) / 1000));
      const [lng, lat] = (f.geometry as GeoJSON.Point).coordinates;
      showSharedPopup(map, e.lngLat,
        `<div class="ggip-popup-inner"><div class="popup-title">${tr("lightningTitle")}</div>` +
        row(tr("lightningLabelTime"), d.toISOString().slice(0, 19).replace("T", " ")) +
        row(tr("lightningLabelAge"), age < 90 ? tr("lightningSeconds", { n: age }) : tr("lightningMinutes", { n: Math.round(age / 60) })) +
        row(tr("lightningLabelPosition"), `${lat.toFixed(3)}, ${lng.toFixed(3)}`) +
        row(tr("lightningLabelStations"), p.n ? String(p.n) : "—") +
        `<div style="margin-top:5px;font-size:9px;color:var(--text-muted);">${esc(tr("lightningSource"))}</div></div>`,
        POPUP_OWNER, { maxWidth: "240px" });
    };
    const onEnter = () => { map.getCanvas().style.cursor = "pointer"; };
    const onLeave = () => { map.getCanvas().style.cursor = ""; };
    for (const id of PICK) map.on("click", id, onClick);
    const offHover = onLayerHover(map, PICK, { enter: onEnter, leave: onLeave });
    return () => {
      for (const id of PICK) map.off("click", id, onClick);
      offHover();
      onLeave();
    };
  }, [map, active, ensure]);

  return null;
}
