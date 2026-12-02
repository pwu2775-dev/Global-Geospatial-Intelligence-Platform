/**
 * Protomaps（PMTiles 矢量底图）接入工具。
 *
 * 定位：MapTiler/CARTO 的自托管兜底——PMTiles 是单文件瓦片归档，浏览器经
 * HTTP Range 直接读取，不需要瓦片服务器与任何密钥/账号。数据源自 OSM
 * （ODbL，需署名），标注中文（zh-Hans）。
 *
 * 瓦片源解析顺序：
 *   1. VITE_PROTOMAPS_PMTILES_URL（构建期）或 localStorage 覆盖（运行期）——
 *      自托管文件的 URL，任何支持 Range 的静态服务均可；
 *   2. 官方 daily build（build.protomaps.com/{YYYYMMDD}.pmtiles）。上游 CORS 只放行
 *      少数开发端口，所以一律经后端同源代理读取（见 protomapsFetchUrl）。build 文件名按 UTC 日期回溯探测（最多 5 天，
 *      防当日 build 缺失），结果缓存 24h，探测失败时回落到上次缓存的 URL
 *      （build 保留至少一周，缓存 2 天内大概率仍有效）。
 */

import maplibregl from "maplibre-gl";
import { Protocol } from "pmtiles";
import { layers, namedFlavor } from "@protomaps/basemaps";
import type { LabelLanguage } from "./mapLabelLanguage";

export const PROTOMAPS_FALLBACK_ID = "protomaps-dark";

const FLAVORS: Record<string, string> = {
  "protomaps-dark": "dark",
  "protomaps-light": "light",
};

/**
 * 标注语言 → @protomaps/basemaps 的 lang。该库只有「目标语言 + name:en 回退」，
 * 没有独立的「当地名」选项；local 先用非 en 的 zh-Hans 生成样式，再由
 * applyMapLabelLanguage 把 symbol 图层的 text-field 还原成样式原表达式。
 */
const PROTOMAPS_LANG: Record<LabelLanguage, string> = {
  "zh-CN": "zh-Hans",
  en: "en",
  ja: "ja",
  local: "zh-Hans",
};

const GLYPHS = "https://protomaps.github.io/basemaps-assets/fonts/{fontstack}/{range}.pbf";
const sprite = (flavor: string) => `https://protomaps.github.io/basemaps-assets/sprites/v4/${flavor}`;
const ATTRIBUTION = '<a href="https://protomaps.com">Protomaps</a> © <a href="https://openstreetmap.org">OpenStreetMap</a>';

const LS_URL = "ggip-protomaps-build-v2";
const LS_TS = "ggip-protomaps-build-v2-ts";
const CACHE_TTL_MS = 24 * 3600 * 1000;

// ── 协议注册：整个应用生命周期注册一次即可（pmtiles 官方建议）────────────────

let protocolRegistered = false;

export function registerProtomapsProtocol(): void {
  if (protocolRegistered) return;
  const protocol = new Protocol();
  maplibregl.addProtocol("pmtiles", protocol.tile);
  protocolRegistered = true;
}

// ── 瓦片 URL 解析 ────────────────────────────────────────────────────────────

/** 运行期覆盖（密钥面板同款思路）：localStorage 里的自托管文件 URL。 */
function overrideUrl(): string {
  try { return localStorage.getItem("ggip-protomaps-url")?.trim() || ""; } catch { return ""; }
}

/** 构建期覆盖（.env）：VITE_PROTOMAPS_PMTILES_URL。 */
function envUrl(): string {
  return ((import.meta as any).env?.VITE_PROTOMAPS_PMTILES_URL || "").trim();
}

function cachedUrl(): { url: string; fresh: boolean } {
  try {
    const url = localStorage.getItem(LS_URL) || "";
    const ts = Number(localStorage.getItem(LS_TS)) || 0;
    return { url, fresh: url !== "" && Date.now() - ts < CACHE_TTL_MS };
  } catch { return { url: "", fresh: false }; }
}

/** UTC 日期字符串回溯列表：今天、昨天、… 最多 5 天（防当日 build 缺失）。 */
function buildDateCandidates(): string[] {
  const out: string[] = [];
  for (let back = 0; back < 5; back++) {
    const d = new Date(Date.now() - back * 24 * 3600 * 1000);
    out.push(`${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, "0")}${String(d.getUTCDate()).padStart(2, "0")}`);
  }
  return out;
}

/**
 * daily build 的实际读取地址：经后端同源代理（/api/v1/map/protomaps/{date}.pmtiles）。
 * build.protomaps.com 的 CORS 只放行 localhost:3000/5173 等开发端口——网页开发版恰好在 5173 能直连，
 * 桌面版（127.0.0.1:47615）和任何部署地址都会被拒，探测失败后样式回落默认深色 CARTO，
 * 表现为「选了 Protomaps Light 还是深色」（2026-11-28）。缓存里仍存上游原地址，只在发请求时改写；
 * 自托管覆盖地址（自己的服务，CORS 自己配）不改写。须为绝对地址：pmtiles:// 不认相对路径。
 */
