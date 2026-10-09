import type { ThemeMode } from "../store/appearanceStore";

function rgb(hex: string): number[] {
  let h = hex.replace(/^#/, "");
  if (h.length === 3) h = h.split("").map(c => c + c).join("");
  if (!/^[\da-f]{6}$/i.test(h)) h = "44ff88";
  return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16));
}
function luminance(hex: string): number {
  const c = rgb(hex).map(v => { const s = v / 255; return s <= .04045 ? s / 12.92 : ((s + .055) / 1.055) ** 2.4; });
  return .2126 * c[0] + .7152 * c[1] + .0722 * c[2];
}
export function contrastRatio(a: string, b: string): number {
  const x = luminance(a), y = luminance(b);
  return (Math.max(x, y) + .05) / (Math.min(x, y) + .05);
}
/** Preserve the saved hue; darken only the light-theme rendering against its darkest surface. */
export function themeAccent(accent: string, theme: ThemeMode): string {
  if (theme === "dark" || contrastRatio(accent, "#d9e2f5") >= 4.5) return accent;
  const channels = rgb(accent);
  const color = (scale: number) => "#" + channels.map(c => Math.floor(c * scale).toString(16).padStart(2, "0")).join("");
  let lo = 0, hi = 1;
  for (let i = 0; i < 20; i++) {
    const mid = (lo + hi) / 2;
    if (contrastRatio(color(mid), "#d9e2f5") >= 4.6) lo = mid; else hi = mid;
  }
  return color(lo);
}
