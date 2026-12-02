/** Hook for fetching map layer configuration. */

import { useEffect } from "react";
import { fetchMapLayers } from "../api/map";
import { useMapStore } from "../store/mapStore";
import { isDemo, withoutHiddenLayers } from "../demo";

export function useMapLayers() {
  // 精确选择器：zustand action 引用稳定，effect 仍只跑一次；
  // 整库订阅则会在 cursor 等瞬时字段变化时连带重渲染调用方（LayerPanel）
  const setBasemaps = useMapStore((s) => s.setBasemaps);
  const setAvailableLayers = useMapStore((s) => s.setAvailableLayers);
  const setLoading = useMapStore((s) => s.setLoading);

  useEffect(() => {
    // 图层总表是全局状态：侧栏、状态页、状态栏都要用，已经拉到就不再重复请求。
    if (useMapStore.getState().availableLayers.length > 0) return;
    const load = async () => {
      setLoading(true);
      try {
        const data = await fetchMapLayers();
        setBasemaps(data.basemaps);
        // 演示版在此统一过滤掉不收录的图层：图层面板、状态页、预设、状态栏计数都读这张表
        setAvailableLayers(isDemo ? withoutHiddenLayers(data.overlays) : data.overlays);
      } catch (err) {
        console.error("Failed to load map layers:", err);
      } finally {
        setLoading(false);
      }
    };

    load();
  }, [setBasemaps, setAvailableLayers, setLoading]);
}
