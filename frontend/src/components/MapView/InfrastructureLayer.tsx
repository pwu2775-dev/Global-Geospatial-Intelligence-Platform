/** 基础设施图层 — SVG图标，无Emoji，中文标签 */

import { useEffect, useRef } from "react";
import maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useMapStore } from "../../store/mapStore";
import apiClient from "../../api/client";

interface Facility {
  id: number;
  name: string;
  longitude: number;
  latitude: number;
  facility_type: string;
  subtype?: string;
}

// ── SVG 图标生成（不使用Emoji）──────────────────────────────────────────────

// 机场图标: 简洁的飞机俯视轮廓（无填充，线框风格）
const AIRPORT_SVG = `<svg width="18" height="18" viewBox="-9 -9 18 18" fill="none">
  <path d="M0,-7 L1.2,-2.5 L7,2 L7,3.5 L1.2,2.5 L2,6 L0,5.5 L-2,6 L-1.2,2.5 L-7,3.5 L-7,2 L-1.2,-2.5 Z"
    stroke="#48a8d8" stroke-width="1.2" stroke-linejoin="round" fill="rgba(8,40,80,0.6)"/>
</svg>`;

// 港口图标: 锚形（线框）
const PORT_SVG = `<svg width="18" height="18" viewBox="-9 -9 18 18" fill="none">
  <circle cx="0" cy="-4.5" r="2" stroke="#38c878" stroke-width="1.2"/>
  <line x1="0" y1="-2.5" x2="0" y2="6" stroke="#38c878" stroke-width="1.2"/>
  <line x1="-4.5" y1="0" x2="4.5" y2="0" stroke="#38c878" stroke-width="1.2"/>
  <path d="M-6.5,6 Q0,8 6.5,6" stroke="#38c878" stroke-width="1.2"/>
  <rect x="-7" y="5.2" width="2" height="2" fill="#38c878"/>
  <rect x="5" y="5.2" width="2" height="2" fill="#38c878"/>
</svg>`;

const ICON_SVG: Record<string, string> = {
  airport: AIRPORT_SVG,
  port:    PORT_SVG,
};

const TYPE_ZH: Record<string, string> = {
  airport: "机场",
  port:    "港口",
};

const SUBTYPE_ZH: Record<string, string> = {
  international: "国际",
  domestic:      "国内",
  regional:      "地区",
  military:      "军用",
  container:     "集装箱港",
  bulk:          "散货港",
  tanker:        "油港",
  ferry:         "客运码头",
};

export default function InfrastructureLayer() {
  const map          = useMap();
  const activeLayerIds = useMapStore((s) => s.activeLayerIds);
  const showPorts    = activeLayerIds.has("infrastructure-ports");
  const showAirports = false;   // 机场已由 AirportsLayer(全球 OurAirports)接管
  const markersRef   = useRef<maplibregl.Marker[]>([]);
  const fetchedRef   = useRef(false);
  const allRef       = useRef<Facility[]>([]);

  useEffect(() => {
    if (!map || fetchedRef.current) return;
    if (!showPorts && !showAirports) return;

    fetchedRef.current = true;
    apiClient.get<Facility[]>("/places/infrastructure/all", { params: { limit: 500 } })
      .then((resp) => { allRef.current = resp.data; renderMarkers(); })
      .catch((err) => { console.error("[基础设施]", err); fetchedRef.current = false; });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, showPorts, showAirports]);

  function renderMarkers() {
    if (!map) return;
    markersRef.current.forEach((m) => m.remove());
    markersRef.current = [];

    const visible = allRef.current.filter((f) => {
      if (f.facility_type === "airport" && !showAirports) return false;
      if (f.facility_type === "port"    && !showPorts)    return false;
      return true;
    });

    visible.forEach((f) => {
      const svg      = ICON_SVG[f.facility_type] ?? PORT_SVG;
      const typeZH   = TYPE_ZH[f.facility_type]  ?? f.facility_type;
      const subtypeZH = f.subtype ? (SUBTYPE_ZH[f.subtype] ?? f.subtype) : "";

      const el = document.createElement("div");
      el.style.cssText = `
        display:flex;flex-direction:column;align-items:center;
        cursor:pointer;user-select:none;
      `;

      const icon = document.createElement("div");
      icon.innerHTML = svg;
      icon.style.cssText = `
        transition:transform 0.12s;
        filter:drop-shadow(0 1px 3px rgba(0,0,0,0.8));
        display:flex;align-items:center;justify-content:center;
      `;
      icon.onmouseenter = () => { icon.style.transform = "scale(1.25)"; };
      icon.onmouseleave = () => { icon.style.transform = "scale(1)"; };

      const label = document.createElement("div");
      const shortName = f.name.length > 18 ? f.name.slice(0, 16) + "…" : f.name;
      label.textContent = shortName;
      label.style.cssText = `
        font-size:8px;
        font-family:"Microsoft YaHei UI","PingFang SC",sans-serif;
        font-weight:700;letter-spacing:0.03em;
        color:#c8d8e8;
        text-shadow:0 1px 3px rgba(0,0,0,1),0 0 6px rgba(0,0,0,0.8);
        max-width:90px;text-align:center;line-height:1.2;margin-top:2px;
        white-space:nowrap;overflow:hidden;text-overflow:ellipsis;
      `;

      el.appendChild(icon);
      el.appendChild(label);

      el.addEventListener("click", (e) => {
        e.stopPropagation();
        new maplibregl.Popup({ offset: 14, maxWidth: "260px" })
          .setLngLat([f.longitude, f.latitude])
          .setHTML(`
            <div class="ggip-popup-inner">
              <div class="popup-title">${f.name}</div>
              <div class="row"><span class="label">类型</span><span class="val">${typeZH}${subtypeZH ? " · " + subtypeZH : ""}</span></div>
              <div class="row"><span class="label">坐标</span><span class="val">${f.latitude.toFixed(4)}°, ${f.longitude.toFixed(4)}°</span></div>
            </div>
          `)
          .addTo(map!);
      });

      const marker = new maplibregl.Marker({ element: el, anchor: "bottom" })
        .setLngLat([f.longitude, f.latitude])
        .addTo(map!);
      markersRef.current.push(marker);
    });
  }

  useEffect(() => {
    if (!map || !fetchedRef.current || !allRef.current.length) return;
    renderMarkers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, showPorts, showAirports]);

  useEffect(() => {
    if (!showPorts && !showAirports) {
      markersRef.current.forEach((m) => m.remove());
      markersRef.current = [];
    }
  }, [showPorts, showAirports]);

  useEffect(() => () => { markersRef.current.forEach((m) => m.remove()); }, []);

  return null;
}
