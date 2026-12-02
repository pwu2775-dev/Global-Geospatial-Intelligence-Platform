/**
 * 演示模式运行时：只在 VITE_DEMO === "1" 时由 src/demo/index.ts 动态加载，普通构建产物里不含本文件。
 *
 *   · axios 适配器：GET 读 demo-data{path}/{hash}.json，读到当 200；读不到或非 GET → 503
 *   · window.fetch 包装：只拦指向后端 API 前缀的请求，规则同上；其他域名原样放行
 *   · WebSocket / EventSource：不建立连接（组件里各自按 isDemo 跳过，这里只兜底阻止误连）
 *   · _meta.json：读取 generated_at，供顶栏显示
 */

import maplibregl from "maplibre-gl";
import type { AxiosAdapter, AxiosInstance, AxiosResponse, InternalAxiosRequestConfig } from "axios";
import { demoKey, demoKeyCandidates, isApiUrl, splitUrl, type DemoKey } from "./key";
import { isDemoBlockedPath } from "./policy";
import { demoNoDataLayers, demoState, demoTexts } from "./flags";
import { DEMO_TEXT } from "../i18n/catalogs/demo";
import { layerStatus } from "../store/layerStatusStore";
import { endpointToLayerIds, layerEndpointMap } from "../utils/layerRegistry";

const API_BASE = ((import.meta as any).env?.VITE_API_BASE_URL as string | undefined)?.replace(/\/+$/, "") || "/api/v1";

export interface DemoMeta {
  generated_at?: string;
  ok?: number;
  failed?: { path: string; canonical_query: string; reason: string }[];
  excluded?: unknown[];
  /** build-demo.mjs 写入：demo-data 下有快照文件的端点路径（如 /aircraft/live） */
  available_paths?: string[];
}

const UNAVAILABLE_BODY = { error: "demo_unavailable", note_id: "demoUnavailable" };

/** 最近一次「演示读不到快照」的 API path（去掉 /api/v1，如 /news/headlines）；测试与排查用。 */
export const demoMissLog: string[] = [];
const MAX_MISS_LOG = 200;

/** 记录一次未命中：写日志 + 把关联图层标成演示无数据（不是红色失败）。 */
function recordMiss(url: string): void {
  const { path } = splitUrl(url, API_BASE);
  const apiPath = `/${path}`; // splitUrl 不带前导斜杠；endpointToLayerIds 与 demoMissLog 都按带斜杠的路径登记
  demoMissLog.push(apiPath);
  if (demoMissLog.length > MAX_MISS_LOG) demoMissLog.shift();
  for (const id of endpointToLayerIds(apiPath)) {
    layerStatus.diagnostic(id, "demoNoData");
  }
}

let cachedMeta: DemoMeta | null = null;
let metaPromise: Promise<DemoMeta | null> | null = null;

/** 读取 demo-data/_meta.json；失败返回 null（顶栏显示「快照时间未知」）。 */
export function loadDemoMeta(): Promise<DemoMeta | null> {
  if (cachedMeta) return Promise.resolve(cachedMeta);
  if (metaPromise) return metaPromise;
  metaPromise = fetch("/demo-data/_meta.json", { cache: "no-cache" })
    .then((r) => (r.ok ? r.json() : null))
    .then((meta) => {
      cachedMeta = meta && typeof meta === "object" ? (meta as DemoMeta) : null;
      demoState.current = { generatedAt: cachedMeta?.generated_at ?? null };
      if (Array.isArray(cachedMeta?.available_paths)) {
        const have = new Set(cachedMeta!.available_paths);
        const none = new Set<string>();
        for (const [id, eps] of Object.entries(layerEndpointMap())) if (!eps.some((e) => have.has(e))) none.add(id);
        demoNoDataLayers.current = none;
      }
      return cachedMeta;
    })
    .catch(() => null);
  return metaPromise;
}

/** 按 demoKey 规则取快照；读不到、非 JSON、或路径在屏蔽名单里都按 503 处理。 */
export async function readSnapshot(url: string): Promise<{ status: number; body: unknown; key: DemoKey } | null> {
  const { path } = splitUrl(url, API_BASE);
  // splitUrl 返回的 path 不带前导斜杠（demoKeyOf 才加），屏蔽名单按 /keys 形式登记
  if (isDemoBlockedPath(`/${path}`)) {
    return { status: 503, body: UNAVAILABLE_BODY, key: await demoKey(url, API_BASE) };
  }
  const candidates = await demoKeyCandidates(url, API_BASE);
  for (const key of candidates) {
    try {
      const r = await fetch(`/${key.file}`, { cache: "no-cache" });
      // 静态托管对不存在的路径可能回落成 index.html（200 + text/html），按未命中处理
      if (!r.ok || !(r.headers.get("content-type") || "").includes("json")) continue;
      return { status: 200, body: await r.json(), key };
    } catch {
      /* 试下一个候选 */
    }
  }
  return { status: 503, body: UNAVAILABLE_BODY, key: candidates[0] };
}

