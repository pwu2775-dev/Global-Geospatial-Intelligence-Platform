/** 经纬度合法性检查（有限数、范围内）。 */
export const NORMALIZE_LON_LAT = (lon: unknown, lat: unknown): boolean =>
  typeof lon === "number" && typeof lat === "number" && Number.isFinite(lon) && Number.isFinite(lat)
  && lon >= -180 && lon <= 180 && lat >= -90 && lat <= 90;
