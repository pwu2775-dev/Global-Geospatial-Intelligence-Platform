/** 月球 / 火星轨道器：后端按 Horizons 星下点逐分钟样本给出一个时间窗，前端按本机时钟在样本间插值。 */
import apiClient from "../../api/client";
import type { SiteBody } from "./solarLandingSites";

/** [unix 秒, 经度(-180..180, 东正), 纬度, 距天体表面高度 km] */
export type OrbiterSample = [number, number, number, number];
export interface OrbiterTrack { id: number; name: string; agency: string; samples: OrbiterSample[] }
export interface OrbiterFix { lon: number; lat: number; altKm: number }

export async function loadOrbiters(body: SiteBody, signal?: AbortSignal): Promise<OrbiterTrack[]> {
  const r = await apiClient.get<{ orbiters: { id: number; name: string; agency: string; available: boolean; samples?: OrbiterSample[] }[] }>(
    `/space/solar-system/orbiters/${body}`, { signal, timeout: 60000 });
  return r.data.orbiters.filter(o => o.available && o.samples?.length).map(o => ({ id: o.id, name: o.name, agency: o.agency, samples: o.samples! }));
}

const RAD = Math.PI / 180;
const toVec = (lon: number, lat: number, alt: number, radius: number): [number, number, number] => {
  const r = radius + alt, cl = Math.cos(lat * RAD);
  return [r * cl * Math.cos(lon * RAD), r * cl * Math.sin(lon * RAD), r * Math.sin(lat * RAD)];
};

/** 在样本间做直角坐标线性插值再还原经纬度：过极点与 ±180° 经线都不会跳变。时间落在窗口外返回 null。 */
export function orbiterAt(samples: OrbiterSample[], ms: number, radiusKm: number): OrbiterFix | null {
  if (samples.length < 2) return null;
  const t = ms / 1000;
  if (t < samples[0][0] || t > samples[samples.length - 1][0]) return null;
  let lo = 0, hi = samples.length - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (samples[mid][0] <= t) lo = mid; else hi = mid; }
  const a = samples[lo], b = samples[hi], k = b[0] === a[0] ? 0 : (t - a[0]) / (b[0] - a[0]);
  const va = toVec(a[1], a[2], a[3], radiusKm), vb = toVec(b[1], b[2], b[3], radiusKm);
  const x = va[0] + (vb[0] - va[0]) * k, y = va[1] + (vb[1] - va[1]) * k, z = va[2] + (vb[2] - va[2]) * k;
  const r = Math.hypot(x, y, z);
  return { lon: Math.atan2(y, x) / RAD, lat: Math.asin(z / r) / RAD, altKm: r - radiusKm };
}
