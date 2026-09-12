/** Mapillary coverage vector tiles and click-to-open routing. */

import { useCallback, useEffect, useRef } from "react";
import type maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useReconcile } from "../../hooks/useReconcile";
import { useMapStore } from "../../store/mapStore";
import { useStreetviewStore } from "../../store/streetviewStore";
import { activeMapillaryKey, hasAnyMapillaryKey } from "../../utils/mapillaryKeys";

const SRC = "ggip-mapillary-src";
const OVERVIEW = "ggip-mapillary-overview";
const SEQUENCE = "ggip-mapillary-sequence";
const IMAGE = "ggip-mapillary-image";
const ACTIVE_IMAGE = "ggip-mapillary-image-active";
const LAYERS = [ACTIVE_IMAGE, IMAGE, SEQUENCE, OVERVIEW];

export const MAPILLARY_PICK_LAYERS = [OVERVIEW, SEQUENCE, IMAGE];

function removeCoverage(map: maplibregl.Map) {
  for (const id of LAYERS) if (map.getLayer(id)) map.removeLayer(id);
  if (map.getSource(SRC)) map.removeSource(SRC);
}

export default function MapillaryLayer() {
  const map = useMap();
  const active = useMapStore((s) => s.activeLayerIds.has("osint-mapillary"));
  const configRef = useRef({ active, hasKey: hasAnyMapillaryKey() });
  configRef.current = { active, hasKey: hasAnyMapillaryKey() };

  const reconcile = useCallback(() => {
    if (!map || !map.isStyleLoaded()) return;
    if (!configRef.current.active || !configRef.current.hasKey) {
      removeCoverage(map);
      return;
    }

    if (!map.getSource(SRC)) {
      map.addSource(SRC, {
        type: "vector",
        tiles: [`https://tiles.mapillary.com/maps/vtp/mly1_public/2/{z}/{x}/{y}?access_token=${activeMapillaryKey()}`],
        minzoom: 0,
        maxzoom: 14,
      });
    }
    if (!map.getLayer(OVERVIEW)) map.addLayer({
      id: OVERVIEW, type: "circle", source: SRC, "source-layer": "overview", maxzoom: 6,
      paint: {
        "circle-color": "#4a9eff", "circle-opacity": 0.7,
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 0, 1.5, 6, 4],
      },
    } as any);
    if (!map.getLayer(SEQUENCE)) map.addLayer({
      id: SEQUENCE, type: "line", source: SRC, "source-layer": "sequence", minzoom: 6,
      paint: {
        "line-color": "#4a9eff", "line-opacity": 0.75,
        "line-width": ["interpolate", ["linear"], ["zoom"], 6, 1.5, 18, 3],
      },
    } as any);
    if (!map.getLayer(IMAGE)) map.addLayer({
      id: IMAGE, type: "circle", source: SRC, "source-layer": "image", minzoom: 14,
      paint: {
        "circle-color": "#4a9eff",
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 14, 4, 20, 9],
        "circle-stroke-color": "#fff", "circle-stroke-width": 1.2,
      },
    } as any);
    if (!map.getLayer(ACTIVE_IMAGE)) map.addLayer({
      id: ACTIVE_IMAGE, type: "circle", source: SRC, "source-layer": "image", minzoom: 14,
      filter: ["==", "id", ""],
      paint: {
        "circle-color": "#ffd24d",
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 14, 6, 20, 12],
        "circle-stroke-color": "#fff", "circle-stroke-width": 2,
      },
    } as any);
  }, [map]);

  useReconcile(map, reconcile);
  useEffect(() => { reconcile(); }, [active, reconcile]);

  useEffect(() => {
    if (!map || !active || !hasAnyMapillaryKey()) return;
    const openImage = (event: maplibregl.MapLayerMouseEvent) => {
      const id = event.features?.[0]?.properties?.id;
      if (id) useStreetviewStore.getState().open(String(id));
    };
    const openRepresentativeImage = (event: maplibregl.MapLayerMouseEvent) => {
      // These source-layers do not guarantee an image ID. Only use Mapillary's
      // explicit image_id field; do not treat a sequence/cluster id as an image id.
      const id = event.features?.[0]?.properties?.image_id;
      if (id) useStreetviewStore.getState().open(String(id));
    };
    map.on("click", IMAGE, openImage);
    map.on("click", SEQUENCE, openRepresentativeImage);
    map.on("click", OVERVIEW, openRepresentativeImage);
    return () => {
      for (const [id, handler] of [[IMAGE, openImage], [SEQUENCE, openRepresentativeImage], [OVERVIEW, openRepresentativeImage]] as const) {
        try { map.off("click", id, handler); } catch { /* style reset */ }
      }
    };
  }, [active, map]);

  useEffect(() => () => {
    if (!map) return;
    try { removeCoverage(map); } catch { /* style reset */ }
  }, [map]);

  return null;
}
