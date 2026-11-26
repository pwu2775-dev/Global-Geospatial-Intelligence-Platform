/**
 * 火星沙尘图层的编排：按模拟时刻决定取哪张图、拉取（带缓存与防抖）、画成画布并交给 Cesium 叠加层。
 * 只在 active（火星表面 + 开关打开）时工作；关闭或离开火星时撤掉图层。
 */
import { useEffect, useMemo, useRef, useState } from "react";
import type { Viewer } from "cesium";
import { dustPickKey, fetchDustMap, fetchDustMeta, makeMapCache, pickDustSource, renderDustCanvas, type DustMap, type DustMeta, type DustPick, type DustSourceChoice } from "./solarMarsDust";
import { installDustLayer, type DustLayerControl } from "./solarMarsDustLayer";
import { textOf } from "../../i18n/catalog";

import { currentLanguage } from "../../i18n/store";

import { SOLAR_MARS_DUST_TEXT } from "../../i18n/catalogs/solarSystemWorkspaceUi";


export interface MarsDustState { enabled: boolean; opacity: number; source: DustSourceChoice }
export const DEFAULT_DUST: MarsDustState = { enabled: false, opacity: 0.7, source: "auto" };

export type DustStatus = "idle" | "meta" | "loading" | "ready" | "error";
export interface MarsDust {
  meta: DustMeta | null; pick: DustPick | null; map: DustMap | null; status: DustStatus; error: string | null;
  /** 正在取的火星年是否还没缓存到后端（首次要下载约 57 MB，界面据此提示） */
  loadingKey: string | null;
}

const errMsg = (e: unknown) => {
  const r = e as { response?: { data?: { detail?: string } }; message?: string };
  return r?.response?.data?.detail ?? r?.message ?? textOf(currentLanguage(), SOLAR_MARS_DUST_TEXT.errFallback, "solarSystemWorkspace", "errFallback");
};

export function useMarsDust(opts: { active: boolean; getViewer: () => Viewer | null; ms: number; state: MarsDustState; resetKey: string }): MarsDust {
  const { active, getViewer, ms, state, resetKey } = opts;
  const [meta, setMeta] = useState<DustMeta | null>(null);
  const [map, setMap] = useState<DustMap | null>(null);
  const [status, setStatus] = useState<DustStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const [loadingKey, setLoadingKey] = useState<string | null>(null);
  const cache = useRef(makeMapCache()).current;
  const layer = useRef<DustLayerControl | null>(null);
  // 每次渲染都读一次视图实例：页面载入时若开关已是开启，视图晚于本 Hook 创建，实例一出现就要能挂上（时钟每 100 ms 触发渲染）
  const viewerNow = active ? getViewer() : null;

  // 元数据（669 个火星日的 Ls、覆盖范围、署名）：只取一次
  useEffect(() => {
    if (!active || meta) return;
    const c = new AbortController();
    setStatus("meta");
    fetchDustMeta(c.signal).then(m => { setMeta(m); setError(null); }).catch(e => { if (!c.signal.aborted) { setError(errMsg(e)); setStatus("error"); } });
    return () => c.abort();
  }, [active, meta]);

  const pick = useMemo(() => (meta ? pickDustSource(ms, state.source, meta) : null), [meta, ms, state.source]);
  const key = pick ? dustPickKey(pick) : null;

  // 取图：同一张图走缓存；播放很快时防抖，避免一连串请求
  useEffect(() => {
    if (!active || !pick || !key) return;
    const hit = cache.get(key);
    if (hit) { setMap(hit); setStatus("ready"); setLoadingKey(null); return; }
    const c = new AbortController();
    const t = setTimeout(() => {
      setStatus("loading"); setLoadingKey(key);
      fetchDustMap(pick, c.signal)
        .then(m => { cache.set(key, m); setMap(m); setStatus("ready"); setError(null); })
        .catch(e => { if (!c.signal.aborted) { setError(errMsg(e)); setStatus("error"); } })
        .finally(() => { if (!c.signal.aborted) setLoadingKey(null); });
    }, 250);
    return () => { clearTimeout(t); c.abort(); };
    // pick 由 key 唯一确定，依赖 key 即可
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, key, cache]);

  // 叠加层生命周期：绑定到具体的视图实例；视图换了、离开火星或关闭时撤掉旧的
  useEffect(() => {
    if (!active || !viewerNow || viewerNow.isDestroyed()) return;
    const ctl = installDustLayer(viewerNow, state.opacity);
    layer.current = ctl;
    return () => { ctl.dispose(); if (layer.current === ctl) layer.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, viewerNow, resetKey]);

  // 图或透明度变化 → 重画
  useEffect(() => {
    if (!active || !viewerNow || !layer.current) return;
    layer.current.show(map ? renderDustCanvas(map, 1024, 512) : null);
  }, [active, map, viewerNow, resetKey]);
  useEffect(() => { layer.current?.setAlpha(state.opacity); }, [state.opacity]);

  useEffect(() => { if (!active) { setStatus("idle"); setLoadingKey(null); } }, [active]);
  return { meta, pick, map, status: active ? status : "idle", error, loadingKey };
}
