/** 飞机图层的纯函数：高度分级与航向换算（不依赖 cesium / DOM）。 */

// 复制自 components/MapView/MapView.tsx 的 AC_BANDS / bandFor（不能 import：会拉入 maplibre-gl）
export const AC_BANDS: { id: string; color: string }[] = [
  { id: "ac-ground", color: "#d05030" },
  { id: "ac-low",    color: "#d87030" },
  { id: "ac-mid",    color: "#d8a840" },
  { id: "ac-high",   color: "#38b888" },
  { id: "ac-vhigh",  color: "#48a8d8" },
];

export function aircraftBandId(altitude: number | null | undefined, onGround?: boolean): string {
  if (onGround) return "ac-ground";
  const alt = altitude ?? 0;
  if (alt > 10000) return "ac-vhigh";
  if (alt > 5000) return "ac-high";
  if (alt > 2000) return "ac-mid";
  return "ac-low";
}

export function aircraftBandColor(altitude: number | null | undefined, onGround?: boolean): string {
  return AC_BANDS.find((b) => b.id === aircraftBandId(altitude, onGround))!.color;
}

/**
 * 航向（度，0=正北、顺时针）-> Cesium Billboard.rotation（弧度）。
 * Cesium 的 rotation 为逆时针为正（BillboardCollectionVS 中 mat2(cos,sin,-sin,cos) 即标准 CCW 旋转），
 * 配合 alignedAxis=UNIT_Z 时图标"朝上"即指向投影后的正北，所以 rotation = -heading。
 * 无航向按 0 处理（与二维一致）。
 */
export function headingToRotation(headingDeg: number | null | undefined): number {
  const h = Number.isFinite(headingDeg as number) ? (headingDeg as number) : 0;
  return -(h * Math.PI) / 180;
}
