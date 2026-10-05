/**
 * 陆地掩膜（后端 /weather/land-mask）：0.25° 全球位图，粒子流场用它避免海流/海浪窜到陆地上。
 * 格式见 backend/app/services/land_mask.py：行主序、每字节高位在前，第 0 行是北纬 90°、第 0 列是经度 -180°。
 */

import apiClient from "../api/client";

export const MASK_CELL = 0.25;
export const MASK_W = 360 / MASK_CELL;   // 1440
export const MASK_H = 180 / MASK_CELL;   // 720

export type IsLand = (lon: number, lat: number) => boolean;

export function createLandMask(bits: Uint8Array): IsLand {
  if (bits.length !== (MASK_W * MASK_H) / 8) throw new Error(`陆地掩膜长度不对：${bits.length}`);
  return (lon, lat) => {
    // 经度回绕到 [-180,180)，纬度钳制
    let l = ((lon + 180) % 360 + 360) % 360;
    const x = Math.min(MASK_W - 1, Math.floor(l / MASK_CELL));
    const y = Math.max(0, Math.min(MASK_H - 1, Math.floor((90 - lat) / MASK_CELL)));
    const i = y * MASK_W + x;
    return ((bits[i >> 3] >> (7 - (i & 7))) & 1) === 1;
  };
}

let pending: Promise<IsLand | null> | null = null;

/** 全页只取一次；失败返回 null（流场退化为不避陆地，并在控制台留一条告警），下次开图层会重试。 */
export function loadLandMask(): Promise<IsLand | null> {
  if (!pending) {
    pending = apiClient
      .get<ArrayBuffer>("/weather/land-mask", { responseType: "arraybuffer" })
      .then((r) => createLandMask(new Uint8Array(r.data)))
      .catch((e) => { console.warn("陆地掩膜不可用，海流/海浪将不会避开陆地:", e); pending = null; return null; });
  }
  return pending;
}
