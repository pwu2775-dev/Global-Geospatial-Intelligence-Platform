/**
 * 区域路网下载的分级说明，需与后端 app/services/region_roads.py 的 DETAILS 阈值保持一致：
 * 选区越大，只取越重要的道路（否则 Overpass 单次响应会超限）。
 */

export const ROAD_DETAIL_TIERS = [
  { max: 0.3, label: "全部道路" },
  { max: 1.0, label: "机动车道路（不含步行道/小径/服务路）" },
  { max: Infinity, label: "主干道路（高速/快速路/主次干道及匝道）" },
] as const;

export function roadDetailLabel(spanDeg: number): string {
  return (ROAD_DETAIL_TIERS.find((t) => spanDeg <= t.max + 1e-9) ?? ROAD_DETAIL_TIERS[2]).label;
}

export function roadDetailNote(spanDeg: number): string {
  const label = roadDetailLabel(spanDeg);
  return spanDeg <= ROAD_DETAIL_TIERS[0].max
    ? `选区 ${spanDeg.toFixed(2)}°，将下载${label}。`
    : `选区 ${spanDeg.toFixed(2)}° 较大，将只下载${label}；缩小到 ${ROAD_DETAIL_TIERS[0].max}° 以内可取全部道路。`;
}
