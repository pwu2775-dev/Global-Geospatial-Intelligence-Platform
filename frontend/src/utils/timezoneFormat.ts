/** UTC 偏移秒数 -> "UTC+8" / "UTC+5:30" / "UTC-3" 这类展示字符串。 */
export function fmtUtcOffset(seconds: number): string {
  const sign = seconds < 0 ? "-" : "+";
  const abs = Math.abs(seconds);
  const h = Math.floor(abs / 3600);
  const m = Math.floor((abs % 3600) / 60);
  return `UTC${sign}${h}${m ? ":" + String(m).padStart(2, "0") : ""}`;
}