// ── axios ──────────────────────────────────────────────────────────────────────

/** 给单个 axios 实例装上演示适配器。 */
export function installAxiosAdapter(client: AxiosInstance, base = API_BASE): void {
  const adapter: AxiosAdapter = async (config: InternalAxiosRequestConfig) => {
    const url = axiosUrl(config);
    const method = (config.method ?? "get").toLowerCase();
    if (!isApiUrl(url, base) || method !== "get") {
      return axiosResponse(config, 503, UNAVAILABLE_BODY);
    }
    const snap = await readSnapshot(url);
    if (!snap || snap.status !== 200) {
      recordMiss(url);
      return axiosResponse(config, 503, UNAVAILABLE_BODY);
    }
    return axiosResponse(config, 200, snap.body);
  };
  client.defaults.adapter = adapter;
}

function axiosUrl(config: InternalAxiosRequestConfig): string {
  const base = (config.baseURL ?? "").replace(/\/+$/, "");
  const url = config.url ?? "";
  let full = url.startsWith("http") ? url : `${base}/${url.replace(/^\/+/, "")}`;
  const params = config.params;
  if (params && typeof params === "object") {
    const sp = new URLSearchParams();
    for (const [k, v] of Object.entries(params as Record<string, unknown>)) {
      if (v == null || v === "") continue;
      if (Array.isArray(v)) for (const item of v) sp.append(k, String(item));
      else sp.append(k, String(v));
    }
    const qs = sp.toString();
    if (qs) full += (full.includes("?") ? "&" : "?") + qs;
  }
  return full;
}

function axiosResponse(config: InternalAxiosRequestConfig, status: number, data: unknown): AxiosResponse {
  const response: AxiosResponse = {
    data, status, statusText: status === 200 ? "OK" : "Service Unavailable",
    headers: {}, config, request: {},
  };
  if (status !== 200) {
    const err: any = new Error(`Request failed with status code ${status}`);
    err.config = config; err.response = response; err.isAxiosError = true; err.toJSON = () => ({});
    throw err;
  }
  return response;
}

// ── fetch ─────────────────────────────────────────────────────────────────────

let originalFetch: typeof fetch | null = null;

/** 包装 window.fetch：只拦截指向后端 API 前缀的请求，其他原样放行。 */
export function installFetchWrapper(): () => void {
  if (originalFetch) return () => undefined;
  const real = window.fetch.bind(window);
  originalFetch = real;
  const wrapped: typeof fetch = async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const method = ((init?.method ?? (typeof input === "object" && input instanceof Request ? input.method : "GET")) || "GET").toUpperCase();
    if (!isApiUrl(url, API_BASE)) return real(input, init);
    if (method !== "GET") return json(503, UNAVAILABLE_BODY);
    const snap = await readSnapshot(url);
    if (snap?.status !== 200) {
      recordMiss(url);
      return json(503, UNAVAILABLE_BODY);
    }
    return json(200, snap.body);
  };
  window.fetch = wrapped;
  return () => { if (window.fetch === wrapped) window.fetch = real; originalFetch = null; };
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status, statusText: status === 200 ? "OK" : "Service Unavailable",
    headers: { "Content-Type": "application/json" },
  });
}

// ── WebSocket / EventSource 兜底 ───────────────────────────────────────────────

