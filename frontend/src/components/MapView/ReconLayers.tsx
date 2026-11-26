/**
 * RECON 定位结果图层（osint-recon）：展示网络情报查询产生的 pin。
 *
 * 数据来源是 reconStore.pins（用户在 RECON 面板点「定位」产生），不是后端轮询——
 * 因此这里没有取数/重试逻辑，只有：
 *  - ensure()：按 activeLayerIds 幂等建/删图层（交给 useReconcile 兜底）
 *  - pins 变化的 effect：source.setData（数据写入只在这里，遵守
 *    reconcileScheduler「数据写不过调度器」约束）
 *  - 点击处理器：与图层创建解耦、只注册一次，弹 sharedPopup（文本 esc()）
 *
 * kind 配色：ip 青 / whois 紫 / host 绿；country 精度画空心环（与实心点区分，
 * 图例已在 LegendBar「网络情报」区块说明）。
 */

import { useCallback, useEffect, useRef } from "react";
import maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useMapStore } from "../../store/mapStore";
import { useReconStore, RECON_LAYER_ID } from "../../store/reconStore";
import { useReconcile } from "../../hooks/useReconcile";
import { esc } from "../../utils/html";
import { showSharedPopup } from "../../utils/sharedPopup";
import type { ReconPin } from "../../utils/reconPins";
import { styleReady } from "../../utils/styleReady";
import { syncGeoJSONData } from "../../utils/mapSourceSync";
import { textOf, fill } from "../../i18n/catalog";
import { currentLanguage } from "../../i18n/store";
import { P6A_MAP_LAYERS } from "../../i18n/catalogs/p6aMapLayers";

const tx = (id: string, v?: Record<string, string | number>) => {
  const s = textOf(currentLanguage(), P6A_MAP_LAYERS[id], "p6aMapLayers", id);
  return v ? fill(s, v) : s;
};

export const RECON_SRC = "osint-recon-src";
export const RECON_DOT = "osint-recon-dot";
export const RECON_RING = "osint-recon-ring";
export const RECON_LABEL = "osint-recon-label";
const ALL = [RECON_RING, RECON_DOT, RECON_LABEL];

const KIND_COLOR: Record<ReconPin["kind"], string> = {
  ip: "#4dd0ff", whois: "#b48cff", host: "#37e0a0",
};
const KIND_KEY: Record<ReconPin["kind"], string> = {
  ip: "reconKindIp", whois: "reconKindWhois", host: "reconKindHost",
};

function toGeoJSON(pins: ReconPin[]): GeoJSON.FeatureCollection {
  return {
    type: "FeatureCollection",
    features: pins.map((p) => ({
      type: "Feature",
      geometry: { type: "Point", coordinates: [p.lon, p.lat] },
      properties: {
        id: p.id, kind: p.kind, label: p.label, precision: p.precision,
        lines: p.lines.join("\n"), color: KIND_COLOR[p.kind],
      },
    })),
  };
}

