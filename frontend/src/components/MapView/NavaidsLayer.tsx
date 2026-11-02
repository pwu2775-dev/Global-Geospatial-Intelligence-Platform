/**
 * 全球航空导航设施图层（OurAirports，约 1.1 万个）—— VOR/DME/NDB/TACAN 等
 * 地面导航台与信标，作为点位图显示：
 *  - 按类型分色：VOR/VOR-DME/VORTAC（全向信标类）、DME/TACAN（测距/战术）、NDB（无向信标）
 *  - 缩放分级：低缩放只显示 VOR 类主要导航台，放大后逐渐显示 DME/TACAN 与 NDB 信标
 *  - 点击 → 弹窗显示标识/名称/类型/频率/DME 波道/磁差/功率
 * 数据经后端 /places/navaids.geojson 代理缓存（复用既有 navaids 数据通道）。
 * 诚实口径：参考数据非运行状态或航行通告，不能用作实际导航。
 */

import { useEffect, useRef, useCallback } from "react";
import maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useMapStore } from "../../store/mapStore";
import { esc, row } from "../../utils/html";
import { showSharedPopup, closeSharedPopup } from "../../utils/sharedPopup";
import { useReconcile } from "../../hooks/useReconcile";
import { styleReady } from "../../utils/styleReady";

const API = ((import.meta as any).env?.VITE_API_BASE_URL || "/api/v1").replace(/\/$/, "");

const SRC = "ggip-navaid-src";
const NAV_VOR = "ggip-navaid-vor";   // VOR / VOR-DME / VORTAC
const NAV_DME = "ggip-navaid-dme";   // DME / TACAN
const NAV_NDB = "ggip-navaid-ndb";   // NDB / NDB-DME（信标）
const NAV_LBL = "ggip-navaid-label";
const ALL = [NAV_LBL, NAV_NDB, NAV_DME, NAV_VOR];
const POPUP_OWNER = "navaid";

// 类型归类：标识（ident）前按 type 归属三组
const VOR_TYPES = new Set(["VOR", "VOR-DME", "VORTAC"]);
const DME_TYPES = new Set(["DME", "TACAN"]);

function firstSymbolId(map: maplibregl.Map): string | undefined {
  try { for (const l of map.getStyle().layers ?? []) if (l.type === "symbol") return l.id; }
  catch { /* */ }
  return undefined;
}

