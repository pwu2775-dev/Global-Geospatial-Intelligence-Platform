/**
 * 监控摄像头面板的纯逻辑：把 /osint/cctv 的 GeoJSON 解析为扁平列表，
 * 再按类型(kind)/来源(source)/检索词过滤。与渲染无关，便于单测。
 */

import { textOf } from "../i18n/catalog";
import { P6D_MISC_TEXT } from "../i18n/catalogs/p6dMisc";
import { currentLanguage } from "../i18n/store";

const ID_UNNAMED_CAMERA = "未命名摄像头";
export const unnamedCamera = () => textOf(currentLanguage(), P6D_MISC_TEXT.cameraUnnamed, "p6dMisc", "cameraUnnamed");

export type CameraKind = "snapshot" | "live";

export interface CameraFeature {
  id: string;
  kind: CameraKind;
  name: string;
  city: string;
  country?: string;
  source: string;
  lat: number;
  lon: number;
  feed_url?: string | null;
  video_id?: string;
  platform?: "youtube";
}

interface RawFeature {
  type?: string;
  geometry?: { type?: string; coordinates?: unknown } | null;
  properties?: Record<string, unknown> | null;
}

function isFiniteNumber(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

/**
 * FNV-1a（32 位）：把相机的稳定特征压成短键。取 8 位十六进制，既能放进 URL query
 * （历史接口要按它查），也不会把相机名之类的原文带进日志。
 */
function fnv1a(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

/** 坐标归一化：5 位小数既能区分相邻机位（约 1 m），又能吸收上游浮点尾数抖动。 */
const normCoord = (v: number): string => v.toFixed(5);

/**
 * 相机的稳定标识。
 *
 * 原实现是 `${kind}:${i}:${lon}:${lat}`，其中 i 是遍历序号——上游换序、或某个源
 * 失败掉出列表导致后面全体前移时，**同一台相机就会拿到不同的 id**：侧栏的展开态会
 * 串到别的相机上，归档历史也会被拆成一堆互不相干的条目。改为由内容派生。
 *
 * 为何用「源 + 名称 + 坐标」而不是仅坐标：同一交通局在同一路口可能上报多路相机
 * （安大略 511 的一个站点就有 1~3 个视角），仅坐标会撞成一个键。名称并入后代价是
 * 上游改名会断开该相机此前的归档连续性——这种情形极少，且改名本身已不是同一命名实体。
 */
export function cameraIdFor(kind: CameraKind, source: string, name: string, lon: number, lat: number): string {
  return `${kind}:${fnv1a(`${source}|${name}|${normCoord(lon)}|${normCoord(lat)}`)}`;
}

/** rows: /osint/cctv 的 FeatureCollection → 扁平化列表。坐标非法的要素直接丢弃。 */
export function parseCctvFeatureCollection(fc: { features?: unknown[] } | null | undefined): CameraFeature[] {
  const out: CameraFeature[] = [];
  const features = (fc?.features ?? []) as RawFeature[];
  for (const f of features) {
    const coords = f?.geometry?.coordinates;
    if (!Array.isArray(coords) || coords.length < 2) continue;
    const [lon, lat] = coords;
    if (!isFiniteNumber(lon) || !isFiniteNumber(lat)) continue;
    const p = f.properties ?? {};
    const kind: CameraKind = p.kind === "live" ? "live" : "snapshot";
    const rawName = typeof p.name === "string" && p.name ? p.name : ID_UNNAMED_CAMERA;
    const name = rawName === ID_UNNAMED_CAMERA ? unnamedCamera() : rawName;
    const source = typeof p.source === "string" ? p.source : "";
    const city = typeof p.city === "string" ? p.city : "";
    out.push({
      // 后端若明确给了 cam_id 就以它为准，否则按内容派生（见 cameraIdFor）
      id: typeof p.cam_id === "string" && p.cam_id ? p.cam_id : cameraIdFor(kind, source, rawName, lon, lat),
      kind, name, city, lat, lon, source,
      country: typeof p.country === "string" ? p.country : undefined,
      feed_url: typeof p.feed_url === "string" ? p.feed_url : null,
      video_id: typeof p.video_id === "string" ? p.video_id : undefined,
      platform: p.platform === "youtube" ? "youtube" : undefined,
    });
  }
  return out;
}

export interface CameraFilterOptions {
  kind?: "all" | CameraKind;
  source?: string;
  query?: string;
}

/** kind/source 精确匹配；query 在 name/city/source/country 里做大小写不敏感子串匹配。 */
export function filterCameras(cameras: CameraFeature[], opts: CameraFilterOptions): CameraFeature[] {
  const kind = opts.kind ?? "all";
  const source = opts.source?.trim();
  const q = opts.query?.trim().toLowerCase();
  return cameras.filter((c) => {
    if (kind !== "all" && c.kind !== kind) return false;
    if (source && c.source !== source) return false;
    if (q) {
      const hay = `${c.name} ${c.city} ${c.source} ${c.country ?? ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}
