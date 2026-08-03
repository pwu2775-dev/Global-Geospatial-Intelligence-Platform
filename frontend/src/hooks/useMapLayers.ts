/** Hook for fetching map layer configuration. */

import { useEffect } from "react";
import { fetchMapLayers } from "../api/map";
import { useMapStore } from "../store/mapStore";

export function useMapLayers() {
  const { setBasemaps, setAvailableLayers, setLoading } = useMapStore();

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const data = await fetchMapLayers();
        setBasemaps(data.basemaps);
        setAvailableLayers(data.overlays);
      } catch (err) {
        console.error("Failed to load map layers:", err);
      } finally {
        setLoading(false);
      }
    };

    load();
  }, [setBasemaps, setAvailableLayers, setLoading]);
}