export default function NavaidsLayer() {
  const map = useMap();
  const on = useMapStore((s) => s.activeLayerIds.has("infrastructure-navaids"));
  const onRef = useRef(on); onRef.current = on;

  const reconcile = useCallback(() => {
    if (!map || !styleReady(map)) return;
    const want = onRef.current;
    const before = firstSymbolId(map);

    if (want && !map.getLayer(NAV_VOR)) {
      try {
        if (!map.getSource(SRC))
          map.addSource(SRC, { type: "geojson", data: `${API}/places/navaids.geojson` });
        // VOR 系（全向信标，主要导航台）：z4 起
        map.addLayer({
          id: NAV_VOR, type: "circle", source: SRC, minzoom: 4,
          filter: ["in", ["get", "type"], ["literal", ["VOR", "VOR-DME", "VORTAC"]]],
          paint: {
            "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, 1.8, 10, 4.5, 15, 6.5],
            "circle-color": "#5ab0e0", "circle-opacity": 0.8,
            "circle-stroke-color": "#cfe9ff", "circle-stroke-width": 1,
          },
        } as any, before);
        // DME / TACAN（测距/战术）：z6 起
        map.addLayer({
          id: NAV_DME, type: "circle", source: SRC, minzoom: 6,
          filter: ["in", ["get", "type"], ["literal", ["DME", "TACAN"]]],
          paint: {
            "circle-radius": ["interpolate", ["linear"], ["zoom"], 6, 1.5, 10, 3.6, 15, 5.5],
            "circle-color": "#7fb0e0", "circle-opacity": 0.75,
            "circle-stroke-color": "#dceaf6", "circle-stroke-width": 0.8,
          },
        } as any, before);
        // NDB（无向信标，数量最多）：z7 起才显示，避免低缩放拥挤
        map.addLayer({
          id: NAV_NDB, type: "circle", source: SRC, minzoom: 7,
          filter: ["in", ["get", "type"], ["literal", ["NDB", "NDB-DME"]]],
          paint: {
            "circle-radius": ["interpolate", ["linear"], ["zoom"], 7, 1.3, 10, 3, 15, 4.5],
            "circle-color": "#e0b05a", "circle-opacity": 0.7,
            "circle-stroke-color": "#f3e3c0", "circle-stroke-width": 0.8,
          },
        } as any, before);
        // 标注：仅 VOR 系（低频次），z7 起
        map.addLayer({
          id: NAV_LBL, type: "symbol", source: SRC, minzoom: 7,
          filter: ["in", ["get", "type"], ["literal", ["VOR", "VOR-DME", "VORTAC"]]],
          layout: {
            "text-field": ["get", "ident"],
            "text-font": ["Open Sans Semibold", "Arial Unicode MS Bold"],
            "text-size": 10, "text-offset": [0, 0.9], "text-anchor": "top",
            "text-allow-overlap": false, "text-optional": true,
          },
          paint: { "text-color": "#d7eafa", "text-halo-color": "#0a0f14", "text-halo-width": 1.2 },
        } as any);
      } catch { /* */ }
    } else if (!want && map.getLayer(NAV_VOR)) {
      for (const id of ALL) if (map.getLayer(id)) map.removeLayer(id);
      if (map.getSource(SRC)) map.removeSource(SRC);
    }
  }, [map]);

  useReconcile(map, reconcile);

  useEffect(() => {
    if (!map) return;
    const onClick = (e: maplibregl.MapLayerMouseEvent) => {
      const f = e.features?.[0]; if (!f) return;
      const p = f.properties as any;
      const ident = p.ident ?? "";
      const name = p.name ?? "";
      const friendly = VOR_TYPES.has(p.type) ? "VOR 全向信标"
        : DME_TYPES.has(p.type) ? "DME/TACAN 测距/战术" : "NDB 无向信标";
      const freq = p.frequency_khz == null ? "频率未提供" : `${p.frequency_khz} kHz`;
      const extra = [freq];
      if (p.dme_channel) extra.push(`DME ${p.dme_channel}`);
      if (p.magnetic_variation_deg != null) {
        const mv = p.magnetic_variation_deg;
        extra.push(`磁差 ${mv >= 0 ? "+" : ""}${mv}°`);
      }
      if (p.power) extra.push(`功率 ${p.power}`);
      showSharedPopup(map, e.lngLat,
        `<div class="ggip-popup-inner"><div class="popup-title">${esc(ident)} · ${esc(name, "")}</div>` +
          row("类型", `${p.type} · ${friendly}`) +
          row("参数", extra.join(" · ")) +
          (p.airport ? row("所属机场", p.airport) : "") +
          `<div style="font-size:9px;color:var(--text-3);margin-top:6px">OurAirports · 参考数据</div></div>`,
        POPUP_OWNER, { offset: 6, maxWidth: "260px" });
    };
    map.on("click", NAV_VOR, onClick);
    map.on("click", NAV_DME, onClick);
    map.on("click", NAV_NDB, onClick);

    return () => {
      map.off("click", NAV_VOR, onClick);
      map.off("click", NAV_DME, onClick);
      map.off("click", NAV_NDB, onClick);
      closeSharedPopup(POPUP_OWNER);
      for (const id of ALL) { try { if (map.getLayer(id)) map.removeLayer(id); } catch { /* */ } }
      try { if (map.getSource(SRC)) map.removeSource(SRC); } catch { /* */ }
    };
  }, [map]);

  useEffect(() => { reconcile(); }, [on, reconcile]);

  return null;
}