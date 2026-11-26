/** 警报类型 → 强调色。与 utils/sound.ts 的音型一一对应。 */
export const ALERT_KIND_COLOR: Record<string, string> = {
  conflict: "#ff4d4f",
  humanitarian: "#ff9f1a",
  disaster: "#ffc53d",
  weather: "#36cfc9",
  breaking: "#ff5ea8",
  health: "#b37feb",
  cyber: "#73d13d",
  network: "#8c9bab",
  news: "#69b1ff",
};

export const NOTICE_TONE_COLOR: Record<string, string> = {
  info: "var(--accent, #44ff88)",
  warn: "var(--accent-warm, #d8a840)",
  error: "var(--red, #ff5050)",
};

export function noticeColor(tone: string, kind?: string): string {
  if (tone === "alert") return ALERT_KIND_COLOR[kind ?? ""] ?? ALERT_KIND_COLOR.breaking;
  return NOTICE_TONE_COLOR[tone] ?? NOTICE_TONE_COLOR.info;
}
