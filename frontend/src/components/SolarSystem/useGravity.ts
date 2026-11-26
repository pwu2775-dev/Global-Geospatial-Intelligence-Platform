/** 月球 / 火星重力场叠加层编排：取网格（后端首次需从 PDS 读系数，十几秒）、渲染画布、挂到当前表面视图。 */

import { useEffect, useRef, useState } from "react";
import type { Viewer } from "cesium";
import apiClient from "../../api/client";
import { decodeGravity, renderGravityCanvas, type GravityGrid, type GravityKind } from "./solarGravity";
import { installDustLayer, type DustLayerControl } from "./solarMarsDustLayer";
import { textOf } from "../../i18n/catalog";

import { currentLanguage } from "../../i18n/store";

import { P6C_SOLAR_DATA } from "../../i18n/catalogs/p6cSolarData";


export interface GravityState { enabled: boolean; kind: GravityKind; opacity: number }
export const DEFAULT_GRAVITY: GravityState = { enabled: false, kind: "freeair", opacity: 0.7 };

export function useGravity(opt: { active: boolean; body: "moon" | "mars" | null; state: GravityState; getViewer: () => Viewer | null }) {
  const [grid, setGrid] = useState<GravityGrid | null>(null);
  const [status, setStatus] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [error, setError] = useState<string | null>(null);
  const layer = useRef<DustLayerControl | null>(null);
  const cache = useRef(new Map<string, GravityGrid>());

  useEffect(() => {
    if (!opt.active || !opt.body) { setGrid(null); return; }
    const key = `${opt.body}:${opt.state.kind}`;
    const hit = cache.current.get(key);
    if (hit) { setGrid(hit); setStatus("ready"); return; }
    let alive = true;
    setStatus("loading"); setError(null);
    apiClient.get(`/space/solar-system/gravity/${opt.body}`, { params: { kind: opt.state.kind }, timeout: 120000 })
      .then((r) => { if (!alive) return; const g = decodeGravity(r.data); cache.current.set(key, g); setGrid(g); setStatus("ready"); })
      .catch((e) => { if (!alive) return; setStatus("error"); setError(e?.response?.data?.error ?? textOf(currentLanguage(), P6C_SOLAR_DATA.useGravityError, "p6cSolarData", "useGravityError")); });
    return () => { alive = false; };
  }, [opt.active, opt.body, opt.state.kind]);

  // 视图实例在切换表面时会重建，而且晚于本 Hook 的 effect：每次渲染都看一眼当前实例，变了就把层挂到新实例上
  const viewer = opt.getViewer();
  useEffect(() => {
    const v = viewer;
    if (!opt.active || !v || v.isDestroyed()) return;
    const c = installDustLayer(v, opt.state.opacity);
    layer.current = c;
    if (grid) c.show(renderGravityCanvas(grid));
    return () => { c.dispose(); if (layer.current === c) layer.current = null; };
  }, [viewer, opt.active, opt.body]);   // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { layer.current?.show(grid && opt.active ? renderGravityCanvas(grid) : null); }, [grid, opt.active]);
  useEffect(() => { layer.current?.setAlpha(opt.state.opacity); }, [opt.state.opacity]);

  return { grid, status, error };
}
