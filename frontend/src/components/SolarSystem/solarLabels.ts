/** 标签相对天体标记的屏幕偏移（像素，y 向下）与拥挤时的取舍。 */
export interface SolarLabel {
  x: number;
  y: number;
}

/** 标签沿「太阳 → 天体」方向向外偏 16px；月球再沿切向错开，避免与地球标签叠在一起。 */
export function solarLabelOffset(id: number, bodyX: number, bodyY: number, sunX = 0, sunY = 0): SolarLabel {
  const dx = bodyX - sunX;
  const dy = bodyY - sunY;
  const dist = Math.hypot(dx, dy);
  if (dist < 1) return { x: 16, y: id === 301 ? 18 : -8 };
  const x = (dx / dist) * 16;
  const y = (dy / dist) * 16;
  if (id === 301) return { x: x + (-dy / dist) * 22, y: y + (dx / dist) * 22 };
  return { x, y };
}

/**
 * 全景下内行星会挤进太阳光晕：此前把它们的名字排成光晕左侧的一列，脱离了天体本身，
 * 看起来像一块来历不明的文字。现在改成 NASA Eyes 的做法——离太阳（或月球离地球）
 * 太近时直接隐藏名字，拉近到能分开时再出现；选中目标始终显示。
 */
export const SUN_CLEARANCE_PX = 34;
export const MOON_CLEARANCE_PX = 22;
export function solarLabelVisible(id: number, bodyPx: SolarLabel | undefined, sunPx: SolarLabel | undefined, earthPx?: SolarLabel, selected = false): boolean {
  if (selected) return true;
  if (!bodyPx) return false;
  if (id === 301 && earthPx && Math.hypot(bodyPx.x - earthPx.x, bodyPx.y - earthPx.y) < MOON_CLEARANCE_PX) return false;
  if (sunPx && id > 0 && Math.hypot(bodyPx.x - sunPx.x, bodyPx.y - sunPx.y) < SUN_CLEARANCE_PX) return false;
  return true;
}
