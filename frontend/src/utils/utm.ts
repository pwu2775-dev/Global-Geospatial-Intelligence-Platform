/**
 * WGS84 经纬度 ↔ UTM 投影坐标的纯数学转换。
 *
 * 从 GraticuleLayer.tsx 抽出——网格图层（正反向都要用，画格线+推算 GZD/MGRS 标注）
 * 和坐标格式转换（coordinateFormat.ts，给右键菜单/位置检查器的"复制 UTM 坐标"用）
 * 需要同一套实现，不该各自维护一份容易在数值上悄悄跑偏的大地测量公式。
 */

const A = 6378137, F = 1 / 298.257223563, E2 = F * (2 - F), K0 = 0.9996;
const EP2 = E2 / (1 - E2);
const toRad = (x: number) => (x * Math.PI) / 180;
const toDeg = (x: number) => (x * 180) / Math.PI;

/** UTM 6° 分带编号（1-60），不含南北半球标记。 */
export function utmZone(lon: number): number {
  return Math.floor((((lon + 180) % 360) / 6)) + 1;
}

export function latLonToUTM(lat: number, lon: number, zone: number): { easting: number; northing: number } {
  const rlat = toRad(lat);
  const lon0 = toRad((zone - 1) * 6 - 180 + 3);
  const N = A / Math.sqrt(1 - E2 * Math.sin(rlat) ** 2);
  const T = Math.tan(rlat) ** 2;
  const C = EP2 * Math.cos(rlat) ** 2;
  const Aa = Math.cos(rlat) * (toRad(lon) - lon0);
  const M = A * ((1 - E2 / 4 - 3 * E2 * E2 / 64 - 5 * E2 ** 3 / 256) * rlat
    - (3 * E2 / 8 + 3 * E2 * E2 / 32 + 45 * E2 ** 3 / 1024) * Math.sin(2 * rlat)
    + (15 * E2 * E2 / 256 + 45 * E2 ** 3 / 1024) * Math.sin(4 * rlat)
    - (35 * E2 ** 3 / 3072) * Math.sin(6 * rlat));
  const easting = K0 * N * (Aa + (1 - T + C) * Aa ** 3 / 6
    + (5 - 18 * T + T * T + 72 * C - 58 * EP2) * Aa ** 5 / 120) + 500000;
  let northing = K0 * (M + N * Math.tan(rlat) * (Aa * Aa / 2
    + (5 - T + 9 * C + 4 * C * C) * Aa ** 4 / 24
    + (61 - 58 * T + T * T + 600 * C - 330 * EP2) * Aa ** 6 / 720));
  if (lat < 0) northing += 10000000;
  return { easting, northing };
}

export function utmToLatLon(easting: number, northing: number, zone: number, northern: boolean): [number, number] {
  const x = easting - 500000;
  const y = northern ? northing : northing - 10000000;
  const lon0 = toRad((zone - 1) * 6 - 180 + 3);
  const M = y / K0;
  const mu = M / (A * (1 - E2 / 4 - 3 * E2 * E2 / 64 - 5 * E2 ** 3 / 256));
  const e1 = (1 - Math.sqrt(1 - E2)) / (1 + Math.sqrt(1 - E2));
  const phi1 = mu + (3 * e1 / 2 - 27 * e1 ** 3 / 32) * Math.sin(2 * mu)
    + (21 * e1 * e1 / 16 - 55 * e1 ** 4 / 32) * Math.sin(4 * mu)
    + (151 * e1 ** 3 / 96) * Math.sin(6 * mu)
    + (1097 * e1 ** 4 / 512) * Math.sin(8 * mu);
  const N1 = A / Math.sqrt(1 - E2 * Math.sin(phi1) ** 2);
  const T1 = Math.tan(phi1) ** 2;
  const C1 = EP2 * Math.cos(phi1) ** 2;
  const R1 = A * (1 - E2) / Math.pow(1 - E2 * Math.sin(phi1) ** 2, 1.5);
  const D = x / (N1 * K0);
  const lat = phi1 - (N1 * Math.tan(phi1) / R1) * (D * D / 2
    - (5 + 3 * T1 + 10 * C1 - 4 * C1 * C1 - 9 * EP2) * D ** 4 / 24
    + (61 + 90 * T1 + 298 * C1 + 45 * T1 * T1 - 252 * EP2 - 3 * C1 * C1) * D ** 6 / 720);
  const lon = lon0 + (D - (1 + 2 * T1 + C1) * D ** 3 / 6
    + (5 - 2 * C1 + 28 * T1 - 3 * C1 * C1 + 8 * EP2 + 24 * T1 * T1) * D ** 5 / 120) / Math.cos(phi1);
  return [toDeg(lon), toDeg(lat)];
}

/** UTM 纬度带字母（C-X，跳过 I/O），用于人类可读的"分带+带字母"标注（如 50S）。 */
export function utmLatBand(lat: number): string {
  if (lat < -80 || lat > 84) return "";
  const bands = "CDEFGHJKLMNPQRSTUVWX";
  const idx = Math.floor((lat + 80) / 8);
  return bands[Math.min(Math.max(idx, 0), bands.length - 1)];
}
