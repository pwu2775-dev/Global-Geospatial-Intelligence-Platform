/**
 * 全球航空导航设施图层（OurAirports，约 1.1 万个）—— VOR/DME/NDB/TACAN 等
 * 地面导航台与信标，用 FAA 标准符号区分类型：
 *  - VOR（六边形）/ VOR-DME（六边形+方框）/ VORTAC（齿轮）/ DME（方框）/
 *    TACAN（齿轮）/ NDB（圆点，琥珀）/ NDB-DME（圆点+方框）
 *  - 缩放分级：VOR 类 z4 起、DME/TACAN z6 起、NDB z7 起
 *  - 点击 → 弹窗显示标识/名称/类型/频率/DME 波道/磁差/功率
 * 数据经后端 /places/navaids.geojson 代理缓存；符号由 utils/navaidSymbols 绘制
 * （遵循 FAA 航图公开标准）。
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
import { makeNavaidSymbol } from "../../utils/navaidSymbols";
import { textOf, fill } from "../../i18n/catalog";
import { currentLanguage } from "../../i18n/store";
import { P6A_MAP_LAYERS } from "../../i18n/catalogs/p6aMapLayers";

const tx = (id: string, v?: Record<string, string | number>) => {
  const s = textOf(currentLanguage(), P6A_MAP_LAYERS[id], "p6aMapLayers", id);
  return v ? fill(s, v) : s;
};

const API = ((import.meta as any).env?.VITE_API_BASE_URL || "/api/v1").replace(/\/$/, "");

const SRC = "ggip-navaid-src";
const NAV_VOR = "ggip-navaid-vor";   // VOR / VOR-DME / VORTAC
const NAV_DME = "ggip-navaid-dme";   // DME / TACAN
const NAV_NDB = "ggip-navaid-ndb";   // NDB / NDB-DME
const NAV_LBL = "ggip-navaid-label";
const ALL = [NAV_LBL, NAV_NDB, NAV_DME, NAV_VOR];
export const NAV_PICK_LAYERS = [NAV_VOR, NAV_DME, NAV_NDB];
const POPUP_OWNER = "navaid";

// 类型 → 中文（弹窗用）
const TYPE_KEY: Record<string, string> = {
  "VOR": "navaidTypeVor", "VOR-DME": "navaidTypeVorDme", "VORTAC": "navaidTypeVortac",
  "DME": "navaidTypeDme", "TACAN": "navaidTypeTacan",
  "NDB": "navaidTypeNdb", "NDB-DME": "navaidTypeNdbDme",
};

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
        // 注册各类型图标（addImage 一次，GPU 复用）
        const kindToIcon: Record<string, string> = {
          "vor": "nav-vor", "vor-dme": "nav-vor-dme", "vortac": "nav-vortac",
          "dme": "nav-dme", "tacan": "nav-tacan", "ndb": "nav-ndb", "ndb-dme": "nav-ndb-dme",
        };
        for (const k of Object.keys(kindToIcon)) {
          const iconId = kindToIcon[k];
          if (!map.hasImage(iconId)) {
            const sym = makeNavaidSymbol(k);
            map.addImage(iconId, sym.data, { pixelRatio: sym.pixelRatio });
          }
        }

        if (!map.getSource(SRC))
          map.addSource(SRC, { type: "geojson", data: `${API}/places/navaids.geojson` });

        const iconSize = ["interpolate", ["linear"], ["zoom"], 4, 0.55, 10, 0.8, 15, 1.0];

        // VOR 系（全向信标，主要导航台）：z4 起
        map.addLayer({
          id: NAV_VOR, type: "symbol", source: SRC, minzoom: 4,
          filter: ["in", ["get", "type"], ["literal", ["VOR", "VOR-DME", "VORTAC"]]],
          layout: {
            "icon-image": ["match", ["get", "type"],
              "VOR", "nav-vor", "VOR-DME", "nav-vor-dme", "VORTAC", "nav-vortac", "nav-vor"],
            "icon-size": iconSize, "icon-allow-overlap": true,
          },
        } as any, before);
        // DME / TACAN（测距/战术）：z6 起
        map.addLayer({
          id: NAV_DME, type: "symbol", source: SRC, minzoom: 6,
          filter: ["in", ["get", "type"], ["literal", ["DME", "TACAN"]]],
          layout: {
            "icon-image": ["match", ["get", "type"], "DME", "nav-dme", "TACAN", "nav-tacan", "nav-dme"],
            "icon-size": iconSize, "icon-allow-overlap": true,
          },
        } as any, before);
        // NDB（无向信标，数量最多）：z7 起
        map.addLayer({
          id: NAV_NDB, type: "symbol", source: SRC, minzoom: 7,
          filter: ["in", ["get", "type"], ["literal", ["NDB", "NDB-DME"]]],
          layout: {
            "icon-image": ["match", ["get", "type"], "NDB", "nav-ndb", "NDB-DME", "nav-ndb-dme", "nav-ndb"],
            "icon-size": iconSize, "icon-allow-overlap": true,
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
      const friendly = TYPE_KEY[p.type] ? tx(TYPE_KEY[p.type]) : (p.type ?? tx("navaidTypeFallback"));
      const freq = p.frequency_khz == null ? tx("navaidFreqMissing") : `${p.frequency_khz} kHz`;
      const extra = [freq];
      if (p.dme_channel) extra.push(`DME ${p.dme_channel}`);
      if (p.magnetic_variation_deg != null) {
        const mv = p.magnetic_variation_deg;
        extra.push(tx("navaidMagVar", { v: `${mv >= 0 ? "+" : ""}${mv}` }));
      }
      if (p.power) extra.push(tx("navaidPower", { v: p.power }));
      showSharedPopup(map, e.lngLat,
        `<div class="ggip-popup-inner"><div class="popup-title">${esc(ident)} · ${esc(name, "")}</div>` +
          row(tx("navaidRowType"), `${p.type} · ${friendly}`) +
          row(tx("navaidRowParams"), extra.join(" · ")) +
          (p.airport ? row(tx("navaidRowAirport"), p.airport) : "") +
          `<div style="font-size:9px;color:var(--text-3);margin-top:6px">${tx("navaidReferenceData")}</div></div>`,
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