/** 月球 / 火星轨道器：后端按 Horizons 星下点逐分钟样本给出一个时间窗，前端按本机时钟在样本间插值。 */
import apiClient from "../../api/client";
import type { SiteBody } from "./solarLandingSites";

/** [unix 秒, 经度(-180..180, 东正), 纬度, 距天体表面高度 km] */
export type OrbiterSample = [number, number, number, number];
export interface OrbiterTrack { id: number; name: string; agency: string; periodH: number; samples: OrbiterSample[] }
export interface OrbiterFix { lon: number; lat: number; altKm: number }

export async function loadOrbiters(body: SiteBody, signal?: AbortSignal): Promise<OrbiterTrack[]> {
  const r = await apiClient.get<{ orbiters: { id: number; name: string; agency: string; available: boolean; period_h?: number; samples?: OrbiterSample[] }[] }>(
    `/space/solar-system/orbiters/${body}`, { signal, timeout: 60000 });
  return r.data.orbiters.filter(o => o.available && o.samples?.length).map(o => ({ id: o.id, name: o.name, agency: o.agency, periodH: o.period_h ?? 2, samples: o.samples! }));
}

const RAD = Math.PI / 180;
const toVec = (lon: number, lat: number, alt: number, radius: number): [number, number, number] => {
  const r = radius + alt, cl = Math.cos(lat * RAD);
  return [r * cl * Math.cos(lon * RAD), r * cl * Math.sin(lon * RAD), r * Math.sin(lat * RAD)];
};

/**
 * 瞬时轨道倾角（度，相对天体赤道面）：星下点样本在天体固连系里，位置差分得到的速度要加上牵连速度 ω×r
 * 才是惯性系速度；再由 h = r×v 与自转轴（固连系 +Z）的夹角得到倾角。样本窗口外或数据不足返回 null。
 */
export function orbiterInclinationDeg(samples: OrbiterSample[], ms: number, radiusKm: number, rotRateRadS: number): number | null {
  if (samples.length < 2) return null;
  const t = ms / 1000;
  if (t < samples[0][0] || t > samples[samples.length - 1][0]) return null;
  let lo = 0, hi = samples.length - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (samples[mid][0] <= t) lo = mid; else hi = mid; }
  const a = samples[lo], b = samples[hi], dt = b[0] - a[0];
  if (!(dt > 0)) return null;
  const pa = toVec(a[1], a[2], a[3], radiusKm), pb = toVec(b[1], b[2], b[3], radiusKm);
  const r: [number, number, number] = [(pa[0] + pb[0]) / 2, (pa[1] + pb[1]) / 2, (pa[2] + pb[2]) / 2];
  const v: [number, number, number] = [
    (pb[0] - pa[0]) / dt - rotRateRadS * r[1],
    (pb[1] - pa[1]) / dt + rotRateRadS * r[0],
    (pb[2] - pa[2]) / dt,
  ];
  const hz = r[0] * v[1] - r[1] * v[0];
  const hn = Math.hypot(r[1] * v[2] - r[2] * v[1], r[2] * v[0] - r[0] * v[2], hz);
  if (!(hn > 0)) return null;
  return Math.acos(Math.max(-1, Math.min(1, hz / hn))) / RAD;
}

/** 方向按球面大圆插值（slerp）、高度线性插值：过极点与 ±180° 经线不跳变，也不会因弦长下沉。时间落在窗口外返回 null。 */
export function orbiterAt(samples: OrbiterSample[], ms: number, _radiusKm?: number): OrbiterFix | null {
  if (samples.length < 2) return null;
  const t = ms / 1000;
  if (t < samples[0][0] || t > samples[samples.length - 1][0]) return null;
  let lo = 0, hi = samples.length - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (samples[mid][0] <= t) lo = mid; else hi = mid; }
  const a = samples[lo], b = samples[hi], k = b[0] === a[0] ? 0 : (t - a[0]) / (b[0] - a[0]);
  const ua = toVec(a[1], a[2], 0, 1), ub = toVec(b[1], b[2], 0, 1);
  const dot = Math.max(-1, Math.min(1, ua[0] * ub[0] + ua[1] * ub[1] + ua[2] * ub[2]));
  const omega = Math.acos(dot), so = Math.sin(omega);
  const wa = so < 1e-9 ? 1 - k : Math.sin((1 - k) * omega) / so, wb = so < 1e-9 ? k : Math.sin(k * omega) / so;
  const x = ua[0] * wa + ub[0] * wb, y = ua[1] * wa + ub[1] * wb, z = ua[2] * wa + ub[2] * wb;
  const r = Math.hypot(x, y, z);
  return { lon: Math.atan2(y, x) / RAD, lat: Math.asin(z / r) / RAD, altKm: a[3] + (b[3] - a[3]) * k };
}
