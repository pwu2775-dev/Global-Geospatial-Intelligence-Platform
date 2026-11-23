/** 左侧面板宽度：经典风格默认 252px；战术终端 / HUD 浮层默认 420px（252 下多标签面板会折行，380 下航空子标签仍会折行）。用户拖过才记住。 */

import type { UiStyle } from "../store/appearanceStore";

export const PANEL_W_CLASSIC = 252;
export const PANEL_W_MODERN = 420;
export const PANEL_MIN = 220;
export const PANEL_MAX = 680;

/**
 * 解析本地记住的宽度。旧版本会把默认值 252 也写进 localStorage，所以记住的正好是 252 时
 * 视为「没拖过」，让新风格能用自己的默认宽度。
 */
export function parseStoredPanelW(raw: string | null): number | null {
  const v = Number(raw);
  return Number.isFinite(v) && v >= PANEL_MIN && v <= PANEL_MAX && v !== PANEL_W_CLASSIC ? v : null;
}

/**
 * 左侧图标条宽度：经典 44px；新风格 60px。标签 11px 时「本地数据」四个字宽约 44px，
 * HUD 当前项的圆角底色还要左右各缩进 3px，60px 才能让最长的标签两侧都留出至少 4px，不贴边。
 */
export function railWidth(uiStyle: UiStyle): number {
  return uiStyle === "classic" ? 44 : 60;
}

export function defaultPanelW(uiStyle: UiStyle): number {
  return uiStyle === "classic" ? PANEL_W_CLASSIC : PANEL_W_MODERN;
}
