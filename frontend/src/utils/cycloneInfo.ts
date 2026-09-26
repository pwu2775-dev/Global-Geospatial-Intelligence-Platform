/** 热带气旋详情面板的显示格式化（纯函数）。 */

/** "2026-09-26T12:00Z" → "09-26 12:00 UTC" */
export function fmtIsoUtc(iso: string | null | undefined): string {
  return iso && iso.length >= 16 ? `${iso.slice(5, 10)} ${iso.slice(11, 16)} UTC` : "—";
}

/** 同一时刻的本地时间（浏览器时区），"09/26 20:00" */
export function fmtIsoLocal(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("zh-CN", { hour12: false, month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
}

/** 已持续天数：<1 天用小时，其余保留一位小数 */
export function fmtAge(days: number | null | undefined): string {
  if (days == null) return "—";
  return days < 1 ? `${Math.round(days * 24)} 小时` : `${days.toFixed(1)} 天`;
}

/** 24 小时强度变化，带符号；RI 标记单独判断 */
export function fmtChange(kmh: number | null | undefined): string {
  if (kmh == null) return "—";
  return `${kmh > 0 ? "+" : ""}${kmh} km/h`;
}

/** 预报时效 → "现在" / "+24 h" */
export const fmtTau = (tau: number) => (tau === 0 ? "现在" : `+${tau} h`);
