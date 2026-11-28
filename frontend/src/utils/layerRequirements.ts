/**
 * 图层前置条件登记表。
 *
 * 很多图层在条件不满足时打开开关会「毫无反应」（无数据、无报错），
 * 这里把散落在各图层组件里的条件集中登记，供图层面板做事前提示。
 */

import { fill, textOf } from "../i18n/catalog";
import { LAYER_REQ, LAYER_REQ_CRED } from "../i18n/catalogs/layerReq";
import { currentLanguage } from "../i18n/store";
import type { Language } from "../i18n/types";

/** 前端环境变量形式的凭据依赖。 */
export type EnvKey = "VITE_MAPTILER_API_KEY" | "VITE_OPENWEATHER_API_KEY" | "VITE_MAPILLARY_API_KEY";

export interface LayerRequirement {
  /** 缺少该前端环境变量时，图层完全不出数据（硬依赖）。 */
  requiresEnvKey?: EnvKey;
  /** 缺少该前端环境变量时，功能降级但仍可用（软依赖）。 */
  degradesWithoutEnvKey?: EnvKey;
  /** 低于该缩放级别时不请求/不渲染数据。 */
  minZoom?: number;
  /**
   * 该图层的三维表现（真实轨道/飞行高度）仅在球面投影下生效。
   * 注意这不是「没有数据」——墨卡托下有 2D 回退图层，只是失去高度维度。
   */
  degradesOutsideGlobe?: boolean;
  /** 依赖后端凭据，前端无法探测，只能固定提示。 */
  requiresServerCredential?: string;
}

/**
 * 只登记「不满足时用户会感到困惑」的条件。
 * 纯粹的 minzoom 样式细节（标注在某级别才出现）不登记，避免噪音。
 */
export const LAYER_REQUIREMENTS: Record<string, LayerRequirement> = {
  "terrain-contours": { requiresEnvKey: "VITE_MAPTILER_API_KEY", minZoom: 9 },
  "infrastructure-buildings": { minZoom: 15 },
  "infrastructure-roads-3d": { minZoom: 13 },
  "grid-mgrs": { minZoom: 7 },
  "broadcast-hfsdr": { minZoom: 5 },
  "broadcast-radio": { minZoom: 6 },
  "weather-temperature": { degradesWithoutEnvKey: "VITE_OPENWEATHER_API_KEY" },
  "weather-precipitation": { degradesWithoutEnvKey: "VITE_OPENWEATHER_API_KEY" },
  "weather-clouds": { degradesWithoutEnvKey: "VITE_OPENWEATHER_API_KEY" },
  "weather-pressure": { degradesWithoutEnvKey: "VITE_OPENWEATHER_API_KEY" },
  "conflict-events": { requiresServerCredential: "ACLED 凭据" },
  "osint-humanitarian": { requiresServerCredential: "ReliefWeb appname" },
  "admin-tianditu-boundary": { requiresServerCredential: "TIANDITU_API_KEY" },
  "osint-disaster-extents": { minZoom: 7 },
  "osint-mapillary": { requiresEnvKey: "VITE_MAPILLARY_API_KEY" },
  "osint-3dmr": { minZoom: 10 },
  "road-congestion": { requiresServerCredential: "TOMTOM_API_KEY" },
  "road-incidents": { requiresServerCredential: "TOMTOM_API_KEY" },
  "road-signals": { minZoom: 14 },
  "transit-network": { requiresServerCredential: "TRANSITLAND_API_KEY" },
  "transit-vehicles": { requiresServerCredential: "TRANSITLAND_API_KEY" },
  "space-satellites": { degradesOutsideGlobe: true },
  aircraft: { degradesOutsideGlobe: true },
  // 该图层的 circle 层带 minzoom: 3，低于 3 级打开开关会是"毫无反应"的空画面
  "weather-aviation-metar": { minZoom: 3 },
};

/** 一条待展示的提示。level=blocked 表示当前完全不会出数据。 */
export interface RequirementNotice {
  level: "blocked" | "degraded";
  text: string;
}

/** 默认的环境变量探测。测试可通过参数注入替代实现。 */
function hasEnv(name: EnvKey): boolean {
  const env = (import.meta as any).env ?? {};
  return !!env[name];
}

/**
 * 求出某图层当前未满足的前置条件。
 * @param layerId 图层 ID
 * @param zoom 当前缩放级别
 * @param projection 当前投影
 * @param envHas 密钥探测函数；默认读 import.meta.env，测试可注入以摆脱本机 .env 影响
 */
function reqText(id: string, lang: Language, values?: Record<string, string | number>): string {
  const raw = textOf(lang, LAYER_REQ[id], "layerReq", id);
  return values ? fill(raw, values) : raw;
}

