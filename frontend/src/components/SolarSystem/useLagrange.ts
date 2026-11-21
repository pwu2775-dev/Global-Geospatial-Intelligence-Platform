/** 拉格朗日点图层编排：等 Viewer 出现后挂载（Viewer 晚于 Hook 的 effect 创建），开关只改可见性。 */

import { useEffect, useRef } from "react";
import type { Cartesian3, Viewer } from "cesium";
import { installLagrangeLayer, type LagrangeLayerControl } from "./solarLagrangeLayer";

export function useLagrange(opt: { active: boolean; getViewer: () => Viewer | null; positionOf: (id: number) => Cartesian3 | undefined; system: string }) {
  const optRef = useRef(opt);
  optRef.current = opt;
  const ctl = useRef<LagrangeLayerControl | null>(null);
  useEffect(() => {
    if (!opt.active) return;
    let c: LagrangeLayerControl | null = null, raf = 0;
    const attempt = () => {
      const v = optRef.current.getViewer();
      if (!v || v.isDestroyed()) { raf = requestAnimationFrame(attempt); return; }
      c = installLagrangeLayer(v, { positionOf: (id) => optRef.current.positionOf(id), selected: () => optRef.current.system });
      c.setVisible(true);
      ctl.current = c;
    };
    attempt();
    return () => { cancelAnimationFrame(raf); c?.destroy(); if (ctl.current === c) ctl.current = null; };
  }, [opt.active]);   // eslint-disable-line react-hooks/exhaustive-deps
}
