/**
 * 把一条 [lon,lat] 折线按"走过比例"切成两段——像导航软件把已走路段和前方
 * 未走路段区分开一样。用于人员疏散推演的进度条：每条候选路线按
 * elapsedSeconds / duration_s 算出自己的走过比例（各候选独立，耗时短的
 * 候选会先"走完"）。
 */

export interface SplitRoute {
  traveled: [number, number][];
  remaining: [number, number][];
}

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}

export function splitRouteAtFraction(coords: [number, number][], fraction: number): SplitRoute {
  if (coords.length < 2) return { traveled: [], remaining: coords };
  const f = Math.min(1, Math.max(0, fraction));
  if (f <= 0) return { traveled: [], remaining: coords };
  if (f >= 1) return { traveled: coords, remaining: [] };

  const segLens: number[] = [];
  let total = 0;
  for (let i = 1; i < coords.length; i++) {
    const d = haversineKm(coords[i - 1][1], coords[i - 1][0], coords[i][1], coords[i][0]);
    segLens.push(d);
    total += d;
  }
  if (total <= 0) return { traveled: coords, remaining: [] };

  const target = total * f;
  let acc = 0;
  const traveled: [number, number][] = [coords[0]];
  for (let i = 0; i < segLens.length; i++) {
    if (acc + segLens[i] >= target) {
      const segFrac = segLens[i] === 0 ? 0 : (target - acc) / segLens[i];
      // segFrac >= 1：分割点恰好落在下一个顶点上——直接用该顶点本身，
      // 不再额外插入一个坐标完全相同的点（否则 traveled 末尾与 remaining
      // 起始会出现重复点）
      if (segFrac >= 1) {
        traveled.push(coords[i + 1]);
        return { traveled, remaining: coords.slice(i + 1) };
      }
      const [lon1, lat1] = coords[i];
      const [lon2, lat2] = coords[i + 1];
      const split: [number, number] = [lon1 + (lon2 - lon1) * segFrac, lat1 + (lat2 - lat1) * segFrac];
      traveled.push(split);
      return { traveled, remaining: [split, ...coords.slice(i + 1)] };
    }
    acc += segLens[i];
    traveled.push(coords[i + 1]);
  }
  return { traveled: coords, remaining: [] };
}