export function requirementNotices(
  layerId: string,
  zoom: number,
  projection: string,
  envHas?: (name: EnvKey) => boolean,
  lang: Language = currentLanguage(),
): RequirementNotice[] {
  const probe = envHas ?? hasEnv;
  const req = LAYER_REQUIREMENTS[layerId];
  if (!req) return [];
  const out: RequirementNotice[] = [];

  if (req.requiresEnvKey && !probe(req.requiresEnvKey)) {
    out.push({ level: "blocked", text: reqText("noEnv", lang, { key: req.requiresEnvKey }) });
  }
  if (req.degradesWithoutEnvKey && !probe(req.degradesWithoutEnvKey)) {
    out.push({ level: "degraded", text: reqText("openweather", lang) });
  }
  if (req.requiresServerCredential) {
    const name = textOf(lang, LAYER_REQ_CRED[req.requiresServerCredential], "layerReqCred", req.requiresServerCredential, req.requiresServerCredential);
    out.push({ level: "degraded", text: reqText("server", lang, { name }) });
  }
  if (req.degradesOutsideGlobe && projection !== "globe") {
    out.push({ level: "degraded", text: reqText("flat", lang) });
  }
  if (req.minZoom != null && zoom < req.minZoom) {
    out.push({ level: "blocked", text: reqText("zoom", lang, { min: req.minZoom, zoom: zoom.toFixed(1) }) });
  }
  return out;
}

// ── 面板重渲染闸门（OPT-002）─────────────────────────────────────────────────
// 图层面板有数百行，若直接订阅 store.zoom，每次手势结束（moveend 写 viewport）都整面板重渲染。
// 提示是否出现只在跨越某个 minZoom 阈值时才变化：面板订阅"阈值分档"，具体读数由各提示行自己订阅。
const MIN_ZOOM_THRESHOLDS = [...new Set(Object.values(LAYER_REQUIREMENTS).map((r) => r.minZoom).filter((z): z is number => z != null))].sort((a, b) => a - b);

/** 当前缩放跨过了几个 minZoom 阈值（只有它变了，各图层的提示集合才可能变）。 */
export function requirementZoomBucket(zoom: number): number {
  let n = 0;
  for (const t of MIN_ZOOM_THRESHOLDS) if (zoom >= t) n++;
  return n;
}

/**
 * 提示行要用的缩放读数：只有该图层有 minZoom 且尚未达到时才需要具体数值（显示"当前 x.x"），
 * 取 0.1 精度（与显示一致）；否则返回 Infinity，表示"已满足"，读数变化不触发重渲染。
 */
export function requirementDisplayZoom(layerId: string, zoom: number): number {
  const m = LAYER_REQUIREMENTS[layerId]?.minZoom;
  if (m == null || zoom >= m) return Number.POSITIVE_INFINITY;
  return Math.floor(zoom * 10) / 10;
}

// ── 底图的密钥依赖（底图与视图页，与图层面板同一套文案与样式）────────────────────
// MapTiler 系列：有前端 MapTiler 密钥时 carto-* 三个 id 即 MapTiler Streets/Voyager（见 basemapCatalog）；
// 没有密钥时 carto-* 是免密钥的 CARTO 兜底，maptiler-* 不出现在目录里。
const MAPTILER_BASEMAPS = new Set(["carto-dark", "carto-positron", "carto-voyager", "maptiler-satellite", "maptiler-terrain"]);
// 后端代理的底图：密钥留在服务端，前端无法探测，只能固定提示（同图层的 requiresServerCredential）
const SERVER_KEY_BASEMAPS: Record<string, string> = {
  "tianditu-satellite": "TIANDITU_API_KEY",
  "bing-satellite": "BING_MAPS_API_KEY",
};
/** 服务端密钥 → /keys/status 的 source id */
const SERVER_KEY_SOURCE: Record<string, string> = { TIANDITU_API_KEY: "tianditu", BING_MAPS_API_KEY: "bing_maps" };

/**
 * @param serverConfigured /keys/status 的 configured（source id → 是否已配置）。已确认配置的服务端密钥不再提示「未配置时为空」。
 */
export function basemapRequirementNotices(id: string, hasMaptilerKey: boolean, lang: Language = currentLanguage(), serverConfigured: Record<string, boolean> = {}): RequirementNotice[] {
  if (MAPTILER_BASEMAPS.has(id)) {
    return hasMaptilerKey ? [{ level: "degraded", text: reqText("maptilerClient", lang) }] : [];
  }
  const cred = SERVER_KEY_BASEMAPS[id];
  if (cred && serverConfigured[SERVER_KEY_SOURCE[cred]] === true) return [];
  if (cred) {
    const name = textOf(lang, LAYER_REQ_CRED[cred], "layerReqCred", cred, cred);
    return [{ level: "degraded", text: reqText("server", lang, { name }) }];
  }
  return [];
}
