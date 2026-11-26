/**
 * 前端高程源选择：有 Mapterhorn 高精度覆盖就用它，否则 AWS Terrarium。
 * 事实依据与后端 app/services/dem_source.py 相同：Mapterhorn 全球只到 z12（与 AWS 同档 30 m），
 * 更高缩放只在有高精度数据的地区存在，超出覆盖返回 404 且不会自动退到上一级——所以要先探测。
 * 探测用 HEAD（Cloudflare 公共端点，CORS 放开）；失败/限流一律当"没覆盖"且不缓存。
 */

import { textOf } from "../i18n/catalog";
import { P6D_MISC_TEXT } from "../i18n/catalogs/p6dMisc";
import { currentLanguage } from "../i18n/store";

const label = (id: string) => textOf(currentLanguage(), P6D_MISC_TEXT[id], "p6dMisc", id);

export const MAPTERHORN_TILES = "https://tiles.mapterhorn.com/{z}/{x}/{y}.webp";
export const AWS_TILES = "https://elevation-tiles-prod.s3.amazonaws.com/terrarium/{z}/{x}/{y}.png";
export const PROBE_ZOOM = 14;
/** 低于此缩放没必要换：Mapterhorn 低级别与 AWS 同为 ~30 m，换源只会白白多探测 */
export const MIN_SWITCH_ZOOM = 11;

export type DemKind = "aws" | "mapterhorn";
export type DemMode = "auto" | "aws";

export interface DemSourceSpec {
  kind: DemKind; tiles: string[]; tileSize: number; maxzoom: number; attribution: string; label: string;
}

export function demSourceSpec(kind: DemKind): DemSourceSpec {
  return kind === "mapterhorn"
    ? { kind, tiles: [MAPTERHORN_TILES], tileSize: 512, maxzoom: PROBE_ZOOM, attribution: "© Mapterhorn", label: label("demMapterhornLabel") }
    : { kind, tiles: [AWS_TILES], tileSize: 256, maxzoom: 13, attribution: "© AWS Terrain Tiles", label: label("demAwsLabel") };
}

export function tileOf(lon: number, lat: number, z: number): [number, number] {
  const n = 2 ** z;
  const la = Math.max(-85.05112878, Math.min(85.05112878, lat));
  const x = Math.floor(((lon + 180) / 360) * n);
  const y = Math.floor(((1 - Math.asinh(Math.tan((la * Math.PI) / 180)) / Math.PI) / 2) * n);
  return [Math.max(0, Math.min(n - 1, x)), Math.max(0, Math.min(n - 1, y))];
}

const cache = new Map<string, boolean>();
export function clearCoverageCache() { cache.clear(); }

type FetchLike = (url: string, init?: RequestInit) => Promise<{ status: number }>;

/** 该点所在的 Mapterhorn z{PROBE_ZOOM} 瓦片是否存在。 */
export async function mapterhornCovers(lon: number, lat: number, f: FetchLike = fetch as unknown as FetchLike): Promise<boolean> {
  const [x, y] = tileOf(lon, lat, PROBE_ZOOM);
  const key = `${PROBE_ZOOM}/${x}/${y}`;
  const hit = cache.get(key);
  if (hit !== undefined) return hit;
  try {
    const r = await f(MAPTERHORN_TILES.replace("{z}", String(PROBE_ZOOM)).replace("{x}", String(x)).replace("{y}", String(y)), { method: "HEAD" });
    if (r.status === 200) { cache.set(key, true); return true; }
    if (r.status === 404) { cache.set(key, false); return false; }
    return false;       // 429/5xx：不下结论、不缓存
  } catch {
    return false;       // 网络/CORS 失败：不缓存
  }
}

/**
 * 视野内高精度是否全覆盖：中心 + 四角都要有——否则 MapLibre 会在没覆盖的瓦片上留空洞（404 不回退）。
 * 缩放低于 MIN_SWITCH_ZOOM 直接用 AWS。
 */
export async function pickDemKind(
  mode: DemMode, view: { zoom: number; center: [number, number]; bounds: [number, number, number, number] },
  f?: FetchLike,
): Promise<DemKind> {
  if (mode === "aws" || view.zoom < MIN_SWITCH_ZOOM) return "aws";
  const [w, s, e, n] = view.bounds;
  const pts: [number, number][] = [view.center, [w, s], [w, n], [e, s], [e, n]];
  const res = await Promise.all(pts.map(([lo, la]) => mapterhornCovers(lo, la, f)));
  return res.every(Boolean) ? "mapterhorn" : "aws";
}
