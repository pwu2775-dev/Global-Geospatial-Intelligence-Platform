/**
 * CPA/TCPA 会遇冲突预警：基于当前航向/航速做线性外推，判断两个移动目标是否在
 * 收敛航线上、多久后到达最近会遇点、届时相距多远。算法与真实 ARPA 雷达一致——
 * 见 https://www.wartsila.com/encyclopedia/term/closest-point-of-approach-(cpa)-。
 *
 * 局限（必须在 UI 里披露）：纯线性外推，不考虑机动、避让意图或未来航路变化，
 * 仅供态势参考，不构成飞行/航行安全建议。
 */

export interface ConflictTarget {
  id: string;
  label: string;
  lat: number;
  lon: number;
  /** 地速，米/秒 */
  speedMs: number;
  /** 航向/对地航迹，度（0=正北，顺时针） */
  courseDeg: number;
}

export interface CpaResult {
  /** 最近会遇距离，米 */
  cpaMeters: number;
  /** 到达最近会遇点的时间，秒；null 表示相对速度为零（距离恒定，无意义）；
   * 负值表示最近会遇点在过去——两者正在远离，不构成当前/未来风险。 */
  tcpaSeconds: number | null;
}

export interface ConflictPair {
  a: ConflictTarget;
  b: ConflictTarget;
  cpaMeters: number;
  tcpaSeconds: number;
}

const M_PER_DEG = 111320;
const toRad = (deg: number) => (deg * Math.PI) / 180;

/** 以 origin 为原点的局部平面坐标（米）；仅适用于近距离（数十公里内）目标对，
 * 与 SpatialQuery.tsx 的等距投影近似一致。 */
function toLocalMeters(origin: { lat: number; lon: number }, p: { lat: number; lon: number }): [number, number] {
  const x = (p.lon - origin.lon) * M_PER_DEG * Math.cos(toRad(origin.lat));
  const y = (p.lat - origin.lat) * M_PER_DEG;
  return [x, y];
}

function velocityVector(speedMs: number, courseDeg: number): [number, number] {
  const rad = toRad(courseDeg);
  return [speedMs * Math.sin(rad), speedMs * Math.cos(rad)];
}

export function computeCpaTcpa(a: ConflictTarget, b: ConflictTarget): CpaResult | null {
  if (![a.speedMs, a.courseDeg, b.speedMs, b.courseDeg, a.lat, a.lon, b.lat, b.lon].every(Number.isFinite)) {
    return null;
  }

  const [bx, by] = toLocalMeters(a, b);
  const [avx, avy] = velocityVector(a.speedMs, a.courseDeg);
  const [bvx, bvy] = velocityVector(b.speedMs, b.courseDeg);
  const relVelX = bvx - avx;
  const relVelY = bvy - avy;
  const relVelSq = relVelX ** 2 + relVelY ** 2;

  if (relVelSq < 1e-6) {
    // 相对速度趋近于零：两者始终保持当前距离同步移动，TCPA 无意义
    return { cpaMeters: Math.hypot(bx, by), tcpaSeconds: null };
  }

  const tcpa = -(bx * relVelX + by * relVelY) / relVelSq;
  const cpaX = bx + relVelX * tcpa;
  const cpaY = by + relVelY * tcpa;
  return { cpaMeters: Math.hypot(cpaX, cpaY), tcpaSeconds: tcpa };
}

/**
 * 在给定目标集合中找出"正在收敛、会在阈值内相遇"的目标对，按最近会遇距离升序。
 * 调用方需自行控制 targets 规模（O(n²) 两两比较），本函数不做截断以外的保护。
 */
export function findConvergingPairs(
  targets: ConflictTarget[],
  opts: { maxCpaMeters: number; maxTcpaSeconds: number; limit?: number },
): ConflictPair[] {
  const { maxCpaMeters, maxTcpaSeconds, limit = 20 } = opts;
  const pairs: ConflictPair[] = [];
  for (let i = 0; i < targets.length; i++) {
    for (let j = i + 1; j < targets.length; j++) {
      const result = computeCpaTcpa(targets[i], targets[j]);
      if (!result || result.tcpaSeconds == null) continue;
      if (result.tcpaSeconds < 0 || result.tcpaSeconds > maxTcpaSeconds) continue;
      if (result.cpaMeters > maxCpaMeters) continue;
      pairs.push({ a: targets[i], b: targets[j], cpaMeters: result.cpaMeters, tcpaSeconds: result.tcpaSeconds });
    }
  }
  pairs.sort((p1, p2) => p1.cpaMeters - p2.cpaMeters || p1.tcpaSeconds - p2.tcpaSeconds);
  return pairs.slice(0, limit);
}
