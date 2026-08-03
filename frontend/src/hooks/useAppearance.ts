/** 将外观设置应用到根元素（覆盖 CSS 设计变量 + 页面缩放）。在 App 顶层调用一次。 */

import { useEffect } from "react";
import {
  useAppearanceStore, LIGHT_VARS, FONT_VARS, MANAGED_VARS,
} from "../store/appearanceStore";

function hexToRgba(hex: string, a: number): string {
  let h = hex.replace("#", "").trim();
  if (h.length === 3) h = h.split("").map((x) => x + x).join("");
  const n = parseInt(h, 16);
  if (Number.isNaN(n)) return `rgba(68,255,136,${a})`;
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

export function useApplyAppearance() {
  const theme = useAppearanceStore((s) => s.theme);
  const accent = useAppearanceStore((s) => s.accent);
  const font = useAppearanceStore((s) => s.font);
  const zoom = useAppearanceStore((s) => s.zoom);

  useEffect(() => {
    const st = document.documentElement.style;
    // 先清空受管变量与缩放，保证切回默认时恢复 index.css 基线
    MANAGED_VARS.forEach((k) => st.removeProperty(k));
    st.removeProperty("zoom");

    // 主题
    if (theme === "light") {
      for (const [k, v] of Object.entries(LIGHT_VARS)) st.setProperty(k, v);
    }
    // 强调色（重点高亮 / 激活态 / 在线绿）
    st.setProperty("--live", accent);
    st.setProperty("--green", accent);
    st.setProperty("--accent-hi", accent);
    st.setProperty("--accent-dim", hexToRgba(accent, 0.10));
    // 字体
    const f = FONT_VARS[font];
    if (f) st.setProperty("--font-body", f);
    // 页面缩放（Chromium 原生 zoom）
    if (zoom !== 100) st.setProperty("zoom", String(zoom / 100));
  }, [theme, accent, font, zoom]);
}