/** 演示模式下阻止指向本站 /ws 的 WebSocket 与指向 API 的 EventSource 建立连接。 */
export function blockRealtimeToBackend(): () => void {
  const RealWS = window.WebSocket;
  const RealES = window.EventSource;
  const host = window.location.host;
  const isBackendWs = (url: string) => {
    try { const u = new URL(url, window.location.href); return u.host === host && u.pathname.startsWith("/ws"); } catch { return false; }
  };
  class DemoWebSocket extends EventTarget {
    static readonly CONNECTING = 0; static readonly OPEN = 1; static readonly CLOSING = 2; static readonly CLOSED = 3;
    readonly url: string; readonly readyState = 3; readonly protocol = ""; readonly extensions = "";
    binaryType: BinaryType = "blob"; bufferedAmount = 0;
    onopen: ((e: Event) => void) | null = null;
    onmessage: ((e: MessageEvent) => void) | null = null;
    onclose: ((e: CloseEvent) => void) | null = null;
    onerror: ((e: Event) => void) | null = null;
    constructor(url: string | URL) {
      super();
      this.url = String(url);
      // 异步触发一次 close，让组件走现有的「连接断开」降级路径，而不是永远停在 CONNECTING
      window.setTimeout(() => {
        const ev = new CloseEvent("close", { code: 1006, wasClean: false });
        this.onclose?.(ev);
        this.dispatchEvent(ev);
      }, 0);
    }
    send(): void { /* 演示模式不发送 */ }
    close(): void { /* 已是 CLOSED */ }
  }
  const GuardedWS = function (this: unknown, url: string | URL, protocols?: string | string[]) {
    const s = String(url);
    return isBackendWs(s) ? new DemoWebSocket(s) : new RealWS(url, protocols);
  } as unknown as typeof WebSocket;
  Object.assign(GuardedWS, { CONNECTING: 0, OPEN: 1, CLOSING: 2, CLOSED: 3 } as const);
  window.WebSocket = GuardedWS;

  const GuardedES = function (this: unknown, url: string | URL, eventSourceInit?: EventSourceInit) {
    const s = String(url);
    if (isApiUrl(s, API_BASE)) {
      // 指向后端的 SSE：返回一个立刻 error 的 stub，让组件走失败路径
      const es = new EventTarget() as EventSource;
      Object.defineProperty(es, "url", { value: s });
      Object.defineProperty(es, "readyState", { value: 2 });
      Object.defineProperty(es, "withCredentials", { value: false });
      Object.defineProperty(es, "close", { value: () => undefined });
      Object.defineProperty(es, "onmessage", { value: null, writable: true });
      Object.defineProperty(es, "onerror", { value: null, writable: true });
      Object.defineProperty(es, "onopen", { value: null, writable: true });
      window.setTimeout(() => {
        (es as any).onerror?.(new Event("error"));
        es.dispatchEvent(new Event("error"));
      }, 0);
      return es;
    }
    return new RealES(url, eventSourceInit);
  } as unknown as typeof EventSource;
  window.EventSource = GuardedES;

  return () => { window.WebSocket = RealWS; window.EventSource = RealES; };
}

// ── 安装 ───────────────────────────────────────────────────────────────────────

let installed: (() => void) | null = null;

/**
 * 安装演示运行时。返回卸载函数（主要是测试用；生产环境装一次就不卸）。
 * 会接收所有已创建的 axios 实例：client.ts 的 apiClient 由 index.ts 传入。
 */
// ── MapLibre 直接拉的后端地址 ─────────────────────────────────────────────────
// 大量图层把 URL 直接交给 MapLibre（addSource({ data: "/api/v1/..." })），下载发生在它的 worker 里，
// 绕过了上面的 fetch 包装，请求落到站点的 SPA 兜底页（200 + index.html），表现为「数据源返回了无法解析的内容」。
// MapView 的 transformRequest 把这些地址改写成 ggipdemo://，再由这里（主线程）按快照规则读取。
export const DEMO_MAP_PROTOCOL = "ggipdemo";

function installMapProtocol(): () => void {
  maplibregl.addProtocol(DEMO_MAP_PROTOCOL, async (params) => {
    const url = params.url.slice(`${DEMO_MAP_PROTOCOL}://`.length);
    const snap = await readSnapshot(url);
    if (snap?.status !== 200) {
      recordMiss(url);
      // 消息里带 api/v1/，MapDiagnostics 据此把图层标成「演示版无数据」
      throw new Error(`demo_unavailable: ${splitUrl(url, API_BASE).path} (api/v1/)`);
    }
    return { data: snap.body };
  });
  return () => maplibregl.removeProtocol(DEMO_MAP_PROTOCOL);
}

export function installDemoRuntime(clients: AxiosInstance[], hooks: { onReady?: () => void } = {}): () => void {
  if (installed) return installed;
  // 把演示三语目录交给非渲染上下文的取词函数（i18n/catalogs/demo.ts 的 demoText）
  demoTexts.current = DEMO_TEXT;
  const undo: (() => void)[] = [];
  for (const c of clients) installAxiosAdapter(c);
  undo.push(installFetchWrapper());
  undo.push(blockRealtimeToBackend());
  undo.push(installMapProtocol());
  void loadDemoMeta();
  hooks.onReady?.();
  installed = () => { for (const u of undo.reverse()) u(); installed = null; };
  return installed;
}
