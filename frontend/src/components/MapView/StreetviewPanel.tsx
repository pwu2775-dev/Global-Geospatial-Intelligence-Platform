/** Lazily loaded MapillaryJS viewer, kept separate from the coverage-layer lifecycle. */

import { useEffect, useRef } from "react";
import maplibregl from "maplibre-gl";
import type { Viewer as MapillaryViewer, ViewerImageEvent } from "mapillary-js";
import { useMap } from "./MapView";
import { useStreetviewStore } from "../../store/streetviewStore";
import { activeMapillaryKey } from "../../utils/mapillaryKeys";
import { resolveUnlessCancelled } from "../../utils/asyncCancellation";

const ACTIVE_IMAGE = "ggip-mapillary-image-active";

function clearActiveImage(map: maplibregl.Map | null) {
  if (map?.getLayer(ACTIVE_IMAGE)) map.setFilter(ACTIVE_IMAGE, ["==", "id", ""]);
}

function createFieldOfViewMarker() {
  const el = document.createElement("div");
  const r = 36;
  const half = 40 * Math.PI / 180;
  const x1 = Math.sin(-half) * r;
  const y1 = -Math.cos(half) * r;
  const x2 = Math.sin(half) * r;
  const y2 = -Math.cos(half) * r;
  el.innerHTML = `
    <svg xmlns="http://www.w3.org/2000/svg" width="60" height="60" viewBox="-30 -30 60 60"
         style="overflow:visible;position:absolute;left:-30px;top:-30px">
      <path d="M0,0 L${x1.toFixed(2)},${y1.toFixed(2)} A${r},${r} 0 0,1 ${x2.toFixed(2)},${y2.toFixed(2)} Z"
            fill="#4a9eff" opacity="0.60"/>
    </svg>`;
  return new maplibregl.Marker({ element: el, anchor: "top-left", rotationAlignment: "map" });
}

export default function StreetviewPanel() {
  const map = useMap();
  const openImageId = useStreetviewStore((s) => s.openImageId);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const viewerRef = useRef<MapillaryViewer | null>(null);
  const markerRef = useRef<maplibregl.Marker | null>(null);
  const suppressFlyToRef = useRef(false);

  useEffect(() => {
    if (openImageId !== null) return;
    viewerRef.current?.remove();
    viewerRef.current = null;
    markerRef.current?.remove();
    markerRef.current = null;
    clearActiveImage(map);
  }, [map, openImageId]);

  useEffect(() => {
    if (!openImageId || !map) return;
    let cancelled = false;
    const imageId = openImageId;

    const syncImage = (event: ViewerImageEvent) => {
      const { image } = event;
      const { lng, lat } = image.lngLat;
      if (map.getLayer(ACTIVE_IMAGE)) map.setFilter(ACTIVE_IMAGE, ["==", "id", image.id]);
      const marker = markerRef.current ?? createFieldOfViewMarker().addTo(map);
      markerRef.current = marker;
      marker.setLngLat([lng, lat]).setRotation(image.compassAngle ?? 0);
      if (suppressFlyToRef.current) {
        suppressFlyToRef.current = false;
        return;
      }
      map.flyTo({ center: [lng, lat], zoom: Math.max(map.getZoom(), 17), duration: 600 });
    };

    const initialise = async () => {
      if (viewerRef.current) {
        viewerRef.current.moveTo(imageId).catch(() => {
          // A rapid second click can cancel the previous navigation; leave the current image visible.
        });
        return;
      }
      suppressFlyToRef.current = true;
      await resolveUnlessCancelled(import("mapillary-js/dist/mapillary.css"), () => cancelled);
      const module = await resolveUnlessCancelled(import("mapillary-js"), () => cancelled);
      if (!module || !containerRef.current) return;
      const viewer = new module.Viewer({
        accessToken: activeMapillaryKey(),
        container: containerRef.current,
        imageId,
        component: { cover: false, sequence: { visible: true } },
      });
      if (cancelled) {
        viewer.remove();
        return;
      }
      viewerRef.current = viewer;
      viewer.on("image", syncImage);
    };

    void initialise();
    return () => { cancelled = true; };
  }, [map, openImageId]);

  useEffect(() => () => {
    viewerRef.current?.remove();
    viewerRef.current = null;
    markerRef.current?.remove();
    markerRef.current = null;
    clearActiveImage(map);
  }, [map]);

  if (!openImageId) return null;

  return (
    <div style={{
      position: "absolute", right: 14, bottom: "calc(var(--status-h) + 10px)", zIndex: 24,
      width: "min(560px, 42vw)", height: "min(460px, 46vh)", display: "flex", flexDirection: "column",
      background: "var(--bg-1)", border: "1px solid var(--border-strong)", backdropFilter: "blur(20px)", boxShadow: "var(--shadow)",
    }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "7px 10px", borderBottom: "1px solid var(--border)" }}>
        <span style={{ fontSize: 11, fontWeight: 700, color: "var(--text-1)" }}>街景查看器</span>
        <button type="button" aria-label="关闭街景查看器" onClick={() => useStreetviewStore.getState().close()} style={{ padding: 0, border: 0, background: "transparent", color: "var(--text-dim)", fontSize: 18, lineHeight: 1, cursor: "pointer" }}>×</button>
      </div>
      <div ref={containerRef} style={{ flex: 1, minHeight: 0, minWidth: 0 }} />
    </div>
  );
}
