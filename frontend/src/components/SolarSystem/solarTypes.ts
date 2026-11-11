/** 太阳系工作区共享的数据契约（与 /space/solar-system/* 响应对齐）。 */
export type Body = { id: number; name: string; position_au: number[]; center: string };
export type Orbit = { id: number; name: string; points_au: number[][]; partial: boolean };
/** 月球相对地球的地心轨迹（恒星月一周），画在地球当前位置上。 */
export type MoonOrbit = { id: number; name: string; center: number; points_au: number[][] };
export type Approach = {
  des: string; fullname?: string; cd: string;
  dist: string; dist_min: string; dist_max: string; t_sigma_f?: string;
};
export type Snapshot = { time: string; source: string; bodies: Body[] };
export type Mode = "space" | "moon" | "mars";
export type EventKind = "all" | "comet";

/** /catalog 目录条目：静态事实表，数字 id = DE440/Horizons 可定位目标。 */
export type CatalogEntry = {
  id: number | string;
  name: string;
  en?: string;
  type?: string;
  parent?: string;
  parent_id?: number;
  radius_km?: number | null;
  color?: string;
  elements?: import("./solarKepler").OrbitElements;
  day_hours?: number;
  year_days?: number;
  moons?: number;
  period_years?: number | null;
  status?: string;
  horizons_id?: number | null;
  note?: string;
};
export type CatalogCategory = { key: string; label: string; count: number; items: CatalogEntry[] };
/** /bodies/{id} 目标详情。 */
export type BodyDetail = CatalogEntry & { available: boolean; position_source: string };
/** /spacecraft-positions 单台航天器的连续位置（本地缓存插值）。 */
export type CraftPosition = {
  id: number; name: string; available: boolean;
  position_au: number[] | null; reason?: string;
};
