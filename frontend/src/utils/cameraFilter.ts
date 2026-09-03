/**
 * 监控摄像头面板的纯逻辑：把 /osint/cctv 的 GeoJSON 解析为扁平列表，
 * 再按类型(kind)/来源(source)/检索词过滤。与渲染无关，便于单测。
 */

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

/** rows: /osint/cctv 的 FeatureCollection → 扁平化列表。坐标非法的要素直接丢弃。 */
export function parseCctvFeatureCollection(fc: { features?: unknown[] } | null | undefined): CameraFeature[] {
  const out: CameraFeature[] = [];
  const features = (fc?.features ?? []) as RawFeature[];
  let i = 0;
  for (const f of features) {
    i += 1;
    const coords = f?.geometry?.coordinates;
    if (!Array.isArray(coords) || coords.length < 2) continue;
    const [lon, lat] = coords;
    if (!isFiniteNumber(lon) || !isFiniteNumber(lat)) continue;
    const p = f.properties ?? {};
    const kind: CameraKind = p.kind === "live" ? "live" : "snapshot";
    const name = typeof p.name === "string" && p.name ? p.name : "未命名摄像头";
    const source = typeof p.source === "string" ? p.source : "";
    const city = typeof p.city === "string" ? p.city : "";
    out.push({
      // 数据源没有稳定的主键；用内容+序号拼一个足够稳定唯一的 key。
      id: `${kind}:${i}:${lon}:${lat}`,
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
