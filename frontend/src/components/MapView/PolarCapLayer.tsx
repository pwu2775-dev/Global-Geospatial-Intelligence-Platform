/**
 * 极冠补丁图层：盖住三维地球两极那个"圈"（Web Mercator 瓦片到 ±85.05° 为止留下的洞）。
 * 原理与局限见 utils/polarCap。始终存在、没有开关：有真实数据的地方它被瓦片盖住，只有洞里可见。
 * 颜色取当前底图的 Glacier / Water 图层，换底图后会随之更新。
 */

import { useCallback, useEffect, useRef } from "react";
import { useMap } from "./MapView";
import { useReconcile } from "../../hooks/useReconcile";
import { styleReady } from "../../utils/styleReady";
import { capColors, capInsertBefore, polarCapFeatures } from "../../utils/polarCap";

const SRC = "ggip-polar-cap-src";
const LYR = "ggip-polar-cap-lyr";

export default function PolarCapLayer() {
  const map = useMap();
  const builtKey = useRef("");

  const ensure = useCallback(() => {
    if (!map || !styleReady(map)) return;
    const layers = map.getStyle()?.layers ?? [];
    const colors = capColors(layers);
    const key = `${colors.south}|${colors.north}`;
    // 位置：Background 之后；晕渲图层（应用动态加减）之上——见 capInsertBefore
    const before = capInsertBefore(layers, LYR);

    if (builtKey.current === key && map.getLayer(LYR)) {
      // 颜色没变，只在晕渲出现/消失导致相对位置不对时挪一下
      const i = layers.findIndex((l) => l.id === LYR);
      const nextId = layers[i + 1]?.id;
      if (nextId !== before) map.moveLayer(LYR, before);
      return;
    }

    if (map.getLayer(LYR)) map.removeLayer(LYR);
    if (map.getSource(SRC)) map.removeSource(SRC);

    map.addSource(SRC, { type: "geojson", data: { type: "FeatureCollection", features: polarCapFeatures() } });
    map.addLayer({
      id: LYR, type: "fill", source: SRC,
      // fill-antialias 关掉：和瓦片拼接处不要出现一条亮边
      paint: { "fill-color": ["match", ["get", "pole"], "north", colors.north, colors.south], "fill-opacity": 1, "fill-antialias": false },
    }, before);
    builtKey.current = key;
  }, [map]);

  useReconcile(map, ensure);
  useEffect(() => { ensure(); }, [ensure]);

  useEffect(() => () => {
    if (!map) return;
    try {
      if (map.getLayer(LYR)) map.removeLayer(LYR);
      if (map.getSource(SRC)) map.removeSource(SRC);
    } catch { /* 地图已销毁 */ }
  }, [map]);

  return null;
}
