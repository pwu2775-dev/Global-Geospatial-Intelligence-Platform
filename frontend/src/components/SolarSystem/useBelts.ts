/** 小天体带编排：任一带打开时取一次 /belts（首次后端要查 SBDB，十几秒），挂三维图层（等 Viewer 出现），按开关改可见性。 */

import { useEffect, useRef, useState } from "react";
import type { Viewer } from "cesium";
import apiClient from "../../api/client";
import { decodeF32 } from "./beltsMath";
import { installBeltsLayer, type BeltsLayerControl, type BeltsVisibility } from "./solarBeltsLayer";
import { jdFromMs, type OrbitElements } from "./solarKepler";
import { textOf } from "../../i18n/catalog";

import { currentLanguage } from "../../i18n/store";

import { P6C_SOLAR_DATA } from "../../i18n/catalogs/p6cSolarData";


export interface BeltsResponse {
  source: string; fetched: number;
  asteroids: { count_numbered: number; hist_edges: [number, number, number]; hist: number[]; zones: Record<string, number>; sample_count: number; sample: string; sample_rule: string };
  tnos: { count: number; data: string; classes: string[]; class_counts: number[]; notable: { name: string; a: number; e: number; i: number; H: number | null; cls: string }[] };
  comets: { count: number; inv_a: number[]; q: number[]; farthest: { name: string; aphelion_au: number; q: number }[] };
}
export interface BeltsDecoded { raw: BeltsResponse; asteroids: Float32Array; tnos: Float32Array }

export function useBelts(opt: { vis: BeltsVisibility; mode: string; getViewer: () => Viewer | null; scale: number; epochRef: React.MutableRefObject<number>;
  halley: OrbitElements | null }) {
  const any = opt.mode === "space" && (opt.vis.asteroids || opt.vis.kuiper || opt.vis.oort || opt.vis.halley);
  // 只开哈雷彗星时不需要拉 SBDB 大数据
  const needData = opt.mode === "space" && (opt.vis.asteroids || opt.vis.kuiper || opt.vis.oort);
  const [data, setData] = useState<BeltsDecoded | null>(null);
  const [status, setStatus] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const ctl = useRef<BeltsLayerControl | null>(null);
  const optRef = useRef(opt);
  optRef.current = opt;

  useEffect(() => {
    if (!needData || data) return;
    let alive = true;
    setStatus("loading"); setError(null);
    apiClient.get<BeltsResponse>("/space/solar-system/belts", { timeout: 180000 })
      .then((r) => { if (!alive) return; setData({ raw: r.data, asteroids: decodeF32(r.data.asteroids.sample), tnos: decodeF32(r.data.tnos.data) }); setStatus("ready"); })
      .catch((e) => {
        if (!alive) return;
        setStatus("error"); setError(e?.response?.data?.error ?? textOf(currentLanguage(), P6C_SOLAR_DATA.useBeltsError, "p6cSolarData", "useBeltsError"));
        setTimeout(() => alive && setRetry((n) => n + 1), 30000);
      });
    return () => { alive = false; };
  }, [needData, data, retry]);

  const [installed, setInstalled] = useState(0);
  useEffect(() => {
    if (!any) return;
    let c: BeltsLayerControl | null = null, raf = 0;
    const attempt = () => {
      const v = optRef.current.getViewer();
      if (!v || v.isDestroyed()) { raf = requestAnimationFrame(attempt); return; }
      c = installBeltsLayer(v, { scale: optRef.current.scale, jd: () => jdFromMs(optRef.current.epochRef.current) });
      ctl.current = c;
      setInstalled((n) => n + 1);
    };
    attempt();
    return () => { cancelAnimationFrame(raf); c?.destroy(); if (ctl.current === c) ctl.current = null; };
  }, [any]);

  useEffect(() => { if (data) ctl.current?.setData({ asteroids: data.asteroids, tnos: data.tnos }); }, [data, installed]);
  useEffect(() => { ctl.current?.setVisible(opt.vis); }, [opt.vis.asteroids, opt.vis.kuiper, opt.vis.oort, opt.vis.halley, installed]);
  useEffect(() => { ctl.current?.setHalley(opt.halley); }, [opt.halley, installed]);   // eslint-disable-line react-hooks/exhaustive-deps
  return { data, status, error };
}
