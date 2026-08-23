/**
 * 本地坐标解析：识别搜索框里直接输入的经纬度，跳过网络请求瞬时给出结果。
 *
 * 支持：
 *  - 十进制度：`31.23, 121.47` / `31.23 121.47` / `31.23N 121.47E` / `31.23S,121.47W`
 *  - 度分秒：`31°23'45"N 121°28'12"E`（`'`/`’`/`′` 与 `"`/`”`/`″` 均可，度分秒之间允许空格）
 *
 * 不支持 MGRS/UTM——UTM 分区换算涉及椭球体与投影计算，手搓实现出错代价
 * 高于收益，暂不做，见 docs 里的已知缺口记录。
 */

export interface ParsedCoordinate {
  lat: number;
  lon: number;
  /** 原始输入的规整回显，用于结果行展示。 */
  label: string;
}

function clampValid(lat: number, lon: number): boolean {
  return Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;
}

function fmt(lat: number, lon: number): string {
  const ns = lat >= 0 ? "N" : "S";
  const ew = lon >= 0 ? "E" : "W";
  return `${Math.abs(lat).toFixed(5)}° ${ns}, ${Math.abs(lon).toFixed(5)}° ${ew}`;
}

// 十进制度：可选前导符号或尾随方向字母，纬度、经度间用逗号或空白分隔。
const DECIMAL_RE =
  /^\s*([+-]?\d{1,3}(?:\.\d+)?)\s*([NSns])?\s*[,\s]\s*([+-]?\d{1,3}(?:\.\d+)?)\s*([EWew])?\s*$/;

// 度分秒：deg [° ] min ['] sec ["] 方向，纬度经度之间用逗号或空白分隔。
const DMS_PART =
  /([+-]?\d{1,3})[°\s]+(\d{1,2})['’′\s]+(\d{1,2}(?:\.\d+)?)["”″]?\s*([NSEWnsew])?/;
const DMS_RE = new RegExp(`^\\s*${DMS_PART.source}\\s*[,\\s]\\s*${DMS_PART.source}\\s*$`);

function dmsToDecimal(deg: number, min: number, sec: number, dir?: string): number {
  const v = Math.abs(deg) + min / 60 + sec / 3600;
  const negative = deg < 0 || (dir && /[SWsw]/.test(dir));
  return negative ? -v : v;
}

/** 尝试把搜索词解析成一个坐标点；不是坐标格式则返回 null。 */
export function parseCoordinateQuery(raw: string): ParsedCoordinate | null {
  const q = raw.trim();
  if (!q) return null;

  const dms = q.match(DMS_RE);
  if (dms) {
    const [, d1, m1, s1, dir1, d2, m2, s2, dir2] = dms;
    let lat = dmsToDecimal(Number(d1), Number(m1), Number(s1), dir1);
    let lon = dmsToDecimal(Number(d2), Number(m2), Number(s2), dir2);
    // 未标方向字母时按输入顺序当作 (纬度, 经度)，符号已由 deg 的正负决定。
    if (!clampValid(lat, lon)) return null;
    return { lat, lon, label: fmt(lat, lon) };
  }

  const dec = q.match(DECIMAL_RE);
  if (dec) {
    const [, v1, dir1, v2, dir2] = dec;
    let lat = Number(v1);
    let lon = Number(v2);
    if (dir1 && /[Ss]/.test(dir1)) lat = -Math.abs(lat);
    else if (dir1) lat = Math.abs(lat);
    if (dir2 && /[Ww]/.test(dir2)) lon = -Math.abs(lon);
    else if (dir2) lon = Math.abs(lon);
    if (!clampValid(lat, lon)) return null;
    // 纯数字对且都在纬度合法范围内时，仍按“第一个是纬度”解释（地理坐标惯例）。
    return { lat, lon, label: fmt(lat, lon) };
  }

  return null;
}
