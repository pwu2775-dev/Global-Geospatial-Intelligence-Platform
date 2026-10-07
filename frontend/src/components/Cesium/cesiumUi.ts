import type { CSSProperties } from "react";

/** Cesium 工作区浮层统一使用平滑的现代无衬线字体（原先的等宽字体在中文下锯齿感很强）。 */
export const UI_FONT = '"Inter", "Segoe UI Variable Text", "Segoe UI", "PingFang SC", "Microsoft YaHei UI", "Microsoft YaHei", system-ui, -apple-system, sans-serif';

export const UI_TEXT: CSSProperties = {
  fontFamily: UI_FONT,
  WebkitFontSmoothing: "antialiased",
  MozOsxFontSmoothing: "grayscale",
  textRendering: "optimizeLegibility",
};
