/**
 * 太阳位置与晨昏线/暮光带计算（纯函数，供 TerminatorLayer.tsx 消费）。
 *
 * 历史教训（2026-09-03/04，两次用户反馈南极附近出现黑色扇形+细亮拉丝，且
 * 第一次"整体平移"的修复没有解决根本问题）：
 *
 * 1）最初"给定经度，代数解太阳高度角=elevDeg 方程求纬度"——方程在每个周期有
 *    两个数学解，代码固定优先级只取一支，相邻经度采样点在两支间跳变，画出
 *    自相交的尖劈。
 * 2）改成对暮光带做"整体平移经典晨昏线"的近似——只是把陡峭区段搬了位置，
 *    没有换掉真正的问题源头（平移的输入仍然是同一个会有分支歧义的解出来的）。
 * 3）改成"二分法沿经线求到对日点角距离=90+elevDeg 的纬度"，以为二分法不存在
 *    分支歧义就稳了——结果引入了一个更隐蔽的前提错误：二分法要求"从夜极扫到
 *    昼极，途中恰好穿越边界一次"，这要求夜极必须落在球冠内。而地球实际太阳
 *    赤纬 |dec|≤23.44°时，对日点到最近极的角距离 = 90°−|dec|，**dec 越接近 0
 *    （春秋分附近）这个距离越接近 90°**——用户两次报告的南极伪影恰好都发生在
 *    9 月初（接近秋分）！此时 90°+elevDeg（如 -18°暮光对应半径 72°）可能小于
 *    "到最近极的距离"，即球冠根本不含任何一个极点，"从夜极扫到昼极途中穿越
 *    一次"的前提直接不成立，二分法会收敛到错误的根。
 *
 * 4）改成"不预先判断、方位角扫描后按净经度漂移决定收口方式"——数学上没问题，
 *    但含极点时用单个任意经度的极点顶点收口，在 MapLibre 球面投影里从这个顶点
 *    发散出一圈细亮放射线（用户反馈：北极视角下出现"太阳放射状"细线）。原始
 *    （用了几个月、从未出问题）实现收口用的是固定的 [180,极]/[-180,极] 两个
 *    角点，怀疑是球面投影的瓦片/裁剪逻辑在反日期线这个"自然"位置收口才稳定，
 *    换成任意经度就会出问题。
 *
 * 现在的正确做法——两段拼接，含极点的那一段沿用原始（验证过稳定的）
 * "经度从 -180 扫到 180、在 ±180° 收口"结构，只把"怎么求某条经线上的边界纬度"
 * 换成二分法（无分支歧义，见 boundaryLatOnMeridian）；对不含极点的那一小类
 * 场景（深阈值暮光带、太阳赤纬接近 0° 的春秋分附近，此时球冠完全不挨着任何一
 * 极，见下方判定），改用方位角扫描生成一个不含任何极点顶点的普通闭合圆环——
 * 两段各自处理各自结构上安全的情况，不再有"含极点但收口经度随意"这种两头不
 * 讨好的中间状态。
 */

const D2R = Math.PI / 180, R2D = 180 / Math.PI;

export function julian(date: number) { return date / 86400000 + 2440587.5; }
export function gmst(j: number) { const d = j - 2451545.0; return (18.697374558 + 24.06570982441908 * d) % 24; }
export function sunEquatorial(j: number) {
  const n = j - 2451545.0;
  const L = (280.460 + 0.9856474 * n) % 360;
  const g = ((357.528 + 0.9856003 * n) % 360) * D2R;
  const lambda = (L + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)) * D2R;
  const eps = (23.439 - 0.0000004 * n) * D2R;
  const ra = Math.atan2(Math.cos(eps) * Math.sin(lambda), Math.cos(lambda)) * R2D;
  const dec = Math.asin(Math.sin(eps) * Math.sin(lambda)) * R2D;
  return { ra, dec };
}

function normLon(lonDeg: number): number {
  let l = lonDeg % 360;
  if (l > 180) l -= 360;
  if (l < -180) l += 360;
  return l;
}

/** 太阳日下点（地面上"太阳在天顶"的位置）。 */
export function subsolarPoint(now: number): { lat: number; lon: number } {
  const j = julian(now);
  const { ra, dec } = sunEquatorial(j);
  const gst = gmst(j);
  // 太阳时角=0 处即日下点经度：ha(lon) = gst*15 + lon - ra = 0
  return { lat: dec, lon: normLon(ra - gst * 15) };
}

/**
 * 球面大地测量"起点+方位角(度,自北顺时针)+角距离(度)→终点"标准公式。
 * 全程只有三角函数与 atan2，没有除以可能趋近 0 的量，对任意输入连续、无分支。
 */
export function destinationPoint(latDeg: number, lonDeg: number, bearingDeg: number, distDeg: number): { lat: number; lon: number } {
  const lat0 = latDeg * D2R, lon0 = lonDeg * D2R, brng = bearingDeg * D2R, d = distDeg * D2R;
  const sinLat = Math.sin(lat0) * Math.cos(d) + Math.cos(lat0) * Math.sin(d) * Math.cos(brng);
  const lat = Math.asin(Math.max(-1, Math.min(1, sinLat)));
  const y = Math.sin(brng) * Math.sin(d) * Math.cos(lat0);
  const x = Math.cos(d) - Math.sin(lat0) * sinLat;
  const lon = lon0 + Math.atan2(y, x);
  return { lat: lat * R2D, lon: normLon(lon * R2D) };
}

