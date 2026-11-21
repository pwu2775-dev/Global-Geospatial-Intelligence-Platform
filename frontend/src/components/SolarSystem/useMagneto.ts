/** 地球磁层编排：由空间天气窗口里的逐小时太阳风 / Kp 算磁层状态序列，并驱动三维图层。 */

import { useEffect, useMemo, useRef, useState } from "react";
import type { Cartesian3, Viewer } from "cesium";
import { windowOf, type ConditionRow } from "../../store/spaceWeatherStore";
import { magnetoAt, magnetoSeries, type MagnetoState } from "../../utils/magnetosphere";
import { installMagnetoLayer, type MagnetoLayerControl } from "./solarMagnetoLayer";

export function useMagneto(opt: {
  active: boolean; getViewer: () => Viewer | null; scale: number; epochRef: React.MutableRefObject<number>; epochMs: number;
  earth: () => Cartesian3 | undefined;
  windows: Record<number, { conditions: ConditionRow[] }>;
}) {
  const win = windowOf(opt.epochMs);
  const rows = useMemo(() => [win - 1, win].flatMap((k) => opt.windows[k]?.conditions ?? []), [opt.windows, win]);
  const series = useMemo(() => magnetoSeries(rows), [rows]);
  const hour = Math.floor(opt.epochMs / 3_600_000);
  const now: MagnetoState | null = useMemo(() => magnetoAt(series, opt.epochMs), [series, hour]);   // eslint-disable-line react-hooks/exhaustive-deps

  const ctl = useRef<MagnetoLayerControl | null>(null);
  const optRef = useRef(opt);
  optRef.current = opt;
  const [installed, setInstalled] = useState(0);
  useEffect(() => {
    if (!opt.active) return;
    let c: MagnetoLayerControl | null = null, raf = 0;
    const attempt = () => {
      const v = optRef.current.getViewer();
      if (!v || v.isDestroyed()) { raf = requestAnimationFrame(attempt); return; }
      c = installMagnetoLayer(v, { scale: optRef.current.scale, simNow: () => optRef.current.epochRef.current, earth: () => optRef.current.earth() });
      ctl.current = c;
      setInstalled((n) => n + 1);
    };
    attempt();
    return () => { cancelAnimationFrame(raf); c?.destroy(); if (ctl.current === c) ctl.current = null; };
  }, [opt.active]);   // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { ctl.current?.set(now, opt.active); }, [now, opt.active, installed]);
  return { series, now };
}