export default function ReconLayers() {
  const map = useMap();
  const active = useMapStore((s) => s.activeLayerIds.has(RECON_LAYER_ID));
  const pins = useReconStore((s) => s.pins);
  const pinsRef = useRef(pins);
  pinsRef.current = pins;

  // 同 UserPinsLayer：toGeoJSON 每次新建对象，必须按 pins 引用缓存，
  // 否则 reconcile 每跑一次就整源重切片。
  const geoCache = useRef<{ pins: typeof pins; fc: ReturnType<typeof toGeoJSON> } | null>(null);
  const geojsonOnce = () => {
    if (!geoCache.current || geoCache.current.pins !== pinsRef.current) {
      geoCache.current = { pins: pinsRef.current, fc: toGeoJSON(pinsRef.current) };
    }
    return geoCache.current.fc;
  };

  const ensure = useCallback(() => {
    if (!map || !styleReady(map)) return;
    const on = useMapStore.getState().activeLayerIds.has(RECON_LAYER_ID);
    const has = !!map.getLayer(RECON_DOT);
    if (!on) {
      if (has) {
        for (const id of ALL) if (map.getLayer(id)) map.removeLayer(id);
        if (map.getSource(RECON_SRC)) map.removeSource(RECON_SRC);
      }
      return;
    }
    if (map.getSource(RECON_SRC)) {
      syncGeoJSONData(map.getSource(RECON_SRC) as maplibregl.GeoJSONSource, geojsonOnce());
      return;
    }
    map.addSource(RECON_SRC, { type: "geojson", data: geojsonOnce() });
    map.addLayer({
      id: RECON_DOT, type: "circle", source: RECON_SRC,
      filter: ["==", ["get", "precision"], "city"],
      paint: {
        "circle-radius": 5.5,
        "circle-color": ["get", "color"],
        "circle-opacity": 0.85,
        "circle-stroke-color": "#04121a",
        "circle-stroke-width": 1.2,
      },
    } as any);
    map.addLayer({
      id: RECON_RING, type: "circle", source: RECON_SRC,
      filter: ["==", ["get", "precision"], "country"],
      paint: {
        "circle-radius": 7,
        "circle-color": ["get", "color"],
        "circle-opacity": 0.12,
        "circle-stroke-color": ["get", "color"],
        "circle-stroke-width": 1.6,
        "circle-stroke-opacity": 0.9,
      },
    } as any);
    map.addLayer({
      id: RECON_LABEL, type: "symbol", source: RECON_SRC, minzoom: 2,
      layout: {
        "text-field": ["get", "label"],
        "text-font": ["Open Sans Semibold", "Arial Unicode MS Bold"],
        "text-size": 10.5,
        "text-offset": [0, 1.15],
        "text-anchor": "top",
        "text-optional": true,
        "text-allow-overlap": false,
      },
      paint: {
        "text-color": "#cfe6f2",
        "text-halo-color": "#04121a",
        "text-halo-width": 1.4,
      },
    } as any);
  }, [map]);

  useReconcile(map, ensure);

  // pins 数据变化 → 只写数据（图层存在时）；不存在时 ensure 会用最新 pins 建图
  useEffect(() => {
    if (!map) return;
    if (useMapStore.getState().activeLayerIds.has(RECON_LAYER_ID)) ensure();
  }, [map, pins, ensure]);

  useEffect(() => {
    if (!map) return;
    const onClick = (e: maplibregl.MapLayerMouseEvent) => {
      const f = e.features?.[0];
      if (!f) return;
      const p = f.properties as { kind: ReconPin["kind"]; label: string; precision: string; lines: string };
      const coords = (f.geometry as GeoJSON.Point).coordinates as [number, number];
      const rows = (p.lines || "").split("\n")
        .map((l) => `<div class="row"><span class="val">${esc(l)}</span></div>`)
        .join("");
      showSharedPopup(map, coords, `
        <div class="ggip-popup-inner">
          <div class="popup-title">${esc(p.label)}</div>
          <div class="row"><span class="label">${tx("reconRowType")}</span><span class="val">${esc(KIND_KEY[p.kind] ? tx(KIND_KEY[p.kind]) : p.kind)}</span></div>
          ${rows}
          <div class="row"><span class="label">${tx("reconRowPrecision")}</span><span class="val">${esc(tx(p.precision === "country" ? "reconPrecisionCountry" : "reconPrecisionCity"))}</span></div>
        </div>
      `, "recon");
    };
    for (const id of [RECON_DOT, RECON_RING]) map.on("click", id, onClick);
    return () => {
      for (const id of [RECON_DOT, RECON_RING]) {
        try { map.off("click", id, onClick); } catch { /* map 已销毁 */ }
      }
    };
  }, [map]);

  useEffect(() => {
    if (!map) return;
    return () => {
      try {
        for (const id of ALL) if (map.getLayer(id)) map.removeLayer(id);
        if (map.getSource(RECON_SRC)) map.removeSource(RECON_SRC);
      } catch { /* */ }
    };
  }, [map]);

  useEffect(() => { ensure(); }, [active, ensure]);

  return null;
}