/** 以 (centerLat, centerLon) 为心、角半径 radiusDeg 的边界环，沿方位角 0..360° 采样。 */
function bearingRing(centerLat: number, centerLon: number, radiusDeg: number, steps = 180): { lat: number; lon: number }[] {
  const pts: { lat: number; lon: number }[] = [];
  for (let i = 0; i <= steps; i++) {
    pts.push(destinationPoint(centerLat, centerLon, (360 * i) / steps, radiusDeg));
  }
  return pts;
}

/** 经度连续展开（跟前一个点差超过 180° 就加/减 360°），避免穿越 ±180° 时被画成横贯全图的直线。 */
function unwrapLons(pts: { lat: number; lon: number }[]): number[][] {
  const out: number[][] = [];
  let prevLon: number | null = null;
  for (const p of pts) {
    let lon = p.lon;
    if (prevLon !== null) {
      while (lon - prevLon > 180) lon -= 360;
      while (lon - prevLon < -180) lon += 360;
    }
    out.push([lon, p.lat]);
    prevLon = lon;
  }
  return out;
}

/** 两点间球面角距离的余弦（输入均为角度）。 */
function greatCircleCos(lat1Deg: number, lon1Deg: number, lat2Deg: number, lon2Deg: number): number {
  const p1 = lat1Deg * D2R, p2 = lat2Deg * D2R;
  return Math.sin(p1) * Math.sin(p2) + Math.cos(p1) * Math.cos(p2) * Math.cos((lon1Deg - lon2Deg) * D2R);
}

/**
 * 沿固定经线（从 capPole 到 -capPole 的半段大圆弧），二分求"到 (centerLat,
 * centerLon) 角距离恰为 radiusDeg"的纬度。**调用方必须先确认 capPole 落在半径
 * radiusDeg 的球冠内、另一极落在外**（在这个前提下，从 capPole 走到对极的
 * 路上，"是否在球冠内"这个布尔值恰好只翻一次面，二分法保证收敛到唯一交点，
 * 不存在需要"选分支"的歧义）。
 */
export function boundaryLatOnMeridian(centerLat: number, centerLon: number, radiusDeg: number, lonDeg: number, capPole: number): number {
  const target = Math.cos(radiusDeg * D2R);
  const farPole = -capPole;
  let lo = capPole, hi = farPole;
  for (let i = 0; i < 44; i++) {
    const mid = (lo + hi) / 2;
    const f = greatCircleCos(mid, lonDeg, centerLat, centerLon) - target;
    if (f > 0) lo = mid; else hi = mid;   // lo 端保持"在圈内"(f>0)，hi 端"在圈外"(f<0)
  }
  return (lo + hi) / 2;
}

/**
 * 给定"到对日点角距离=radiusDeg"的球冠边界，生成闭合的夜侧多边形 + 边界折线。
 *
 * 先判定球冠是否包含离圆心更近的那个极点——对日点到最近极的角距离=90°−|centerLat|，
 * 小于 radiusDeg 即包含：
 *  - 包含：复用原始验证过稳定的结构——经度从 -180 扫到 180，在 ±180° 收口
 *    （每个经度点用二分法求边界纬度，不再有代数解方程的分支歧义）。
 *  - 不包含（深阈值暮光带在春秋分附近的常见情况）：球冠是一个不挨任何一极的
 *    普通圆，改用方位角扫描直接生成简单闭合环，完全不引入极点顶点。
 */
function capBoundary(now: number, radiusDeg: number): { night: number[][]; line: number[][] } {
  const sun = subsolarPoint(now);
  const centerLat = -sun.lat, centerLon = normLon(sun.lon + 180);
  const capPole = centerLat >= 0 ? 90 : -90;
  const distToCapPole = 90 - Math.abs(centerLat);

  if (distToCapPole < radiusDeg) {
    const line: number[][] = [];
    for (let lon = -180; lon <= 180; lon += 2) {
      line.push([lon, boundaryLatOnMeridian(centerLat, centerLon, radiusDeg, lon, capPole)]);
    }
    const night = [...line, [180, capPole], [-180, capPole], line[0]];
    return { night, line };
  }

  const unwrapped = unwrapLons(bearingRing(centerLat, centerLon, radiusDeg));
  const ring = [...unwrapped, unwrapped[0]];
  return { night: ring, line: ring };
}

/** 经典晨昏线（elev=0° ⟺ 到对日点角距离=90°，即夜半球边界大圆）。 */
export function computeTerminator(now: number): { night: number[][]; line: number[][] } {
  return capBoundary(now, 90);
}

export interface TwilightBand { elevDeg: number; night: number[][] }

/** 民用(-6°)/航海(-12°)/天文(-18°) 暮光带，由浅入深依次叠加。 */
export const TWILIGHT_ELEVATIONS = [0, -6, -12, -18];

/**
 * 暮光带几何：高度角 elevDeg 对应的球冠角半径 = 90°+elevDeg（elev 越负、半径
 * 越小，是精确的天文关系，不是近似）；每条带独立扫描，互不依赖。深阈值的带
 * 在春秋分附近可能完全不触及任何一极（见文件头注释），此时就是一个不含极点
 * 的普通闭合圆环，不再强行往极点收口。
 */
export function computeTwilightBands(now: number): TwilightBand[] {
  return TWILIGHT_ELEVATIONS.map((elevDeg) => ({ elevDeg, night: capBoundary(now, 90 + elevDeg).night }));
}