export function protomapsFetchUrl(url: string): string {
  const m = /^https:\/\/build\.protomaps\.com\/(\d{8})\.pmtiles$/.exec(url);
  if (!m) return url;
  const base = ((import.meta as any).env?.VITE_API_BASE_URL || "/api/v1").replace(/\/+$/, "");
  let abs = base;
  try { abs = new URL(base, globalThis.location?.href).href.replace(/\/+$/, ""); } catch { /* 非浏览器环境：保留原样 */ }
  return `${abs}/map/protomaps/${m[1]}.pmtiles`;
}

async function probeBuild(date: string): Promise<boolean> {
  // Range 请求只拉 1 字节，HEAD 在 R2 上未必支持，GET+Range 最可靠
  try {
    const r = await fetch(protomapsFetchUrl(`https://build.protomaps.com/${date}.pmtiles`),
      { method: "GET", headers: { Range: "bytes=0-0" }, cache: "no-store" });
    // 只认 206 且不是网页：站点没有代理时 SPA 兜底会对任何路径返回 200 + index.html，
    // 曾因此把不存在的 build 日期当成可用并缓存 24 小时（演示站，2026-12-02）。
    return r.status === 206 && !(r.headers?.get?.("content-type") || "").includes("text/html");
  } catch { return false; }
}

/** 同步取当前已知可用的瓦片 URL（可能来自缓存/覆盖；没有则返回 null）。 */
export function protomapsSourceUrl(): string | null {
  const ov = overrideUrl() || envUrl();
  if (ov) return ov;
  const { url } = cachedUrl();
  return url || null;
}

/**
 * 当前同步取到的地址是否是过期缓存（超过 24h）。过期时调用方先照用（能画多少画多少），
 * 再后台 ensureProtomapsSourceUrl() 刷新。原先只在「无缓存」时才探测，旧地址会被一直沿用；
 * Protomaps 只保留约一周的 daily build，旧文件 404 后底图就永久空白。手动/构建期覆盖地址不过期。
 */
export function protomapsUrlStale(): boolean {
  if (overrideUrl() || envUrl()) return false;
  const { url, fresh } = cachedUrl();
  return url !== "" && !fresh;
}

/**
 * 解析瓦片 URL（异步探测 daily build，结果缓存 24h）。
 * 失败时返回缓存里最后已知 URL（可能过期），全无则 null。
 */
export async function ensureProtomapsSourceUrl(): Promise<string | null> {
  const ov = overrideUrl() || envUrl();
  if (ov) return ov;
  const { url, fresh } = cachedUrl();
  if (fresh) return url;
  for (const date of buildDateCandidates()) {
    if (await probeBuild(date)) {
      try {
        localStorage.setItem(LS_URL, `https://build.protomaps.com/${date}.pmtiles`);
        localStorage.setItem(LS_TS, String(Date.now()));
      } catch { /* 隐私模式：不持久化，本会话内仍可用 */ }
      return `https://build.protomaps.com/${date}.pmtiles`;
    }
  }
  return url || null;   // 探测全败：回落到上次缓存（可能已过期，但值得一试）
}

// ── 样式构建 ─────────────────────────────────────────────────────────────────

/** 是否 Protomaps 底图 id。 */
export function isProtomapsBasemap(id: string): boolean {
  return id in FLAVORS;
}

/**
 * 构建 Protomaps 样式对象；瓦片 URL 未就绪时返回 null（调用方回落 DEFAULT_STYLE
 * 并异步 ensure 后重试）。sky 不在此注入——与 globalSatelliteStyle 同一约定，
 * 由 MapView 的切换点按当前投影统一附加。
 */
export function buildProtomapsStyle(id: string, labelLang: LabelLanguage = "zh-CN"): maplibregl.StyleSpecification | null {
  const flavor = FLAVORS[id];
  const url = protomapsSourceUrl();
  if (!flavor || !url) return null;
  const lang = PROTOMAPS_LANG[labelLang];
  return {
    version: 8,
    glyphs: GLYPHS,
    sprite: sprite(flavor),
    sources: {
      protomaps: {
        type: "vector",
        url: `pmtiles://${protomapsFetchUrl(url)}`,
        attribution: ATTRIBUTION,
      },
    },
    layers: layers("protomaps", namedFlavor(flavor), { lang }),
  } as unknown as maplibregl.StyleSpecification;
}

// ── 底图切换提示（兜底自动切换时告知用户；项目无全局 toast，自包含实现）────────

export function showBasemapNotice(text: string): void {
  try {
    const el = document.createElement("div");
    el.textContent = text;
    el.style.cssText = [
      "position:fixed", "left:50%", "bottom:56px", "transform:translateX(-50%)",
      "z-index:9999", "max-width:min(560px,calc(80 * var(--zvw)))", "padding:9px 16px",
      "background:rgba(12,16,20,0.94)", "color:#e8e3d8", "border:1px solid rgba(255,255,255,0.18)",
      "border-radius:6px", "font:12px/1.6 'Open Sans',system-ui,sans-serif",
      "box-shadow:0 6px 24px rgba(0,0,0,0.45)", "pointer-events:none",
      "transition:opacity 0.5s", "opacity:0",
    ].join(";");
    document.body.appendChild(el);
    requestAnimationFrame(() => { el.style.opacity = "1"; });
    setTimeout(() => {
      el.style.opacity = "0";
      setTimeout(() => el.remove(), 600);
    }, 6000);
  } catch { /* 无 DOM 环境（如 SSR 测试）：静默跳过 */ }
}
