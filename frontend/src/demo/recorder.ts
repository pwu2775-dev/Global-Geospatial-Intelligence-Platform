/**
 * 录制模式：普通开发构建 + VITE_DEMO_RECORD=1。不改任何行为，
 * 只把所有发往后端的 GET 请求（去掉前缀的 path + 原始查询串）去重记录到
 * window.__GGIP_DEMO_REQUESTS__，供主控在浏览器里点一遍界面后导出快照清单。
 *
 * 两条通道都要记：
 *   · fetch —— 少数直接用 window.fetch 的调用（SSE、流式、个别面板）
 *   · axios —— src/api/* 的 152 处调用都走 apiClient；浏览器里 axios 默认用 XHR adapter，
 *              完全不经过 window.fetch，所以必须给实例装「记录 + 透传」的 adapter
 *
 * 与 runtime.ts 一样只经 dynamic import 加载；普通构建（无 VITE_DEMO_RECORD）产物里
 * 不含本文件，因此不会出现 __GGIP_DEMO 字样。
 */

import { getAdapter } from "axios";
import type { AxiosAdapter, AxiosInstance, InternalAxiosRequestConfig } from "axios";
import { isApiUrl, paramsFromSearch } from "./key";

const API_BASE = ((import.meta as any).env?.VITE_API_BASE_URL as string | undefined)?.replace(/\/+$/, "") || "/api/v1";

export interface RecordedRequest { path: string; params: [string, string][] }

declare global {
  interface Window {
    __GGIP_DEMO_REQUESTS__?: RecordedRequest[];
    __ggipDemoExport?: () => RecordedRequest[];
  }
}

const seen = new Set<string>();
const records: RecordedRequest[] = [];

/** 去重键：path + 按出现顺序的原始参数。 */
function dedupeKey(r: RecordedRequest): string {
  return `${r.path}?${r.params.map(([k, v]) => `${k}=${v}`).join("&")}`;
}

/** 记录一条；重复的忽略。返回是否新增。 */
export function recordRequest(path: string, params: [string, string][]): boolean {
  const r: RecordedRequest = { path, params };
  const key = dedupeKey(r);
  if (seen.has(key)) return false;
  seen.add(key);
  records.push(r);
  if (typeof window !== "undefined") window.__GGIP_DEMO_REQUESTS__ = records;
  return true;
}

/** 导出清单：[{path, params:[[k,v],...]}]，与快照清单格式一致。 */
export function exportRequests(): RecordedRequest[] {
  return records.map((r) => ({ path: r.path, params: r.params.map((p) => [p[0], p[1]] as [string, string]) }));
}

/** 清空记录（测试用）。 */
export function resetRecorder(): void {
  seen.clear();
  records.length = 0;
  if (typeof window !== "undefined") window.__GGIP_DEMO_REQUESTS__ = records;
}

/** 从请求 URL 拆出后端 path 与原始参数；非后端地址返回 null。 */
export function toRecorded(url: string): RecordedRequest | null {
  if (!isApiUrl(url, API_BASE)) return null;
  const absolute = /^https?:\/\/[^/]+(\/.*)?$/i.exec(url);
  let rest = absolute ? (absolute[1] ?? "/") : url;
  const base = API_BASE.replace(/^https?:\/\/[^/]+/i, "").replace(/\/+$/, "");
  if (rest.startsWith(base)) rest = rest.slice(base.length);
  const qi = rest.indexOf("?");
  const path = `/${(qi < 0 ? rest : rest.slice(0, qi)).replace(/^\/+|\/+$/g, "")}`;
  const params = qi < 0 ? [] : paramsFromSearch(rest.slice(qi));
  return { path, params };
}

/** axios config → 完整 URL（含 baseURL 与序列化后的 params）。 */
function configUrl(config: InternalAxiosRequestConfig): string {
  const base = (config.baseURL ?? "").replace(/\/+$/, "");
  const url = config.url ?? "";
  let full = /^https?:\/\//i.test(url) ? url : `${base}/${url.replace(/^\/+/, "")}`;
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries((config.params ?? {}) as Record<string, unknown>)) {
    if (v == null || v === "") continue;
    if (Array.isArray(v)) for (const item of v) sp.append(k, String(item));
    else sp.append(k, String(v));
  }
  const qs = sp.toString();
  if (qs) full += (full.includes("?") ? "&" : "?") + qs;
  return full;
}

/** 给 axios 实例装「记录 GET + 交给原始 adapter 透传」的 adapter。 */
export function installRecordingAdapter(client: AxiosInstance): () => void {
  const original = client.defaults.adapter;
  const passthrough: AxiosAdapter = getAdapter(original === undefined ? ["xhr", "http", "fetch"] : original);
  const recording: AxiosAdapter = async (config) => {
    if ((config.method ?? "get").toLowerCase() === "get") {
      const r = toRecorded(configUrl(config));
      if (r) recordRequest(r.path, r.params);
    }
    return passthrough(config);
  };
  client.defaults.adapter = recording;
  return () => { if (client.defaults.adapter === recording) client.defaults.adapter = original; };
}

/** 安装：包装 window.fetch 与 axios 实例，只记录 GET，不改任何行为。 */
export function installRecorder(client?: AxiosInstance): () => void {
  const real = window.fetch.bind(window);
  const wrapped: typeof fetch = async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const method = ((init?.method ?? (input instanceof Request ? input.method : "GET")) || "GET").toUpperCase();
    if (method === "GET") { const r = toRecorded(url); if (r) recordRequest(r.path, r.params); }
    return real(input, init);
  };
  window.fetch = wrapped;
  window.__ggipDemoExport = exportRequests;
  window.__GGIP_DEMO_REQUESTS__ = records;
  const undoAdapter = client ? installRecordingAdapter(client) : () => undefined;
  const undo = () => {
    if (window.fetch === wrapped) window.fetch = real;
    delete window.__ggipDemoExport;
    delete window.__GGIP_DEMO_REQUESTS__;
    undoAdapter();
  };
  return undo;
}
