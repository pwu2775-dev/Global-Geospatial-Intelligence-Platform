/** 地球 Cesium 工作区的可选表面经纬网，与太阳系月球/火星表面模式同一渲染实现。
 * 用独立 id 前缀，避免与太阳系工作区（同一 Viewer 上可能叠挂的浮窗）互相删除实体。 */
import "./cesiumBase";
import { useEffect } from "react";
import { useCesium } from "./CesiumContext";
import { useMapStore } from "../../store/mapStore";
import { installCesiumGraticule } from "./cesiumGraticuleLayer";

export default function CesiumGraticule() {
  const viewer = useCesium();
  const on = useMapStore((s) => s.cesiumGraticule);
  const step = useMapStore((s) => s.cesiumGraticuleStep);

  useEffect(() => {
    if (!viewer || viewer.isDestroyed() || !on) return;
    return installCesiumGraticule(viewer, step);
  }, [viewer, on, step]);

  return null;
}
