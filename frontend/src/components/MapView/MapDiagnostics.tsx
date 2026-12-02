/**
 * 地图数据源诊断 —— 集中捕获 MapLibre 的加载事件，写入图层状态注册表。
 *
 * 为什么集中做而不是逐个图层改：项目里大部分矢量图层是把 URL 直接交给 MapLibre
 * （`addSource({ data: "<url>" })`），下载和解析都在 MapLibre 内部，组件根本拿不到
 * 失败回调。而 MapLibre 会在 map 上统一抛 "error" 事件并带 sourceId ——
 * 一个监听器即可覆盖所有 URL 型 source 与栅格瓦片，无需改动 29 个图层组件。
 *
 * 前提是后端在上游失败时返回 5xx（见 backend/app/api/v1/_errors.py）。
 * 若仍返回 200 + 空集合，MapLibre 会认为加载成功，这里也无从察觉。
 */

import { useEffect } from "react";
import { useMap } from "./MapView";
import { useMapStore } from "../../store/mapStore";
import { layerStatus, useLayerStatusStore } from "../../store/layerStatusStore";
import { layerIdForSource } from "../../utils/layerRegistry";
import type { MapDiagnosticId } from "../../i18n/catalogs/mapDiagnostics";
import { isDemo } from "../../demo";

/** 识别已知错误，保留无法分类的原始诊断信息。 */
function describe(err: unknown): { code: MapDiagnosticId } | { raw: string } {
  const raw = err instanceof Error ? err.message : String(err ?? "");
  if (!raw) return { code: "unknown" };
  const status = raw.match(/\((\d{3})\)/)?.[1];
  if (status === "502" || status === "503" || status === "504") return { code: "upstream" };
  if (status === "429") return { code: "rateLimited" };
  if (status === "404") return { code: "notFound" };
  if (status === "401" || status === "403") return { code: "denied" };
  if (status === "400") return { code: "badRequest" };
  if (/Failed to fetch|NetworkError|net::/i.test(raw)) return { code: "network" };
  if (/JSON|Unexpected token/i.test(raw)) return { code: "invalid" };
  // 截断冗长的 AJAXError 原文，保留可读部分
  return { raw: raw.length > 120 ? raw.slice(0, 117) + "…" : raw };
}

/** 演示模式：MapLibre 直接拉的后端 URL（如 /api/v1/**.geojson）读不到快照时按「演示无数据」处理。 */
function isDemoApiMiss(err: unknown): boolean {
  if (!isDemo) return false;
  const raw = err instanceof Error ? err.message : String(err ?? "");
  return /api\/v1\//.test(raw);
}

export default function MapDiagnostics() {
  const map = useMap();
  const activeLayerIds = useMapStore((s) => s.activeLayerIds);

  // ── 捕获加载失败 / 完成 ────────────────────────────────────────────────────
  useEffect(() => {
    if (!map) return;

    const onError = (e: any) => {
      const id = layerIdForSource(e?.sourceId);
      if (!id) {
        // 底图、字形、雪碧图等的失败不进图层面板，但仍要留痕以便排查
        console.warn("[MapDiagnostics] 未归属的地图错误", e?.sourceId ?? "", e?.error);
        return;
      }
      const error = describe(e?.error);
      if (isDemoApiMiss(e?.error)) layerStatus.diagnostic(id, "demoNoData");
      else if ("code" in error) layerStatus.diagnostic(id, error.code);
      else layerStatus.error(id, error.raw);
    };

    const onDataLoading = (e: any) => {
      if (e?.dataType !== "source") return;
      const id = layerIdForSource(e?.sourceId);
      // 已经是 error 的不要被后续瓦片请求覆盖回 loading，否则错误一闪而过
      if (!id || useLayerStatusStore.getState().status[id]?.state === "error") return;
      layerStatus.loading(id);
    };

    const onData = (e: any) => {
      if (e?.dataType !== "source" || !e?.isSourceLoaded) return;
      const id = layerIdForSource(e?.sourceId);
      if (!id) return;
      // 错误的解除时机（粘滞窗口）统一由 layerStatusStore 把关：
      // 瓦片源"部分成功部分失败"时若立即回落 ok/empty，提示行会秒级翻转、列表上下跳动
      const prev = useLayerStatusStore.getState().status[id];
      if (prev?.state === "error") return;

      // 区分"信源正常但此处没有要素"与"信源挂了" —— 前者不该标红
      let count = -1;
      try { count = map.querySourceFeatures(e.sourceId).length; } catch { /* 栅格源不支持，忽略 */ }
      if (count === 0) layerStatus.diagnostic(id, "emptyView");
      else layerStatus.ok(id);
    };

    map.on("error", onError);
    map.on("dataloading", onDataLoading);
    map.on("data", onData);
    return () => {
      map.off("error", onError);
      map.off("dataloading", onDataLoading);
      map.off("data", onData);
    };
  }, [map]);

  // ── 图层关闭时清除状态，避免面板残留已失效的旧提示 ──────────────────────────
  useEffect(() => {
    const { status } = useLayerStatusStore.getState();
    for (const id of Object.keys(status)) {
      if (!activeLayerIds.has(id)) layerStatus.clear(id);
    }
  }, [activeLayerIds]);

  return null;
}
