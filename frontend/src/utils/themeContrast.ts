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
/** 向白色混合，找到在 DARK_SURFACE 上刚好 ≥ 4.6:1 的最小混合量。 */
function lighten(accent: string): string {
  const ch = rgb(accent);
  const mix = (t: number) => "#" + ch.map(c => Math.round(c + (255 - c) * t).toString(16).padStart(2, "0")).join("");
  let lo = 0, hi = 1;
  for (let i = 0; i < 20; i++) {
    const mid = (lo + hi) / 2;
    if (contrastRatio(mix(mid), DARK_SURFACE) >= 4.6) hi = mid; else lo = mid;
  }
  return mix(hi);
}
/** 显示用的强调色是否被自动调整过（给设置页提示用）。 */
export function accentAdjusted(accent: string, theme: ThemeMode): boolean {
  return themeAccent(accent, theme).toLowerCase() !== accent.toLowerCase();
}
export function contrastRatio(a: string, b: string): number {
  const x = luminance(a), y = luminance(b);
  return (Math.max(x, y) + .05) / (Math.min(x, y) + .05);
}
/** 暗色主题里最亮的面板底色（强调色要在它上面也读得清）。 */
const DARK_SURFACE = "#1a1a1a";
/** 亮色主题里最深的面板底色。 */
const LIGHT_SURFACE = "#d9e2f5";

/**
 * 保持用户选的色相，只在必要时调整显示用的颜色：
 * 亮色主题压暗到在最深面板上有 4.5:1；暗色主题提亮到在最亮暗色面板上有 4.5:1
 * （比如自选 #1a1a80 这种深蓝，在近黑背景上几乎看不见）。
 */
export function themeAccent(accent: string, theme: ThemeMode): string {
  if (theme === "dark") return contrastRatio(accent, DARK_SURFACE) >= 4.5 ? accent : lighten(accent);
  if (contrastRatio(accent, LIGHT_SURFACE) >= 4.5) return accent;
  const channels = rgb(accent);
  const color = (scale: number) => "#" + channels.map(c => Math.floor(c * scale).toString(16).padStart(2, "0")).join("");
  let lo = 0, hi = 1;
  for (let i = 0; i < 20; i++) {
    const mid = (lo + hi) / 2;
    if (contrastRatio(color(mid), "#d9e2f5") >= 4.6) lo = mid; else hi = mid;
  }
  return color(lo);
}
