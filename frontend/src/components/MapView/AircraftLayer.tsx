/** Aircraft overlay using HTML markers (stays on top of any basemap). */

import { useEffect, useRef } from "react";
import maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useDataStore } from "../../store/dataStore";
import { useMapStore } from "../../store/mapStore";
import { esc } from "../../utils/html";

const MAX_MARKERS = 2000; // Limit for performance

function aircraftColor(a: { on_ground: boolean; altitude: number | null }): string {
  if (a.on_ground) return "#f59e0b";
  const alt = a.altitude ?? 0;
  if (alt > 10000) return "#ef4444";     // red — high altitude
  if (alt > 5000) return "#3b82f6";       // blue — medium
  return "#22c55e";                        // green — low
}

export default function AircraftLayer() {
  const { aircraft } = useDataStore();
  const map = useMap();
  const enabled = useMapStore((s) => s.activeLayerIds.has("aircraft"));
  const markersRef = useRef<maplibregl.Marker[]>([]);

  // Clear all markers
  const clearMarkers = () => {
    markersRef.current.forEach((m) => m.remove());
    markersRef.current = [];
  };

  // Add markers for current aircraft
  useEffect(() => {
    clearMarkers();

    if (!map || !enabled || aircraft.length === 0) return;

    const toShow = aircraft.slice(0, MAX_MARKERS);

    toShow.forEach((a) => {
      if (a.longitude == null || a.latitude == null) return;
      if (Math.abs(a.longitude) > 180 || Math.abs(a.latitude) > 90) return;

      const el = document.createElement("div");
      el.style.cssText = `
        width: ${a.on_ground ? "6px" : "8px"};
        height: ${a.on_ground ? "6px" : "8px"};
        border-radius: 50%;
        background: ${aircraftColor(a)};
        border: 1.5px solid white;
        box-shadow: 0 0 3px rgba(0,0,0,0.4);
        pointer-events: auto;
        cursor: pointer;
      `;

      el.title = `${a.callsign || a.icao24}\n${a.origin_country || ""}\nAlt: ${a.altitude ? Math.round(a.altitude) + "m" : "--"}`;

      el.addEventListener("click", () => {
        const content = `<b>${esc(a.callsign || a.icao24)}</b><br/>
          Country: ${esc(a.origin_country, "??")}<br/>
          Altitude: ${a.altitude ? Math.round(a.altitude) + " m" : "--"}<br/>
          Speed: ${a.velocity ? Math.round(a.velocity) + " m/s" : "--"}
        `;
        new maplibregl.Popup()
          .setLngLat([a.longitude, a.latitude])
          .setHTML(content)
          .addTo(map);
      });

      const marker = new maplibregl.Marker({ element: el, anchor: "center" })
        .setLngLat([a.longitude, a.latitude])
        .addTo(map);

      markersRef.current.push(marker);
    });

    // eslint-disable-next-line no-console
    console.log(`[AircraftLayer] Rendered ${markersRef.current.length} markers`);
  }, [map, enabled, aircraft]);

  // Cleanup
  useEffect(() => {
    return clearMarkers;
  }, []);

  return null;
}
